-- A decisão identifica uma ação concreta e a versão da tarefa que a pessoa examinou.
create table app_private.project_decisions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  request_id uuid not null, requester uuid not null, holder uuid not null,
  item_id uuid not null, item_version integer not null, board_version integer not null,
  revision integer not null default 1, action text not null check(action='priority'),
  original text, proposed text not null check(proposed in ('Baixa','Normal','Alta','Urgente')),
  reason text not null check(length(btrim(reason)) between 3 and 800),
  evidence jsonb not null, impact text not null,
  created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null,
  answer text check(answer in ('approve','decline','adjust')), justification text, decided_at timestamptz,
  decided_by uuid, channel text check(channel in ('panel','slack')), answer_id uuid, comment_id uuid,
  unique(organization_id,requester,request_id), unique(organization_id,decided_by,answer_id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade,
  check(holder<>requester and expires_at>created_at and original is distinct from proposed),
  check(num_nonnulls(answer,justification,decided_at,decided_by,channel,answer_id,comment_id) in (0,7))
);
create index project_decisions_person on app_private.project_decisions(organization_id,holder,created_at desc);
create index project_decisions_item on app_private.project_decisions(organization_id,item_id) where answer is null;
alter table app_private.project_decisions enable row level security;
revoke all on app_private.project_decisions from public,anon,authenticated,service_role;
grant select,insert,update(answer,justification,decided_at,decided_by,channel,answer_id,comment_id) on app_private.project_decisions to service_role;

alter table app_private.project_notices drop constraint project_notices_kind_check,
  add constraint project_notices_kind_check check(kind in ('assigned','reassigned','deadline','reminder','mention','reply',
    'blocked','released','review','adjust','approved','handoff','risk','recovered','decision','outcome'));

create function app_private.project_decision_actor(d app_private.project_decisions)
returns uuid language sql stable security invoker set search_path='' as $$
  select d.holder
$$;

create view app_private.project_decision_state with (security_invoker=true) as
  select d.*,i.pipeline_id,i.title,app_private.project_decision_actor(d) as recipient,
    case when d.answer is not null then 'answered'
      when d.expires_at<=clock_timestamp() then 'expired'
      when d.item_version<>i.version or d.board_version<>p.version or i.archived or i.assignee_id is distinct from d.requester
        or app_private.work_role(d.organization_id,d.requester,p.id) is null
        or coalesce(app_private.work_role(d.organization_id,d.holder,p.id),'') not in ('owner','leader') then 'changed'
      else 'open' end as state
  from app_private.project_decisions d
    join app_private.work_items i on i.organization_id=d.organization_id and i.id=d.item_id
    join app_private.work_pipelines p on p.organization_id=d.organization_id and p.id=i.pipeline_id;
revoke all on app_private.project_decision_state from public,anon,authenticated;
grant select on app_private.project_decision_state to service_role;

create function app_private.project_decisions(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_input->>'action';
  origin text:=p_input->>'channel';
  request uuid:=(p_input->>'requestId')::uuid;
  ref uuid:=(p_input->>'id')::uuid;
  target uuid;
  d app_private.project_decision_state;
  board app_private.work_pipelines;
  task app_private.work_items;
  proposed_value text:=p_input->>'priority';
  decision text:=p_input->>'answer';
  explanation text:=btrim(p_input->>'reason');
  responsible uuid;
  stage jsonb;
  note uuid;
  message text;
  author uuid;
  can_write boolean;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  can_write:=app_private.project_allowed(p_org,array['panel','read','write']);
  if op='list' then
    return (with visible as materialized (
      select v.* from app_private.project_decision_state v
      where v.organization_id=p_org and p_actor in (v.recipient,v.requester,v.decided_by)
        and app_private.work_role(p_org,p_actor,v.pipeline_id) is not null
    ), selected as (
      select * from visible where state='open' and recipient=p_actor
      union all
      (select * from visible where state<>'open' or requester=p_actor order by coalesce(decided_at,created_at) desc limit 40)
    )
    select jsonb_build_object('canWrite',can_write,'entries',coalesce(jsonb_agg(jsonb_build_object(
      'id',v.id,'revision',v.revision,'action',v.action,'state',v.state,'mine',v.recipient=p_actor,
      'requester',coalesce(nullif(r.name,''),'Participante'),'holder',coalesce(nullif(h.name,''),'Liderança'),
      'createdAt',v.created_at,'expiresAt',v.expires_at,'reason',v.reason,'impact',v.impact,
      'original',v.original,'proposed',v.proposed,'evidence',v.evidence,'itemId',v.item_id,'title',v.title,
      'version',v.item_version,'pipelineId',v.pipeline_id,'outcome',case when v.answer is not null then
        jsonb_build_object('answer',v.answer,'reason',v.justification,'author',coalesce(nullif(a.name,''),'Liderança'),
        'channel',v.channel,'at',v.decided_at,'commentId',v.comment_id) end
      ) order by (v.state='open' and v.recipient=p_actor) desc,
      case when v.state='open' then v.expires_at end,coalesce(v.decided_at,v.created_at) desc),'[]'::jsonb))
      from selected v left join next_auth.users r on r.id=v.requester left join next_auth.users h on h.id=v.recipient
      left join next_auth.users a on a.id=v.decided_by);
  end if;
  if not can_write then raise sqlstate 'PT403'; end if;
  if request is null or op is null or op not in ('propose','respond') or origin is null or origin not in ('panel','slack')
    or coalesce(length(explanation),0) not between 3 and 800 then raise sqlstate 'PT400'; end if;
  if origin='slack' then
    select l.user_id into author from app_private.slack_delivery_jobs j
      join app_private.slack_installations s on s.organization_id=j.organization_id and s.team_id=j.team_id and s.revoked_at is null
      join app_private.slack_identity_links l on l.organization_id=j.organization_id and l.slack_team_id=j.team_id
        and l.slack_user_id=j.question->>'userId'
      where j.organization_id=p_org and j.id=request and j.lease_id=(p_input->>'leaseId')::uuid
        and j.lease_until>clock_timestamp() and j.status='processando' and j.question->>'teamId'=j.team_id
        and j.question->>'kind'='direct' and j.question->>'channel' ~ '^D[A-Za-z0-9]+$'
        and j.question->>'threadTs' is not null;
    if op<>'respond' or author is distinct from p_actor or not app_private.project_allowed(p_org,array['integration','contact'])
      then raise sqlstate 'PT403'; end if;
  end if;
  if op='propose' then
    target:=(p_input->>'itemId')::uuid;
  else
    select item_id into target from app_private.project_decision_state where organization_id=p_org and id=ref
      and (recipient=p_actor or decided_by=p_actor);
    if not found then raise sqlstate 'PT403'; end if;
  end if;
  select p.* into board from app_private.work_pipelines p join app_private.work_items i on i.organization_id=p.organization_id and i.pipeline_id=p.id
    where p.organization_id=p_org and i.id=target for share of p;
  if not found or app_private.work_role(p_org,p_actor,board.id) is null then raise sqlstate 'PT403'; end if;
  select * into task from app_private.work_items where organization_id=p_org and id=target
    and kind='task' and pipeline_id=board.id and not archived for update;
  if not found then raise sqlstate 'PT409'; end if;
  select value into stage from jsonb_array_elements(board.stages) where value->>'id'=task.stage_id::text;
  if op='propose' then
    if task.assignee_id is distinct from p_actor then raise sqlstate 'PT403'; end if;
    select * into d from app_private.project_decision_state where organization_id=p_org and requester=p_actor and request_id=request;
    if found then
      if d.item_id<>target or d.proposed is distinct from proposed_value or d.reason<>explanation
        or d.item_version is distinct from (p_input->>'version')::int
        or d.board_version is distinct from (p_input->>'boardVersion')::int then raise sqlstate 'PT409'; end if;
      return jsonb_build_object('id',d.id,'state',d.state);
    end if;
    if proposed_value is null or proposed_value not in ('Baixa','Normal','Alta','Urgente') then raise sqlstate 'PT400'; end if;
    if task.priority is not distinct from proposed_value or coalesce((stage->>'completed')::boolean,false)
      or task.version is distinct from (p_input->>'version')::int or board.version is distinct from (p_input->>'boardVersion')::int
      or exists(select from app_private.project_decision_state where organization_id=p_org and item_id=target
        and state='open' and action='priority') then raise sqlstate 'PT409'; end if;
    select person into responsible from app_private.project_heads(task) person order by person limit 1;
    if responsible is null then raise sqlstate 'PT409'; end if;
    insert into app_private.project_decisions(organization_id,request_id,requester,holder,item_id,item_version,board_version,
        action,original,proposed,reason,evidence,impact,expires_at)
      values(p_org,request,p_actor,responsible,task.id,task.version,board.version,'priority',task.priority,proposed_value,
        explanation,jsonb_build_object('stage',stage->>'title','deadline',task.deadline),
        'Apenas a prioridade desta tarefa muda. O prazo e as demais entregas são mantidos.',clock_timestamp()+interval '24 hours')
      returning id into ref;
    select * into strict d from app_private.project_decision_state where id=ref;
    if d.recipient=p_actor then raise sqlstate 'PT409'; end if;
    perform app_private.project_emit(task,p_actor,d.recipient,'decision','decisao/'||ref);
    return jsonb_build_object('id',ref,'state','open');
  end if;
  if decision is null or decision not in ('approve','decline','adjust') then raise sqlstate 'PT400'; end if;
  perform from app_private.project_decisions where organization_id=p_org and id=ref for update;
  select * into strict d from app_private.project_decision_state where organization_id=p_org and id=ref;
  if d.state='answered' and d.answer_id=request and d.decided_by=p_actor and d.answer=decision
    and d.justification=explanation and d.channel=origin and d.revision=(p_input->>'revision')::int
    and d.item_version=(p_input->>'version')::int then return jsonb_build_object('id',ref,'state','answered'); end if;
  if d.recipient<>p_actor or p_actor=d.requester then raise sqlstate 'PT403'; end if;
  if d.state<>'open' or d.revision is distinct from (p_input->>'revision')::int
    or d.item_version is distinct from (p_input->>'version')::int or d.action<>'priority'
    or d.original is distinct from task.priority then raise sqlstate 'PT409'; end if;

  if decision='approve' then
    update app_private.work_items set priority=d.proposed,version=version+1
      where organization_id=p_org and id=target returning * into task;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      values(p_org,task.id,task.version,p_actor,task.stage_id,task.stage_id,stage->>'title',false,to_jsonb(task)-'organization_id');
  end if;
  message:='Prioridade '||coalesce(d.original,'não definida')||' → '||d.proposed||' · '||
    case decision when 'approve' then 'Aprovada' when 'decline' then 'Recusada, prioridade mantida'
      else 'Ajuste solicitado, prioridade mantida' end||' · '||explanation;
  if exists(select from app_private.work_items i where i.organization_id=p_org and i.id=task.offer_id and not i.archived
    and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null)
    and app_private.work_role(p_org,p_actor,board.id) in ('leader','owner') then
    message:='[Decisão] '||message;
  end if;
  insert into app_private.work_comments(organization_id,item_id,author_id,body) values(p_org,target,p_actor,message) returning id into note;
  insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
    values(p_org,target,note,1,p_actor,'create');
  update app_private.project_decisions set answer=decision,justification=explanation,decided_at=clock_timestamp(),
    decided_by=p_actor,channel=origin,answer_id=request,comment_id=note where id=ref and answer is null;
  if not found then raise sqlstate 'PT409'; end if;
  update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=p_org
    and event_key='decisao/'||ref and cancelled_at is null;
  perform app_private.project_emit(task,p_actor,d.requester,'outcome','desfecho/'||ref,null,note);
  return jsonb_build_object('id',ref,'state','answered');
end $$;
revoke all on function app_private.project_decision_actor(app_private.project_decisions),app_private.project_decisions(uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function app_private.project_decision_actor(app_private.project_decisions),app_private.project_decisions(uuid,uuid,jsonb)
  to service_role;
