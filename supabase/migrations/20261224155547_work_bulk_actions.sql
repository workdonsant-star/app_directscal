set local lock_timeout='5s';

alter function app_private.write_editing_items(uuid,uuid,jsonb) rename to write_items_before_bulk;
create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  operation text:=p_commands->0->>'action';
  cmd jsonb;
  item app_private.work_items;
  board app_private.work_pipelines;
  target uuid;
  result jsonb:='[]';
  received jsonb;
begin
  if not exists(select from jsonb_array_elements(p_commands) c where c->>'action' in ('delete','adStatus')) then
    return app_private.write_items_before_bulk(p_org,p_actor,p_commands);
  end if;
  if operation not in ('delete','adStatus') or jsonb_array_length(p_commands)>100
    or exists(select from jsonb_array_elements(p_commands) c where c->>'action' is distinct from operation
      or c->>'pipelineId' is null or c->>'version' is null)
    or (select count(distinct (c->>'id')::uuid) from jsonb_array_elements(p_commands) c)<>jsonb_array_length(p_commands)
    then raise sqlstate 'PT400'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  perform from app_private.work_pipelines where organization_id=p_org
    and id in (select (c->>'pipelineId')::uuid from jsonb_array_elements(p_commands) c)
    order by id for update;
  if exists(select from jsonb_array_elements(p_commands) c
    where app_private.work_role(p_org,p_actor,(c->>'pipelineId')::uuid) is null)
    then raise sqlstate 'PT403'; end if;
  perform from app_private.work_items where organization_id=p_org
    and id in (select (c->>'id')::uuid from jsonb_array_elements(p_commands) c)
    order by id for update;

  -- Quando a seleção contém mãe e filha, conferir e excluir a filha explicitamente primeiro.
  -- Cada exclusão conserva as proteções de vínculos e de peças já entregues.
  for cmd in
    select c from jsonb_array_elements(p_commands) with ordinality a(c,n)
    left join app_private.work_items i on i.organization_id=p_org and i.pipeline_id=(c->>'pipelineId')::uuid
      and i.id=(c->>'id')::uuid
    order by (operation='delete' and i.parent_id is not null) desc,n
  loop
    if operation='delete' then
      received:=app_private.delete_work_tree(p_org,p_actor,(cmd->>'pipelineId')::uuid,
        (cmd->>'id')::uuid,(cmd->>'version')::int);
    else
      select * into board from app_private.work_pipelines where organization_id=p_org and id=(cmd->>'pipelineId')::uuid;
      select * into item from app_private.work_items where organization_id=p_org and pipeline_id=board.id and id=(cmd->>'id')::uuid;
      if not found then raise sqlstate 'PT403'; end if;
      if app_private.editing_key(board.title)='trafego' and not exists(
        select from app_private.work_transfers where organization_id=p_org and (video_id=item.id or source_id=item.id)
      ) then
        if item.archived or item.kind<>'task' or coalesce(item.task_type,'') not in ('operational','creative')
          or item.version is distinct from (cmd->>'version')::int then raise sqlstate 'PT409'; end if;
        select (array_agg((stage->>'id')::uuid))[1] into target from jsonb_array_elements(board.stages) stage
          where stage->>'title'=cmd->>'status' having count(*)=1;
        if target is null then raise sqlstate 'PT409'; end if;
        received:=app_private.write_items_before_bulk(p_org,p_actor,jsonb_build_array(jsonb_build_object(
          'action','update','pipelineId',board.id,'id',item.id,'version',item.version,'stageId',target,
          'title',item.title,'description',item.description,'kind',item.kind,'taskType',item.task_type,
          'offerId',item.offer_id,'assigneeId',item.assignee_id,'deadline',item.deadline,'priority',item.priority)))->0;
      else
        received:=app_private.write_items_before_bulk(p_org,p_actor,jsonb_build_array(cmd))->0;
      end if;
    end if;
    result:=result || jsonb_build_array(received);
  end loop;
  return (select jsonb_agg(r order by n) from jsonb_array_elements(p_commands) with ordinality a(c,n)
    join jsonb_array_elements(result) r on (r->>'id')::uuid=(c->>'id')::uuid);
end $$;
revoke all on function app_private.write_editing_items(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.write_editing_items(uuid,uuid,jsonb) to service_role;
