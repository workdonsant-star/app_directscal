-- A interpretação sozinha nunca escreve. A origem, a empresa e a autorização são conferidas novamente.
create table app_private.project_orders (
  organization_id uuid not null, request_id uuid not null, actor_id uuid not null,
  channel text not null check(channel in ('panel','slack')), lease_id uuid,
  pipeline_id uuid not null, offer_id uuid not null, policy_version integer not null,
  board_version integer not null, offer_version integer not null, recorded_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,request_id),
  foreign key(organization_id,request_id) references app_private.project_intents on delete cascade,
  check((channel='slack')=(lease_id is not null))
);
alter table app_private.project_orders enable row level security;
revoke all on app_private.project_orders from public,anon,authenticated,service_role;
grant select,insert,update(lease_id) on app_private.project_orders to service_role;

create function app_private.order_sender(p_org uuid,p_job uuid,p_lease uuid) returns uuid
language sql security invoker set search_path='' as $$
  select l.user_id from app_private.slack_delivery_jobs j
    join app_private.slack_installations s on s.organization_id=j.organization_id and s.team_id=j.team_id and s.revoked_at is null
    join app_private.slack_identity_links l on l.organization_id=j.organization_id and l.slack_team_id=j.team_id
      and l.slack_user_id=j.question->>'userId'
    join public.organization_members m on m.user_id=l.user_id and m.organization_id=j.organization_id
    where j.organization_id=p_org and j.id=p_job and j.lease_id=p_lease and j.lease_until>clock_timestamp()
      and j.status='processando' and j.question->>'teamId'=j.team_id and j.question->>'kind'='direct'
      and j.question->>'channel' ~ '^D[A-Za-z0-9]+$' and j.question->>'threadTs' is null
      and m.role in ('cliente','admin') and not exists(select from public.organization_members
        where user_id=l.user_id and role='superadmin')
$$;

create function app_private.project_order(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  request uuid:=(p_input->>'requestId')::uuid;
  lease uuid:=(p_input->>'leaseId')::uuid;
  origin text:=case when lease is null then 'panel' else 'slack' end;
  intent app_private.project_intents;
  saved app_private.project_orders;
  offer app_private.work_items;
  board app_private.work_pipelines;
  options uuid[];
  stage uuid;
  plan jsonb;
  selection jsonb;
  commands jsonb;
  entry jsonb;
  communication text;
  sender uuid;
begin
  if action is null or action not in ('slack','prepare','read') or request is null then raise sqlstate 'PT400'; end if;
  if action='slack' or (action='prepare' and lease is not null) then
    sender:=app_private.order_sender(p_org,request,lease);
    if sender is null or not app_private.project_allowed(p_org,array['panel','read','integration','contact'])
      then raise sqlstate 'PT403'; end if;
    if action='slack' then
      return (select jsonb_build_object('actorId',sender,'message',j.question->>'text') from app_private.slack_delivery_jobs j
        where j.organization_id=p_org and j.id=request);
    end if;
    if sender is distinct from p_actor then raise sqlstate 'PT403'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  select * into intent from app_private.project_intents i where i.organization_id=p_org and i.request_id=request
    and i.actor_id=p_actor and i.outcome->>'status'='prepared' for share;
  if not found or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  select * into offer from app_private.work_items i where i.organization_id=p_org
    and i.id=(intent.outcome->>'offerId')::uuid and i.kind='offer' and not i.archived for share;
  if not found or coalesce(app_private.work_role(p_org,p_actor,offer.pipeline_id),'') not in ('leader','owner')
    then raise sqlstate 'PT403'; end if;
  select * into saved from app_private.project_orders o where o.organization_id=p_org and o.request_id=request;
  if saved.request_id is null then
    if action='read' then return null; end if;
    if intent.conversation_saved or exists(select from app_private.project_batch_positions r
      where r.organization_id=p_org and r.request_id=request) then raise sqlstate 'PT409'; end if;
    if not app_private.project_allowed(p_org,array['write','integration']) then raise sqlstate 'PT403'; end if;
    if offer.version is distinct from (intent.outcome->>'offerVersion')::int
      or not exists(select from app_private.project_pilots p where p.organization_id=p_org and p.revision=intent.policy_version)
      then raise sqlstate 'PT409'; end if;
    select array_agg(b.id) into options from app_private.work_pipelines b where b.organization_id=p_org
      and lower(btrim(b.title))='copywriting' and app_private.work_role(p_org,p_actor,b.id) in ('leader','owner');
    if coalesce(cardinality(options),0)<>1 then return jsonb_build_object('reason','board'); end if;
    select * into strict board from app_private.work_pipelines b where b.organization_id=p_org and b.id=options[1] for share;
    select (s->>'id')::uuid into stage from jsonb_array_elements(board.stages) s
      where not coalesce((s->>'completed')::boolean,false) limit 1;
    if stage is null then return jsonb_build_object('reason','stage'); end if;
    plan:=intent.outcome->'plan';
    if (plan->>'batches')::int not between 1 and 100 then return jsonb_build_object('reason','limit'); end if;
    selection:=app_private.project_distribution(p_org,p_actor,jsonb_build_object('action','plan','requestId',gen_random_uuid(),
      'pipelineId',board.id,'offerId',offer.id,'taskType','creative_batch','deadline',plan->'deadline','nominee',null,'itemId',null));
    if selection->>'selectedId' is null then return jsonb_build_object('reason','assignee'); end if;
    entry:=jsonb_build_object('action','create','kind','task','taskType','creative_batch','pipelineId',board.id,'stageId',stage,
      'title',left(offer.title,170),'offerId',offer.id,'priority',null,'deadline',plan->'deadline','assigneeId',selection->'selectedId',
      'description','Entregar cada combinação de hook e body com o texto revisado e o link da versão para conferência.',
      'brief',jsonb_build_object('batch',1,'firstAd',1,'hooks',plan->'hooks','bodies',plan->'bodies'));
    select jsonb_agg(entry) into commands from generate_series(1,(plan->>'batches')::int);
    insert into app_private.project_orders(organization_id,request_id,actor_id,channel,lease_id,pipeline_id,offer_id,
      policy_version,board_version,offer_version) values(p_org,request,p_actor,origin,lease,board.id,offer.id,
      intent.policy_version,board.version,offer.version) returning * into saved;
    perform app_private.project_batches(p_org,p_actor,jsonb_build_object('action','reserve','requestId',request,
      'automatic',true,'commands',commands));
  elsif action='prepare' then
    if saved.channel<>origin or saved.actor_id<>p_actor then raise sqlstate 'PT409'; end if;
    if lease is not null and lease<>saved.lease_id then
      update app_private.project_orders set lease_id=lease where organization_id=p_org and request_id=request;
    end if;
    select jsonb_agg(r.draft order by r.ordinal) into commands from app_private.project_batch_positions r
      where r.organization_id=p_org and r.request_id=request;
  end if;
  if saved.actor_id<>p_actor or coalesce(app_private.work_role(p_org,p_actor,saved.pipeline_id),'') not in ('owner','leader')
    then raise sqlstate 'PT403'; end if;
  if saved.channel='slack' then
    select case when j.delivered_ts is not null then 'sent' when j.status='incerto' then 'uncertain'
      when j.status='concluido' or (j.status='falhou' and not j.retryable) then 'failed' else 'pending' end into communication
      from app_private.slack_delivery_jobs j where j.organization_id=p_org and j.id=request;
  else communication:='not_requested'; end if;
  return jsonb_build_object('requestId',request,'offerId',offer.id,'pipelineId',saved.pipeline_id,
    'channel',saved.channel,'communication',coalesce(communication,'uncertain'),'recordedAt',saved.recorded_at,
    'policyVersion',saved.policy_version,'boardVersion',saved.board_version,'offerVersion',saved.offer_version,
    'commands',commands,'batches',app_private.project_batches(p_org,p_actor,jsonb_build_object('action','read','requestId',request)));
end $$;

create function app_private.check_order_version() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  saved app_private.project_orders;
begin
  select * into saved from app_private.project_orders o where o.organization_id=new.organization_id and o.request_id=new.request_id;
  if not found or saved.actor_id<>new.actor_id or saved.pipeline_id<>new.pipeline_id or saved.offer_id<>new.offer_id
    or saved.board_version<>new.board_version or saved.offer_version<>new.offer_version
    or not exists(select from app_private.project_pilots p where p.organization_id=new.organization_id
      and p.revision=saved.policy_version)
    or not app_private.project_allowed(new.organization_id,array['panel','read','write','integration'])
    then raise sqlstate 'PT409'; end if;
  if saved.channel='slack' and (app_private.order_sender(new.organization_id,new.request_id,saved.lease_id) is distinct from new.actor_id
    or not app_private.project_allowed(new.organization_id,array['contact'])) then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger check_order_version before update of writing on app_private.project_batch_positions
  for each row when(new.automatic and new.writing) execute function app_private.check_order_version();

create function app_private.check_order_send() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  saved app_private.project_orders;
begin
  select * into saved from app_private.project_orders o where o.organization_id=new.organization_id
    and o.request_id=new.id and o.channel='slack';
  if found and (app_private.order_sender(new.organization_id,new.id,new.lease_id) is distinct from saved.actor_id
      or not app_private.project_allowed(new.organization_id,array['panel','read','contact','integration'])
      or coalesce(app_private.work_role(new.organization_id,saved.actor_id,saved.pipeline_id),'') not in ('owner','leader')
      or not exists(select from app_private.work_items i where i.organization_id=new.organization_id and i.id=saved.offer_id
        and not i.archived and app_private.work_role(new.organization_id,saved.actor_id,i.pipeline_id) in ('owner','leader')))
    then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger check_order_send before update of send_started_at on app_private.slack_delivery_jobs
  for each row when(new.send_started_at is not null) execute function app_private.check_order_send();
revoke all on function app_private.order_sender(uuid,uuid,uuid),app_private.project_order(uuid,uuid,jsonb),
  app_private.check_order_version(),app_private.check_order_send() from public,anon,authenticated;
grant execute on function app_private.order_sender(uuid,uuid,uuid),app_private.project_order(uuid,uuid,jsonb),
  app_private.check_order_version(),app_private.check_order_send() to service_role;
notify pgrst,'reload schema';
