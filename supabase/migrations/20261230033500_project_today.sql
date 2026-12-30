-- Uma versão vista nunca avança pelo relógio do navegador nem recua por outra sessão.
create table app_private.project_today_visits (
  organization_id uuid not null, actor_id uuid not null, item_id uuid not null,
  version integer not null check(version>0),
  primary key(organization_id,actor_id,item_id),
  foreign key(organization_id,actor_id) references public.organization_members(organization_id,user_id) on delete cascade
);
alter table app_private.project_today_visits enable row level security;
revoke all on app_private.project_today_visits from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_today_visits to service_role;

create function app_private.project_today(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  owned boolean;
  boards uuid[];
  changed integer;
  portfolio jsonb;
begin
  select role='cliente' into owned from public.organization_members
    where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  select coalesce(array_agg(id),'{}') into boards from app_private.work_pipelines
    where organization_id=p_org and app_private.work_role(p_org,p_actor,id) in ('leader','owner');
  if not owned and cardinality(boards)=0 then raise sqlstate 'PT403'; end if;

  if p_input->>'action'='seen' then
    if jsonb_typeof(p_input->'items') is distinct from 'array'
      or jsonb_array_length(p_input->'items') not between 1 and 1000 then raise sqlstate 'PT400'; end if;
    with requested as (
      select * from jsonb_to_recordset(p_input->'items') as r(id uuid,version integer)
    ), visible as (
      select i.id,i.version from app_private.work_items i join requested r using(id)
        where i.organization_id=p_org and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
      union all
      select i.id,i.version from app_private.initiatives i join requested r using(id)
        join app_private.initiative_members m on m.organization_id=p_org and m.project_id=i.id and m.user_id=p_actor
        where i.organization_id=p_org
    )
    insert into app_private.project_today_visits as v (organization_id,actor_id,item_id,version)
      select p_org,p_actor,r.id,r.version from requested r join visible i using(id)
        where r.version between 1 and i.version order by r.id
    on conflict(organization_id,actor_id,item_id) do update set version=greatest(v.version,excluded.version);
    get diagnostics changed=row_count;
    if changed<>jsonb_array_length(p_input->'items') then raise sqlstate 'PT403'; end if;
    return '{"recorded":true}'::jsonb;
  end if;
  if p_input->>'action' is distinct from 'read' then raise sqlstate 'PT400'; end if;

  portfolio:=app_private.project_work(p_org,p_actor,'{"portfolio":true}');
  return (
    with tasks as (
      select (t->>'id')::uuid as id from jsonb_array_elements(portfolio->'tasks') t
    ), sources as (
      select id from tasks
      union select (i->>'id')::uuid from jsonb_array_elements(portfolio->'offers') i
      union select (c->>'id')::uuid from jsonb_array_elements(portfolio->'commitments') c
    ), actions as (
      select t.id,'created' as kind from app_private.project_batch_positions b
        join tasks t on t.id=(b.receipts->0->>'id')::uuid
        where b.organization_id=p_org and b.automatic and b.receipts is not null
      union
      select t.id,'confirmed' from app_private.project_contacts c join tasks t on t.id=c.item_id
        where c.organization_id=p_org and c.comment_id is not null
    )
    select jsonb_build_object('portfolio',portfolio,'boards',boards,'owner',owned,
      'timeZone',coalesce((select time_zone from app_private.routine_contact_policies where organization_id=p_org
        order by revision desc limit 1),'America/Sao_Paulo'),
      'seen',coalesce((select jsonb_object_agg(v.item_id,v.version) from app_private.project_today_visits v
        join sources s on s.id=v.item_id where v.organization_id=p_org and v.actor_id=p_actor),'{}'),
      'differences',coalesce((select jsonb_object_agg(i.id,array_remove(array[
          case when e.current_stage<>i.stage_id then 'stage' end,
          case when e.snapshot->>'assignee_id' is distinct from i.assignee_id::text then 'assignee' end,
          case when e.snapshot->>'deadline' is distinct from i.deadline::text
            or e.snapshot->'schedule'->>'dueTime' is distinct from i.schedule->>'dueTime' then 'deadline' end,
          case when e.snapshot->>'title' is distinct from i.title then 'title' end
        ],null))
        from sources s join app_private.project_today_visits v on v.organization_id=p_org
          and v.actor_id=p_actor and v.item_id=s.id
        join app_private.work_items i on i.organization_id=p_org and i.id=s.id and i.version>v.version
        join app_private.work_events e on e.organization_id=p_org and e.item_id=s.id and e.version=v.version),'{}'),
      'actions',coalesce((select jsonb_agg(a order by a.id,a.kind) from actions a),'[]'))
  );
end $$;
revoke all on function app_private.project_today(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_today(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
