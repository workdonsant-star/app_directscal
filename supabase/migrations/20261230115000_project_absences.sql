-- Uma ausência por pessoa e período, mesmo quando o aviso chega em dois canais.
create table app_private.project_absences (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, person uuid not null,
  starts_on date not null, ends_on date not null, received_at timestamptz not null default clock_timestamp(),
  unique(organization_id,id), unique(organization_id,person,starts_on,ends_on),
  foreign key(organization_id,person) references public.organization_members(organization_id,user_id) on delete cascade,
  check(ends_on-starts_on between 0 and 365)
);
create table app_private.project_absence_impacts (
  organization_id uuid not null, absence_id uuid not null, item_id uuid not null, item_version int not null,
  request_id uuid primary key, extension uuid unique references app_private.project_decisions on delete cascade,
  substitution uuid unique references app_private.project_decisions on delete cascade, candidate jsonb,
  foreign key(organization_id,absence_id) references app_private.project_absences(organization_id,id) on delete cascade,
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  check((substitution is null)=(candidate is null))
);
create index project_absence_affected on app_private.project_absence_impacts(organization_id,absence_id,item_id,item_version);
alter table app_private.project_absences enable row level security;
alter table app_private.project_absence_impacts enable row level security;
revoke all on app_private.project_absences,app_private.project_absence_impacts from public,anon,authenticated,service_role;
grant select,insert on app_private.project_absences,app_private.project_absence_impacts to service_role;
grant update(substitution,candidate) on app_private.project_absence_impacts to service_role;

alter table app_private.project_decisions drop constraint project_decisions_action_check,
  add constraint project_decisions_action_check check(
    (action='priority' and proposed in ('Baixa','Normal','Alta','Urgente')) or
    (action='copy' and proposed='Aprovar versão' and original is null) or
    (action='deadline' and original is not null and pg_input_is_valid(proposed,'date')) or
    (action='substitute' and original is null and length(btrim(proposed))>0));

-- Uma fila concorrente pode mudar mesmo sem alterar a quantidade de tarefas abertas.
create function app_private.project_substitute(t app_private.work_items)
returns jsonb language sql stable security invoker set search_path='' as $$
  with applicable as (
    select g.* from app_private.project_guidance_current g
    where g.organization_id=t.organization_id and g.pipeline_id=t.pipeline_id
      and (g.offer_id is null or g.offer_id=t.offer_id) and (g.task_type is null or g.task_type=t.task_type)
      and (g.batch_id is null or g.batch_id=case when t.task_type='creative_batch' then t.id else t.parent_id end)
  ), candidates as (
    select p.user_id,btrim(u.name) as name,
      exists(select from applicable g where g.value->>'type'='prefer' and g.value->>'personId'=p.user_id::text) as preferred,
      (select e.recorded_at from app_private.project_distribution_events e where e.organization_id=t.organization_id
        and e.pipeline_id=t.pipeline_id and e.command->>'action'='availability'
        and e.command->>'personId'=p.user_id::text order by e.recorded_at desc limit 1) as availability
    from app_private.work_participants p join next_auth.users u on u.id=p.user_id
    where p.organization_id=t.organization_id and p.pipeline_id=t.pipeline_id and p.role='member' and p.user_id<>t.assignee_id
      and app_private.work_role(t.organization_id,p.user_id,t.pipeline_id)='member' and nullif(btrim(u.name),'') is not null
      and not exists(select from app_private.work_participants peer join next_auth.users who on who.id=peer.user_id
        where peer.organization_id=p.organization_id and peer.pipeline_id=p.pipeline_id and peer.user_id<>p.user_id
          and lower(btrim(who.name))=lower(btrim(u.name)))
      and not exists(select from applicable g where g.value->>'type'='exclude' and g.value->>'personId'=p.user_id::text)
      and not exists(select from app_private.project_absences a where a.organization_id=t.organization_id and a.person=p.user_id
        and a.ends_on>=(statement_timestamp() at time zone 'America/Sao_Paulo')::date and a.starts_on<=t.deadline)
      and coalesce((select (e.command->>'until')::timestamptz<=statement_timestamp() from app_private.project_distribution_events e
        where e.organization_id=t.organization_id and e.pipeline_id=t.pipeline_id and e.command->>'action'='availability'
        and e.command->>'personId'=p.user_id::text order by e.recorded_at desc limit 1),true)
  ), tasks as (
    select i.*,coalesce((s->>'completed')::boolean,false) as done
    from app_private.work_items i join app_private.work_pipelines b on b.organization_id=i.organization_id and b.id=i.pipeline_id
      join lateral jsonb_array_elements(b.stages) s on s->>'id'=i.stage_id::text
    where i.organization_id=t.organization_id and not i.archived and i.kind='task'
  ), ranked as (
    select c.*,h.* from candidates c cross join lateral (
      select count(*) filter(where i.done and i.task_type=t.task_type and i.offer_id is not distinct from t.offer_id) as experience,
        count(*) filter(where not i.done) as workload,count(*) filter(where not i.done and i.deadline<=t.deadline) as due_first,
        jsonb_agg(jsonb_build_array(i.id,i.version,i.done) order by i.id) as revisions
      from tasks i where i.assignee_id=c.user_id and i.pipeline_id=t.pipeline_id
    ) h
    where h.experience>0 and not exists(select from tasks i where i.assignee_id=c.user_id and not i.done
      and (i.deadline=t.deadline or t.deadline between (i.schedule->>'startOn')::date and i.deadline))
  )
  select jsonb_build_object('id',user_id,'name',name,'matching',experience,'open',workload,'dueFirst',due_first,
    'versions',revisions,'availability',availability,'guidance',(select jsonb_agg(event_id order by event_id) from applicable))
  from ranked order by preferred desc,due_first,experience desc,workload,user_id limit 1
$$;

create function app_private.project_substitute_current(d app_private.project_decisions,t app_private.work_items)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from app_private.project_absence_impacts x join app_private.project_decisions e on e.id=x.extension
    where x.organization_id=t.organization_id and x.item_id=t.id and x.substitution=d.id and e.answer='decline'
      and e.item_version=t.version and x.candidate=app_private.project_substitute(t) and x.candidate->>'name'=d.proposed
      and app_private.work_role(t.organization_id,d.holder,t.pipeline_id)='leader'
      and app_private.project_deadline_current(e,t))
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
    ) g on d.action<>'substitute' and g.director<>d.requester and (d.action<>'copy' or app_private.work_role(d.organization_id,g.director,i.pipeline_id) is not null);

create function app_private.propose_project_substitute(t app_private.work_items,extension_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  leader_id uuid; choice jsonb; previous app_private.project_decisions; ticket uuid; title text;
begin
  select * into previous from app_private.project_decisions d where d.id=extension_id and d.organization_id=t.organization_id
    and d.item_id=t.id and d.action='deadline' and d.answer='decline' and d.item_version=t.version and d.requester=t.assignee_id;
  if not found or not app_private.project_deadline_current(previous,t) then return null; end if;
  select h into leader_id from app_private.project_heads(t) h
    where app_private.work_role(t.organization_id,h,t.pipeline_id)='leader' order by h limit 1;
  if not found then return null; end if;
  select s->>'title' into title from app_private.work_pipelines p join lateral jsonb_array_elements(p.stages) s
    on s->>'id'=t.stage_id::text where p.organization_id=t.organization_id and p.id=t.pipeline_id
    and p.version=previous.board_version and not coalesce((s->>'completed')::boolean,false);
  if not found then return null; end if;
  choice:=app_private.project_substitute(t);
  if choice is null then return null; end if;
  insert into app_private.project_decisions(organization_id,request_id,requester,holder,item_id,item_version,board_version,
    action,original,proposed,reason,evidence,impact,expires_at)
    values(t.organization_id,gen_random_uuid(),t.assignee_id,leader_id,t.id,t.version,previous.board_version,
      'substitute',null,choice->>'name','A prorrogação foi recusada. A troca depende de aprovação para esta pessoa.',
      jsonb_build_object('stage',title,'deadline',t.deadline,'matching',choice->'matching','open',choice->'open','dueFirst',choice->'dueFirst'),
      'Aprovar altera somente o responsável. O prazo e as prioridades permanecem.',clock_timestamp()+interval '24 hours')
    returning id into ticket;
  update app_private.project_absence_impacts set substitution=ticket,candidate=choice
    where organization_id=t.organization_id and extension=extension_id;
  if not found then raise sqlstate 'PT409'; end if;
  return ticket;
end $$;

create function app_private.after_absence_extension() returns trigger
language plpgsql security invoker set search_path='' as $$
declare t app_private.work_items; note uuid; agent constant uuid:='00000000-0000-4000-8000-000000000008';
begin
  if not exists(select from app_private.project_absence_impacts where extension=new.id) then return new; end if;
  select * into strict t from app_private.work_items where organization_id=new.organization_id and id=new.item_id;
  if app_private.propose_project_substitute(t,new.id) is null then
    insert into app_private.work_comments(organization_id,item_id,author_id,body) values(t.organization_id,t.id,agent,
      'A prorrogação foi recusada. Sem indicação disponível para aprovação pela liderança da esteira. O responsável continua o mesmo.')
      returning id into note;
    insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
      values(t.organization_id,t.id,note,1,agent,'create');
  end if;
  return new;
end $$;
create trigger after_absence_extension after update of answer on app_private.project_decisions
  for each row when(old.answer is null and new.action='deadline' and new.answer='decline')
  execute function app_private.after_absence_extension();

create function app_private.apply_project_substitute(t app_private.work_items,ticket uuid,actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare d app_private.project_decisions; chosen uuid; result app_private.work_items;
begin
  select * into strict d from app_private.project_decisions where id=ticket and organization_id=t.organization_id;
  select (candidate->>'id')::uuid into strict chosen from app_private.project_absence_impacts where substitution=ticket;
  if actor<>d.holder or d.action<>'substitute' or d.answer is not null or d.item_version<>t.version
    or not app_private.project_substitute_current(d,t) then raise sqlstate 'PT409'; end if;
  update app_private.work_items set assignee_id=chosen,version=version+1 where organization_id=t.organization_id and id=t.id
    and version=t.version and assignee_id=d.requester and not archived returning * into result;
  if not found then raise sqlstate 'PT409'; end if;
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
    values(t.organization_id,t.id,result.version,actor,t.stage_id,t.stage_id,d.evidence->>'stage',false,to_jsonb(result)-'organization_id');
  update app_private.project_contacts set state='reavaliar' where organization_id=t.organization_id and item_id=t.id
    and item_version<=t.version and state in ('agendado','fila') and not exists(
      select from app_private.slack_delivery_jobs j where j.id=job_id and (j.delivered_ts is not null or j.send_started_at is not null));
  update app_private.project_contact_schedules set active=false where organization_id=t.organization_id and item_id=t.id and active;
end $$;

-- A mensagem já chega sem justificativa. O worker não aceita pessoa, período ou tarefa do chamador.
create function app_private.project_absence(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  j app_private.slack_delivery_jobs; actor uuid; first_day date; last_day date; forecast date;
  record_id uuid; t app_private.work_items; board_version int; zone_name text; scope_ids uuid[];
  previous app_private.project_absence_impacts; proposal jsonb; preview jsonb; outcome jsonb; request uuid;
  ignored constant jsonb:='{"state":"ignored"}';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  select * into j from app_private.slack_delivery_jobs where organization_id=p_org and id=(p_input->>'job')::uuid for update;
  if not found or p_actor is not null or j.lease_id is distinct from (p_input->>'lease')::uuid
    or j.question->>'kind' not in ('direct','ambient','mention','thread_reply') or j.question->>'text' is null
    or j.project_actor is not null or j.question->>'text' !~ '^Ausência [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or not app_private.project_allowed(p_org,array['panel','read','write','integration','contact']) then return ignored; end if;
  actor:=app_private.order_sender(p_org,j.id,j.lease_id);
  if actor is null or not app_private.project_process_access(j,actor,null) then return ignored; end if;
  first_day:=split_part(j.question->>'text',' ',2)::date;
  last_day:=split_part(j.question->>'text',' ',3)::date;
  select time_zone into zone_name from app_private.routine_contact_policies where organization_id=p_org order by revision desc limit 1;
  zone_name:=coalesce(zone_name,'America/Sao_Paulo');
  if last_day-first_day not between 0 and 365 or last_day<(clock_timestamp() at time zone zone_name)::date then return ignored; end if;
  forecast:=(app_private.project_business_time(p_org,(last_day+1)::timestamp at time zone zone_name,0) at time zone zone_name)::date;
  if forecast is null then return ignored; end if;
  if j.question->>'kind'<>'direct' then
    scope_ids:=array(select c.pipeline_id from app_private.project_slack_channels c where c.organization_id=p_org
      and c.team_id=j.team_id and c.channel_id=j.question->>'channel' and c.allow_progress
      and c.authorized_at<=to_timestamp((j.question->>'ts')::double precision)
      and c.pipeline_id=any(app_private.slack_project_scope(j.id,actor,false)));
    if cardinality(scope_ids)=0 then return ignored; end if;
  end if;
  update app_private.slack_delivery_jobs set project_actor=actor where id=j.id;
  insert into app_private.project_absences(organization_id,person,starts_on,ends_on) values(p_org,actor,first_day,last_day)
    on conflict do nothing;
  select id into strict record_id from app_private.project_absences where organization_id=p_org and person=actor
    and starts_on=first_day and ends_on=last_day;

  for t in select i.* from app_private.work_items i
    join app_private.work_pipelines b on b.organization_id=i.organization_id and b.id=i.pipeline_id
    join lateral jsonb_array_elements(b.stages) s on s->>'id'=i.stage_id::text
    where i.organization_id=p_org and i.assignee_id=actor and i.deadline between first_day and last_day
      and i.kind='task' and not i.archived and not coalesce((s->>'completed')::boolean,false)
      and (scope_ids is null or b.id=any(scope_ids)) and app_private.work_role(p_org,actor,b.id) is not null
    order by i.deadline,i.id for update of i
  loop
    if exists(select from app_private.project_decision_state d where d.organization_id=p_org and d.item_id=t.id
      and d.state='open') then continue; end if;
    select * into previous from app_private.project_absence_impacts x where x.organization_id=p_org
      and x.absence_id=record_id and x.item_id=t.id and x.item_version=t.version order by x.request_id limit 1;
    if found then
      if previous.substitution is not null and exists(select from app_private.project_decision_state d
        where d.id=previous.substitution and d.state='changed') then
        perform app_private.propose_project_substitute(t,previous.extension);
      end if;
      continue;
    end if;
    select version into strict board_version from app_private.work_pipelines where organization_id=p_org and id=t.pipeline_id;
    request:=gen_random_uuid();
    proposal:=jsonb_build_object('action','simulate','itemId',t.id,'version',t.version,'boardVersion',board_version,
      'forecast',forecast,'reason','Indisponibilidade no vencimento. Proposta para o primeiro dia de trabalho após o período.');
    preview:=app_private.project_deadlines(p_org,actor,proposal);
    outcome:=app_private.project_deadlines(p_org,actor,proposal||jsonb_build_object('action','submit',
      'requestId',request,'reference',preview->>'reference'));
    insert into app_private.project_absence_impacts(organization_id,absence_id,item_id,item_version,request_id,extension)
      values(p_org,record_id,t.id,t.version,request,(outcome->>'decisionId')::uuid);
  end loop;
  perform app_private.route_project_decisions(p_org);
  return '{"state":"recorded"}';
end $$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$or d.action not in ('priority','copy','deadline')$old$,$new$or d.action not in ('priority','copy','deadline','substitute')$new$),
    ($old$  if d.action='deadline' then$old$,$new$  if d.action='substitute' then
    if decision='approve' then
      perform app_private.apply_project_substitute(task,d.id,p_actor);
      select * into strict task from app_private.work_items where organization_id=p_org and id=target;
      message:='Substituição aprovada para '||d.proposed||'. '||explanation;
    else
      message:='Substituição não aprovada. Responsável mantido. '||explanation;
    end if;
  elsif d.action='deadline' then$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_distribution(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$(select (e.command->>'until')::timestamptz from$old$,$new$greatest((select (a.ends_on+1)::timestamp at time zone 'America/Sao_Paulo'
          from app_private.project_absences a where a.organization_id=p_org and a.person=p.user_id
            and a.starts_on<=coalesce(due,(moment at time zone 'America/Sao_Paulo')::date)
          order by a.ends_on desc limit 1),(select (e.command->>'until')::timestamptz from$new$),
    ($old$limit 1) as unavailable$old$,$new$limit 1)) as unavailable$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_distribution'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

revoke all on function app_private.project_substitute(app_private.work_items),
  app_private.project_substitute_current(app_private.project_decisions,app_private.work_items),
  app_private.propose_project_substitute(app_private.work_items,uuid),
  app_private.after_absence_extension(),
  app_private.apply_project_substitute(app_private.work_items,uuid,uuid),
  app_private.project_absence(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_substitute(app_private.work_items),
  app_private.project_substitute_current(app_private.project_decisions,app_private.work_items),
  app_private.propose_project_substitute(app_private.work_items,uuid),
  app_private.after_absence_extension(),
  app_private.apply_project_substitute(app_private.work_items,uuid,uuid),
  app_private.project_absence(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
