-- O classificador não precisa do conteúdo das tarefas nem de uma sessão da operação DirectScal.
create table app_private.project_intents (
  organization_id uuid not null references public.organizations on delete cascade,
  request_id uuid not null,
  actor_id uuid not null,
  digest text not null check(digest ~ '^[a-f0-9]{64}$'),
  token uuid not null default gen_random_uuid(),
  started_at timestamptz not null default clock_timestamp(),
  policy_version int not null,
  catalog_revision uuid not null,
  outcome jsonb,
  finished_at timestamptz,
  primary key(organization_id,request_id),
  check ((outcome is null)=(finished_at is null))
);
alter table app_private.project_intents enable row level security;
revoke all on app_private.project_intents from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_intents to service_role;

create function app_private.project_intent(p_org uuid,p_actor uuid,p_request uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior app_private.project_intents;
  config app_private.ai_catalog;
  policy int;
  target uuid;
  permission text;
  result jsonb;
  finish boolean:=p_input ? 'token';
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read','integration']) then raise sqlstate 'PT403'; end if;
  select revision into strict policy from app_private.project_pilots where organization_id=p_org;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||'/'||p_request::text,852));
  if exists(select from app_private.project_executions where organization_id=p_org and request_id=p_request)
    then raise sqlstate 'PT409'; end if;
  select * into prior from app_private.project_intents where organization_id=p_org and request_id=p_request;
  if found then
    if prior.actor_id<>p_actor then raise sqlstate 'PT403'; end if;
    if prior.digest is distinct from p_input->>'digest' then raise sqlstate 'PT409'; end if;
    if prior.outcome is null and not finish and prior.started_at>clock_timestamp()-interval '3 minutes'
      then return jsonb_build_object('mode','waiting'); end if;
  end if;
  select * into strict config from app_private.ai_catalog for share;
  if prior.outcome is null and not finish then
    insert into app_private.project_intents(organization_id,request_id,actor_id,digest,policy_version,catalog_revision)
      values(p_org,p_request,p_actor,p_input->>'digest',policy,config.revision)
      on conflict(organization_id,request_id) do update set token=gen_random_uuid(),started_at=clock_timestamp(),
        policy_version=policy,catalog_revision=config.revision returning * into prior;
    return jsonb_build_object('mode','classify','token',prior.token,'policyVersion',policy,
      'catalog',jsonb_build_object('revision',config.revision,'engines',config.engines,'assignments',config.assignments));
  end if;
  if finish and (prior.token is distinct from (p_input->>'token')::uuid or prior.policy_version<>policy
    or prior.catalog_revision<>config.revision) then raise sqlstate 'PT409'; end if;
  result:=coalesce(prior.outcome,p_input->'outcome');
  if result is null then raise sqlstate 'PT400'; end if;
  target:=(result->>'offerId')::uuid;
  if target is not null then
    select app_private.work_role(p_org,p_actor,i.pipeline_id) into permission
      from app_private.work_items i where i.organization_id=p_org and i.id=target
      and i.kind='offer' and not i.archived for share;
    if permission is null then raise sqlstate 'PT403'; end if;
  end if;
  if result->>'status'='prepared' and (coalesce(permission,'') not in ('owner','leader')
      or not app_private.project_allowed(p_org,array['write'])) then raise sqlstate 'PT403'; end if;
  if prior.outcome is null then
    update app_private.project_intents set outcome=result,finished_at=clock_timestamp()
      where organization_id=p_org and request_id=p_request returning * into prior;
  end if;
  return jsonb_build_object('mode','recorded','catalogRevision',prior.catalog_revision,
    'policyVersion',prior.policy_version,'recordedAt',prior.finished_at,'outcome',result);
end $$;

create function app_private.reserve_project_execution_id()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text||'/'||new.request_id::text,852));
  if exists(select from app_private.project_intents where organization_id=new.organization_id and request_id=new.request_id)
    then raise sqlstate 'PT409'; end if;
  return new;
end $$;
create trigger reserve_project_execution_id before insert on app_private.project_executions
  for each row execute function app_private.reserve_project_execution_id();
revoke all on function app_private.project_intent(uuid,uuid,uuid,jsonb),app_private.reserve_project_execution_id()
  from public,anon,authenticated;
grant execute on function app_private.project_intent(uuid,uuid,uuid,jsonb),app_private.reserve_project_execution_id()
  to service_role;
notify pgrst,'reload schema';
