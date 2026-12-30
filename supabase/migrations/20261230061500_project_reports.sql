-- Um período fechado por pessoa, mesmo se a semana e o mês terminarem juntos.
create table app_private.project_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, recipient uuid not null, frequency text not null check(frequency in ('week','month')),
  starts date not null, ends_before date not null, zone text not null, entries jsonb not null,
  generated_at timestamptz not null default clock_timestamp(),
  unique(organization_id,recipient,frequency,starts),
  foreign key(organization_id,recipient) references public.organization_members(organization_id,user_id) on delete cascade,
  check(starts<ends_before and jsonb_typeof(entries)='array')
);
alter table app_private.project_reports enable row level security;
revoke all on app_private.project_reports from public,anon,authenticated,service_role;
grant select,insert on app_private.project_reports to service_role;
create index project_reports_events on app_private.work_events(organization_id,(snapshot->>'assignee_id'),recorded_at)
  where snapshot->>'kind'='task';

create function app_private.schedule_project_reports()
returns integer language plpgsql security invoker set search_path='' as $$
declare
  moment timestamptz:=statement_timestamp();
  period record;
  summary jsonb;
  total integer:=0;
begin
  for period in
    with pilots as materialized (
      select organization_id as org,coalesce((select time_zone from app_private.routine_contact_policies
        where organization_id=p.organization_id order by revision desc limit 1),'America/Sao_Paulo') as zone
        from app_private.project_pilots p where app_private.project_allowed(organization_id,array['panel','read'])
    ), windows as (
      select p.*,kind,(boundary-span*2)::date as previous,(boundary-span)::date as starts,boundary::date as ends
        from pilots p cross join (values ('week',interval '7 days'),('month',interval '1 month')) periods(kind,span)
        cross join lateral (select date_trunc(kind,moment at time zone zone) as boundary) b
    )
    select w.*,m.user_id as person from windows w join public.organization_members m on m.organization_id=w.org
      where m.role in ('cliente','admin') and not exists(select from public.organization_members
        where user_id=m.user_id and role='superadmin')
        and not exists(select from app_private.project_reports r where r.organization_id=w.org
          and r.recipient=m.user_id and r.frequency=w.kind and r.starts=w.starts)
      order by w.org,m.user_id,w.kind limit 50
  loop
    with changes as (
      select e.item_id,e.recorded_at,e.recorded_at<(period.starts::timestamp at time zone period.zone) as previous,
        e.completed and not coalesce(prev.completed,false) as delivered,
        not e.completed and (coalesce(prev.completed,false) or
          (e.previous_stage is distinct from e.current_stage and e.version>1 and
            lower(btrim(e.stage_title)) in ('ajuste','ajustes','devolvido','devolvida'))) as adjusted,
        ((e.snapshot->>'deadline')::date + coalesce((e.snapshot->'schedule'->>'dueTime')::time,time '23:59:59.999999'))
          at time zone period.zone as due
      from app_private.work_events e join app_private.work_items i on i.organization_id=e.organization_id and i.id=e.item_id
      left join app_private.work_events prev on prev.organization_id=e.organization_id and prev.item_id=e.item_id and prev.version=e.version-1
      where e.organization_id=period.org and e.snapshot->>'kind'='task' and e.snapshot->>'assignee_id'=period.person::text
        and e.recorded_at>=(period.previous::timestamp at time zone period.zone)
        and e.recorded_at<(period.ends::timestamp at time zone period.zone)
        and not i.archived and not coalesce((e.snapshot->>'archived')::boolean,false)
        and app_private.work_role(period.org,period.person,i.pipeline_id) is not null
    ), tasks as (
      select item_id,previous,max(recorded_at) filter(where delivered) as delivered_at,
        (array_agg(due order by recorded_at desc) filter(where delivered))[1] as due_at,
        count(*) filter(where adjusted) as adjustments,min(recorded_at) filter(where adjusted) as first_adjustment
      from changes where delivered or adjusted group by item_id,previous
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',item_id,'previous',previous,'deliveredAt',delivered_at,
      'dueAt',due_at,'adjustments',adjustments,'reworked',coalesce(delivered_at>first_adjustment,false))),'[]'::jsonb)
      into summary from tasks;
    insert into app_private.project_reports(organization_id,recipient,frequency,starts,ends_before,zone,entries)
      values(period.org,period.person,period.kind,period.starts,period.ends,period.zone,summary)
      on conflict(organization_id,recipient,frequency,starts) do nothing;
    if found then total:=total+1; end if;
  end loop;
  return total;
end $$;

create function app_private.project_reports(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  requested uuid:=(p_input->>'id')::uuid;
  report app_private.project_reports;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  select * into report from app_private.project_reports where organization_id=p_org and recipient=p_actor
    and (requested is null or id=requested) order by ends_before desc,starts desc limit 1;
  if not found and requested is not null then raise sqlstate 'PT403'; end if;
  return jsonb_build_object(
    'periods',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',frequency,'start',starts,'end',ends_before-1,
      'timeZone',zone) order by ends_before desc,starts desc),'[]'::jsonb)
      from (select id,frequency,starts,ends_before,zone from app_private.project_reports
        where organization_id=p_org and recipient=p_actor order by (id=requested) desc,ends_before desc,starts desc limit 64) list),
    'selected',report.id,
    'tasks',(select coalesce(jsonb_agg(entry||jsonb_build_object('title',i.title,'pipelineId',i.pipeline_id)
      order by i.title,i.id),'[]'::jsonb)
      from jsonb_array_elements(report.entries) entry join app_private.work_items i
        on i.organization_id=p_org and i.id=(entry->>'id')::uuid and not i.archived
        where app_private.work_role(p_org,p_actor,i.pipeline_id) is not null)
  );
end $$;
revoke all on function app_private.schedule_project_reports(),app_private.project_reports(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.schedule_project_reports(),app_private.project_reports(uuid,uuid,jsonb) to service_role;
