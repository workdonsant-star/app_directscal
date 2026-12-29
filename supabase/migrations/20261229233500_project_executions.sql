-- Uma operação aceita e seu recibo pertencem à mesma transação.
create table app_private.project_executions (
  organization_id uuid not null,
  request_id uuid not null,
  actor_id uuid not null,
  item_id uuid not null,
  fingerprint bytea not null,
  receipt jsonb not null,
  primary key(organization_id,request_id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  check(receipt->>'requestId'=request_id::text and receipt->>'companyId'=organization_id::text
    and receipt->>'actorId'=actor_id::text and receipt->'evidence'->>'itemId'=item_id::text)
);
create index project_executions_item on app_private.project_executions(organization_id,item_id);
alter table app_private.project_executions enable row level security;
revoke all on app_private.project_executions from public,anon,authenticated,service_role;
grant select,insert on app_private.project_executions to service_role;

create function app_private.project_execution(p_org uuid,p_actor uuid,p_request uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  existing app_private.project_executions;
  item app_private.work_items;
  board app_private.work_pipelines;
  previous app_private.project_contacts;
  fingerprint bytea:=sha256(convert_to((p_input-'defaultRoutine'-'blockerQuestion')::text,'UTF8'));
  item_id uuid;
  actor_role text;
  authority text;
  policy_version integer;
  receipt jsonb;
  workspace jsonb;
  effect jsonb;
begin
  if action is null or action not in ('receipt','inspect','simulate','schedule','repeat','stop','cancel')
    or p_request is null then raise sqlstate 'PT400'; end if;
  perform from public.organization_members m where m.organization_id=p_org and m.user_id=p_actor
    and m.role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  if action in ('schedule','repeat','stop','cancel') then
    if not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente')
      or not app_private.project_allowed(p_org,case when action in ('schedule','repeat')
        then array['write','contact','integration'] else array['write'] end) then raise sqlstate 'PT403'; end if;
    authority:='manage_contacts';
  else
    authority:='read_item';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||'/'||p_request::text,852));
  select * into existing from app_private.project_executions e
    where e.organization_id=p_org and e.request_id=p_request;
  if found then
    if existing.actor_id<>p_actor then raise sqlstate 'PT403'; end if;
    item_id:=existing.item_id;
  elsif action='receipt' then raise sqlstate 'PT403';
  elsif action in ('stop','cancel') then
    select * into previous from app_private.project_contacts c where c.organization_id=p_org
      and (case when action='stop' then c.schedule_id else c.id end)=(p_input->>'id')::uuid
      order by c.scheduled_at desc limit 1;
    if not found then raise sqlstate 'PT409'; end if;
    item_id:=previous.item_id;
  else
    item_id:=(p_input->>'itemId')::uuid;
  end if;
  select i.* into item from app_private.work_items i
    where i.organization_id=p_org and i.id=item_id
      and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null;
  if not found then
    if authority='manage_contacts' then raise sqlstate 'PT409'; end if;
    raise sqlstate 'PT403';
  end if;
  select * into board from app_private.work_pipelines p where p.organization_id=p_org and p.id=item.pipeline_id for share;
  actor_role:=app_private.work_role(p_org,p_actor,board.id);
  if actor_role is null then raise sqlstate 'PT403'; end if;
  if existing.request_id is not null then
    if existing.receipt->>'authority'='manage_contacts' and actor_role<>'owner' then raise sqlstate 'PT403'; end if;
    if existing.receipt->>'channel'='slack' and not exists(
      select from app_private.slack_delivery_jobs j join app_private.slack_identity_links l
        on l.organization_id=j.organization_id and l.slack_team_id=j.team_id and l.slack_user_id=j.question->>'userId'
      join app_private.slack_installations a on a.organization_id=j.organization_id and a.team_id=j.team_id and a.revoked_at is null
      where j.organization_id=p_org and j.id=p_request and l.user_id=p_actor
    ) then raise sqlstate 'PT403'; end if;
    if action<>'receipt' and existing.fingerprint<>fingerprint then raise sqlstate 'PT409'; end if;
    if authority='manage_contacts' then workspace:=app_private.project_settings(p_org,p_actor,'{"action":"list"}'); end if;
    return jsonb_build_object('receipt',existing.receipt,'workspace',workspace);
  end if;
  select revision into policy_version from app_private.project_pilots where organization_id=p_org;
  if authority='read_item' then
    select * into item from app_private.work_items i where i.organization_id=p_org and i.id=item_id
      and i.pipeline_id=board.id and not i.archived for share;
    if not found or board.id is distinct from (p_input->>'pipelineId')::uuid
      or item.version is distinct from (p_input->>'version')::int
      or board.version is distinct from (p_input->>'boardVersion')::int then raise sqlstate 'PT409'; end if;
    effect:=jsonb_build_object('code',case when action='simulate' then 'simulated' else 'observed' end,
      'stageId',item.stage_id,'version',item.version);
  else
    workspace:=app_private.project_settings(p_org,p_actor,p_input);
    if action in ('schedule','repeat') then
      select * into strict previous from app_private.project_contacts c where c.organization_id=p_org
        and c.item_id=item.id and c.item_version=(p_input->>'version')::int
        and ((action='schedule' and c.schedule_id is null) or (action='repeat' and exists(
          select from app_private.project_contact_schedules s where s.organization_id=p_org and s.id=c.schedule_id and s.active)))
        order by c.scheduled_at asc limit 1;
    end if;
    effect:=jsonb_build_object('code',case when action='stop' then 'stopped' when action='cancel' then 'canceled' else 'scheduled' end,
      'contactId',previous.id,'scheduleId',previous.schedule_id);
  end if;
  receipt:=jsonb_build_object('requestId',p_request,'companyId',p_org,'actorId',p_actor,'agent','projetos',
    'channel','panel','origin','authenticated_session','authority',authority,'role',actor_role,
    'policyVersion',policy_version,'intent',action,'recordedAt',clock_timestamp(),'result',effect,
    'evidence',jsonb_build_object('itemId',item.id,'pipelineId',board.id,
      'version',coalesce(previous.item_version,item.version),'boardVersion',coalesce(previous.board_version,board.version)));
  insert into app_private.project_executions values(p_org,p_request,p_actor,item.id,fingerprint,receipt);
  return jsonb_build_object('receipt',receipt,'workspace',workspace);
end $$;

-- A origem vem da entrega assinada e vinculada à thread. Não use nomes ou texto para identificar a pessoa.
create function app_private.record_project_response()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
  c app_private.project_contacts;
  j app_private.slack_delivery_jobs;
  item app_private.work_items;
  role_name text;
  policy_version integer;
  receipt jsonb;
begin
  select * into strict c from app_private.project_contacts where id=new.contact_id;
  select * into strict j from app_private.slack_delivery_jobs where id=new.job_id and organization_id=c.organization_id;
  select * into strict item from app_private.work_items where organization_id=c.organization_id and id=c.item_id;
  role_name:=app_private.work_role(c.organization_id,item.assignee_id,item.pipeline_id);
  if role_name is null or not exists(select from app_private.slack_identity_links l
      where l.organization_id=c.organization_id and l.user_id=item.assignee_id
        and l.slack_team_id=j.team_id and l.slack_user_id=j.question->>'userId')
    or not app_private.project_allowed(c.organization_id,array['read','write','integration','contact'])
    then raise sqlstate 'PT403'; end if;
  select revision into policy_version from app_private.project_pilots where organization_id=c.organization_id;
  receipt:=jsonb_build_object('requestId',j.id,'companyId',c.organization_id,'actorId',item.assignee_id,'agent','projetos',
    'channel','slack','origin','verified_thread','authority','respond_to_contact','role',role_name,
    'policyVersion',policy_version,'recordedAt',clock_timestamp(),
    'intent',case when c.comment_id is not null then 'confirm' when c.state='cancelado' then 'decline'
      when c.state='confirmar' then 'report' else 'clarify' end,
    'evidence',jsonb_build_object('itemId',c.item_id,'version',c.item_version,'boardVersion',c.board_version,'pipelineId',item.pipeline_id),
    'result',jsonb_build_object('code',case when c.comment_id is not null then 'recorded' when c.state='cancelado' then 'canceled'
      when c.state='confirmar' then 'pending' else 'clarification' end,
      'contactId',c.id,'version',item.version,'stageId',item.stage_id,'commentId',c.comment_id));
  insert into app_private.project_executions values(c.organization_id,j.id,item.assignee_id,item.id,
    sha256(convert_to(j.event_id,'UTF8')),receipt);
  return new;
end $$;
create trigger record_project_response after insert on app_private.project_responses
  for each row execute function app_private.record_project_response();

create function app_private.recheck_project_response()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from app_private.project_executions e where e.organization_id=new.organization_id and e.request_id=new.id
      and e.receipt->>'channel'='slack' and not exists(
        select from app_private.work_items i join app_private.slack_identity_links l
          on l.organization_id=i.organization_id and l.user_id=i.assignee_id
        where i.organization_id=e.organization_id and i.id=e.item_id and i.assignee_id=e.actor_id
          and not i.archived and app_private.work_role(i.organization_id,e.actor_id,i.pipeline_id) is not null
          and l.slack_team_id=new.team_id and l.slack_user_id=new.question->>'userId'
      )) then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger recheck_project_response before update of send_started_at on app_private.slack_delivery_jobs
  for each row when (old.send_started_at is null and new.send_started_at is not null and new.question->>'kind'='direct')
  execute function app_private.recheck_project_response();

revoke all on function app_private.project_execution(uuid,uuid,uuid,jsonb),
  app_private.record_project_response(),app_private.recheck_project_response() from public,anon,authenticated;
grant execute on function app_private.project_execution(uuid,uuid,uuid,jsonb),
  app_private.record_project_response(),app_private.recheck_project_response() to service_role;
notify pgrst,'reload schema';
