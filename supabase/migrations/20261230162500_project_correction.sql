-- A leitura da atividade continua vinculada à tarefa original. O acompanhamento
-- usa a associação efetiva, que só pode mudar uma vez e com recibo.
alter table app_private.project_quality_corrections add column source_comment uuid, add column target_comment uuid;
create unique index corrected_progress_source on app_private.project_quality_corrections(organization_id,source_comment);

create function app_private.guard_progress_link() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.item_id is not null and (old.item_id,old.comment_id) is distinct from (new.item_id,new.comment_id)
    and not exists(select from app_private.project_quality_corrections x where x.organization_id=old.organization_id
      and x.action_id=old.job_id and x.actor=old.actor_id and x.source_id=old.item_id and x.source_comment=old.comment_id
      and x.target_id=new.item_id and x.target_comment=new.comment_id)
    then raise sqlstate 'PT409'; end if;
  return new;
end $$;
create trigger guard_progress_link before update of item_id,comment_id on app_private.project_slack_progress_events
  for each row execute function app_private.guard_progress_link();
revoke all on function app_private.guard_progress_link() from public,anon,authenticated;
grant execute on function app_private.guard_progress_link() to service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.work_conversation(uuid,uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if current_comment.deleted_at is not null$old$,$new$if exists(select from app_private.project_slack_progress_events e where e.organization_id=p_org
        and e.item_id=p_item and e.comment_id=current_comment.id) then raise sqlstate 'PT409'; end if;
      if current_comment.deleted_at is not null$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em work_conversation'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.visible_project_actions(uuid,uuid)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$s.job_id,s.item_id,(choice$old$,$new$s.job_id,coalesce(x.source_id,s.item_id),(choice$new$),
    ($old$project_slack_progress_events s cross$old$,$new$project_slack_progress_events s
    left join app_private.project_quality_corrections x on x.organization_id=s.organization_id and x.action_id=s.job_id
    cross$new$),
    ($old$s.item_id::text=choice$old$,$new$coalesce(x.source_id,s.item_id)::text=choice$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em visible_project_actions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_quality(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$'response',c.public_response$old$,$new$'correction',(select jsonb_build_object('id',x.target_id,'title',x.target_title,'version',x.target_version,'at',x.created_at)
      from app_private.project_quality_corrections x join app_private.work_items t on t.organization_id=p_org and t.id=x.target_id
      where x.organization_id=p_org and x.protocol=c.protocol and not t.archived
        and app_private.work_role(p_org,p_actor,t.pipeline_id) is not null),
    'response',c.public_response$new$),
    ($old$    select * into report from app_private.project_quality_cases c where c.organization_id=p_org
      and c.reporter=p_actor and c.channel=origin and c.request_id=request;$old$,
    $new$    if origin='slack' and p_input->>'operationType'='correction' then
      perform pg_advisory_xact_lock(hashtextextended(p_org::text||event::text||p_actor::text,62));
    end if;
    select * into report from app_private.project_quality_cases c where c.organization_id=p_org
      and c.reporter=p_actor and c.channel=origin and (c.request_id=request
        or (origin='slack' and p_input->>'operationType'='correction' and c.action_id=event
          and c.item_version=source.item_version and c.reason=feedback))
      order by (c.request_id=request) desc,c.created_at desc limit 1;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_quality'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

create function app_private.project_correction(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  event_id uuid:=(p_input->>'actionId')::uuid;
  original app_private.project_slack_progress_events;
  board app_private.work_pipelines;
  source app_private.work_items;
  dest app_private.work_items;
  existing app_private.project_quality_corrections;
  ticket app_private.project_quality_cases;
  ref uuid:=(p_input->>'protocol')::uuid;
  requested uuid:=(p_input->>'targetId')::uuid;
  actor_job uuid:=(p_input->>'requestId')::uuid;
  from_id uuid; v integer; b integer; options jsonb; current_state jsonb; result jsonb;
  preview boolean:=p_input->>'operation'='preview';
  marker uuid;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  if p_input->>'channel'='slack' then
    if app_private.order_sender(p_org,actor_job,(p_input->>'leaseId')::uuid) is distinct from p_actor
      or not app_private.project_allowed(p_org,array['integration','contact'])
      or not exists(select from app_private.slack_delivery_jobs j where j.organization_id=p_org and j.id=actor_job
        and j.project_actor=p_actor and j.question->>'kind'='direct' and j.question->>'channel' ~ '^D[A-Za-z0-9]+$')
      then raise sqlstate 'PT403'; end if;
  elsif p_input->>'channel' is distinct from 'panel' then raise sqlstate 'PT400'; end if;
  if preview is null or (not preview and (p_input->>'operation'<>'move' or ref is null or requested is null))
    then raise sqlstate 'PT400'; end if;
  select * into original from app_private.project_slack_progress_events e where e.organization_id=p_org
    and e.job_id=event_id and e.actor_id=p_actor and e.recorded_at is not null for update;
  if not found then raise sqlstate 'PT403'; end if;
  select * into existing from app_private.project_quality_corrections x where x.organization_id=p_org and x.action_id=event_id;
  from_id:=coalesce(existing.source_id,original.item_id);
  select (choice->>'version')::int,(choice->>'boardVersion')::int into strict v,b
    from jsonb_array_elements(original.choices) choice where choice->>'id'=from_id::text;
  select p.* into board from app_private.work_pipelines p join app_private.work_items i
    on i.organization_id=p.organization_id and i.pipeline_id=p.id where p.organization_id=p_org and i.id=from_id for share of p;
  if not found or app_private.work_role(p_org,p_actor,board.id) is null then raise sqlstate 'PT403'; end if;
  if not preview then
    select * into ticket from app_private.project_quality_cases c where c.organization_id=p_org and c.protocol=ref
      and c.reporter=p_actor and c.action_id=event_id and c.item_id=from_id and c.item_version=v
      and c.snapshot->>'kind'='progress' for share;
    if not found then raise sqlstate 'PT403'; end if;
    if v is distinct from (p_input->>'version')::int or from_id is distinct from (p_input->>'itemId')::uuid
      then raise sqlstate 'PT409'; end if;
    perform from app_private.work_items where organization_id=p_org and id in (from_id,requested) order by id for update;
  end if;
  select * into source from app_private.work_items i where i.organization_id=p_org and i.id=from_id
    and i.pipeline_id=board.id and not i.archived;
  if not found then raise sqlstate 'PT403'; end if;
  current_state:=jsonb_build_object('id',source.id,'title',source.title,'version',source.version);
  if existing.protocol is not null then
    if not exists(select from app_private.work_items i where i.organization_id=p_org and i.id=existing.target_id
      and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null) then raise sqlstate 'PT403'; end if;
    if not preview and (existing.protocol,existing.target_id,existing.target_version)
      is distinct from (ref,requested,(p_input->>'targetVersion')::int) then raise sqlstate 'PT409'; end if;
    return jsonb_build_object('source',current_state,'state','corrected','protocol',existing.protocol,
      'target',jsonb_build_object('id',existing.target_id,'title',existing.target_title,'version',existing.target_version));
  end if;
  if (source.version,board.version,source.assignee_id) is distinct from (v,b,p_actor)
    or not exists(select from jsonb_array_elements(board.stages) s where s->>'id'=source.stage_id::text
      and not coalesce((s->>'completed')::boolean,false))
    or not exists(select from app_private.work_comments c where c.organization_id=p_org and c.item_id=source.id
      and c.id=original.comment_id and c.deleted_at is null and c.version=1 and c.author_id=p_actor
      and c.body='Andamento · '||original.statement) then
    if preview then return jsonb_build_object('state','changed','source',current_state); end if;
    raise sqlstate 'PT409';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'version',i.version)
    order by i.title,i.id),'[]') into options from app_private.work_items i
    where i.organization_id=p_org and i.pipeline_id=board.id and i.kind='task' and not i.archived
      and i.id<>source.id and i.assignee_id=p_actor and i.task_type=source.task_type
      and i.offer_id is not distinct from source.offer_id and i.parent_id is not distinct from source.parent_id
      and i.batch is not distinct from source.batch and (preview or i.id=requested)
      and exists(select from jsonb_array_elements(board.stages) s where s->>'id'=i.stage_id::text
        and not coalesce((s->>'completed')::boolean,false));
  if preview then
    return jsonb_build_object('source',current_state,'state','ready','targets',options);
  end if;
  if options='[]' then raise sqlstate 'PT403'; end if;
  select * into strict dest from app_private.work_items where organization_id=p_org and id=requested;
  if dest.version is distinct from (p_input->>'targetVersion')::int then raise sqlstate 'PT409'; end if;

  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||p_org::text,0));
  result:=app_private.project_team(p_org,p_actor,jsonb_build_object('action','progress','text',original.statement,
    'id',dest.id,'version',dest.version,'boardVersion',board.version,'requestId',gen_random_uuid()));
  insert into app_private.project_quality_corrections(organization_id,protocol,action_id,actor,source_id,
    source_version,target_id,target_version,source_title,target_title,source_comment,target_comment)
    values(p_org,ref,event_id,p_actor,from_id,v,dest.id,dest.version,source.title,dest.title,
      original.comment_id,(result->>'commentId')::uuid);
  update app_private.project_slack_progress_events set item_id=dest.id,comment_id=(result->>'commentId')::uuid,
    skipped_contact=null where organization_id=p_org and job_id=event_id;

  -- A origem mantém a trilha, mas não conta como avanço nem dispensa a próxima pergunta.
  update app_private.work_comments set body=null,deleted_at=clock_timestamp(),version=version+1
    where organization_id=p_org and item_id=from_id and id=original.comment_id and version=1;
  if not found then raise sqlstate 'PT409'; end if;
  insert into app_private.work_comments(organization_id,item_id,author_id,body)
    values(p_org,from_id,'00000000-0000-4000-8000-000000000008','Andamento transferido para '||dest.title||'.')
    returning id into marker;
  insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
    values(p_org,from_id,original.comment_id,2,p_actor,'delete'),(p_org,from_id,marker,1,p_actor,'create');
  return jsonb_build_object('source',current_state,'state','corrected','protocol',ref,'target',options->0);
end $$;
revoke all on function app_private.project_correction(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_correction(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
