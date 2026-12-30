-- O dono autoriza separadamente a leitura de relatos espontâneos em cada canal.
alter table app_private.project_slack_channels add column allow_progress boolean not null default false;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_slack_channel(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$grantor,allow_orders)$old$,$new$grantor,allow_orders,allow_progress)$new$),
    ($old$p_input->'orders' is not distinct from 'true'::jsonb)$old$,$new$p_input->'orders' is not distinct from 'true'::jsonb,
      p_input->'progress' is not distinct from 'true'::jsonb)$new$),
    ($old$allow_orders=excluded.allow_orders,authorized_at$old$,$new$allow_orders=excluded.allow_orders,allow_progress=excluded.allow_progress,authorized_at$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_slack_channel'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.enqueue_slack_delivery(text,text,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if v_org is null then return null; end if;$old$,$new$if v_org is null then return null; end if;
  if p_question->>'kind'='ambient' and not exists(
    select from app_private.project_slack_channels c
    join app_private.slack_identity_links l on l.organization_id=c.organization_id and l.slack_team_id=c.team_id
      and l.slack_user_id=p_question->>'userId'
    join public.organization_members m on m.organization_id=c.organization_id and m.id=c.grantor and m.role='cliente'
    where c.organization_id=v_org and c.team_id=p_team_id and c.channel_id=p_question->>'channel' and c.allow_progress
      and c.authorized_at<=to_timestamp((p_question->>'ts')::double precision)
      and app_private.work_role(v_org,l.user_id,c.pipeline_id) is not null
      and app_private.project_allowed(v_org,array['panel','read','write','contact','integration'])
  ) then return null; end if;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em enqueue_slack_delivery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.order_sender(uuid,uuid,uuid)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$j.question->>'kind'='mention' and j.question->>'threadTs' is not null$old$,$new$j.question->>'kind' in ('mention','ambient','thread_reply') and j.question->>'threadTs' is not null$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em order_sender'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_order(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$sender:=app_private.order_sender(p_org,request,lease);$old$,$new$if exists(select from app_private.slack_delivery_jobs where id=request and question->>'kind' not in ('direct','mention'))
      then raise sqlstate 'PT403'; end if;
    sender:=app_private.order_sender(p_org,request,lease);$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_order'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

create table app_private.project_slack_progress_events (
  organization_id uuid not null, team_id text not null, channel_id text not null, message_ts text not null,
  job_id uuid not null unique references app_private.slack_delivery_jobs(id) on delete cascade,
  actor_id uuid not null, thread_ts text not null, reported_at timestamptz not null,
  choices jsonb not null, statement text not null check(length(statement) between 1 and 1900),
  item_id uuid, comment_id uuid, clarified_by uuid unique references app_private.slack_delivery_jobs(id),
  recorded_at timestamptz, skipped_contact uuid unique references app_private.project_contacts(id) on delete set null,
  primary key(organization_id,team_id,channel_id,message_ts),
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade,
  foreign key(organization_id,actor_id) references public.organization_members(organization_id,user_id) on delete cascade,
  check((item_id is null)=(comment_id is null))
);
create index project_progress_threads on app_private.project_slack_progress_events
  (organization_id,team_id,channel_id,thread_ts,reported_at desc);
alter table app_private.project_slack_progress_events enable row level security;
revoke all on app_private.project_slack_progress_events from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_slack_progress_events to service_role;

create function app_private.project_slack_progress(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  j app_private.slack_delivery_jobs; ref app_private.project_slack_progress_events;
  actor uuid; room text; stamp text; root text; reported timestamptz; pipelines uuid[]; origin timestamptz;
  report text:=p_input->>'statement'; choices jsonb:=p_input->'items'; rows_now jsonb; chosen jsonb; receipt jsonb;
  ignored jsonb:='{"state":"ignored"}'; skipped jsonb:='{"state":"skip"}';
begin
  select * into j from app_private.slack_delivery_jobs where organization_id=p_org and id=(p_input->>'job')::uuid for update;
  if not found or j.question->>'kind' not in ('ambient','direct','mention','thread_reply') then raise sqlstate 'PT403'; end if;
  room:=j.question->>'channel'; stamp:=j.question->>'ts'; root:=coalesce(j.question->>'threadTs',stamp);
  if j.status<>'processando' or j.lease_id is distinct from (p_input->>'lease')::uuid
    or j.lease_until<=clock_timestamp() then raise sqlstate 'PT403'; end if;
  if stamp!~'^[0-9]{1,10}\.[0-9]{1,6}$' then return skipped; end if;
  reported:=to_timestamp(stamp::double precision);
  if reported>clock_timestamp()+interval '1 minute' then return skipped; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||'/'||j.team_id||'/'||room||'/'||root,949));
  select * into ref from app_private.project_slack_progress_events e where e.organization_id=p_org and e.team_id=j.team_id
    and e.channel_id=room and e.message_ts=stamp;
  if found then
    if ref.job_id<>j.id then return ignored; end if;
    return case when ref.comment_id is null then '{"state":"ask"}'::jsonb else '{"state":"recorded"}'::jsonb end;
  end if;
  if exists(select from app_private.project_slack_progress_events e
    join app_private.slack_delivery_jobs cl on cl.id=e.clarified_by where e.organization_id=p_org and e.team_id=j.team_id
    and e.channel_id=room and cl.question->>'ts'=stamp) then return ignored; end if;
  if root<>stamp then
    select * into ref from app_private.project_slack_progress_events e where e.organization_id=p_org and e.team_id=j.team_id
      and e.channel_id=room and e.thread_ts=root and e.comment_id is null and e.reported_at>clock_timestamp()-interval '24 hours'
      order by e.reported_at desc limit 1 for update;
    if found and not exists(select from app_private.slack_delivery_jobs sent where sent.id=ref.job_id
      and sent.delivered_ts is not null and sent.delivered_ts::numeric<stamp::numeric
      and sent.question->>'userId'=j.question->>'userId') then return ignored; end if;
  end if;
  if ref.job_id is null and report is null then
    if exists(select from app_private.project_slack_progress_events e where e.organization_id=p_org and e.team_id=j.team_id
      and e.channel_id=room and e.thread_ts=root and e.clarified_by is not null and j.question->>'text' not like '%?%'
      and e.reported_at>clock_timestamp()-interval '24 hours') then return ignored; end if;
    return skipped;
  end if;
  actor:=app_private.order_sender(p_org,j.id,(p_input->>'lease')::uuid);
  if actor is null or (ref.job_id is not null and actor<>ref.actor_id) or (j.project_actor is not null and actor<>j.project_actor)
    or not app_private.project_allowed(p_org,array['panel','read','write','contact','integration'])
    then return ignored; end if;
  origin:=coalesce(ref.reported_at,reported);
  if j.question->>'kind'<>'direct' then
    select array_agg(c.pipeline_id order by c.pipeline_id) into pipelines from app_private.project_slack_channels c
      where c.organization_id=p_org and c.team_id=j.team_id and c.channel_id=room and c.allow_progress
        and c.authorized_at<=origin and c.pipeline_id=any(app_private.slack_project_scope(j.id,actor,false));
    if pipelines is null then return ignored; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'version',i.version,'boardVersion',b.version,
      'batch',i.batch,'ad',i.ad,'code',i.code,'offer',o.title) order by i.id),'[]') into rows_now
    from app_private.work_items i
    join app_private.work_pipelines b on b.organization_id=p_org and b.id=i.pipeline_id
    left join app_private.work_items o on o.organization_id=p_org and o.id=i.offer_id and not o.archived
      and (pipelines is null or o.pipeline_id=any(pipelines)) and app_private.work_role(p_org,actor,o.pipeline_id) is not null
    where i.organization_id=p_org and i.kind='task' and i.assignee_id=actor and not i.archived
      and (pipelines is null or i.pipeline_id=any(pipelines)) and app_private.work_role(p_org,actor,i.pipeline_id) is not null
      and exists(select from jsonb_array_elements(b.stages) s where s->>'id'=i.stage_id::text and not coalesce((s->>'completed')::boolean,false))
      and exists(select from app_private.work_events e where e.organization_id=p_org and e.item_id=i.id
        and e.version=i.version and e.recorded_at<=origin)
      and (ref.job_id is null or ref.choices @> jsonb_build_array(jsonb_build_object('id',i.id,'version',i.version,'boardVersion',b.version)));
  if rows_now='[]'::jsonb or (ref.job_id is not null and jsonb_array_length(rows_now)<>jsonb_array_length(ref.choices)) then return ignored; end if;
  if p_input->>'action'='read' then
    return jsonb_build_object('state','match','items',rows_now,'pending',ref.job_id,'actor',actor);
  end if;
  if p_input->>'action' is distinct from 'save' or p_actor is distinct from actor or (p_input->>'pending')::uuid is distinct from ref.job_id
    or choices is null or jsonb_array_length(choices)=0 or not rows_now @> choices
    or exists(select from jsonb_array_elements(choices) r where not (r ?& array['id','version','boardVersion']))
    or not app_private.project_allowed(p_org,array['write','contact','integration']) then raise sqlstate 'PT403'; end if;
  if ref.job_id is null then
    if coalesce(length(report),0) not between 1 and 1900 or strpos(j.question->>'text',report)=0 then raise sqlstate 'PT400'; end if;
    insert into app_private.project_slack_progress_events
      (organization_id,team_id,channel_id,message_ts,job_id,actor_id,thread_ts,reported_at,choices,statement)
      values(p_org,j.team_id,room,stamp,j.id,actor,root,reported,choices,report) returning * into ref;
    update app_private.slack_delivery_jobs set project_actor=actor,project_scope=pipelines where id=j.id;
    if jsonb_array_length(choices)>1 then return '{"state":"ask"}'; end if;
  end if;
  if jsonb_array_length(choices)<>1 then raise sqlstate 'PT409'; end if;
  chosen:=choices->0;
  receipt:=app_private.project_team(p_org,actor,chosen||jsonb_build_object('action','progress',
    'requestId',ref.job_id,'text',ref.statement));
  update app_private.project_slack_progress_events set comment_id=(receipt->>'commentId')::uuid,item_id=(chosen->>'id')::uuid,
    recorded_at=clock_timestamp(),clarified_by=nullif(j.id,ref.job_id) where job_id=ref.job_id;
  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||p_org::text,0));
  with next_contact as (
    select c.id from app_private.project_contacts c
    left join app_private.slack_delivery_jobs send on send.id=c.job_id
    where c.organization_id=p_org and c.item_id=(chosen->>'id')::uuid and c.item_version=(chosen->>'version')::int
      and c.board_version=(chosen->>'boardVersion')::int and c.state in ('agendado','fila')
      and send.send_started_at is null and send.delivered_ts is null
      and (c.scheduled_at at time zone 'America/Sao_Paulo')::date=(origin at time zone 'America/Sao_Paulo')::date
      and (c.scheduled_at>=origin or c.state='fila')
      and lower(c.question)~'(andamento|progresso|como (está|esta|vai|anda)|avanço|status)'
      and lower(c.question)!~'(link|evidência|arquivo|aprova|revisão)'
      and (lower(c.question)!~'(bloqueio|impedimento|obstáculo)' or lower(ref.statement)~'(sem (bloqueio|impedimento|obstáculo)|bloquead|impedimento)')
      and (lower(c.question)!~'(próximo|proximo) passo' or lower(ref.statement)~'(agora|vou |próximo passo)')
      and not exists(select from app_private.project_slack_progress_events e where e.skipped_contact=c.id)
    order by c.scheduled_at,c.id limit 1 for update of c
  )
  update app_private.project_slack_progress_events set skipped_contact=next_contact.id from next_contact where job_id=ref.job_id;
  update app_private.project_contacts set state='dispensado'
    where state='fila' and id=(select skipped_contact from app_private.project_slack_progress_events where job_id=ref.job_id);
  return '{"state":"recorded"}';
end $$;
revoke all on function app_private.project_slack_progress(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_slack_progress(uuid,uuid,jsonb) to service_role;

-- A série calcula o próximo horário antes de dispensar a ocorrência já respondida.
do $migration$
declare
  definition text:=pg_get_functiondef('app_private.schedule_projects()'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$   insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question)$old$,$new$   if exists(select from app_private.project_slack_progress_events e
       where e.organization_id=c.organization_id and e.skipped_contact=c.id)
       and (c.schedule_id is null or latest=c.scheduled_at) then
     update app_private.project_contacts set state='dispensado' where id=c.id;
     continue;
   end if;
   insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question)$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em schedule_projects'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

create function app_private.guard_progress_contact() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||old.organization_id::text,0));
  if exists(select from app_private.project_contacts c where c.organization_id=old.organization_id
    and c.job_id=old.id and c.state='dispensado') then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger guard_progress_contact before update of send_started_at on app_private.slack_delivery_jobs
  for each row when(old.question->>'kind'='projeto' and old.send_started_at is null and new.send_started_at is not null)
  execute function app_private.guard_progress_contact();
revoke all on function app_private.guard_progress_contact() from public,anon,authenticated;
grant execute on function app_private.guard_progress_contact() to service_role;
notify pgrst,'reload schema';
