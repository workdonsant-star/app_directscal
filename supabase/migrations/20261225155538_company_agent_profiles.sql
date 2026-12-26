create table app_private.company_agent_profiles (
  organization_id uuid primary key references public.organizations on delete cascade,
  revision int not null check (revision > 0),
  catalog jsonb not null check (jsonb_typeof(catalog) = 'object'),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table app_private.company_agent_profiles enable row level security;
revoke all on app_private.company_agent_profiles from public, anon, authenticated, service_role;
grant select, insert, update on app_private.company_agent_profiles to service_role;

create function app_private.agent_profiles(p_org uuid, p_actor uuid, p_input jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved app_private.company_agent_profiles;
begin
  perform from public.organization_members where organization_id = p_org
    and user_id = p_actor and role = 'cliente' for share;
  if not found or exists(select from public.organization_members where user_id = p_actor and role = 'superadmin')
    then raise sqlstate 'PT403'; end if;

  if p_input ? 'catalog' then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text, 851));
    select * into saved from app_private.company_agent_profiles where organization_id = p_org;
    if coalesce(saved.revision, 0) is distinct from (p_input->>'revision')::int then
      raise sqlstate 'PT409';
    end if;
    insert into app_private.company_agent_profiles (organization_id, revision, catalog, updated_by)
      values (p_org, coalesce(saved.revision, 0) + 1, p_input->'catalog', p_actor)
      on conflict (organization_id) do update set revision = excluded.revision, catalog = excluded.catalog,
        updated_by = excluded.updated_by, updated_at = clock_timestamp()
      returning * into saved;
  else
    select * into saved from app_private.company_agent_profiles where organization_id = p_org;
  end if;
  return jsonb_build_object('revision', coalesce(saved.revision,0), 'catalog',
    coalesce(saved.catalog, '{"profiles":[],"routines":{},"imports":[]}'::jsonb));
end $$;
revoke all on function app_private.agent_profiles(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function app_private.agent_profiles(uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
