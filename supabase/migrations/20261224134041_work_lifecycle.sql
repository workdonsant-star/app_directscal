set local lock_timeout='5s';

-- Cópias de propriedades têm identidade própria, inclusive nos filtros da visualização.
create function app_private.copy_view_fields(p jsonb, fields jsonb) returns jsonb
language plpgsql immutable security invoker set search_path='' as $$
declare k text;
begin
  if fields ? (p->>'sort') then p:=jsonb_set(p,'{sort}',fields->(p->>'sort')); end if;
  foreach k in array array['hiddenColumns','columnOrder'] loop
    if p ? k then
      p:=jsonb_set(p,array[k],coalesce((select jsonb_agg(coalesce(fields->v,to_jsonb(v)) order by n)
        from jsonb_array_elements_text(p->k) with ordinality a(v,n)),'[]'));
    end if;
  end loop;
  if p ? 'tabs' then
    p:=jsonb_set(p,'{tabs}',(select jsonb_agg(case when tab ? 'filters' then
      jsonb_set(tab,'{filters}',app_private.copy_view_fields(tab->'filters',fields)) else tab end order by n)
      from jsonb_array_elements(p->'tabs') with ordinality t(tab,n)));
  end if;
  return p;
end $$;

-- Não conceder DELETE direto ao serviço. Esta função privada revalida escopo, versão e dependências.
create function app_private.delete_work_tree(p_org uuid,p_actor uuid,p_board uuid,p_task uuid,p_version int)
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
      and (ids ? item_id::text or ids ? decision_offer_id::text))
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
revoke all on function app_private.delete_work_tree(uuid,uuid,uuid,uuid,int) from public,anon,authenticated;
grant execute on function app_private.delete_work_tree(uuid,uuid,uuid,uuid,int) to service_role;

create function app_private.work_lifecycle(p_org uuid,p_actor uuid,p_board uuid,p_task uuid,p_version int,p_delete boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  board app_private.work_pipelines;
  src app_private.work_items;
  dest app_private.work_items;
  dest_board uuid:=p_board;
  ids jsonb;
  fields jsonb:='{}';
  stage jsonb;
  edge record;
  target uuid;
  revision int;
  role_name text;
begin
  if p_delete then return app_private.delete_work_tree(p_org,p_actor,p_board,p_task,p_version); end if;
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
  select coalesce(jsonb_object_agg(id,gen_random_uuid()),'{}') into ids from app_private.work_items
    where organization_id=p_org and pipeline_id=p_board and (p_task is null or id=p_task or parent_id=p_task);

  if p_task is null then
    dest_board:=gen_random_uuid();
    select coalesce(jsonb_object_agg(f->>'id',gen_random_uuid()),'{}') into fields from jsonb_array_elements(board.properties) f;
    insert into app_private.work_pipelines(organization_id,id,title,properties,stages,created_by)
      select p_org,dest_board,rtrim(left(board.title,92))||' (cópia)',
        coalesce(jsonb_agg(jsonb_set(f,'{id}',fields->(f->>'id')) order by n),'[]'),board.stages,p_actor
        from jsonb_array_elements(board.properties) with ordinality a(f,n);
    insert into app_private.work_participants(organization_id,pipeline_id,user_id,role)
      select p_org,dest_board,user_id,role from app_private.work_participants where organization_id=p_org and pipeline_id=p_board;
    insert into app_private.work_editing_modes(organization_id,pipeline_id,mode)
      select p_org,dest_board,mode from app_private.work_editing_modes where organization_id=p_org and pipeline_id=p_board;
    insert into app_private.work_views(organization_id,pipeline_id,user_id,preferences)
      select p_org,dest_board,p_actor,app_private.copy_view_fields(preferences,fields)
        from app_private.work_views where organization_id=p_org and pipeline_id=p_board and user_id=p_actor;
  end if;

  for src in select * from app_private.work_items where organization_id=p_org and pipeline_id=p_board and ids ? id::text
    order by case kind when 'product' then 0 when 'offer' then 1 else 2 end,parent_id nulls first,created_at,id
  loop
    dest:=src;
    dest.id:=(ids->>src.id::text)::uuid;
    dest.pipeline_id:=dest_board;
    dest.created_at:=clock_timestamp();
    dest.created_by:=p_actor;
    dest.version:=1;
    dest.ad_status:=null;
    dest.parent_id:=coalesce((ids->>src.parent_id::text)::uuid,src.parent_id);
    dest.product_id:=coalesce((ids->>src.product_id::text)::uuid,src.product_id);
    dest.offer_id:=coalesce((ids->>src.offer_id::text)::uuid,src.offer_id);
    if src.id=p_task then
      dest.title:=rtrim(left(src.title,192))||' (cópia)';
      dest.archived:=false;
    end if;
    -- Os números de produção são únicos por oferta.
    if dest.offer_id is not distinct from src.offer_id then
      dest.batch:=null; dest.ad:=null; dest.hook:=null;
    end if;
    if p_task is null then
      select coalesce(jsonb_object_agg(fields->>key,value),'{}') into dest.properties from jsonb_each(src.properties);
    end if;
    insert into app_private.work_items select dest.*;
    select s into stage from jsonb_array_elements(board.stages) s where (s->>'id')::uuid=dest.stage_id;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      values(p_org,dest.id,1,p_actor,null,dest.stage_id,stage->>'title',coalesce((stage->>'completed')::boolean,false),to_jsonb(dest)-'organization_id');
    insert into app_private.work_checks(organization_id,item_id,title,done)
      select p_org,dest.id,title,done from app_private.work_checks
        where organization_id=p_org and item_id=src.id and not removed order by created_at,id;
    insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)
      select p_org,dest.id,p_actor,filename,media_type,content from app_private.work_attachments
        where organization_id=p_org and item_id=src.id order by created_at,id;
  end loop;
  -- Os dois lados já existem, inclusive para referências circulares.
  for edge in select * from (
    select distinct on(l.item_id,l.target_id) l.item_id,l.target_id,l.linked,l.version
    from app_private.work_task_links l join app_private.work_items t on t.organization_id=l.organization_id and t.id=l.target_id
    where l.organization_id=p_org and ids ? l.item_id::text and app_private.work_role(p_org,p_actor,t.pipeline_id) is not null
    order by l.item_id,l.target_id,l.version desc
  ) current_links where linked order by item_id,version loop
    target:=coalesce((ids->>edge.target_id::text)::uuid,edge.target_id);
    update app_private.work_items set version=version+1 where organization_id=p_org and id=(ids->>edge.item_id::text)::uuid returning * into dest;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      select p_org,dest.id,dest.version,p_actor,dest.stage_id,dest.stage_id,stage_title,completed,to_jsonb(dest)-'organization_id'
      from app_private.work_events where organization_id=p_org and item_id=dest.id and version=1;
    insert into app_private.work_task_links values(p_org,dest.id,dest.version,target,true);
  end loop;
  if p_task is null then return jsonb_build_object('id',dest_board,'version',1); end if;
  return (select jsonb_build_object('id',id,'version',version) from app_private.work_items
    where organization_id=p_org and id=(ids->>p_task::text)::uuid);
end $$;

alter function app_private.write_editing_items(uuid,uuid,jsonb) rename to write_linked_items;
create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cmd jsonb:=p_commands->0;
begin
  if not exists(select from jsonb_array_elements(p_commands) c where c->>'action' in ('delete','duplicate')) then
    return app_private.write_linked_items(p_org,p_actor,p_commands);
  end if;
  if jsonb_array_length(p_commands)<>1 or cmd->>'id' is null then raise sqlstate 'PT400'; end if;
  return jsonb_build_array(app_private.work_lifecycle(p_org,p_actor,(cmd->>'pipelineId')::uuid,(cmd->>'id')::uuid,
    (cmd->>'version')::int,cmd->>'action'='delete'));
end $$;

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_shared_pipeline;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
  if p_input->>'action' in ('duplicate','delete') then
    return (app_private.work_lifecycle(p_org,p_actor,(p_input->>'id')::uuid,null,
      (p_input->>'version')::int,p_input->>'action'='delete')->>'id')::uuid;
  end if;
  return app_private.configure_shared_pipeline(p_org,p_actor,p_input);
end $$;
revoke all on function app_private.copy_view_fields(jsonb,jsonb),app_private.work_lifecycle(uuid,uuid,uuid,uuid,int,boolean),
 app_private.write_editing_items(uuid,uuid,jsonb),app_private.configure_work_pipeline(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.copy_view_fields(jsonb,jsonb),app_private.work_lifecycle(uuid,uuid,uuid,uuid,int,boolean),
 app_private.write_editing_items(uuid,uuid,jsonb),app_private.configure_work_pipeline(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
