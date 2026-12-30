-- Os registros de Hoje apontam para o comentário original. Não duplicam a evidência.
create table app_private.project_team_events (
  organization_id uuid not null, actor_id uuid not null, request_id uuid not null, item_id uuid not null,
  item_version integer not null, board_version integer not null, comment_id uuid not null,
  action text not null check(action in ('progress','help','deliver')), moved boolean not null,
  primary key(organization_id,actor_id,request_id),
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade
);
alter table app_private.project_team_events enable row level security;
revoke all on app_private.project_team_events from public,anon,authenticated,service_role;
grant select,insert on app_private.project_team_events to service_role;

create function app_private.project_team(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_input->>'action';
  entry app_private.project_team_events;
  task app_private.work_items;
  board app_private.work_pipelines;
  review jsonb;
  message_body text;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  if op='read' then
    return (
      with boards as materialized (
        select id,title,version,stages from app_private.work_pipelines where organization_id=p_org
          and app_private.work_role(p_org,p_actor,id) is not null
      ), visible as materialized (
        select i.id,i.pipeline_id as "pipelineId",b.title as pipeline,b.version as "boardVersion",i.version,
          i.title,i.code,i.batch,i.ad,i.hook,stage->>'title' as stage,coalesce((stage->>'completed')::boolean,false) as done,
          coalesce(i.assignee_id=p_actor,false) as mine,i.deadline,i.schedule->>'dueTime' as "dueTime",i.priority
        from app_private.work_items i join boards b on b.id=i.pipeline_id
        join lateral jsonb_array_elements(b.stages) stage on stage->>'id'=i.stage_id::text
        where i.organization_id=p_org and i.kind='task' and not i.archived
      ), links as (
        select distinct on (l.item_id,l.target_id) l.item_id,l.target_id,l.linked
          from app_private.work_task_links l join visible v on v.id=l.item_id and v.mine and not v.done
          join visible d on d.id=l.target_id and not d.done
          where l.organization_id=p_org order by l.item_id,l.target_id,l.version desc
      )
      select jsonb_build_object('readAt',statement_timestamp(),'canWrite',app_private.project_allowed(p_org,array['panel','read','write']),
        'timeZone',coalesce((select time_zone from app_private.routine_contact_policies where organization_id=p_org
          order by revision desc limit 1),'America/Sao_Paulo'),
        'tasks',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('blocked',
          exists(select from links l where l.item_id=t.id and l.linked)
          or exists(select from app_private.work_transfers w join visible v on v.id=w.source_id
            where w.organization_id=p_org and w.video_id=t.id and w.returned))
          order by t.title,t.id) from visible t),'[]'))
    );
  end if;
  if not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  if op is null or op not in ('progress','help','deliver') or coalesce(length(btrim(p_input->>'text')),0) not between 1 and 1900
    or (op='deliver' and not app_private.valid_project_review('revisão '||(p_input->>'text'))) then raise sqlstate 'PT400'; end if;
  message_body:=(case op when 'progress' then 'Andamento' when 'help' then 'Pedido de ajuda' else 'Entrega para revisão' end)
    ||' · '||(p_input->>'text');
  select p.* into board from app_private.work_pipelines p join app_private.work_items i
    on i.organization_id=p.organization_id and i.pipeline_id=p.id
    where p.organization_id=p_org and i.id=(p_input->>'id')::uuid for share of p;
  if not found or app_private.work_role(p_org,p_actor,board.id) is null then raise sqlstate 'PT403'; end if;
  select * into task from app_private.work_items where organization_id=p_org and id=(p_input->>'id')::uuid
    and kind='task' and not archived and assignee_id=p_actor and pipeline_id=board.id for update;
  if not found then raise sqlstate 'PT409'; end if;
  select * into entry from app_private.project_team_events where organization_id=p_org and actor_id=p_actor
    and request_id=(p_input->>'requestId')::uuid;
  if found then
    if entry.item_id<>task.id or entry.action<>op or entry.item_version<>(p_input->>'version')::int
      or entry.board_version<>(p_input->>'boardVersion')::int or not exists(select from app_private.work_comments
        where organization_id=p_org and item_id=task.id and id=entry.comment_id and body=message_body)
      then raise sqlstate 'PT409'; end if;
  else
    if task.version is distinct from (p_input->>'version')::int or board.version is distinct from (p_input->>'boardVersion')::int
      or not exists(select from jsonb_array_elements(board.stages) stage where stage->>'id'=task.stage_id::text
        and not coalesce((stage->>'completed')::boolean,false)) then raise sqlstate 'PT409'; end if;
    if op='deliver' then
      select stage into review from jsonb_array_elements(board.stages) stage
        where lower(btrim(stage->>'title')) in ('revisão','em revisão') and not coalesce((stage->>'completed')::boolean,false)
        and (select count(*) from jsonb_array_elements(board.stages) s where lower(btrim(s->>'title')) in ('revisão','em revisão')
          and not coalesce((s->>'completed')::boolean,false))=1;
    end if;
    entry.moved:=review is not null and task.stage_id<>(review->>'id')::uuid;
    if entry.moved then
      update app_private.work_items set stage_id=(review->>'id')::uuid,version=version+1 where organization_id=p_org and id=task.id;
      insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
        select p_org,i.id,i.version,p_actor,task.stage_id,i.stage_id,review->>'title',false,to_jsonb(i)-'organization_id'
          from app_private.work_items i where i.organization_id=p_org and i.id=task.id;
    end if;
    insert into app_private.work_comments(organization_id,item_id,author_id,body)
      values(p_org,task.id,p_actor,message_body) returning id into entry.comment_id;
    insert into app_private.project_team_events values(p_org,p_actor,(p_input->>'requestId')::uuid,task.id,task.version,
      board.version,entry.comment_id,op,entry.moved);
    insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
      values(p_org,task.id,entry.comment_id,1,p_actor,'create');
  end if;
  return jsonb_build_object('commentId',entry.comment_id,'moved',entry.moved);
end $$;
revoke all on function app_private.project_team(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_team(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
