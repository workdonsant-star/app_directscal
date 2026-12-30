-- Somente o grupo expressamente indicado pelo dono pode receber opções da esteira.
alter table app_private.project_slack_channels add column allow_leadership boolean not null default false;
create unique index project_leadership_room on app_private.project_slack_channels(organization_id,team_id,pipeline_id)
  where allow_leadership;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_slack_channel(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$grantor,allow_orders,allow_progress)$old$,$new$grantor,allow_orders,allow_progress,allow_leadership)$new$),
    ($old$p_input->'progress' is not distinct from 'true'::jsonb)$old$,$new$p_input->'progress' is not distinct from 'true'::jsonb,
      p_input->'leadership' is not distinct from 'true'::jsonb)$new$),
    ($old$allow_progress=excluded.allow_progress,authorized_at$old$,$new$allow_progress=excluded.allow_progress,allow_leadership=excluded.allow_leadership,authorized_at$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_slack_channel'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

alter table app_private.project_decisions drop constraint project_decisions_action_check,
  add constraint project_decisions_action_check check(
    (action='priority' and proposed in ('Baixa','Normal','Alta','Urgente')) or
    (action='copy' and proposed='Aprovar versão' and original is null) or
    (action='deadline' and original is not null and pg_input_is_valid(proposed,'date')) or
    (action='substitute' and original is null and length(btrim(proposed))>0) or
    (action='mediation' and original is null and proposed in ('A','B')));

create table app_private.project_mediations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  team_id text not null, channel_id text not null, slot timestamp not null, resource text not null,
  first_order jsonb not null, second_order jsonb, preferred text check(preferred in ('A','B')),
  first_vote text check(first_vote in ('A','B')), second_vote text check(second_vote in ('A','B')),
  created_at timestamptz not null default clock_timestamp(),
  root_job uuid unique references app_private.slack_delivery_jobs on delete cascade,
  decision_id uuid unique references app_private.project_decisions on delete cascade,
  outcome_job uuid unique references app_private.slack_delivery_jobs on delete cascade,
  winner text check(winner in ('A','B','keep')), decided_by uuid, closed_at timestamptz,
  check(first_order->>'leader'<>second_order->>'leader' and first_order->>'item'<>second_order->>'item'),
  check((second_order is null)=(root_job is null)), check((winner is null)=(outcome_job is null))
);
create unique index project_mediation_slot on app_private.project_mediations(organization_id,team_id,resource,slot)
  where closed_at is null;
create table app_private.project_mediation_inputs (
  organization_id uuid not null references public.organizations on delete cascade,
  team_id text not null, channel_id text not null, message_ts text not null, job_id uuid unique not null
    references app_private.slack_delivery_jobs on delete cascade,
  primary key(organization_id,team_id,channel_id,message_ts)
);
alter table app_private.project_mediations enable row level security;
alter table app_private.project_mediation_inputs enable row level security;
revoke all on app_private.project_mediations,app_private.project_mediation_inputs from public,anon,authenticated,service_role;
grant select,insert on app_private.project_mediations,app_private.project_mediation_inputs to service_role;
grant update(second_order,preferred,first_vote,second_vote,root_job,decision_id,outcome_job,winner,decided_by,closed_at)
  on app_private.project_mediations to service_role;

-- Não copiar o comando, o título da tarefa ou a justificativa para o grupo de liderança.
create function app_private.mediation_valid(m app_private.project_mediations,check_versions boolean default true)
returns boolean language sql stable security invoker set search_path='' as $$
  select app_private.project_allowed(m.organization_id,array['panel','read','write','integration','contact'])
    and (not check_versions or m.slot>statement_timestamp() at time zone 'America/Sao_Paulo')
    and not exists(
      select from unnest(array[m.first_order,m.second_order]) x where x is not null and not exists(
        select from app_private.work_items t join app_private.work_pipelines p on p.organization_id=t.organization_id and p.id=t.pipeline_id
        join app_private.project_slack_channels c on c.organization_id=p.organization_id and c.pipeline_id=p.id
          and c.team_id=m.team_id and c.channel_id=m.channel_id and c.allow_leadership
        join public.organization_members g on g.organization_id=c.organization_id and g.id=c.grantor and g.role='cliente'
        join app_private.slack_installations s on s.organization_id=c.organization_id and s.team_id=c.team_id and s.revoked_at is null
        join app_private.slack_identity_links l on l.organization_id=c.organization_id and l.slack_team_id=c.team_id
          and l.user_id=(x->>'leader')::uuid and l.slack_user_id=x->>'user' and l.challenge_id=(x->>'binding')::uuid
        where t.organization_id=m.organization_id and t.id=(x->>'item')::uuid and t.pipeline_id=(x->>'pipeline')::uuid
          and not t.archived and c.authorized_at=(x->>'granted')::timestamptz and s.installed_at=(x->>'installed')::timestamptz
          and app_private.work_role(t.organization_id,l.user_id,t.pipeline_id)='leader'
          and app_private.work_role(t.organization_id,g.user_id,t.pipeline_id)='owner'
          and (not check_versions or (t.version=(x->>'version')::int and p.version=(x->>'board')::int))))
$$;

create function app_private.mediation_delivery(m app_private.project_mediations,final text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare origin text; delivery uuid;
begin
  if final is not null then
    select delivered_ts into strict origin from app_private.slack_delivery_jobs where id=m.root_job and organization_id=m.organization_id
      and status='concluido' and delivered_ts is not null;
  end if;
  insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question)
    values('mediacao/'||m.id||case when final is null then '/abertura' else '/desfecho' end,m.organization_id,m.team_id,
      jsonb_strip_nulls(jsonb_build_object('kind','mediacao','teamId',m.team_id,'channel',m.channel_id,'ts','0.0',
        'userId',m.first_order->>'user','secondUser',m.second_order->>'user','threadTs',origin,'cycleId',m.id)))
    returning id into delivery;
  return delivery;
end $$;

create function app_private.guard_mediation_delivery() returns trigger
language plpgsql security invoker set search_path='' as $$
declare m app_private.project_mediations;
begin
  select * into m from app_private.project_mediations where organization_id=old.organization_id
    and team_id=old.team_id and channel_id=old.question->>'channel' and old.id in (root_job,outcome_job);
  if not found or not app_private.mediation_valid(m,m.root_job=old.id) or (old.id=m.root_job and m.closed_at is not null)
    or (old.id=m.outcome_job and not exists(select from app_private.slack_delivery_jobs r where r.id=m.root_job
      and r.delivered_ts=old.question->>'threadTs' and r.status='concluido')) then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger guard_mediation_delivery before update of send_started_at on app_private.slack_delivery_jobs
  for each row when(old.question->>'kind'='mediacao' and old.send_started_at is null and new.send_started_at is not null)
  execute function app_private.guard_mediation_delivery();


create or replace view app_private.project_decision_state with (security_invoker=true) as
  select d.id,d.organization_id,d.request_id,d.requester,d.holder,d.item_id,d.item_version,d.board_version,
    case when d.answer is not null or g.id is null then d.revision
      when g.state='active' then g.seq*2 else g.seq*2+1 end as revision,
    d.action,d.original,d.proposed,d.reason,d.evidence,d.impact,d.created_at,d.expires_at,d.answer,d.justification,
    d.decided_at,d.decided_by,d.channel,d.answer_id,d.comment_id,i.pipeline_id,i.title,
    coalesce(d.decided_by,case when g.state='active' then g.director end,d.holder) as recipient,
    case when d.answer is not null then 'answered'
      when d.expires_at<=clock_timestamp() then 'expired'
      when d.item_version<>i.version or d.board_version<>p.version or i.archived or (d.action<>'mediation' and i.assignee_id is distinct from d.requester)
        or app_private.work_role(d.organization_id,d.requester,p.id) is null
        or coalesce(app_private.work_role(d.organization_id,d.holder,p.id),'') not in ('owner','leader') then 'changed'
      when d.action='mediation' and not exists(select from app_private.project_mediations m where m.decision_id=d.id
        and m.organization_id=d.organization_id and m.closed_at is null and app_private.mediation_valid(m)) then 'changed'
      when d.action='substitute' and not app_private.project_substitute_current(d,i) then 'changed'
      when d.action='deadline' and not app_private.project_deadline_current(d,i) then 'changed'
      else 'open' end as state,
    case when d.answer is not null or g.state='active' then g.id end as delegation_id
  from app_private.project_decisions d
    join app_private.work_items i on i.organization_id=d.organization_id and i.id=d.item_id
    join app_private.work_pipelines p on p.organization_id=d.organization_id and p.id=i.pipeline_id
    left join lateral (
      select z.* from app_private.project_delegation_state z where z.organization_id=d.organization_id and z.holder=d.holder
        and (z.id=d.delegation_id or (d.answer is null and z.starts_at<=clock_timestamp()
          and (z.revoked_at is null or z.revoked_at>=z.starts_at)))
      order by z.seq desc limit 1
    ) g on d.action<>'substitute' and g.director<>d.requester
      and (d.action<>'mediation' or not exists(select from app_private.project_mediations m where m.decision_id=d.id
        and m.second_order->>'leader'=g.director::text)) and (d.action<>'copy' or app_private.work_role(d.organization_id,g.director,i.pipeline_id) is not null);

create function app_private.finish_mediation(m app_private.project_mediations,actor uuid,choice text)
returns void language plpgsql security invoker set search_path='' as $$
declare t app_private.work_items; target text; stage text; entry jsonb; letter text; chosen boolean;
begin
  if m.closed_at is not null or not app_private.mediation_valid(m) or choice is null or choice not in ('A','B','keep')
    then raise sqlstate 'PT409'; end if;
  if choice<>'keep' then
    for entry,letter in values(m.first_order,'A'),(m.second_order,'B') loop
      select * into strict t from app_private.work_items where organization_id=m.organization_id and id=(entry->>'item')::uuid for update;
      if t.version<>(entry->>'version')::int then raise sqlstate 'PT409'; end if;
      chosen:=choice=letter;
      target:=case when chosen then 'Urgente' when t.priority='Urgente' then 'Alta' else t.priority end;
      if t.priority is not distinct from target then continue; end if;
      select s->>'title' into strict stage from app_private.work_pipelines p join lateral jsonb_array_elements(p.stages) s
        on s->>'id'=t.stage_id::text where p.organization_id=t.organization_id and p.id=t.pipeline_id
        and p.version=(entry->>'board')::int and not coalesce((s->>'completed')::boolean,false);
      update app_private.work_items set priority=target,version=version+1 where organization_id=m.organization_id and id=t.id
        returning * into t;
      insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
        values(m.organization_id,t.id,t.version,actor,t.stage_id,t.stage_id,stage,false,to_jsonb(t)-'organization_id');
    end loop;
  end if;
  update app_private.project_mediations set winner=choice,decided_by=actor,closed_at=clock_timestamp(),
    outcome_job=app_private.mediation_delivery(m,choice) where id=m.id and closed_at is null;
  if not found then raise sqlstate 'PT409'; end if;
end $$;

create function app_private.escalate_mediation(m app_private.project_mediations)
returns void language plpgsql security invoker set search_path='' as $$
declare boss uuid; ref uuid; t app_private.work_items; stage text;
begin
  if m.decision_id is not null or m.closed_at is not null or not app_private.mediation_valid(m)
    or not exists(select from app_private.slack_delivery_jobs where id=m.root_job and status='concluido' and delivered_ts is not null)
    then return; end if;
  select * into strict t from app_private.work_items where id=(m.first_order->>'item')::uuid and organization_id=m.organization_id;
  select cowner.user_id into strict boss from app_private.project_slack_channels c join public.organization_members cowner
    on cowner.id=c.grantor and cowner.organization_id=c.organization_id and cowner.role='cliente'
    where c.organization_id=m.organization_id and c.team_id=m.team_id and c.channel_id=m.channel_id
      and c.pipeline_id=t.pipeline_id and c.allow_leadership;
  select s->>'title' into strict stage from app_private.work_pipelines p join lateral jsonb_array_elements(p.stages) s
    on s->>'id'=t.stage_id::text where p.id=t.pipeline_id and p.organization_id=t.organization_id;
  insert into app_private.project_decisions(organization_id,request_id,requester,holder,item_id,item_version,board_version,
    action,original,proposed,reason,evidence,impact,expires_at)
  values(m.organization_id,m.id,(m.first_order->>'leader')::uuid,boss,t.id,t.version,(m.first_order->>'board')::int,
    'mediation',null,m.preferred,'Duas lideranças solicitaram o mesmo horário em '||to_char(m.slot,'DD/MM/YYYY "às" HH24:MI')||' (Brasília).',
    jsonb_build_object('stage',stage,'deadline',t.deadline,'first',left(m.first_order->>'item',8),
      'second',left(m.second_order->>'item',8),'firstDue',m.first_order->'deadline','secondDue',m.second_order->'deadline'),
    'A opção escolhida fica urgente. Se a outra já for urgente, passa para alta. Os prazos continuam iguais.',
    least(m.slot at time zone 'America/Sao_Paulo',app_private.project_business_time(m.organization_id,clock_timestamp(),120)+interval '24 hours'))
  returning id into ref;
  update app_private.project_mediations set decision_id=ref where id=m.id;
  perform app_private.route_project_decisions(m.organization_id);
end $$;

create function app_private.review_mediations()
returns void language plpgsql security invoker set search_path='' as $$
declare rec record; m app_private.project_mediations;
begin
  for rec in select x.id,x.organization_id from app_private.project_mediations x
    join app_private.slack_delivery_jobs j on j.id=x.root_job and j.delivered_ts is not null and j.status='concluido'
    where x.closed_at is null and x.decision_id is null and x.slot>statement_timestamp() at time zone 'America/Sao_Paulo'
      and app_private.project_business_time(x.organization_id,j.updated_at,120)<=clock_timestamp()
      and app_private.mediation_valid(x) order by x.organization_id,x.created_at limit 50
  loop
    if not pg_try_advisory_xact_lock(hashtextextended(rec.organization_id::text,945))
      or not pg_try_advisory_xact_lock(hashtextextended(rec.organization_id::text,23)) then continue; end if;
    select * into m from app_private.project_mediations where id=rec.id for update;
    if found then perform app_private.escalate_mediation(m); end if;
  end loop;
end $$;

create function app_private.project_mediation(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  op text:=p_input->>'action'; j app_private.slack_delivery_jobs; actor uuid; m app_private.project_mediations;
  proposed text:=p_input->>'vote'; ref text:=lower(p_input->>'reference'); found_ids uuid[];
  t app_private.work_items; instruction jsonb; room text; occupied text:=p_input->>'resource';
  instant timestamp:=(p_input->>'slot')::timestamp; reported timestamptz; ignored constant jsonb:='{"state":"ignored"}';
begin
  if op is null or op not in ('order','vote','render') or p_actor is not null then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  select * into j from app_private.slack_delivery_jobs where organization_id=p_org and id=(p_input->>'job')::uuid for update;
  if not found or j.status<>'processando' or j.lease_id is distinct from (p_input->>'lease')::uuid or j.lease_until<=clock_timestamp()
    or not app_private.project_allowed(p_org,array['panel','read','write','integration','contact']) then return ignored; end if;
  if op='render' then
    select * into m from app_private.project_mediations where organization_id=p_org and team_id=j.team_id
      and channel_id=j.question->>'channel' and j.id in (root_job,outcome_job) and j.question->>'kind'='mediacao';
    if not found or not app_private.mediation_valid(m,j.id=m.root_job) then return ignored; end if;
    if j.id=m.root_job then
      if m.closed_at is not null then return ignored; end if;
      return jsonb_build_object('state','topic','first',left(m.first_order->>'item',8),'second',left(m.second_order->>'item',8),
        'when',to_char(m.slot,'DD/MM/YYYY HH24:MI'),'suggestion',m.preferred);
    end if;
    return jsonb_build_object('state','result','winner',m.winner,'agreed',m.decision_id is null);
  end if;
  actor:=app_private.order_sender(p_org,j.id,j.lease_id);
  if actor is null or j.question->>'kind' not in ('direct','mention','thread_reply') then return ignored; end if;
  reported:=least(to_timestamp((j.question->>'ts')::double precision),j.received_at);
  insert into app_private.project_mediation_inputs(organization_id,team_id,channel_id,message_ts,job_id)
    values(p_org,j.team_id,j.question->>'channel',j.question->>'ts',j.id) on conflict do nothing;
  if not found then return ignored; end if;
  update app_private.slack_delivery_jobs set project_actor=actor where id=j.id;
  if op='vote' then
    if proposed is null or proposed not in ('A','B','impasse') or j.question->>'kind' not in ('mention','thread_reply') then return ignored; end if;
    select x.* into m from app_private.project_mediations x join app_private.slack_delivery_jobs topic on topic.id=x.root_job
      where x.organization_id=p_org and x.team_id=j.team_id and x.channel_id=j.question->>'channel' and x.closed_at is null
        and x.decision_id is null and topic.status='concluido' and topic.delivered_ts=j.question->>'threadTs'
        and actor::text in (x.first_order->>'leader',x.second_order->>'leader') for update of x;
    if not found or not app_private.mediation_valid(m) then return ignored; end if;
    if proposed='impasse' then
      perform app_private.escalate_mediation(m);
    else
      update app_private.project_mediations set
        first_vote=case when actor::text=first_order->>'leader' then proposed else first_vote end,
        second_vote=case when actor::text=second_order->>'leader' then proposed else second_vote end
        where id=m.id returning * into m;
      if m.first_vote=m.second_vote then perform app_private.finish_mediation(m,actor,proposed);
      elsif m.first_vote is not null and m.second_vote is not null then perform app_private.escalate_mediation(m); end if;
    end if;
    return '{"state":"handled"}';
  end if;

  if ref is null or length(ref) not between 2 and 180 or strpos(lower(j.question->>'text'),ref)=0
    or (occupied is not null and occupied not in ('studio','editing','review'))
    or (j.question->>'kind'='direct' and j.question->>'threadTs' is not null)
    or j.question->>'kind'='thread_reply' then return ignored; end if;
  select array_agg(i.id) into found_ids from app_private.work_items i join app_private.work_pipelines p
    on p.organization_id=i.organization_id and p.id=i.pipeline_id join lateral jsonb_array_elements(p.stages) s on s->>'id'=i.stage_id::text
    where i.organization_id=p_org and i.kind='task' and not i.archived and not coalesce((s->>'completed')::boolean,false)
      and ref in (lower(i.title),lower(i.code),i.id::text,left(i.id::text,8)) and app_private.work_role(p_org,actor,p.id)='leader'
      and (j.question->>'kind'='direct' or p.id=any(app_private.slack_project_scope(j.id,actor,true)));
  if cardinality(found_ids) is distinct from 1 then return ignored; end if;
  select * into strict t from app_private.work_items where id=found_ids[1] and organization_id=p_org;
  instant:=coalesce(instant,(t.schedule->>'startOn')::date+(t.schedule->>'startTime')::time,t.deadline+(t.schedule->>'dueTime')::time);
  occupied:=coalesce(occupied,t.assignee_id::text);
  if instant is null or occupied is null or instant<=statement_timestamp() at time zone 'America/Sao_Paulo' then return ignored; end if;
  select c.channel_id,jsonb_build_object('leader',actor,'binding',l.challenge_id,'user',l.slack_user_id,
    'item',t.id,'version',t.version,'board',p.version,'pipeline',t.pipeline_id,'deadline',t.deadline,
    'installed',s.installed_at,'granted',c.authorized_at) into room,instruction
    from app_private.project_slack_channels c
    join public.organization_members g on g.organization_id=c.organization_id and g.id=c.grantor and g.role='cliente'
    join app_private.slack_installations s on s.team_id=c.team_id and s.organization_id=c.organization_id and s.revoked_at is null
    join app_private.slack_identity_links l on l.organization_id=c.organization_id and l.slack_team_id=c.team_id and l.user_id=actor
    join app_private.work_pipelines p on p.organization_id=c.organization_id and p.id=c.pipeline_id
    where c.organization_id=p_org and c.team_id=j.team_id and c.pipeline_id=t.pipeline_id and c.allow_leadership
      and c.authorized_at<=reported and app_private.work_role(p_org,g.user_id,c.pipeline_id)='owner';
  if not found then return '{"state":"unconfigured"}'; end if;
  select * into m from app_private.project_mediations where organization_id=p_org and team_id=j.team_id
    and slot=instant and resource=occupied and closed_at is null for update;
  if found and not app_private.mediation_valid(m) then
    update app_private.project_mediations set closed_at=clock_timestamp() where id=m.id;
    m.id:=null;
  end if;
  if m.id is null then
    insert into app_private.project_mediations(organization_id,team_id,channel_id,slot,resource,first_order)
      values(p_org,j.team_id,room,instant,occupied,instruction);
  elsif m.channel_id<>room then return '{"state":"unconfigured"}';
  elsif m.second_order is null and m.first_order->>'leader'<>actor::text and m.first_order->>'item'<>t.id::text then
    m.second_order:=instruction;
    m.preferred:=case when t.deadline<coalesce((m.first_order->>'deadline')::date,'infinity'::date) then 'B' else 'A' end;
    update app_private.project_mediations set second_order=instruction,preferred=m.preferred,
      root_job=app_private.mediation_delivery(m,null) where id=m.id;
  end if;
  return '{"state":"handled"}';
end $$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$or d.action not in ('priority','copy','deadline','substitute')$old$,$new$or d.action not in ('priority','copy','deadline','substitute','mediation')$new$),
    ($old$  if d.action='substitute' then$old$,$new$  if d.action='mediation' then
    perform app_private.finish_mediation(m,p_actor,case when decision='approve'
      then coalesce(p_input->>'choice',d.proposed) else 'keep' end)
      from app_private.project_mediations m where m.organization_id=p_org and m.decision_id=d.id;
    if not found then raise sqlstate 'PT409'; end if;
    select * into strict task from app_private.work_items where organization_id=p_org and id=target;
    message:=case when decision='approve' then 'Prioridade definida para a opção '||coalesce(p_input->>'choice',d.proposed)||'.'
      else 'Ordem mantida na mediação.' end;
  elsif d.action='substitute' then$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$  if d.state='answered' and d.answer_id=request$old$,$new$  if p_input ? 'choice' and (d.action<>'mediation' or decision<>'approve' or origin<>'panel'
    or coalesce(p_input->>'choice','') not in ('A','B')) then raise sqlstate 'PT400'; end if;
  if d.state='answered' and d.action='mediation' and decision='approve' and exists(
    select from app_private.project_mediations m where m.organization_id=p_org and m.decision_id=d.id
      and m.winner is distinct from coalesce(p_input->>'choice',d.proposed)) then raise sqlstate 'PT409'; end if;
  if d.state='answered' and d.answer_id=request$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$else v.evidence end,'itemId'$old$,$new$when v.action='mediation' then v.evidence||(select jsonb_build_object('winner',m.winner,
            'firstTitle',case when app_private.work_role(p_org,p_actor,v.pipeline_id) is not null then v.title end,
            'secondTitle',case when app_private.work_role(p_org,p_actor,t.pipeline_id) is not null then t.title end,
            'secondLeader',coalesce(nullif(u.name,''),'Liderança'))
          from app_private.project_mediations m
          left join app_private.work_items t on t.organization_id=m.organization_id and t.id=(m.second_order->>'item')::uuid
            and not t.archived and t.version in ((m.second_order->>'version')::int,(m.second_order->>'version')::int+1)
          left join next_auth.users u on u.id=(m.second_order->>'leader')::uuid
          where m.decision_id=v.id and m.organization_id=p_org) else v.evidence end,'itemId'$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_workday(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if p_input->>'action'='tick' then return app_private.run_project_workday$old$,$new$if p_input->>'action'='tick' then
    perform app_private.review_mediations();
    return app_private.run_project_workday$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_workday'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

revoke all on function app_private.mediation_valid(app_private.project_mediations,boolean),
  app_private.mediation_delivery(app_private.project_mediations,text),
  app_private.guard_mediation_delivery(),
  app_private.finish_mediation(app_private.project_mediations,uuid,text),
  app_private.escalate_mediation(app_private.project_mediations),
  app_private.review_mediations(),
  app_private.project_mediation(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.mediation_valid(app_private.project_mediations,boolean),
  app_private.mediation_delivery(app_private.project_mediations,text),
  app_private.guard_mediation_delivery(),
  app_private.finish_mediation(app_private.project_mediations,uuid,text),
  app_private.escalate_mediation(app_private.project_mediations),
  app_private.review_mediations(),
  app_private.project_mediation(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
