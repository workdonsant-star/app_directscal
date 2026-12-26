-- As versões anteriores do servidor validam cada filtro com z.strictObject.
create function app_private.view_without_group_visibility(p jsonb) returns jsonb
language plpgsql immutable strict security invoker set search_path='' as $$
begin
  p:=p-'collapsedGroups'-'archivedPreferences';
  if p ? 'tabs' then
    p:=jsonb_set(p,'{tabs}',coalesce((select jsonb_agg(case when t ? 'filters' then
      jsonb_set(t,'{filters}',(t->'filters')-'collapsedGroups')
      else t end order by pos) from jsonb_array_elements(p->'tabs') with ordinality a(t,pos)),'[]'));
  end if;
  return p;
end $$;
revoke all on function app_private.view_without_group_visibility(jsonb) from public,anon,authenticated;
grant execute on function app_private.view_without_group_visibility(jsonb) to service_role;

create or replace function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  legacy boolean:=headers is not null and headers->>'x-symbach-group-visibility' is distinct from '1';
  data jsonb:=app_private.read_before_ad_views(p_org,p_actor,p_ids,p_items);
  personal jsonb;
begin
  if legacy then
    data:=jsonb_set(data,'{pipelines}',coalesce((select jsonb_agg(
      jsonb_set(b,'{preferences}',app_private.view_without_group_visibility(b->'preferences')) order by n)
      from jsonb_array_elements(data->'pipelines') with ordinality a(b,n)),'[]'));
  end if;
  if p_items and data->>'actorId'=p_actor::text and (headers is null or headers->>'x-symbach-ad-views'='1') then
    select jsonb_build_object('version',version,'preferences',
      case when legacy then app_private.view_without_group_visibility(preferences) else preferences end)
      into personal from app_private.work_ad_views where organization_id=p_org and user_id=p_actor;
    if found then return data||jsonb_build_object('adView',personal); end if;
  end if;
  return data;
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) to service_role;
