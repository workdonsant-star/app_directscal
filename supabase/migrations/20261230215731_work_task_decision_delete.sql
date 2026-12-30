set local lock_timeout='5s';

-- A confirmação vale só para a árvore efetivamente removida, após separar peças entregues.
create function app_private.delete_work_tree(p_org uuid,p_actor uuid,p_board uuid,p_task uuid,p_version int,p_confirm_decisions boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  board app_private.work_pipelines;
  src app_private.work_items;
  role_name text;
  revision int;
  ids jsonb;
  piece app_private.work_items;
  stage jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  select * into board from app_private.work_pipelines where organization_id=p_org and id=p_board for update;
  role_name:=app_private.work_role(p_org,p_actor,p_board);
  if board.id is null or role_name is null or (p_task is null and role_name<>'owner') then raise sqlstate 'PT403'; end if;
  if p_task is null then
    revision:=board.version;
  else
    select * into src from app_private.work_items where organization_id=p_org and pipeline_id=p_board and id=p_task for update;
    if src.id is null then raise sqlstate 'PT403'; end if;
    if src.kind<>'task' then raise sqlstate 'PT400'; end if;
    revision:=src.version;
  end if;
  if revision is distinct from p_version then raise sqlstate 'PT409'; end if;
  perform from app_private.work_items where organization_id=p_org and pipeline_id=p_board
    and (p_task is null or id=p_task or parent_id=p_task) order by id for update;
  -- A fila de Ads é derivada da produção. Preserve a peça já entregue ao remover sua mãe.
  for piece in select i.* from app_private.work_items i
    left join app_private.work_transfers t on t.organization_id=p_org and t.video_id=i.id
    where i.organization_id=p_org and i.pipeline_id=p_board and i.task_type='creative'
      and (p_task is null or i.parent_id=p_task)
      and (t.video_id is not null or app_private.editing_key(board.title)='video')
      and not coalesce(t.returned,false)
      and exists(select from jsonb_array_elements(board.stages) s where (s->>'id')::uuid=i.stage_id and (s->>'completed')::boolean)
  loop
    if p_task is null then raise sqlstate 'PT409'; end if;
    update app_private.work_items set version=version+1,parent_id=null where organization_id=p_org and id=piece.id returning * into piece;
    select s into stage from jsonb_array_elements(board.stages) s where (s->>'id')::uuid=piece.stage_id;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      values(p_org,piece.id,piece.version,p_actor,piece.stage_id,piece.stage_id,stage->>'title',true,to_jsonb(piece)-'organization_id');
  end loop;
  select coalesce(jsonb_object_agg(id,true),'{}') into ids from app_private.work_items
    where organization_id=p_org and pipeline_id=p_board and (p_task is null or id=p_task or parent_id=p_task);
  if exists(select from app_private.work_comments where organization_id=p_org and decision_offer_id is not null
      and (ids ? decision_offer_id::text or ((p_task is null or p_confirm_decisions is not true) and ids ? item_id::text)))
    or exists(select from app_private.project_contacts where organization_id=p_org and ids ? item_id::text)
    or exists(select from app_private.work_items where organization_id=p_org and not (ids ? id::text)
      and (ids ? offer_id::text or ids ? product_id::text))
    then raise sqlstate 'PT409'; end if;
  if p_task is null then
    delete from app_private.work_pipelines where organization_id=p_org and id=p_board;
  else
    delete from app_private.work_items where organization_id=p_org and pipeline_id=p_board
      and (id=p_task or parent_id=p_task);
  end if;
  return jsonb_build_object('id',coalesce(p_task,p_board),'version',revision);
end $$;
revoke all on function app_private.delete_work_tree(uuid,uuid,uuid,uuid,int,boolean) from public,anon,authenticated;
grant execute on function app_private.delete_work_tree(uuid,uuid,uuid,uuid,int,boolean) to service_role;

-- Esteiras e chamadas antigas continuam protegidas.
create or replace function app_private.delete_work_tree(p_org uuid,p_actor uuid,p_board uuid,p_task uuid,p_version int)
returns jsonb language sql security invoker set search_path='' as $$
  select app_private.delete_work_tree(p_org,p_actor,p_board,p_task,p_version,false)
$$;

do $migration$
declare
  writer text:=pg_get_functiondef('app_private.write_editing_items(uuid,uuid,jsonb)'::regprocedure);
  original text:=$call$received:=app_private.delete_work_tree(p_org,p_actor,(cmd->>'pipelineId')::uuid,
        (cmd->>'id')::uuid,(cmd->>'version')::int);$call$;
begin
  if strpos(writer,original)=0 then raise exception 'Exclusão em lote incompatível'; end if;
  execute replace(writer,original,$call$received:=app_private.delete_work_tree(p_org,p_actor,(cmd->>'pipelineId')::uuid,
        (cmd->>'id')::uuid,(cmd->>'version')::int,cmd->'confirmDecisions'='true'::jsonb);$call$);
end $migration$;
