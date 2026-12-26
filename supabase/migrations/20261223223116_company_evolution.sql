create table app_private.company_evolution_events (
  organization_id uuid not null references public.organizations on delete cascade,
  revision integer not null check(revision > 0),
  actor uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  entry jsonb not null check(jsonb_typeof(entry)='object' and entry->>'action' in ('reference','decision','plan')),
  primary key(organization_id,revision)
);
alter table app_private.company_evolution_events enable row level security;
revoke all on app_private.company_evolution_events from public,anon,authenticated,service_role;
grant select,insert on app_private.company_evolution_events to service_role;

create function app_private.company_evolution(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  rev integer;
  entry_data jsonb := p_input->'entry';
  result jsonb;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if entry_data is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,82));
  end if;
  select coalesce(max(revision),0) into rev from app_private.company_evolution_events where organization_id=p_org;
  if entry_data is not null then
    if rev is distinct from (p_input->>'revision')::int then raise sqlstate 'PT409'; end if;
    if entry_data->>'action'='plan' and entry_data->>'event'<>'cancel' then
      if not exists(select from app_private.work_items where organization_id=p_org and kind='offer' and not archived
        and id=(entry_data->>'offer')::uuid) or not exists(select from public.organization_members m
        where m.organization_id=p_org and m.user_id=(entry_data->>'recipient')::uuid and m.role in ('cliente','admin')
          and not exists(select from public.organization_members x where x.user_id=m.user_id and x.role='superadmin'))
        then raise sqlstate 'PT403'; end if;
      if entry_data->>'event'='execute' and not exists(
        select from app_private.company_evolution_events e where e.organization_id=p_org and e.revision=rev
          and e.actor=p_actor and e.entry->>'event'='grant'
          and (e.entry->>'expires')::timestamptz > clock_timestamp()
          and e.entry->>'recipient'=entry_data->>'recipient' and e.entry->>'offer'=entry_data->>'offer'
          and (e.entry->>'step')::int+1=(entry_data->>'step')::int)
        then raise sqlstate 'PT409'; end if;
    end if;
    rev:=rev+1;
    insert into app_private.company_evolution_events(organization_id,revision,actor,entry)
      values(p_org,rev,p_actor,entry_data);
  end if;
  with completed as (
    select i.id,case when lower(p.title)='copywriting' then 'Copy' else 'Vídeo' end as process,
      i.created_at,min(e.recorded_at) filter(where e.completed) as done,
      min(e.version) filter(where lower(e.stage_title)='ajuste') <= min(e.version) filter(where e.completed) as rework
    from app_private.work_items i join app_private.work_pipelines p on p.organization_id=i.organization_id and p.id=i.pipeline_id
      join app_private.work_events e on e.organization_id=i.organization_id and e.item_id=i.id
    where i.organization_id=p_org and i.kind='task' and lower(p.title) in ('copywriting','vídeo','video')
    group by i.id,p.title,i.created_at
  ), periods as (
    select c.process,to_char(c.done at time zone 'America/Sao_Paulo','YYYY-MM') as month,
      count(*) as volume, count(*) filter(where rework) as reworked,
      count(*) filter(where d.deadline is not null) as dated,
      count(*) filter(where (c.done at time zone 'America/Sao_Paulo')::date<=d.deadline) as ontime,
      avg(extract(epoch from c.done-c.created_at)/3600) as hours
    from completed c join lateral (
      select (e.snapshot->>'deadline')::date as deadline from app_private.work_events e
      where e.organization_id=p_org and e.item_id=c.id and e.completed order by e.version limit 1
    ) d on true
    where c.done is not null group by 1,2
  )
  select jsonb_build_object('revision',rev,
    'periods',coalesce((select jsonb_agg(to_jsonb(t)) from periods t),'[]'),
    'history',coalesce((select jsonb_agg(jsonb_build_object('at',e.recorded_at,'revision',e.revision,
      'mine',e.actor=p_actor,'entry',e.entry) order by e.revision)
      from app_private.company_evolution_events e where e.organization_id=p_org and e.revision<=rev),'[]'),
    'offers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by title,id)
      from app_private.work_items where organization_id=p_org and kind='offer' and not archived),'[]'),
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'title',coalesce(u.name,'Participante')) order by u.name,m.user_id)
      from public.organization_members m join next_auth.users u on u.id=m.user_id
      where m.organization_id=p_org and m.role in ('cliente','admin')
        and not exists(select from public.organization_members x where x.user_id=m.user_id and x.role='superadmin')),'[]')
  ) into result;
  return result;
end $$;
revoke all on function app_private.company_evolution(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.company_evolution(uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
