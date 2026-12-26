alter table app_private.work_pipelines add column sidebar_icon jsonb
  check (sidebar_icon is null or (jsonb_typeof(sidebar_icon)='object'
    and sidebar_icon ?& array['icon','color']
    and sidebar_icon - 'icon' - 'color' = '{}'::jsonb
    and jsonb_typeof(sidebar_icon->'icon')='string'
    and sidebar_icon->>'icon' ~ '^[a-z0-9-]{1,80}$'
    and jsonb_typeof(sidebar_icon->'color')='string'
    and sidebar_icon->>'color' in ('gray','blue','purple','teal','orange','red')));

alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_workspace_before_icons;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers text:=nullif(current_setting('request.headers',true),'');
  data jsonb:=app_private.read_workspace_before_icons(p_org,p_actor,p_ids,p_items);
begin
  if headers is not null and headers::jsonb->>'x-symbach-icons' is distinct from '1' then return data; end if;
  return jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(case when p.sidebar_icon is null then entry
      else entry || jsonb_build_object('sidebarIcon',p.sidebar_icon) end order by pos)
    from jsonb_array_elements(data->'pipelines') with ordinality a(entry,pos)
    join app_private.work_pipelines p on p.organization_id=p_org and p.id=(entry->>'id')::uuid
  ),'[]'::jsonb));
end $$;

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_pipeline_before_icons;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  target uuid;
  current_icon jsonb;
begin
  if p_input->>'action'='icon' then
    target:=(p_input->>'id')::uuid;
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
    perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
    select sidebar_icon into current_icon from app_private.work_pipelines
      where organization_id=p_org and id=target for update;
    if not found or app_private.work_role(p_org,p_actor,target) is distinct from 'owner' then raise sqlstate 'PT403'; end if;
    if not (p_input ?& array['previous','value']) then raise sqlstate 'PT400'; end if;
    if current_icon is distinct from nullif(p_input->'previous','null'::jsonb) then raise sqlstate 'PT409'; end if;
    update app_private.work_pipelines set sidebar_icon=nullif(p_input->'value','null'::jsonb)
      where organization_id=p_org and id=target;
    return target;
  end if;
  target:=app_private.configure_pipeline_before_icons(p_org,p_actor,p_input);
  if p_input->>'action'='duplicate' then
    update app_private.work_pipelines dest set sidebar_icon=src.sidebar_icon
      from app_private.work_pipelines src where src.organization_id=p_org and src.id=(p_input->>'id')::uuid
      and dest.organization_id=p_org and dest.id=target;
  end if;
  return target;
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean),
  app_private.configure_work_pipeline(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean),
  app_private.configure_work_pipeline(uuid,uuid,jsonb) to service_role;
