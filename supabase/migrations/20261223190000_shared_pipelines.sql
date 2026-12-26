create table app_private.work_pipelines (
  organization_id uuid not null references public.organizations on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 100),
  properties jsonb not null default '[]' check(jsonb_array_length(properties)<=30),
  stages jsonb not null check (jsonb_array_length(stages) between 1 and 100),
  version integer not null default 1,
  created_by uuid not null,
  primary key (organization_id,id)
);

create table app_private.work_participants (
  organization_id uuid not null,
  pipeline_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('member','leader')),
  primary key (organization_id,pipeline_id,user_id),
  foreign key (organization_id,pipeline_id) references app_private.work_pipelines on delete cascade,
  foreign key (organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);

create table app_private.work_views (
  organization_id uuid not null,
  pipeline_id uuid not null,
  user_id uuid not null,
  preferences jsonb not null check (jsonb_typeof(preferences)='object'),
  primary key (organization_id,pipeline_id,user_id),
  foreign key (organization_id,pipeline_id) references app_private.work_pipelines on delete cascade,
  foreign key (organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);

alter table app_private.work_pipelines enable row level security;
alter table app_private.work_participants enable row level security;
alter table app_private.work_views enable row level security;
revoke all on app_private.work_pipelines,app_private.work_participants,app_private.work_views from public,anon,authenticated;
grant select,insert,update on app_private.work_pipelines,app_private.work_views to service_role;
grant select,insert,delete on app_private.work_participants to service_role;

create table app_private.work_naming (
  organization_id uuid not null references public.organizations on delete cascade,
  version integer not null,
  rules jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,version)
);
alter table app_private.work_naming enable row level security;
revoke all on app_private.work_naming from public,anon,authenticated;
grant select,insert on app_private.work_naming to service_role;
create function app_private.save_work_naming(p_org uuid,p_actor uuid,p_input jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare current_version integer;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 24));
  select coalesce(max(version),0) into current_version from app_private.work_naming where organization_id=p_org;
  if current_version is distinct from (p_input->>'version')::integer then raise sqlstate 'PT409'; end if;
  insert into app_private.work_naming(organization_id,version,rules,created_by)
    values(p_org,current_version+1,p_input->'rules',p_actor);
  return current_version+1;
end $$;
revoke all on function app_private.save_work_naming(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.save_work_naming(uuid,uuid,jsonb) to service_role;

create function app_private.work_role(p_org uuid,p_actor uuid,p_pipeline uuid)
returns text language sql stable security invoker set search_path='' as $$
  select case when m.role='cliente' then 'owner' else a.role end
  from public.organization_members m
  join app_private.work_pipelines p on p.organization_id=m.organization_id and p.id=p_pipeline
  left join app_private.work_participants a on (a.organization_id,a.pipeline_id,a.user_id)=(p_org,p_pipeline,p_actor)
  where m.organization_id=p_org and m.user_id=p_actor
    and not exists(select from public.organization_members where user_id=p_actor and role='superadmin')
$$;

-- A lista omite esteiras privadas. Uma seleção explícita falha por inteiro.
create function app_private.read_work_pipelines(p_org uuid,p_actor uuid,p_ids uuid[] default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  is_owner boolean;
  result jsonb;
begin
  select role='cliente' into is_owner from public.organization_members
    where organization_id=p_org and user_id=p_actor;
  if is_owner is null or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'title',p.title,'properties',p.properties,'stages',p.stages,'version',p.version,
    'role',app_private.work_role(p_org,p_actor,p.id),
    'preferences',coalesce(v.preferences,'{}'),
    'participants',coalesce((select jsonb_object_agg(a.user_id,a.role)
      from app_private.work_participants a where a.organization_id=p_org and a.pipeline_id=p.id),'{}')
  ) order by p.title,p.id),'[]') into result
  from app_private.work_pipelines p
  left join app_private.work_views v on (v.organization_id,v.pipeline_id,v.user_id)=(p_org,p.id,p_actor)
  where p.organization_id=p_org and (p_ids is null or p.id=any(p_ids))
    and app_private.work_role(p_org,p_actor,p.id) is not null;
  if cardinality(p_ids)<>jsonb_array_length(result) then raise sqlstate 'PT403'; end if;
  return jsonb_build_object('naming',coalesce((select jsonb_build_object('version',version,'rules',rules)
    from app_private.work_naming where organization_id=p_org and (is_owner or jsonb_array_length(result)>0)
    order by version desc limit 1),'{"version":0,"rules":{}}'), 'pipelines',result,'owner',is_owner,'actorId',p_actor,
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(u.name,'Participante'),
      'owner',m.role='cliente') order by u.name,m.user_id)
      from public.organization_members m join next_auth.users u on u.id=m.user_id
      where m.organization_id=p_org and not exists (
        select from public.organization_members x where x.user_id=m.user_id and x.role='superadmin')
      and (is_owner or (jsonb_array_length(result)>0 and m.role='cliente') or exists(
        select from jsonb_array_elements(result) r where (r->'participants') ? m.user_id::text))
    ),'[]'));
end $$;

create function app_private.write_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  target uuid := (p_input->>'id')::uuid;
  operation text := p_input->>'action';
  is_owner boolean;
  stages_input jsonb := p_input->'stages';
begin
  select role='cliente' into is_owner from public.organization_members
    where organization_id=p_org and user_id=p_actor for share;
  if is_owner is null or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if operation='preferences' then
    perform from app_private.work_pipelines where organization_id=p_org and id=target for share;
    if app_private.work_role(p_org,p_actor,target) is null then raise sqlstate 'PT403'; end if;
    insert into app_private.work_views values(p_org,target,p_actor,p_input->'preferences')
      on conflict (organization_id,pipeline_id,user_id) do update set preferences=excluded.preferences;
    return target;
  end if;
  if not is_owner then raise sqlstate 'PT403'; end if;
  if exists(select from jsonb_each_text(p_input->'participants') a where not exists(
    select from public.organization_members m where m.organization_id=p_org and m.user_id=a.key::uuid
      and m.role='admin' and not exists(select from public.organization_members x where x.user_id=m.user_id and x.role='superadmin')
  )) then raise sqlstate 'PT403'; end if;
  if (select count(distinct (s->>'id')::uuid) from jsonb_array_elements(stages_input) s)
    <>jsonb_array_length(stages_input) then raise sqlstate 'PT400'; end if;
  if operation='create' then
    insert into app_private.work_pipelines(organization_id,title,stages,created_by,properties)
      values(p_org,p_input->>'title',stages_input,p_actor,coalesce(p_input->'properties','[]')) returning id into target;
  elsif operation='update' then
    update app_private.work_pipelines set title=p_input->>'title',stages=stages_input,
      properties=coalesce(p_input->'properties',properties),version=version+1
      where organization_id=p_org and id=target and version=(p_input->>'version')::integer;
    if not found then raise sqlstate 'PT409'; end if;
    delete from app_private.work_participants where organization_id=p_org and pipeline_id=target;
  else raise sqlstate 'PT400';
  end if;
  insert into app_private.work_participants
    select p_org,target,key::uuid,value from jsonb_each_text(p_input->'participants');
  return target;
end $$;

revoke all on function app_private.work_role(uuid,uuid,uuid),
  app_private.read_work_pipelines(uuid,uuid,uuid[]),app_private.write_work_pipeline(uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function app_private.work_role(uuid,uuid,uuid),
  app_private.read_work_pipelines(uuid,uuid,uuid[]),app_private.write_work_pipeline(uuid,uuid,jsonb)
  to service_role;
