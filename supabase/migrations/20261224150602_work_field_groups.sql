set local lock_timeout='5s';

-- O agrupamento acompanha o novo UUID em toda aba da cópia.
create or replace function app_private.copy_view_fields(p jsonb, fields jsonb) returns jsonb
language plpgsql immutable security invoker set search_path='' as $$
declare k text;
begin
  if fields ? (p->>'groupBy') then p:=jsonb_set(p,'{groupBy}',fields->(p->>'groupBy')); end if;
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

-- Leitores anteriores só conhecem os agrupamentos de sistema.
create function app_private.view_without_field_groups(p jsonb) returns jsonb
language plpgsql immutable strict security invoker set search_path='' as $$
begin
  if p->>'groupBy' not in ('none','offer','stage','assignee','priority') then
    p:=p-'groupBy';
  end if;
  if p ? 'tabs' then
    p:=jsonb_set(p,'{tabs}',coalesce((
      select jsonb_agg(case when tab ? 'filters' then
        jsonb_set(tab,'{filters}',app_private.view_without_field_groups(tab->'filters'))
        else tab end order by pos)
      from jsonb_array_elements(p->'tabs') with ordinality t(tab,pos)
    ),'[]'::jsonb));
  end if;
  return p;
end $$;
revoke all on function app_private.view_without_field_groups(jsonb) from public,anon,authenticated;
grant execute on function app_private.view_without_field_groups(jsonb) to service_role;

create or replace function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_workspace_before_icons(p_org,p_actor,p_ids,p_items);
  icons boolean:=headers is null or coalesce(headers->>'x-symbach-icons'='1',false);
  groups_enabled boolean:=headers is null or coalesce(headers->>'x-symbach-groups'='1',false);
begin
  return jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(
      (case when groups_enabled then entry else
        jsonb_set(entry,'{preferences}',app_private.view_without_field_groups(entry->'preferences')) end)
      || (case when icons and p.sidebar_icon is not null then jsonb_build_object('sidebarIcon',p.sidebar_icon)
          else '{}'::jsonb end) order by pos)
    from jsonb_array_elements(data->'pipelines') with ordinality a(entry,pos)
    join app_private.work_pipelines p on p.organization_id=p_org and p.id=(entry->>'id')::uuid
  ),'[]'::jsonb));
end $$;

do $$
declare
  old_id text:='00000000-0000-4000-8000-000000000001';
  new_id text:='00000000-0000-4000-8000-000000000002';
  prefs jsonb:=jsonb_build_object('groupBy','stage','tabs',jsonb_build_array(
    jsonb_build_object('filters',jsonb_build_object('groupBy',old_id,'sort',old_id))));
  copied jsonb:=app_private.copy_view_fields(prefs,jsonb_build_object(old_id,new_id));
  legacy jsonb:=app_private.view_without_field_groups(copied);
begin
  if copied#>>'{tabs,0,filters,groupBy}' is distinct from new_id or
     legacy#>'{tabs,0,filters,groupBy}' is not null or legacy->>'groupBy' is distinct from 'stage' or
     legacy#>>'{tabs,0,filters,sort}' is distinct from new_id or
     has_function_privilege('authenticated','app_private.view_without_field_groups(jsonb)','execute') then
    raise exception 'Falha na compatibilidade do agrupamento por campo';
  end if;
end $$;
