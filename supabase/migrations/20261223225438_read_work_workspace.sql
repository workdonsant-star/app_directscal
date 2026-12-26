create function app_private.read_work_workspace(p_org uuid,p_actor uuid,p_ids uuid[])
returns jsonb language sql stable security invoker set search_path='' as $$
  with workspace as materialized (
    select app_private.read_work_pipelines(p_org,p_actor,p_ids) as data
  )
  select data || jsonb_build_object('rows',coalesce((
    select jsonb_agg(i.item order by p.ord,i.ord)
    from jsonb_array_elements(data->'pipelines') with ordinality p(board,ord)
    cross join lateral jsonb_array_elements(
      app_private.read_work_items(p_org,p_actor,(p.board->>'id')::uuid,null)
    ) with ordinality i(item,ord)
  ),'[]'::jsonb)) from workspace
$$;
revoke all on function app_private.read_work_workspace(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function app_private.read_work_workspace(uuid,uuid,uuid[]) to service_role;
notify pgrst, 'reload schema';
