alter table app_private.project_notices drop constraint project_notices_kind_check,
  add constraint project_notices_kind_check check(kind in ('assigned','reassigned','deadline','reminder','mention','reply',
    'blocked','released','review','adjust','approved','handoff','risk','recovered','decision','outcome','dependency_deadline'));

-- A simulação não grava nada. O envio conserva a base anterior à decisão.
alter table app_private.project_decisions drop constraint project_decisions_action_check,
  add constraint project_decisions_action_check check(
    (action='priority' and proposed in ('Baixa','Normal','Alta','Urgente')) or
    (action='copy' and proposed='Aprovar versão' and original is null) or
    (action='deadline' and original is not null and pg_input_is_valid(proposed,'date')));

create table app_private.project_deadlines (
  organization_id uuid not null, request_id uuid not null, requester uuid not null, item_id uuid not null,
  item_version int not null, board_version int not null, original date not null, previous date not null,
  forecast date not null, reason text not null check(length(reason) between 3 and 800),
  plan jsonb not null, route text not null check(route in ('apply','hold','decide')),
  decision_id uuid unique references app_private.project_decisions on delete cascade,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,requester,request_id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  check((route='decide')=(decision_id is not null))
);
create index project_deadlines_history on app_private.project_deadlines(organization_id,item_id,requester,recorded_at desc);
alter table app_private.project_deadlines enable row level security;
revoke all on app_private.project_deadlines from public,anon,authenticated,service_role;
grant select,insert on app_private.project_deadlines to service_role;

-- A folga acaba ao alcançar uma entrega dependente, um compromisso ou outra posição na fila.
create function app_private.project_deadline_effects(t app_private.work_items,proposed date)
returns jsonb language sql stable security invoker set search_path='' as $$
  with recursive links as (
    select distinct on (l.item_id,l.target_id) l.item_id,l.target_id,l.linked from app_private.work_task_links l
      where l.organization_id=t.organization_id order by l.item_id,l.target_id,l.version desc
  ), edges as (
    select item_id,target_id from links where linked
    union select video_id,source_id from app_private.work_transfers where organization_id=t.organization_id and returned
  ), active as materialized (
    select i.id,i.pipeline_id,b.version as board,i.version,i.assignee_id,i.deadline,i.schedule,i.priority,
      i.deadline+coalesce((i.schedule->>'dueTime')::time,time '23:59') as due
    from app_private.work_items i join app_private.work_pipelines b on b.organization_id=i.organization_id and b.id=i.pipeline_id
    join lateral jsonb_array_elements(b.stages) s on s->>'id'=i.stage_id::text
    where i.organization_id=t.organization_id and not i.archived and i.kind='task'
      and not coalesce((s->>'completed')::boolean,false)
  ), successors(id) as (
    select t.id
    union select a.id from successors v join edges e on e.target_id=v.id join active a on a.id=e.item_id
  ), bounds as (
    select t.deadline+coalesce((t.schedule->>'dueTime')::time,time '23:59') as before_due,
      proposed+coalesce((t.schedule->>'dueTime')::time,time '23:59') as after_due
  ), affected as (
    select a.*,case
      when exists(select from edges e where e.item_id=t.id and e.target_id=a.id) then 'blocker'
      when a.id in (select id from successors) then 'dependent'
      else 'queue' end as kind, b.after_due,b.before_due
    from active a cross join bounds b
    where a.id<>t.id and (
      exists(select from edges e where e.item_id=t.id and e.target_id=a.id) or a.id in (select id from successors)
      or (a.assignee_id=t.assignee_id and (a.due between least(b.before_due,b.after_due) and greatest(b.before_due,b.after_due)
        or (a.schedule->>'startOn')::date between least(t.deadline,proposed) and greatest(t.deadline,proposed))))
  ), impact as (
    select id,version,board,kind,pipeline_id as pipeline,
      case kind when 'blocker' then due is null or due>=after_due
        when 'dependent' then due is null or coalesce((schedule->>'startOn')::date+(schedule->>'startTime')::time,due)<=after_due
        else true end as risk
    from affected
  )
  select coalesce(jsonb_agg(i order by i.id),'[]'::jsonb) from impact i
$$;

-- As referências internas não concedem leitura de outra esteira.
create function app_private.project_deadline_visible(tenant uuid,viewer uuid,effects jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind',e->>'kind','risk',e->'risk',
    'title',i.title,'version',i.version,'deadline',i.deadline,'person',nullif(u.name,'')) order by i.id),'[]'::jsonb)
  from jsonb_array_elements(effects) e
    join app_private.work_items i on i.organization_id=tenant and i.id=(e->>'id')::uuid
      and i.version=(e->>'version')::int and not i.archived and app_private.work_role(tenant,viewer,i.pipeline_id) is not null
    left join next_auth.users u on u.id=coalesce(i.assignee_id,(select h from app_private.project_heads(i) h order by h limit 1))
$$;

create function app_private.project_deadline_plan(t app_private.work_items,proposed date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  effects jsonb:=app_private.project_deadline_effects(t,proposed);
  original date; zone text; commitments jsonb; mode text; explanation text; holder uuid;
begin
  select (snapshot->>'deadline')::date into original from app_private.work_events
    where organization_id=t.organization_id and item_id=t.id and snapshot->>'deadline' is not null order by version limit 1;
  select time_zone into zone from app_private.routine_contact_policies where organization_id=t.organization_id order by revision desc limit 1;
  zone:=coalesce(zone,'America/Sao_Paulo');
  select coalesce(jsonb_agg(jsonb_build_array(a.id,a.version) order by a.id),'[]') into commitments
    from app_private.initiative_links l join app_private.initiatives a on a.id=l.project_id and a.organization_id=l.organization_id
    where l.organization_id=t.organization_id and l.item_id=t.id and a.fields->>'status' in ('planejada','em_andamento')
      and case when pg_input_is_valid(a.fields->>'deadline','date') then (a.fields->>'deadline')::date<=proposed else false end;
  if effects @> '[{"kind":"blocker","risk":true}]' then
    mode:='hold';
    explanation:='O prazo atual fica mantido. Falta a entrega de uma dependência sem prazo ou prevista para a mesma hora ou depois. Peça a liberação ou proponha uma data posterior.';
  elsif effects @> '[{"risk":true}]' or commitments<>'[]' or t.priority in ('Alta','Urgente') then
    mode:='decide';
    explanation:=case when effects @> '[{"kind":"queue"}]' then 'A proposta disputa a fila com outra entrega.'
      when effects @> '[{"kind":"dependent","risk":true}]' then 'Uma entrega dependente pode ficar sem tempo de execução.'
      when commitments<>'[]' then 'A nova data alcança um compromisso da operação.'
      else 'A entrega tem prioridade alta ou urgente.' end
      ||' Aprovar muda o prazo desta tarefa e recalcula a ordem por vencimento. Recusar ou pedir ajuste preserva a fila.';
    select m.user_id into holder from public.organization_members m
      where m.organization_id=t.organization_id and m.user_id<>t.assignee_id and m.role in ('cliente','admin')
        and app_private.work_role(t.organization_id,m.user_id,t.pipeline_id) in ('leader','owner')
        and not exists(select from jsonb_array_elements(effects) e where (e->>'risk')::boolean
          and coalesce(app_private.work_role(t.organization_id,m.user_id,(e->>'pipeline')::uuid),'') not in ('leader','owner'))
      order by (m.role='cliente'),m.user_id limit 1;
  else
    mode:='apply';
    explanation:='A nova data cabe na fila e preserva os demais prazos. O horário de entrega continua o mesmo.';
  end if;
  return jsonb_build_object('original',coalesce(original,t.deadline),'previous',t.deadline,'forecast',proposed,
    'timeZone',zone,'dueTime',t.schedule->>'dueTime','effects',effects,'commitments',commitments,
    'route',mode,'explanation',explanation,'holder',holder);
end $$;

create function app_private.project_deadline_current(d app_private.project_decisions,t app_private.work_items)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from app_private.project_deadlines q where q.organization_id=t.organization_id and q.decision_id=d.id
    and q.plan=app_private.project_deadline_plan(t,q.forecast)
    and (q.forecast+coalesce((t.schedule->>'dueTime')::time,time '23:59')) at time zone (q.plan->>'timeZone')>statement_timestamp())
$$;

create or replace view app_private.project_decision_state with (security_invoker=true) as
  select d.id,d.organization_id,d.request_id,d.requester,d.holder,d.item_id,d.item_version,d.board_version,
    case when d.answer is not null or g.id is null then d.revision
      when g.state='active' then g.seq*2 else g.seq*2+1 end as revision,
    d.action,d.original,d.proposed,d.reason,d.evidence,d.impact,d.created_at,d.expires_at,d.answer,d.justification,
    d.decided_at,d.decided_by,d.channel,d.answer_id,d.comment_id,i.pipeline_id,i.title,
    coalesce(d.decided_by,case when g.state='active' then g.director end,d.holder) as recipient,
    case when d.answer is not null then 'answered'
      when d.expires_at<=clock_timestamp() then 'expired'
      when d.item_version<>i.version or d.board_version<>p.version or i.archived or i.assignee_id is distinct from d.requester
        or app_private.work_role(d.organization_id,d.requester,p.id) is null
        or coalesce(app_private.work_role(d.organization_id,d.holder,p.id),'') not in ('owner','leader') then 'changed'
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
    ) g on g.director<>d.requester and (d.action<>'copy' or app_private.work_role(d.organization_id,g.director,i.pipeline_id) is not null);


-- Uma mudança de prazo gera o mesmo evento usado pelo quadro, pelos lembretes e pela análise de risco.
create function app_private.apply_project_deadline(t app_private.work_items,plan jsonb,actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare row_item app_private.work_items; other app_private.work_items; stage text;
begin
  select s->>'title' into strict stage from app_private.work_pipelines b,jsonb_array_elements(b.stages) s
    where b.organization_id=t.organization_id and b.id=t.pipeline_id and s->>'id'=t.stage_id::text
      and not coalesce((s->>'completed')::boolean,false);
  update app_private.work_items set deadline=(plan->>'forecast')::date,version=version+1
    where organization_id=t.organization_id and id=t.id and version=t.version and not archived returning * into row_item;
  if not found then raise sqlstate 'PT409'; end if;
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
    values(t.organization_id,t.id,row_item.version,actor,t.stage_id,t.stage_id,stage,false,to_jsonb(row_item)-'organization_id');
  update app_private.project_contacts set state='reavaliar' where organization_id=t.organization_id and item_id=t.id
    and item_version<=t.version and state in ('agendado','fila') and not exists(
      select from app_private.slack_delivery_jobs j where j.id=job_id and (j.delivered_ts is not null or j.send_started_at is not null));
  update app_private.project_contact_schedules set active=false where organization_id=t.organization_id and item_id=t.id and active;
  for other in select i.* from jsonb_array_elements(plan->'effects') e join app_private.work_items i
    on i.organization_id=t.organization_id and i.id=(e->>'id')::uuid where e->>'kind'='dependent'
  loop
    if other.assignee_id is distinct from t.assignee_id then
      perform app_private.project_emit(other,actor,other.assignee_id,'dependency_deadline','dependencia/'||t.id||'/'||row_item.version||'/'||other.id);
    end if;
  end loop;
end $$;

create function app_private.project_deadlines(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  cmd text:=p_input->>'action'; task app_private.work_items; board app_private.work_pipelines;
  request uuid:=(p_input->>'requestId')::uuid; target uuid:=(p_input->>'itemId')::uuid;
  proposed date:=(p_input->>'forecast')::date; explanation text:=btrim(p_input->>'reason');
  plan jsonb; stage jsonb; token text; ref uuid; responsible uuid; note uuid;
  saved app_private.project_deadlines; rel app_private.work_items;
  agent constant uuid:='00000000-0000-4000-8000-000000000008';
begin
  if cmd is null or cmd not in ('simulate','submit') or target is null or proposed is null
    or coalesce(length(explanation),0) not between 3 and 800 or (cmd='submit' and request is null) then raise sqlstate 'PT400'; end if;
  if cmd='submit' then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  end if;
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  select b.* into board from app_private.work_pipelines b join app_private.work_items i
    on i.organization_id=b.organization_id and i.pipeline_id=b.id where b.organization_id=p_org and i.id=target for share of b;
  if not found or app_private.work_role(p_org,p_actor,board.id) is null then raise sqlstate 'PT403'; end if;
  select * into task from app_private.work_items where organization_id=p_org and id=target and pipeline_id=board.id
    and kind='task' and assignee_id=p_actor and not archived for update;
  if not found then raise sqlstate 'PT403'; end if;
  select * into saved from app_private.project_deadlines where organization_id=p_org and requester=p_actor and request_id=request;
  if found then
    if saved.item_id<>target or saved.forecast<>proposed or saved.reason<>explanation or saved.item_version<>(p_input->>'version')::int
      or saved.board_version<>(p_input->>'boardVersion')::int then raise sqlstate 'PT409'; end if;
    plan:=saved.plan; ref:=saved.decision_id;
  else
    select value into stage from jsonb_array_elements(board.stages) where value->>'id'=task.stage_id::text;
    if task.version is distinct from (p_input->>'version')::int or board.version is distinct from (p_input->>'boardVersion')::int
      or stage is null or coalesce((stage->>'completed')::boolean,false) or task.deadline is null
      or exists(select from app_private.project_decision_state where organization_id=p_org and item_id=target
        and state='open' and action in ('deadline','copy')) then raise sqlstate 'PT409'; end if;
    plan:=app_private.project_deadline_plan(task,proposed);
    if proposed=task.deadline
      or (proposed+coalesce((task.schedule->>'dueTime')::time,time '23:59')) at time zone (plan->>'timeZone')<=clock_timestamp()
      or proposed+(task.schedule->>'dueTime')::time <= (task.schedule->>'startOn')::date+(task.schedule->>'startTime')::time
      then raise sqlstate 'PT400'; end if;
    responsible:=(plan->>'holder')::uuid;
    if plan->>'route'='decide' and responsible is null then raise sqlstate 'PT409'; end if;
  end if;
  token:=md5(jsonb_build_array(p_org,p_actor,target,p_input->'version',p_input->'boardVersion',explanation,plan)::text);
  if cmd='submit' then
    if token is distinct from p_input->>'reference' then raise sqlstate 'PT409'; end if;
    if saved.request_id is null then
      if plan->>'route'='decide' then
        insert into app_private.project_decisions(organization_id,request_id,requester,holder,item_id,item_version,board_version,
          action,original,proposed,reason,evidence,impact,expires_at)
          values(p_org,request,p_actor,responsible,target,task.version,board.version,'deadline',task.deadline::text,proposed::text,
            explanation,jsonb_build_object('stage',stage->>'title','deadline',task.deadline,'original',plan->'original',
              'dueTime',plan->'dueTime','timeZone',plan->'timeZone'),plan->>'explanation',
            case when app_private.work_role(p_org,responsible,board.id)='owner'
              then app_private.project_business_time(p_org,clock_timestamp(),120)+interval '24 hours'
              else clock_timestamp()+interval '24 hours' end) returning id into ref;
      end if;
      insert into app_private.project_deadlines(organization_id,request_id,requester,item_id,item_version,board_version,
        original,previous,forecast,reason,plan,route,decision_id)
        values(p_org,request,p_actor,target,task.version,board.version,(plan->>'original')::date,task.deadline,proposed,
          explanation,plan,plan->>'route',ref);
      if ref is not null then
        perform app_private.route_project_decisions(p_org);
      else
        if plan->>'route'='apply' then
          perform app_private.apply_project_deadline(task,plan,agent);
        else
          for rel in select i.* from jsonb_array_elements(plan->'effects') e join app_private.work_items i
            on i.organization_id=p_org and i.id=(e->>'id')::uuid where e->>'kind'='blocker' and (e->>'risk')::boolean
          loop
            perform app_private.project_emit(rel,agent,coalesce(rel.assignee_id,(select h from app_private.project_heads(rel) h order by h limit 1)),
              'blocked','impedimento/'||request||'/'||rel.id,'bloqueio/'||target||'/'||rel.id);
          end loop;
        end if;
        insert into app_private.work_comments(organization_id,item_id,author_id,body) values(p_org,target,agent,
          'Prazo de '||to_char(task.deadline,'DD/MM/YYYY')||case when plan->>'route'='apply' then ' alterado para ' else ' mantido. Proposta de ' end||
          to_char(proposed,'DD/MM/YYYY')||'. '||(plan->>'explanation')) returning id into note;
        insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
          values(p_org,target,note,1,agent,'create');
      end if;
    end if;
  end if;
  return (plan-'effects'-'holder'-'commitments')||jsonb_build_object('reference',token,'submitted',cmd='submit','decisionId',ref,
    'effects',app_private.project_deadline_visible(p_org,p_actor,plan->'effects'));
end $$;

-- Só ocorrências ainda não entregues e que perguntavam sobre o impedimento anterior.
create function app_private.release_deadline_blocker() returns trigger
language plpgsql security invoker set search_path='' as $$
declare resolved_item uuid; dependent uuid;
begin
  if tg_table_name='work_task_links' then
    if new.linked then return new; end if;
    resolved_item:=new.target_id; dependent:=new.item_id;
  else
    if not new.completed then return new; end if;
    resolved_item:=new.item_id;
  end if;
  update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=new.organization_id
    and item_id=resolved_item and kind='blocked' and cancelled_at is null and group_key like 'bloqueio/%/'||resolved_item
    and (dependent is null or group_key='bloqueio/'||dependent||'/'||resolved_item);
  with dismissed as (
    update app_private.project_contacts c set state='dispensado'
    where c.organization_id=new.organization_id and c.state in ('agendado','fila') and not exists(select from app_private.work_items still_blocked
        where still_blocked.organization_id=c.organization_id and still_blocked.id=c.item_id
          and app_private.project_deadline_effects(still_blocked,still_blocked.deadline) @> '[{"kind":"blocker"}]')
      and lower(c.question)~'(bloqueio|impedimento|dependência|dependencia)'
      and (dependent is null or c.item_id=dependent)
      and exists(select from app_private.project_deadlines q where q.organization_id=c.organization_id and q.item_id=c.item_id
        and q.route='hold' and q.item_version=c.item_version and q.plan->'effects' @> jsonb_build_array(
          jsonb_build_object('id',resolved_item,'kind','blocker','risk',true)))
      and not exists(select from app_private.slack_delivery_jobs j where j.id=c.job_id
        and (j.send_started_at is not null or j.delivered_ts is not null))
      returning c.schedule_id
  )
  update app_private.project_contact_schedules s set active=false where s.organization_id=new.organization_id and s.active
    and s.id in (select schedule_id from dismissed);
  return new;
end $$;
create trigger release_deadline_blocker after insert on app_private.work_events
  for each row when(new.completed) execute function app_private.release_deadline_blocker();
create trigger release_deadline_link after insert on app_private.work_task_links
  for each row when(not new.linked) execute function app_private.release_deadline_blocker();

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$or d.action not in ('priority','copy')$old$,$new$or d.action not in ('priority','copy','deadline')$new$),
    ($old$  if d.action='copy' then
    message:=app_private.respond_copy_review$old$,$new$  if d.action='deadline' then
    if decision='approve' then
      perform app_private.apply_project_deadline(task,q.plan,p_actor) from app_private.project_deadlines q
        where q.organization_id=p_org and q.decision_id=d.id;
      if not found then raise sqlstate 'PT409'; end if;
      select * into strict task from app_private.work_items where organization_id=p_org and id=target;
    end if;
    message:='Prazo de '||to_char(d.original::date,'DD/MM/YYYY')||' para '||to_char(d.proposed::date,'DD/MM/YYYY')||
      case decision when 'approve' then ' aprovado. ' when 'decline' then ' recusado. Prazo mantido. '
        else ' em ajuste. Prazo mantido. ' end||explanation;
  elsif d.action='copy' then
    message:=app_private.respond_copy_review$new$),
    ($old$'evidence',v.evidence,'itemId'$old$,$new$'evidence',case when v.action='deadline' then v.evidence||jsonb_build_object('effects',(
        select app_private.project_deadline_visible(p_org,p_actor,q.plan->'effects') from app_private.project_deadlines q
          where q.organization_id=p_org and q.decision_id=v.id)) else v.evidence end,'itemId'$new$),
    ($old$if op<>'list' then perform pg_advisory_xact_lock(hashtextextended(p_org::text,945)); end if;$old$,$new$if op<>'list' then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  end if;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

revoke all on function app_private.project_deadline_effects(app_private.work_items,date),
  app_private.project_deadline_visible(uuid,uuid,jsonb),
  app_private.project_deadline_plan(app_private.work_items,date),
  app_private.project_deadline_current(app_private.project_decisions,app_private.work_items),
  app_private.apply_project_deadline(app_private.work_items,jsonb,uuid),
  app_private.release_deadline_blocker(),app_private.project_deadlines(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_deadline_effects(app_private.work_items,date),
  app_private.project_deadline_visible(uuid,uuid,jsonb),
  app_private.project_deadline_plan(app_private.work_items,date),
  app_private.project_deadline_current(app_private.project_decisions,app_private.work_items),
  app_private.apply_project_deadline(app_private.work_items,jsonb,uuid),
  app_private.release_deadline_blocker(),app_private.project_deadlines(uuid,uuid,jsonb) to service_role;
do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_team(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$coalesce(i.assignee_id=p_actor,false) as mine,i.deadline$old$,$new$case when i.assignee_id=p_actor then (
            select jsonb_build_object('forecast',q.forecast,'original',q.original,'version',q.item_version,
              'outcome',case when q.route='apply' then 'applied' when q.route='hold' then 'held'
                else coalesce(d.answer,d.state) end)
            from app_private.project_deadlines q left join app_private.project_decision_state d
              on d.organization_id=q.organization_id and d.id=q.decision_id
            where q.organization_id=i.organization_id and q.item_id=i.id and q.requester=p_actor
            order by q.recorded_at desc,q.request_id limit 1) end as negotiation,
          coalesce(i.assignee_id=p_actor,false) as mine,i.deadline$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_team'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;
notify pgrst,'reload schema';
