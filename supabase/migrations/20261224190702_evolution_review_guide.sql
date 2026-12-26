-- A simulação é independente das revisões operacionais e das versões da Biblioteca.
create table app_private.evolution_review_guides (
  organization_id uuid primary key references public.organizations on delete cascade,
  actor uuid not null,
  simulated_at timestamptz not null default clock_timestamp()
);
alter table app_private.evolution_review_guides enable row level security;
revoke all on app_private.evolution_review_guides from public,anon,authenticated,service_role;
grant select,insert on app_private.evolution_review_guides to service_role;

create function app_private.evolution_workspace(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  result jsonb;
  published timestamptz;
begin
  if p_input->>'action'='publishGuide' then
    -- A mesma trava de company_evolution protege a revisão que o dono está vendo.
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,82));
    result := app_private.company_evolution(p_org,p_actor,'{}'::jsonb);
    if result->'revision' is distinct from p_input->'revision' then raise sqlstate 'PT409'; end if;
    insert into app_private.evolution_review_guides(organization_id,actor)
      values(p_org,p_actor) on conflict (organization_id) do nothing;
  else
    result := app_private.company_evolution(p_org,p_actor,p_input);
  end if;
  select simulated_at into published from app_private.evolution_review_guides where organization_id=p_org;
  return result || jsonb_build_object('guideSimulatedAt',published);
end $$;
revoke all on function app_private.evolution_workspace(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.evolution_workspace(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
