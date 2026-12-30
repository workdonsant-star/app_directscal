-- As decisões e os anexos são os mesmos do painel e do Slack.
alter table app_private.project_decisions drop constraint project_decisions_action_check,
  drop constraint project_decisions_proposed_check,
  add constraint project_decisions_action_check check(
    (action='priority' and proposed in ('Baixa','Normal','Alta','Urgente')) or
    (action='copy' and proposed='Aprovar versão' and original is null));

create table app_private.project_copy_reviews (
  organization_id uuid not null, item_id uuid not null, attachment_id uuid not null,
  decision_id uuid primary key references app_private.project_decisions(id) on delete cascade,
  round_number integer not null check(round_number>0), submitted_version integer not null,
  comment_id uuid not null, moved boolean not null, released_version integer,
  unique(organization_id,item_id,round_number), unique(organization_id,item_id,attachment_id),
  foreign key(organization_id,item_id,attachment_id) references app_private.work_attachments,
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade
);
alter table app_private.project_copy_reviews enable row level security;
revoke all on app_private.project_copy_reviews from public,anon,authenticated,service_role;
grant select,insert,update(released_version) on app_private.project_copy_reviews to service_role;

create function app_private.copy_review_required(t app_private.work_items) returns boolean
language sql stable security invoker set search_path='' as $$
  select t.kind='task' and t.task_type in ('creative','vsl','creative_batch') and exists(
    select from app_private.work_pipelines b join app_private.project_pilots p on p.organization_id=b.organization_id
    where b.organization_id=t.organization_id and b.id=t.pipeline_id
      and ((app_private.editing_key(b.title)='copywriting' and 'write'=any(p.granted)) or exists(select from app_private.project_copy_reviews r
        where r.organization_id=t.organization_id and r.item_id=t.id)))
$$;

create function app_private.copy_approval(t app_private.work_items) returns uuid
language sql stable security invoker set search_path='' as $$
  select r.decision_id from app_private.project_copy_reviews r
    join app_private.project_decisions d on d.id=r.decision_id and d.organization_id=r.organization_id and d.item_id=r.item_id
    join app_private.work_pipelines b on b.organization_id=t.organization_id and b.id=t.pipeline_id
    join app_private.work_attachments f on f.organization_id=t.organization_id and f.item_id=t.id and f.id=r.attachment_id
    where r.organization_id=t.organization_id and r.item_id=t.id and d.action='copy' and d.answer='approve'
      and d.requester=t.assignee_id and f.author_id=d.requester and d.decided_by<>d.requester
      and d.board_version=b.version and t.version in (d.item_version,r.released_version)
      and r.round_number=(select max(k.round_number) from app_private.project_copy_reviews k
        where k.organization_id=t.organization_id and k.item_id=t.id)
$$;

-- Renomear uma etapa ocupada ou alterar o sinal de conclusão não substitui a entrega.
create function app_private.guard_copy_columns() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from app_private.work_items i
    join lateral jsonb_array_elements(old.stages) a on a->>'id'=i.stage_id::text
    join lateral jsonb_array_elements(new.stages) b on b->>'id'=i.stage_id::text
    where i.organization_id=old.organization_id and i.pipeline_id=old.id and not i.archived
      and not coalesce((a->>'completed')::boolean,false) and app_private.copy_review_required(i)
      and (coalesce((b->>'completed')::boolean,false) or (i.task_type<>'creative_batch'
        and app_private.editing_key(a->>'title') not in ('revisao','em revisao')
        and app_private.editing_key(b->>'title') in ('revisao','em revisao'))))
    then raise sqlstate 'PT409'; end if;
  return new;
end $$;
revoke all on function app_private.guard_copy_columns() from public,anon,authenticated;
grant execute on function app_private.guard_copy_columns() to service_role;
create trigger guard_copy_columns before update of stages on app_private.work_pipelines
  for each row when (old.stages is distinct from new.stages) execute function app_private.guard_copy_columns();

-- Todas as visualizações e as edições em lote passam por esta verificação.
create function app_private.guard_copy_stage() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  stage jsonb; approval uuid;
  mutable text[]:=array['stage_id','version','position','updated_at'];
begin
  if tg_op='UPDATE' and app_private.copy_review_required(old) and
    (old.task_type,old.kind,old.pipeline_id) is distinct from (new.task_type,new.kind,new.pipeline_id)
    then raise sqlstate 'PT422' using message='copy_review'; end if;
  if new.archived or not app_private.copy_review_required(new) then return new; end if;
  select s into stage from app_private.work_pipelines b cross join lateral jsonb_array_elements(b.stages) s
    where b.organization_id=new.organization_id and b.id=new.pipeline_id and s->>'id'=new.stage_id::text;
  if coalesce((stage->>'completed')::boolean,false) then
    if tg_op='INSERT' then raise sqlstate 'PT422' using message='copy_review'; end if;
    if new.task_type='creative_batch' then
      if not exists(select from app_private.work_items i where i.organization_id=new.organization_id and i.parent_id=new.id
        and i.task_type='creative' and not i.archived) or exists(select from app_private.work_items i
        where i.organization_id=new.organization_id and i.parent_id=new.id and i.task_type='creative'
          and not i.archived and app_private.copy_approval(i) is null)
        then raise sqlstate 'PT422' using message='copy_review'; end if;
    else
      approval:=app_private.copy_approval(old);
      if approval is null or (to_jsonb(new)-mutable) is distinct from (to_jsonb(old)-mutable)
        then raise sqlstate 'PT422' using message='copy_review'; end if;
      update app_private.project_copy_reviews set released_version=new.version where decision_id=approval;
    end if;
  elsif new.task_type<>'creative_batch' and app_private.editing_key(stage->>'title') in ('revisao','em revisao')
    and (tg_op='INSERT' or new.stage_id is distinct from old.stage_id)
    and not exists(select from app_private.project_decisions d join app_private.project_copy_reviews r on r.decision_id=d.id
      where d.organization_id=new.organization_id and d.item_id=new.id and d.item_version=new.version
        and d.requester=new.assignee_id and d.action='copy' and d.answer is null)
    then raise sqlstate 'PT422' using message='copy_material'; end if;
  return new;
end $$;
create trigger guard_copy_stage before insert or update on app_private.work_items
  for each row execute function app_private.guard_copy_stage();

create function app_private.guard_copy_transfer() returns trigger
language plpgsql security invoker set search_path='' as $$
declare t app_private.work_items;
begin
  if new.returned or (tg_op='UPDATE' and not old.returned) then return new; end if;
  select * into strict t from app_private.work_items where organization_id=new.organization_id and id=new.source_id for share;
  if not app_private.copy_review_required(t) or t.task_type='creative_batch' then return new; end if;
  insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)
    select f.organization_id,new.video_id,f.author_id,f.filename,f.media_type,f.content
      from app_private.project_copy_reviews r join app_private.work_attachments f
        on (f.organization_id,f.item_id,f.id)=(r.organization_id,r.item_id,r.attachment_id)
      where r.decision_id=app_private.copy_approval(t);
  if not found
    then raise sqlstate 'PT422' using message='copy_review'; end if;
  return new;
end $$;
create trigger guard_copy_transfer before insert or update of returned on app_private.work_transfers
  for each row execute function app_private.guard_copy_transfer();

-- O gatilho já copiou a versão aprovada. Os campos estruturados mantêm o mapeamento nativo.
do $migration$
declare
  definition text:=pg_get_functiondef('app_private.transfer_work(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$where organization_id=p_org and item_id=source.id;$old$,$new$where organization_id=p_org and item_id=source.id and (field_id is not null or not app_private.copy_review_required(source));$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em transfer_work'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$where organization_id=p_org and item_id=src.id;$old$,$new$where organization_id=p_org and item_id=src.id and (field_id is not null or src.task_type='creative_batch' or not app_private.copy_review_required(src));$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em create_work_edit'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

-- A delegação não abre anexos de uma esteira privada.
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

create function app_private.project_copy_review(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  request uuid:=(p_input->>'requestId')::uuid;
  file_id uuid:=(p_input->>'attachmentId')::uuid;
  board app_private.work_pipelines; task app_private.work_items; material app_private.work_attachments;
  ref uuid; responsible uuid; note uuid; old_review app_private.project_copy_reviews;
  review_stage jsonb; seq int; changed boolean; stage_before uuid; content text;
begin
  if p_input->>'action' is distinct from 'review' or request is null or file_id is null then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  select b.* into board from app_private.work_pipelines b join app_private.work_items i on i.organization_id=p_org and i.pipeline_id=b.id
    where b.organization_id=p_org and i.id=(p_input->>'id')::uuid for share of b;
  if not found or app_private.work_role(p_org,p_actor,board.id) is null then raise sqlstate 'PT403'; end if;
  select * into task from app_private.work_items where organization_id=p_org and pipeline_id=board.id
    and id=(p_input->>'id')::uuid and not archived for update;
  if not found or task.assignee_id is distinct from p_actor then raise sqlstate 'PT403'; end if;
  if not app_private.copy_review_required(task) or task.task_type not in ('creative','vsl') then raise sqlstate 'PT400'; end if;
  if board.version is distinct from (p_input->>'boardVersion')::int then raise sqlstate 'PT409'; end if;
  select r.* into old_review from app_private.project_copy_reviews r join app_private.project_decisions d
    on d.id=r.decision_id where d.organization_id=p_org and d.request_id=request and d.requester=p_actor;
  if found then
    if old_review.item_id<>task.id or old_review.attachment_id<>file_id
      or old_review.submitted_version is distinct from (p_input->>'version')::int then raise sqlstate 'PT409'; end if;
    return jsonb_build_object('commentId',old_review.comment_id,'moved',old_review.moved,'reviewId',old_review.decision_id);
  end if;
  if task.version is distinct from (p_input->>'version')::int or exists(select from jsonb_array_elements(board.stages) s
      where s->>'id'=task.stage_id::text and (s->>'completed')::boolean)
    or exists(select from app_private.project_team_events where organization_id=p_org and actor_id=p_actor and request_id=request)
    then raise sqlstate 'PT409'; end if;
  select * into material from app_private.work_attachments where organization_id=p_org and item_id=task.id
    and id=file_id and field_id is null and author_id=p_actor;
  if not found or exists(select from app_private.project_copy_reviews r
      where r.organization_id=p_org and r.item_id=task.id and r.attachment_id=file_id)
    then raise sqlstate 'PT422' using message='copy_material'; end if;
  select s into review_stage from jsonb_array_elements(board.stages) s
    where app_private.editing_key(s->>'title') in ('revisao','em revisao') and not coalesce((s->>'completed')::boolean,false)
      and (select count(*) from jsonb_array_elements(board.stages) e where app_private.editing_key(e->>'title') in ('revisao','em revisao')
        and not coalesce((e->>'completed')::boolean,false))=1;
  select person into responsible from app_private.project_heads(task) person order by person limit 1;
  if review_stage is null or responsible is null or responsible=p_actor then raise sqlstate 'PT422' using message='copy_reviewer'; end if;
  select coalesce(max(round_number),0)+1 into seq from app_private.project_copy_reviews where organization_id=p_org and item_id=task.id;
  stage_before:=task.stage_id;
  changed:=stage_before<>(review_stage->>'id')::uuid;
  content:='Copy enviada para revisão · versão '||seq||' · '||material.filename;
  insert into app_private.work_comments(organization_id,item_id,author_id,body) values(p_org,task.id,p_actor,content) returning id into note;
  insert into app_private.project_decisions(organization_id,request_id,requester,holder,item_id,item_version,board_version,
    action,original,proposed,reason,evidence,impact,expires_at)
    values(p_org,request,p_actor,responsible,task.id,task.version+1,board.version,'copy',null,'Aprovar versão',
      'Confira o texto, o briefing e os critérios da peça.',jsonb_build_object('stage',review_stage->>'title',
        'deadline',task.deadline,'attachmentId',file_id,'filename',material.filename,'round',seq),
      'A aprovação libera somente esta versão para a passagem a Vídeo. Solicitar ajuste devolve a peça ao autor.',
      case when app_private.work_role(p_org,responsible,board.id)='owner'
        then app_private.project_business_time(p_org,clock_timestamp(),120)+interval '24 hours'
        else clock_timestamp()+interval '24 hours' end) returning id into ref;
  insert into app_private.project_copy_reviews(organization_id,item_id,attachment_id,decision_id,round_number,submitted_version,comment_id,moved)
    values(p_org,task.id,file_id,ref,seq,task.version,note,changed);
  update app_private.work_items set version=version+1,stage_id=(review_stage->>'id')::uuid
    where organization_id=p_org and id=task.id returning * into task;
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
    values(p_org,task.id,task.version,p_actor,stage_before,task.stage_id,review_stage->>'title',false,to_jsonb(task)-'organization_id');
  insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
    values(p_org,task.id,note,1,p_actor,'create');
  perform app_private.route_project_decisions(p_org);
  return jsonb_build_object('commentId',note,'moved',changed,'reviewId',ref);
end $$;

create function app_private.respond_copy_review(p_org uuid,p_actor uuid,d app_private.project_decision_state,
  task app_private.work_items,board app_private.work_pipelines,decision text)
returns text language plpgsql security invoker set search_path='' as $$
declare
  destination jsonb; previous uuid:=task.stage_id;
  result text:='Copy · versão '||(d.evidence->>'round')||' · ';
begin
  if app_private.work_role(p_org,p_actor,board.id) is null or p_actor=d.requester or not app_private.copy_review_required(task)
    then raise sqlstate 'PT403'; end if;
  perform from app_private.project_copy_reviews r join app_private.work_attachments f
      on f.organization_id=r.organization_id and f.item_id=r.item_id and f.id=r.attachment_id
    where r.organization_id=p_org and r.item_id=task.id and r.decision_id=d.id and f.author_id=d.requester
      and r.attachment_id=(d.evidence->>'attachmentId')::uuid and d.item_version=task.version and d.board_version=board.version
      and not exists(select from app_private.project_copy_reviews z where z.organization_id=p_org and z.item_id=task.id
        and z.round_number>r.round_number);
  if not found then raise sqlstate 'PT409'; end if;
  if decision='approve' then return result||'Aprovada · '; end if;
  select s into destination from jsonb_array_elements(board.stages) with ordinality a(s,n)
    where not coalesce((s->>'completed')::boolean,false) and app_private.editing_key(s->>'title') not in ('revisao','em revisao')
    order by (app_private.editing_key(s->>'title') in ('ajuste','ajustes','em ajuste')) desc,n limit 1;
  if not found then raise sqlstate 'PT409'; end if;
  update app_private.work_items set version=version+1,stage_id=(destination->>'id')::uuid
    where organization_id=p_org and id=task.id returning * into task;
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
    values(p_org,task.id,task.version,p_actor,previous,task.stage_id,destination->>'title',false,to_jsonb(task)-'organization_id');
  return result||case when decision='adjust' then 'Ajuste solicitado' else 'Recusada' end||' · Critério pendente · ';
end $$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$or d.action<>'priority'
    or d.original is distinct from task.priority$old$,$new$or d.action not in ('priority','copy')
    or (d.action='priority' and d.original is distinct from task.priority)$new$),
    ($old$  if decision='approve' then
    update app_private.work_items set priority$old$,$new$  if d.action='copy' then
    message:=app_private.respond_copy_review(p_org,p_actor,d,task,board,decision)||explanation;
    select * into strict task from app_private.work_items where organization_id=p_org and id=target;
  elsif decision='approve' then
    update app_private.work_items set priority$new$),
    ($old$  message:='Prioridade '$old$,$new$  if d.action='priority' then message:='Prioridade '$new$),
    ($old$else 'Ajuste solicitado, prioridade mantida' end||' · '||explanation;$old$,$new$else 'Ajuste solicitado, prioridade mantida' end||' · '||explanation; end if;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_team(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$i.title,i.code,i.batch,i.ad,i.hook,stage->>'title'$old$,$new$i.title,i.code,i.batch,i.ad,i.hook,
          coalesce(i.task_type in ('creative','vsl') and app_private.copy_review_required(i),false) as "copyReview",
          stage->>'title'$new$),
    ($old$  select * into entry from app_private.project_team_events$old$,$new$  if op='deliver' and app_private.copy_review_required(task) and task.task_type in ('creative','vsl')
    then raise sqlstate 'PT422' using message='copy_material'; end if;
  if exists(select from app_private.project_decisions d where d.organization_id=p_org and d.request_id=(p_input->>'requestId')::uuid
    and d.requester=p_actor and d.action='copy') then raise sqlstate 'PT409'; end if;
  select * into entry from app_private.project_team_events$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_team'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_reply(uuid,uuid,boolean)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$ answer:=btrim(j.question->>'text');$old$,$new$ answer:=btrim(j.question->>'text');
 if app_private.copy_review_required(task) and task.task_type in ('creative','vsl') and
   (answer~*'^revis[aãÃ]o ' or (upper(answer)='CONFIRMO' and c.decision='revisao')) then
   return 'Envie a versão em Hoje pelo botão Entregar. O revisor precisa abrir o anexo privado da peça.';
 end if;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_reply'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

revoke all on function app_private.copy_review_required(app_private.work_items),app_private.copy_approval(app_private.work_items),
  app_private.guard_copy_stage(),app_private.guard_copy_transfer(),app_private.project_copy_review(uuid,uuid,jsonb),
  app_private.respond_copy_review(uuid,uuid,app_private.project_decision_state,app_private.work_items,app_private.work_pipelines,text)
  from public,anon,authenticated;
grant execute on function app_private.copy_review_required(app_private.work_items),app_private.copy_approval(app_private.work_items),
  app_private.guard_copy_stage(),app_private.guard_copy_transfer(),app_private.project_copy_review(uuid,uuid,jsonb),
  app_private.respond_copy_review(uuid,uuid,app_private.project_decision_state,app_private.work_items,app_private.work_pipelines,text)
  to service_role;
notify pgrst,'reload schema';
