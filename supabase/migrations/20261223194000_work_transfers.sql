-- O mesmo par de cartões é reutilizado em todos os ciclos de revisão.
create function app_private.transfer_work(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb;
  sending boolean;
  current_item app_private.work_items;
  source app_private.work_items;
  video app_private.work_items;
  link app_private.work_transfers;
  dest uuid;
  source_stage uuid;
  video_stage uuid;
  receipt jsonb;
  result jsonb:='[]';
  payload jsonb;
begin
  -- Serializa os pares de uma organização e mantém a mesma ordem dos locks das edições.
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 23));
  perform from app_private.work_pipelines where organization_id=p_org order by id for share;
  perform from app_private.work_items i where i.organization_id=p_org and exists(
    select from jsonb_array_elements(p_commands) c
    left join app_private.work_transfers t on t.organization_id=p_org and (c->>'id')::uuid in (t.source_id,t.video_id)
    where i.id in ((c->>'id')::uuid,t.source_id,t.video_id)
  ) order by i.id for update;
  for cmd in select value from jsonb_array_elements(p_commands) loop
    sending:=cmd->>'action'='send';
    select * into current_item from app_private.work_items where organization_id=p_org
      and pipeline_id=(cmd->>'pipelineId')::uuid and id=(cmd->>'id')::uuid;
    if current_item.id is null or app_private.work_role(p_org,p_actor,current_item.pipeline_id) is null
      then raise sqlstate 'PT403'; end if;
    if current_item.kind<>'task' or current_item.task_type not in ('creative','vsl') or current_item.offer_id is null
      then raise sqlstate 'PT400'; end if;
    select * into link from app_private.work_transfers where organization_id=p_org
      and current_item.id in (source_id,video_id);
    if link.source_id is not null then
      select * into source from app_private.work_items where organization_id=p_org and id=link.source_id;
      select * into video from app_private.work_items where organization_id=p_org and id=link.video_id;
      dest:=video.pipeline_id;
      if (sending and (current_item.id<>source.id or dest<>(cmd->>'destination')::uuid))
        or (not sending and current_item.id<>video.id) then raise sqlstate 'PT409'; end if;
    else
      if not sending then raise sqlstate 'PT409'; end if;
      source:=current_item;
      video:=null;
      dest:=(cmd->>'destination')::uuid;
    end if;
    if app_private.work_role(p_org,p_actor,dest) is null
      or app_private.work_role(p_org,p_actor,source.pipeline_id) is null
      or not exists(select from app_private.work_items o where o.organization_id=p_org and o.id=source.offer_id
        and not o.archived and app_private.work_role(p_org,p_actor,o.pipeline_id) is not null)
      then raise sqlstate 'PT403'; end if;
    if source.archived or video.archived or source.pipeline_id=dest then raise sqlstate 'PT409'; end if;
    if link.returned is distinct from sending and link.source_id is not null then
      -- Selecionar a leva novamente não recria as peças já enviadas.
      continue;
    end if;
    if current_item.version<>(cmd->>'version')::int then raise sqlstate 'PT409'; end if;
    select (s->>'id')::uuid into source_stage from app_private.work_pipelines p,jsonb_array_elements(p.stages) s
      where p.organization_id=p_org and p.id=source.pipeline_id and coalesce((s->>'completed')::boolean,false)=sending
      order by (lower(s->>'title')='ajuste' and not sending) desc limit 1;
    select (s->>'id')::uuid into video_stage from app_private.work_pipelines p,jsonb_array_elements(p.stages) s
      where p.organization_id=p_org and p.id=dest and not coalesce((s->>'completed')::boolean,false)
      order by (lower(s->>'title')='ajuste' and not sending) desc limit 1;
    if source_stage is null or video_stage is null then raise sqlstate 'PT409'; end if;
    payload:=jsonb_build_object('action','update','kind','task','id',source.id,'version',source.version,
      'taskType',source.task_type,'offerId',source.offer_id,'pipelineId',source.pipeline_id,'stageId',source_stage,
      'assigneeId',source.assignee_id,'priority',source.priority,'deadline',source.deadline,
      'title',source.title,'description',source.description);
    perform app_private.write_work_items(p_org,p_actor,jsonb_build_array(payload));
    if video.id is null then
      payload:=(payload-'id'-'version')||jsonb_build_object('action','create','pipelineId',dest,'stageId',video_stage,
        'assigneeId',case when app_private.work_role(p_org,source.assignee_id,dest) is not null then source.assignee_id
          when source.task_type='vsl' then p_actor end);
      receipt:=app_private.write_work_items(p_org,p_actor,jsonb_build_array(payload))->0;
      video.id:=(receipt->>'id')::uuid;
      insert into app_private.work_transfers(organization_id,source_id,video_id) values(p_org,source.id,video.id);
      insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)
        select p_org,video.id,p_actor,filename,media_type,content from app_private.work_attachments
        where organization_id=p_org and item_id=source.id;
    else
      payload:=payload||jsonb_build_object('pipelineId',dest,'stageId',video_stage,'id',video.id,'version',video.version,
        'assigneeId',video.assignee_id,'priority',video.priority,'deadline',video.deadline,
        'title',video.title,'description',video.description);
      receipt:=app_private.write_work_items(p_org,p_actor,jsonb_build_array(payload))->0;
    end if;
    update app_private.work_transfers set returned=not sending, history=history||jsonb_build_object(
      'action',cmd->>'action','at',clock_timestamp(),'actorId',p_actor,'reason',cmd->>'reason')
      where organization_id=p_org and source_id=source.id;
    result:=result||receipt;
  end loop;
  return result;
end $$;
revoke all on function app_private.transfer_work(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.transfer_work(uuid,uuid,jsonb) to service_role;
