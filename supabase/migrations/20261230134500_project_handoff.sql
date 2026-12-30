-- Um recebimento em Vídeo por versão de copy aprovada. Reenvios usam o mesmo par nativo.
create table app_private.project_handoffs (
  decision_id uuid primary key references app_private.project_copy_reviews on delete cascade,
  organization_id uuid not null, source_id uuid not null, destination uuid not null, source_version int not null,
  editor uuid not null, deadline date not null, choice jsonb not null,
  video_id uuid, video_version int, file_id uuid, received_at timestamptz, returned_at timestamptz, completed_at timestamptz,
  unique(organization_id,source_id,source_version),
  foreign key(organization_id,source_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,video_id,file_id) references app_private.work_attachments,
  foreign key(organization_id,destination) references app_private.work_pipelines on delete cascade,
  check(num_nonnulls(returned_at,completed_at)<=1)
);
create unique index one_delivery_per_piece on app_private.project_handoffs(organization_id,source_id) where returned_at is null;
create index handoff_by_video on app_private.project_handoffs(organization_id,video_id,received_at desc);
alter table app_private.project_handoffs enable row level security;
revoke all on app_private.project_handoffs from public,anon,authenticated,service_role;
grant select,insert,update(video_id,video_version,file_id,received_at,returned_at,completed_at)
  on app_private.project_handoffs to service_role;

-- A autorização interna existe somente durante a criação síncrona deste par.
-- Não há alteração de participantes nem de work_role.
create function app_private.creating_edit(tenant uuid,actor uuid,board uuid,source_item uuid,offer uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select actor='00000000-0000-4000-8000-000000000008' and exists(
    select from app_private.project_handoffs h
      join app_private.work_items s on s.organization_id=h.organization_id and s.id=h.source_id
    where h.organization_id=tenant and h.destination=board and h.received_at is null
      and (source_item is null or source_item in (s.id,s.parent_id))
      and (offer is null or offer=s.offer_id) and h.decision_id=app_private.copy_approval(s))
$$;

-- Sem indicação, exige experiência nessa oferta e nesse formato. A fila não inclui a própria edição em ajuste.
create function app_private.choose_editor(src app_private.work_items,dest uuid,due date,existing uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with candidates as (
    select p.user_id,stats.*,rules.*,exists(
      select from app_private.work_pipelines b cross join lateral jsonb_array_elements(b.properties) f
      where b.organization_id=p.organization_id and b.id=src.pipeline_id and f->>'type'='person'
        and app_private.editing_key(f->>'title')='editor' and src.properties->(f->>'id') ? p.user_id::text
    ) as nominated
    from app_private.work_participants p
    cross join lateral (
      select count(*) filter(where t.done and t.offer_id=src.offer_id and t.task_type=src.task_type) as matching,
        count(*) filter(where not t.done) as workload,
        count(*) filter(where not t.done and t.deadline<=due) as due_first
      from app_private.capacity_tasks t where t.organization_id=p.organization_id and t.pipeline_id=p.pipeline_id
        and t.assignee_id=p.user_id and t.id is distinct from existing
    ) stats
    cross join lateral (
      select coalesce(bool_or(g.value->>'type'='exclude'),false) as excluded,
        coalesce(bool_or(g.value->>'type'='prefer'),false) as preferred,
        coalesce(jsonb_agg(g.event_id order by g.event_id),'[]') as revision
      from app_private.project_guidance_current g where g.organization_id=p.organization_id and g.pipeline_id=dest
        and g.value->>'personId'=p.user_id::text and (g.offer_id is null or g.offer_id=src.offer_id)
        and (g.task_type is null or g.task_type=src.task_type) and g.batch_id is null
    ) rules
    where p.organization_id=src.organization_id and p.pipeline_id=dest and p.role='member'
      and p.user_id<>src.assignee_id and app_private.work_role(p.organization_id,p.user_id,dest)='member'
      and coalesce((select (e.command->>'until')::timestamptz<=statement_timestamp() from app_private.project_distribution_events e
        where e.organization_id=p.organization_id and e.pipeline_id=dest and e.command->>'action'='availability'
          and e.command->>'personId'=p.user_id::text order by e.recorded_at desc limit 1),true)
      and not exists(select from app_private.project_absences a where a.organization_id=p.organization_id and a.person=p.user_id
        and a.starts_on<=due and a.ends_on>=(statement_timestamp() at time zone 'America/Sao_Paulo')::date)
      and not exists(select from app_private.project_capacity_cases c where c.organization_id=p.organization_id and c.person=p.user_id
        and c.category='overload' and c.expires_at>statement_timestamp() and c.resolution is null)
  )
  select jsonb_build_object('id',user_id,'matching',matching,'open',workload,'dueFirst',due_first,'revision',revision,
    'reason',case when nominated then 'indication' when preferred then 'guidance' else 'experience' end)
    from candidates where not excluded and (nominated or preferred or matching>0)
    order by nominated desc,preferred desc,due_first,matching desc,workload,user_id limit 1
$$;

-- O autor técnico movimenta somente as duas tarefas vinculadas. A decisão guarda o revisor humano.
create function app_private.handoff_stage(t app_private.work_items,actor uuid,finished boolean,adjustment boolean,assigned uuid,
  brief text default null) returns app_private.work_items language plpgsql security invoker set search_path='' as $$
declare dest jsonb; saved app_private.work_items;
begin
  select s into dest from app_private.work_pipelines b cross join lateral jsonb_array_elements(b.stages) with ordinality a(s,n)
    where b.organization_id=t.organization_id and b.id=t.pipeline_id and coalesce((s->>'completed')::boolean,false)=finished
      and (finished or app_private.editing_key(s->>'title') not in ('revisao','em revisao','pausado','pausada'))
    order by (app_private.editing_key(s->>'title') in ('ajuste','ajustes','em ajuste'))=adjustment desc,n limit 1;
  if not found then raise sqlstate 'PT422' using message='video'; end if;
  update app_private.work_items set stage_id=(dest->>'id')::uuid,version=version+1,assignee_id=assigned,
    description=coalesce(brief,t.description)
    where organization_id=t.organization_id and id=t.id and version=t.version and not archived returning * into saved;
  if not found then raise sqlstate 'PT409'; end if;
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
    values(t.organization_id,t.id,saved.version,actor,t.stage_id,saved.stage_id,dest->>'title',finished,to_jsonb(saved)-'organization_id');
  return saved;
end $$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if src.id is null or app_private.work_role(p_org,p_actor,src.pipeline_id) is null
   or app_private.work_role(p_org,p_actor,p_dest) is null then$old$,$new$if src.id is null or (not app_private.creating_edit(p_org,p_actor,p_dest,src.id,src.offer_id)
   and (app_private.work_role(p_org,p_actor,src.pipeline_id) is null or app_private.work_role(p_org,p_actor,p_dest) is null)) then$new$),
    ($old$and not o.archived and app_private.work_role(p_org,p_actor,o.pipeline_id) is not null)$old$,$new$and not o.archived and (app_private.work_role(p_org,p_actor,o.pipeline_id) is not null
      or app_private.creating_edit(p_org,p_actor,p_dest,src.id,o.id)))$new$),
    ($old$ target_id:=(app_private.write_work_items$old$,$new$ if app_private.creating_edit(p_org,p_actor,p_dest,src.id,src.offer_id) then
   select editor into assigned from app_private.project_handoffs where organization_id=p_org
     and source_id=src.id and received_at is null;
 end if;
 target_id:=(app_private.write_work_items$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em create_work_edit'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.write_work_items(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if app_private.work_role(p_org,p_actor,board) is null then raise sqlstate 'PT403'; end if;$old$,$new$if app_private.work_role(p_org,p_actor,board) is null and not (cmd->>'action'='create' and cmd->>'kind'='task'
      and app_private.creating_edit(p_org,p_actor,board,null,(cmd->>'offerId')::uuid)) then raise sqlstate 'PT403'; end if;$new$),
    ($old$and i.kind='offer' and (not i.archived or i.id=old_item.offer_id)
          and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null$old$,$new$and i.kind='offer' and (not i.archived or i.id=old_item.offer_id)
          and (app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
            or app_private.creating_edit(p_org,p_actor,board,null,i.id))$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em write_work_items'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.guard_copy_transfer()'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$declare t app_private.work_items;$old$,$new$declare t app_private.work_items; file uuid; ticket uuid;$new$),
    ($old$  insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)$old$,$new$  ticket:=app_private.copy_approval(t);
  if ticket is not null and not exists(select from app_private.project_handoffs h
    where h.decision_id=ticket and h.received_at is null and h.source_id=t.id)
    then raise sqlstate 'PT422' using message='handoff'; end if;
  insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)$new$),
    ($old$where r.decision_id=app_private.copy_approval(t);$old$,$new$where r.decision_id=ticket returning id into file;$new$),
    ($old$then raise sqlstate 'PT422' using message='copy_review'; end if;
  return new;$old$,$new$then raise sqlstate 'PT422' using message='copy_review'; end if;
  update app_private.project_handoffs set video_id=new.video_id,file_id=file where decision_id=ticket;
  return new;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em guard_copy_transfer'; end if;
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
    ($old$or src.task_type='creative_batch' or not app_private.copy_review_required(src)$old$,$new$or (src.task_type='creative_batch' and p_actor<>'00000000-0000-4000-8000-000000000008') or not app_private.copy_review_required(src)$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em create_work_edit'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

create function app_private.release_edits(tenant uuid,ticket uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare
  agent constant uuid:='00000000-0000-4000-8000-000000000008';
  src app_private.work_items; base app_private.work_items; piece app_private.work_items; video app_private.work_items;
  boards uuid[]; dest uuid; grouped boolean; batch_edit uuid; previous uuid; review uuid; due date; selection jsonb;
  after_id uuid; note uuid; body text; calendar jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(tenant::text,23));
  if not app_private.project_allowed(tenant,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  if exists(select from app_private.project_handoffs where organization_id=tenant and decision_id=ticket and received_at is not null)
    then return 'sent'; end if;
  select i.* into src from app_private.project_copy_reviews r join app_private.work_items i
    on i.organization_id=r.organization_id and r.item_id=i.id
    where r.organization_id=tenant and r.decision_id=ticket and not i.archived and i.task_type in ('creative','vsl')
      and app_private.copy_approval(i)=ticket for update of i;
  if not found then return 'changed'; end if;
  select array_agg(id) into boards from app_private.work_pipelines where organization_id=tenant and app_private.editing_key(title)='video';
  if coalesce(cardinality(boards),0)<>1 or src.pipeline_id=boards[1] then return 'setup'; end if;
  dest:=boards[1];
  perform from app_private.work_pipelines where organization_id=tenant and id in (src.pipeline_id,dest) order by id for update;
  select * into base from app_private.work_items where organization_id=tenant and id=src.parent_id for update;
  if base.archived or not exists(select from app_private.work_items where organization_id=tenant and id=src.offer_id
      and kind='offer' and not archived) then return 'changed'; end if;
  grouped:=src.task_type='creative' and base.id is not null and base.task_type='creative_batch' and not exists(
    select from app_private.work_editing_modes where organization_id=tenant and pipeline_id=src.pipeline_id and mode='individual');
  if grouped then
    select video_id into batch_edit from app_private.work_transfers where organization_id=tenant and source_id=base.id;
    if batch_edit is null and exists(select from app_private.work_items i where i.organization_id=tenant and i.parent_id=base.id
        and i.task_type='creative' and not i.archived and app_private.copy_approval(i) is null)
      then return 'waiting'; end if;
  end if;
  -- Uma falha de preparação desfaz toda a leva e preserva a aprovação humana para nova tentativa.
  begin
    for piece in select t.* from app_private.work_items t where t.organization_id=tenant and not t.archived
        and (t.id=src.id or (grouped and batch_edit is null and t.parent_id=base.id and t.task_type='creative'))
        order by t.id for update
    loop
      review:=app_private.copy_approval(piece);
      if review is null then raise sqlstate 'PT409'; end if;
      if exists(select from app_private.project_handoffs h where h.decision_id=review and h.received_at is not null) then continue; end if;
      select i.* into video from app_private.work_transfers w join app_private.work_items i on i.organization_id=w.organization_id and i.id=w.video_id
        where w.organization_id=tenant and w.source_id=piece.id for update of i;
      if video.id is not null and (video.archived or video.pipeline_id<>dest or not exists(select from app_private.work_transfers
        where organization_id=tenant and source_id=piece.id and returned)) then raise sqlstate 'PT409'; end if;
      due:=case when video.id is not null then video.deadline when piece.deadline is not null or piece.schedule->>'startOn' is not null
        then piece.deadline else base.deadline end;
      calendar:=case when video.id is not null then video.schedule when piece.deadline is not null or piece.schedule->>'startOn' is not null
        then piece.schedule else base.schedule end;
      if due is null or due+coalesce((calendar->>'dueTime')::time,time '23:59:59')<=statement_timestamp() at time zone 'America/Sao_Paulo'
        then raise sqlstate 'PT422' using message='date'; end if;
      selection:=app_private.choose_editor(piece,dest,due,video.id);
      if selection is null then raise sqlstate 'PT422' using message='editor'; end if;
      if app_private.capacity_blocked(tenant,piece.id) or (base.id is not null and app_private.capacity_blocked(tenant,base.id))
        then raise sqlstate 'PT422' using message='dependency'; end if;
      insert into app_private.project_handoffs(decision_id,organization_id,source_id,source_version,destination,editor,deadline,choice)
        values(review,tenant,piece.id,piece.version,dest,(selection->>'id')::uuid,due,selection);
      piece:=app_private.handoff_stage(piece,agent,true,false,piece.assignee_id);
      if grouped and batch_edit is null then
        batch_edit:=app_private.create_work_edit(tenant,agent,base.id,dest,null);
      end if;
      previous:=video.assignee_id;
      if video.id is null then
        after_id:=app_private.create_work_edit(tenant,agent,piece.id,dest,batch_edit);
        select * into strict video from app_private.work_items where organization_id=tenant and id=after_id;
      else
        video:=app_private.handoff_stage(video,agent,false,false,(selection->>'id')::uuid,
          coalesce(nullif(piece.description,''),base.description,''));
        update app_private.work_transfers set returned=false,history=history||jsonb_build_object(
          'action','send','at',clock_timestamp(),'actorId',agent,'reason',null)
          where organization_id=tenant and source_id=piece.id and returned;
        if not found then raise sqlstate 'PT409'; end if;
      end if;
      if video.assignee_id is distinct from (selection->>'id')::uuid or video.deadline is distinct from due then raise sqlstate 'PT409'; end if;
      update app_private.project_handoffs set received_at=clock_timestamp(),video_version=video.version
        where decision_id=review and video_id=video.id and file_id is not null;
      if not found then raise sqlstate 'PT409'; end if;
      if previous=video.assignee_id then
        perform app_private.project_emit(video,agent,video.assignee_id,'handoff','edicao/'||review);
      end if;
      select 'Copy aprovada · versão '||r.round_number||' · '||f.filename||' · edição recebida em Vídeo.' into strict body
        from app_private.project_copy_reviews r join app_private.work_attachments f
          on (f.organization_id,f.item_id,f.id)=(r.organization_id,r.item_id,r.attachment_id) where r.decision_id=review;
      insert into app_private.work_comments(organization_id,item_id,author_id,body)
        values(tenant,video.id,agent,body) returning id into note;
      insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
        values(tenant,video.id,note,1,agent,'create');
    end loop;
    if grouped and not exists(select from app_private.capacity_tasks where organization_id=tenant and id=base.id and done)
      then perform app_private.handoff_stage(base,agent,true,false,base.assignee_id); end if;
    return 'sent';
  exception when sqlstate 'PT422' then
    return case when sqlerrm in ('date','editor','dependency') then sqlerrm else 'setup' end;
  when sqlstate 'PT409' then return 'changed';
  end;
end $$;

alter table app_private.project_copy_reviews add column delivery text
  check(delivery in ('waiting','sent','changed','date','editor','setup','dependency','returned','completed'));
grant update(delivery) on app_private.project_copy_reviews to service_role;
alter table app_private.project_team_events drop constraint project_team_events_action_check,
  add check(action in ('progress','help','deliver','returnEdit','finishEdit'));

create function app_private.attempt_delivery(tenant uuid,ticket uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare outcome text;
begin
  outcome:=app_private.release_edits(tenant,ticket);
  update app_private.project_copy_reviews set delivery=outcome where organization_id=tenant and decision_id=ticket
    and coalesce(delivery,'') not in ('sent','returned','completed');
  if outcome='sent' then
    update app_private.project_copy_reviews r set delivery='sent' from app_private.project_handoffs h
      where h.organization_id=tenant and r.decision_id=h.decision_id and h.received_at is not null
        and h.returned_at is null and h.completed_at is null and r.delivery is distinct from 'sent';
  end if;
end $$;

create function app_private.dispatch_approval() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform app_private.attempt_delivery(new.organization_id,new.id);
  return new;
end $$;
create trigger dispatch_approval after update of answer on app_private.project_decisions
  for each row when(old.answer is null and new.action='copy' and new.answer='approve')
  execute function app_private.dispatch_approval();

create function app_private.track_handoff() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  h app_private.project_handoffs; note uuid;
  agent constant uuid:='00000000-0000-4000-8000-000000000008';
begin
  if tg_table_name='work_transfers' then
    update app_private.project_handoffs set returned_at=clock_timestamp() where organization_id=new.organization_id
      and video_id=new.video_id and returned_at is null and completed_at is null returning * into h;
    if found then
      update app_private.project_copy_reviews set delivery='returned' where decision_id=h.decision_id;
      insert into app_private.work_comments(organization_id,item_id,author_id,body)
        values(h.organization_id,h.source_id,agent,'Devolução de Vídeo · '||(new.history->-1->>'reason')) returning id into note;
      insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
        values(h.organization_id,h.source_id,note,1,agent,'create');
    elsif exists(select from app_private.project_handoffs where organization_id=new.organization_id
      and video_id=new.video_id and completed_at is not null) then raise sqlstate 'PT409'; end if;
  elsif new.completed then
    select * into h from app_private.project_handoffs where organization_id=new.organization_id
      and video_id=new.item_id order by received_at desc limit 1;
    if not found then return new; end if;
    if h.returned_at is not null or new.snapshot->>'assignee_id' is null or app_private.capacity_blocked(h.organization_id,h.video_id)
      then raise sqlstate 'PT422' using message='returned'; end if;
    if h.completed_at is null then
      update app_private.project_handoffs set completed_at=new.recorded_at where decision_id=h.decision_id;
      update app_private.project_copy_reviews set delivery='completed' where decision_id=h.decision_id;
      insert into app_private.work_comments(organization_id,item_id,author_id,body)
        values(h.organization_id,h.source_id,agent,'Edição concluída em Vídeo. Nenhum teste de mídia foi iniciado.') returning id into note;
      insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
        values(h.organization_id,h.source_id,note,1,agent,'create');
    end if;
  else
    update app_private.project_handoffs set completed_at=null where organization_id=new.organization_id
      and video_id=new.item_id and completed_at is not null returning * into h;
    if found then update app_private.project_copy_reviews set delivery='sent' where decision_id=h.decision_id; end if;
  end if;
  return new;
end $$;
create trigger track_edit_return after update of returned on app_private.work_transfers
  for each row when(new.returned and not old.returned) execute function app_private.track_handoff();
create trigger track_edit_completion after insert on app_private.work_events
  for each row execute function app_private.track_handoff();

-- Os eventos da atribuição, da aprovação e da devolução já avisam cada responsável.
create function app_private.deduplicate_handoff() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.kind in ('approved','handoff','adjust') and exists(select from app_private.project_handoffs h
    where h.organization_id=new.organization_id and (h.source_id=new.item_id or h.video_id=new.item_id)
      and (h.received_at is null or (new.kind='adjust' and h.source_id=new.item_id and h.returned_at is null
        and new.actor_id='00000000-0000-4000-8000-000000000008' and new.event_key not like 'passagem/%')))
    then return null; end if;
  return new;
end $$;
create trigger deduplicate_handoff before insert on app_private.project_notices
  for each row execute function app_private.deduplicate_handoff();

create function app_private.project_handoff(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  op text:=p_input->>'action'; target uuid:=(p_input->>'id')::uuid; request uuid:=(p_input->>'requestId')::uuid;
  entry app_private.project_team_events; pair app_private.work_transfers; src app_private.work_items; video app_private.work_items;
  board app_private.work_pipelines; reason text:=btrim(p_input->>'text'); message text;
  agent constant uuid:='00000000-0000-4000-8000-000000000008';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  if not app_private.project_allowed(p_org,array['panel','read','write']) or p_actor is null then raise sqlstate 'PT403'; end if;
  if request is null or op is null then raise sqlstate 'PT400'; end if;
  if op='retryEdit' then
    if p_input->>'channel' is distinct from 'panel' or not exists(select from app_private.project_decision_state d
      where d.organization_id=p_org and d.id=target and d.action='copy' and d.answer='approve' and d.decided_by=p_actor
        and app_private.work_role(p_org,p_actor,d.pipeline_id) in ('owner','leader')) then raise sqlstate 'PT403'; end if;
    perform app_private.attempt_delivery(p_org,target);
    return jsonb_build_object('state','answered','id',target);
  end if;
  if op not in ('returnEdit','finishEdit') or coalesce(length(reason),0) not between 3 and 500 then raise sqlstate 'PT400'; end if;
  select * into video from app_private.work_items where organization_id=p_org and id=target and not archived for update;
  if not found or video.assignee_id is distinct from p_actor or app_private.work_role(p_org,p_actor,video.pipeline_id) is null
    then raise sqlstate 'PT403'; end if;
  message:=(case op when 'returnEdit' then 'Devolução para Copywriting' else 'Edição concluída' end)||' · '||reason;
  select * into entry from app_private.project_team_events where organization_id=p_org and actor_id=p_actor and request_id=request;
  if found then
    if entry.item_id<>target or entry.action<>op or entry.item_version is distinct from (p_input->>'version')::int
      or entry.board_version is distinct from (p_input->>'boardVersion')::int or not exists(select from app_private.work_comments
        where organization_id=p_org and item_id=target and id=entry.comment_id and body=message) then raise sqlstate 'PT409'; end if;
    return jsonb_build_object('commentId',entry.comment_id,'moved',true);
  end if;
  select * into board from app_private.work_pipelines where organization_id=p_org and id=video.pipeline_id for share;
  select * into pair from app_private.work_transfers where organization_id=p_org and video_id=target and not returned for update;
  if not found or video.version is distinct from (p_input->>'version')::int or board.version is distinct from (p_input->>'boardVersion')::int
    or not exists(select from app_private.project_handoffs h where h.organization_id=p_org and h.video_id=target
      and h.received_at is not null and h.returned_at is null and h.completed_at is null)
    or not exists(select from app_private.capacity_tasks t where t.organization_id=p_org and t.id=target and not t.done)
    then raise sqlstate 'PT409'; end if;
  if op='returnEdit' then
    select * into src from app_private.work_items where organization_id=p_org and id=pair.source_id and not archived for update;
    if not found or app_private.work_role(p_org,src.assignee_id,src.pipeline_id) is null then raise sqlstate 'PT409'; end if;
    perform app_private.handoff_stage(src,agent,false,true,src.assignee_id);
    update app_private.work_transfers set returned=true,history=history||jsonb_build_object(
      'action','return','at',clock_timestamp(),'actorId',p_actor,'reason',reason) where organization_id=p_org and video_id=target;
    perform app_private.handoff_stage(video,p_actor,false,true,p_actor);
  else
    perform app_private.handoff_stage(video,p_actor,true,false,p_actor);
  end if;
  insert into app_private.work_comments(organization_id,item_id,author_id,body)
    values(p_org,target,p_actor,message) returning id into entry.comment_id;
  insert into app_private.project_team_events values(p_org,p_actor,request,target,video.version,board.version,entry.comment_id,op,true);
  insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
    values(p_org,target,entry.comment_id,1,p_actor,'create');
  return jsonb_build_object('commentId',entry.comment_id,'moved',true);
end $$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$  if op='list' then$old$,$new$  if op='retryEdit' then return app_private.project_handoff(p_org,p_actor,p_input); end if;
  if op='list' then$new$),
    ($old$else v.evidence end,'itemId'$old$,$new$when v.action='copy' and v.answer='approve' then
        v.evidence||jsonb_build_object('delivery',(select r.delivery from app_private.project_copy_reviews r where r.decision_id=v.id),
        'canRetry',v.decided_by=p_actor and app_private.work_role(p_org,p_actor,v.pipeline_id) in ('leader','owner'))
        else v.evidence end,'itemId'$new$)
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
    ($old$coalesce(i.assignee_id=p_actor,false) as mine$old$,$new$case when i.assignee_id=p_actor then (
            select jsonb_build_object('round',r.round_number,'attachmentId',h.file_id,'filename',f.filename,
              'receivedAt',h.received_at,'returned',h.returned_at is not null,'completedAt',h.completed_at)
              from app_private.project_handoffs h join app_private.project_copy_reviews r on r.decision_id=h.decision_id
              join app_private.work_attachments f on (f.organization_id,f.item_id,f.id)=(h.organization_id,h.video_id,h.file_id)
              where h.organization_id=i.organization_id and h.video_id=i.id order by h.received_at desc limit 1) end as editing,
          coalesce(i.assignee_id=p_actor,false) as mine$new$),
    ($old$or exists(select from app_private.work_transfers w join visible v on v.id=w.source_id$old$,$new$or exists(select from app_private.work_transfers w$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_team'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

revoke all on function app_private.creating_edit(uuid,uuid,uuid,uuid,uuid),
  app_private.choose_editor(app_private.work_items,uuid,date,uuid),
  app_private.handoff_stage(app_private.work_items,uuid,boolean,boolean,uuid,text),
  app_private.release_edits(uuid,uuid),
  app_private.attempt_delivery(uuid,uuid),
  app_private.dispatch_approval(),
  app_private.track_handoff(),
  app_private.deduplicate_handoff(),
  app_private.project_handoff(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.creating_edit(uuid,uuid,uuid,uuid,uuid),
  app_private.choose_editor(app_private.work_items,uuid,date,uuid),
  app_private.handoff_stage(app_private.work_items,uuid,boolean,boolean,uuid,text),
  app_private.release_edits(uuid,uuid),
  app_private.attempt_delivery(uuid,uuid),
  app_private.dispatch_approval(),
  app_private.track_handoff(),
  app_private.deduplicate_handoff(),
  app_private.project_handoff(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
