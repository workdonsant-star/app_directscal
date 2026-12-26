-- The catalog describes the routine plan. Saving it never changes live credentials.
create table app_private.ai_catalog (
  singleton boolean primary key default true check (singleton),
  revision uuid not null default gen_random_uuid(),
  engines jsonb not null default '[]' check (jsonb_typeof(engines)='array' and jsonb_array_length(engines)<=30),
  assignments jsonb not null default '{"planner":null,"conductor":null,"classifier":null}',
  updated_by uuid references next_auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into app_private.ai_catalog default values;
alter table app_private.ai_catalog enable row level security;
revoke all on app_private.ai_catalog from public,anon,authenticated;
grant select, update on app_private.ai_catalog to service_role;

create function app_private.admin_ai_catalog(p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  snapshot app_private.ai_catalog%rowtype;
begin
  perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  if p_input is null then
    select * into strict snapshot from app_private.ai_catalog;
  else
    if jsonb_typeof(p_input->'engines') is distinct from 'array'
      or jsonb_typeof(p_input->'assignments') is distinct from 'object'
      or not ((p_input->'assignments') ?& array['planner','conductor','classifier'])
      or (p_input->'assignments') - array['planner','conductor','classifier'] <> '{}'::jsonb
      or exists(select from jsonb_array_elements(p_input->'engines') e
        where e - array['id','name','provider','model','enabled'] <> '{}'::jsonb
          or not (e ?& array['id','name','provider','model','enabled'])
          or jsonb_typeof(e->'enabled') <> 'boolean' or e->>'provider' not in ('google','anthropic','openai'))
      or exists(select from jsonb_array_elements(p_input->'engines') e group by e->>'id' having count(*)>1)
      or exists(select from jsonb_each_text(p_input->'assignments') a where a.value is not null and
        not exists(select from jsonb_array_elements(p_input->'engines') e
          where e->>'id'=a.value and e->'enabled'='true'::jsonb))
    then raise sqlstate 'PT400'; end if;
    update app_private.ai_catalog set revision=gen_random_uuid(), engines=p_input->'engines',
      assignments=p_input->'assignments', updated_by=p_actor, updated_at=clock_timestamp()
      where revision=(p_input->>'revision')::uuid returning * into snapshot;
    if not found then raise sqlstate 'PT409'; end if;
  end if;
  return jsonb_build_object('revision',snapshot.revision,'engines',snapshot.engines,'assignments',snapshot.assignments);
end $$;

alter table app_private.agent_provider_connections add column revision uuid not null default gen_random_uuid();
create function app_private.touch_provider_revision() returns trigger
language plpgsql set search_path='' as $$
begin
  new.revision := gen_random_uuid();
  return new;
end $$;
create trigger touch_provider_revision before update on app_private.agent_provider_connections
for each row execute function app_private.touch_provider_revision();

create function app_private.change_agent_connection(p_actor uuid,p_provider text,p_versions jsonb,
  p_model text,p_sealed_key jsonb,p_select boolean,p_remove boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare
  versions jsonb;
begin
  perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  lock table app_private.agent_provider_connections in share row exclusive mode;
  select jsonb_object_agg(p.id,c.revision) into versions
    from unnest(array['anthropic','openai','gemini']) p(id)
    left join app_private.agent_provider_connections c on c.provider=p.id;
  if versions is distinct from p_versions then raise sqlstate 'PT409'; end if;
  if p_remove then
    delete from app_private.agent_provider_connections where provider=p_provider;
    if not found then raise sqlstate 'PT409'; end if;
  else
    perform app_private.save_agent_provider_connection(p_actor,p_provider,p_model,p_sealed_key,p_select);
  end if;
end $$;

revoke all on function app_private.touch_provider_revision() from public,anon,authenticated;
revoke all on function app_private.admin_ai_catalog(uuid,jsonb) from public,anon,authenticated;
revoke all on function app_private.change_agent_connection(uuid,text,jsonb,text,jsonb,boolean,boolean) from public,anon,authenticated;
grant execute on function app_private.admin_ai_catalog(uuid,jsonb) to service_role;
grant execute on function app_private.change_agent_connection(uuid,text,jsonb,text,jsonb,boolean,boolean) to service_role;
