-- O protocolo e as duas entradas de fila compartilham a mesma transação.
create table app_private.project_quality_cases (
  protocol uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  reporter uuid not null, channel text not null check(channel in ('panel','slack')), request_id uuid not null,
  agent text not null check(agent in ('projetos','rotinas')), action_id uuid not null, item_id uuid not null,
  item_version integer not null check(item_version>0), pipeline_id uuid, snapshot jsonb not null,
  reason text not null check(length(btrim(reason)) between 3 and 1200),
  created_at timestamptz not null default clock_timestamp(),
  state text not null default 'open' check(state in ('open','review','closed')),
  public_response text, responded_at timestamptz,
  unique(organization_id,reporter,channel,request_id),
  unique(organization_id,protocol)
);
create index project_quality_mine on app_private.project_quality_cases(organization_id,reporter,action_id,created_at desc);

create table app_private.project_quality_deliveries (
  organization_id uuid not null, protocol uuid not null,
  destination text not null check(destination in ('support','agent')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,protocol,destination),
  foreign key(organization_id,protocol) references app_private.project_quality_cases(organization_id,protocol) on delete cascade
);
alter table app_private.project_quality_cases enable row level security;
alter table app_private.project_quality_deliveries enable row level security;
revoke all on app_private.project_quality_cases,app_private.project_quality_deliveries from public,anon,authenticated,service_role;
grant select,insert on app_private.project_quality_cases,app_private.project_quality_deliveries to service_role;

create function app_private.project_quality(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  operation text:=p_input->>'operation';
  origin text:=p_input->>'channel';
  request uuid:=(p_input->>'requestId')::uuid;
  ref uuid:=(p_input->>'protocol')::uuid;
  event uuid:=(p_input->>'actionId')::uuid;
  feedback text:=btrim(p_input->>'reason');
  report app_private.project_quality_cases;
  source record;
  result jsonb;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  if origin='slack' then
    if app_private.order_sender(p_org,request,(p_input->>'leaseId')::uuid) is distinct from p_actor
      or not app_private.project_allowed(p_org,array['integration','contact'])
      or not exists(select from app_private.slack_delivery_jobs j where j.organization_id=p_org and j.id=request
        and j.project_actor=p_actor and j.question->>'kind'='direct' and j.question->>'channel' ~ '^D[A-Za-z0-9]+$')
      then raise sqlstate 'PT403'; end if;
  elsif origin is distinct from 'panel' then raise sqlstate 'PT400'; end if;
  if operation='report' then
    if request is null or event is null or coalesce(length(feedback),0) not between 3 and 1200
      or p_input->>'version' is null or (origin='panel' and p_input->>'itemId' is null)
      then raise sqlstate 'PT400'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_org::text||p_actor::text||request::text,60));
    select * into strict source from app_private.visible_project_actions(p_org,p_actor) where action_id=event;
    if source.item_version is distinct from (p_input->>'version')::int
      or (p_input->>'itemId' is not null and source.item_id is distinct from (p_input->>'itemId')::uuid)
      then raise sqlstate 'PT409'; end if;
    select * into report from app_private.project_quality_cases c where c.organization_id=p_org
      and c.reporter=p_actor and c.channel=origin and c.request_id=request;
    if found then
      if report.action_id<>event or report.reason<>feedback or report.item_version<>source.item_version
        or report.item_id<>source.item_id then raise sqlstate 'PT409'; end if;
    else
      insert into app_private.project_quality_cases(organization_id,reporter,channel,request_id,
        agent,action_id,item_id,item_version,pipeline_id,snapshot,reason)
        values(p_org,p_actor,origin,request,source.agent,event,source.item_id,source.item_version,
          source.pipeline_id,to_jsonb(source),feedback) returning * into report;
      insert into app_private.project_quality_deliveries(organization_id,protocol,destination)
        values(p_org,report.protocol,'support'),(p_org,report.protocol,'agent');
    end if;
    ref:=report.protocol;
  elsif operation is distinct from 'read' then raise sqlstate 'PT400'; end if;
  select jsonb_build_object('cases',coalesce(jsonb_agg(jsonb_build_object(
    'protocol',c.protocol,'actionId',c.action_id,'itemId',c.item_id,'version',c.item_version,
    'title',c.visible_title,'actionAt',c.snapshot->'recorded_at',
    'agent',c.agent,'channel',c.channel,'createdAt',c.created_at,'state',c.state,
    'response',c.public_response,'respondedAt',c.responded_at) order by c.created_at desc,c.protocol),'[]'))
    into result from (select c.*,v.title as visible_title from app_private.project_quality_cases c
      join app_private.visible_project_actions(p_org,p_actor) v on v.action_id=c.action_id and v.item_id=c.item_id
        and v.item_version=c.item_version
      where c.organization_id=p_org and c.reporter=p_actor and (ref is null or c.protocol=ref)
        and (event is null or c.action_id=event) order by c.created_at desc,c.protocol limit 50) c;
  if ref is not null and jsonb_array_length(result->'cases')<>1 then raise sqlstate 'PT403'; end if;
  return result;
exception when no_data_found or too_many_rows then raise sqlstate 'PT403';
end $$;
revoke all on function app_private.project_quality(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_quality(uuid,uuid,jsonb) to service_role;
