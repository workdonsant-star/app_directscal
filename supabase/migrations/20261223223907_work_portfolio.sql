create function app_private.work_portfolio(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  board uuid:=(p_input->>'pipelineId')::uuid;
  offer uuid:=(p_input->>'offerId')::uuid;
  access_role text:=app_private.work_role(p_org,p_actor,board);
  result jsonb;
begin
  if access_role is null or (offer is not null and not exists(
    select from app_private.work_items i where i.organization_id=p_org and i.pipeline_id=board
      and i.kind='offer' and not i.archived and i.id=offer)) then raise sqlstate 'PT403'; end if;
  with visible as materialized (
    select id,title from app_private.work_pipelines p where p.organization_id=p_org
      and app_private.work_role(p_org,p_actor,p.id) is not null
  ), linked as materialized (
    select i.id,i.offer_id,p.title from app_private.work_items i
    join visible p on p.id=i.pipeline_id
    join app_private.work_items o on o.organization_id=p_org and o.id=i.offer_id and o.pipeline_id=board
      and o.kind='offer' and not o.archived
    where i.organization_id=p_org and i.kind='task' and not i.archived and (offer is null or i.offer_id=offer)
  )
  select jsonb_build_object('owner',access_role='owner',
    'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'pipeline',i.title,'offerId',i.offer_id,
      'events',coalesce((select jsonb_agg(jsonb_build_object('at',e.recorded_at,'title',e.stage_title,
        'completed',e.completed,'archived',coalesce((e.snapshot->>'archived')::boolean,false)) order by e.version)
        from app_private.work_events e where e.organization_id=p_org and e.item_id=i.id
          and (e.version=1 or e.previous_stage is distinct from e.current_stage
          or (e.snapshot->>'archived')::boolean is distinct from (select (prev.snapshot->>'archived')::boolean
            from app_private.work_events prev where prev.organization_id=p_org and prev.item_id=i.id and prev.version=e.version-1))
      ),'[]'::jsonb)) order by i.id) from linked i),'[]'::jsonb),
    'decisions',coalesce((select jsonb_agg(jsonb_build_object('itemId',i.id,'id',c.id,'authorId',c.author_id,
      'body',c.body,'createdAt',c.created_at) order by c.created_at desc)
      from linked i join app_private.work_comments c on c.organization_id=p_org and c.item_id=i.id
      where offer is not null and c.deleted_at is null and c.body like '[Decisão] %'),'[]'::jsonb))
  into result;
  return result;
end $$;
revoke all on function app_private.work_portfolio(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_portfolio(uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
