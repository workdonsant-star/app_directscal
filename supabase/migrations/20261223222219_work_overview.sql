create table app_private.work_capacity (
  organization_id uuid not null references public.organizations on delete cascade,
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  revision integer not null check (revision > 0),
  offers integer check (offers > 0),
  creatives integer check (creatives > 0),
  actor uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id, month)
);
alter table app_private.work_capacity enable row level security;
revoke all on app_private.work_capacity from public, anon, authenticated, service_role;
grant select, insert, update on app_private.work_capacity to service_role;

create function app_private.work_overview(p_org uuid, p_actor uuid, p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  period text := p_input->>'month';
  is_owner boolean;
  plan app_private.work_capacity;
  tasks jsonb;
begin
  select role='cliente' into is_owner from public.organization_members
    where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if is_owner is null or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if period is null or period !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise sqlstate 'PT400'; end if;
  if p_input ? 'capacity' then
    if not is_owner then raise sqlstate 'PT403'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_org::text||period, 78));
  end if;
  select * into plan from app_private.work_capacity where organization_id=p_org and month=period;
  if p_input ? 'capacity' then
    if coalesce(plan.revision,0) is distinct from (p_input->>'revision')::integer then raise sqlstate 'PT409'; end if;
    insert into app_private.work_capacity (organization_id,month,revision,offers,creatives,actor)
      values(p_org,period,coalesce(plan.revision,0)+1,(p_input#>>'{capacity,offers}')::integer,
        (p_input#>>'{capacity,creatives}')::integer,p_actor)
    on conflict (organization_id,month) do update set revision=excluded.revision,offers=excluded.offers,
      creatives=excluded.creatives,actor=excluded.actor,updated_at=clock_timestamp()
    returning * into plan;
  end if;
  with visible as materialized (
    select id,title from app_private.work_pipelines p where p.organization_id=p_org
      and app_private.work_role(p_org,p_actor,p.id) is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id, 'pipeline',p.title, 'offerId',o.id, 'owner',u.name,
    'events',coalesce((select jsonb_agg(jsonb_build_object('at',e.recorded_at,'title',e.stage_title,
      'completed',e.completed,'archived',coalesce((e.snapshot->>'archived')::boolean,false)) order by e.version)
      from app_private.work_events e where e.organization_id=p_org and e.item_id=i.id
        and (e.version=1 or e.previous_stage is distinct from e.current_stage
          or (e.snapshot->>'archived')::boolean is distinct from (select (prev.snapshot->>'archived')::boolean
            from app_private.work_events prev where prev.organization_id=p_org and prev.item_id=i.id and prev.version=e.version-1))
    ),'[]'::jsonb)
  ) order by i.id),'[]'::jsonb) into tasks
  from app_private.work_items i join visible p on p.id=i.pipeline_id
  left join app_private.work_items o on o.organization_id=p_org and o.id=i.offer_id and o.pipeline_id in (select id from visible)
  left join next_auth.users u on u.id=i.assignee_id and app_private.work_role(p_org,i.assignee_id,i.pipeline_id) is not null
  where i.organization_id=p_org and i.kind='task' and not i.archived
    and (lower(p.title) in ('copywriting','vídeo','video') or
      (lower(p.title) in ('tráfego','trafego') and i.task_type <> 'operational'));
  return jsonb_build_object('tasks',tasks,'owner',is_owner,'revision',coalesce(plan.revision,0),
    'capacity',jsonb_strip_nulls(jsonb_build_object('offers',plan.offers,'creatives',plan.creatives)));
end $$;
revoke all on function app_private.work_overview(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_overview(uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
