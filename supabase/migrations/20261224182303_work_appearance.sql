set local lock_timeout='5s';

-- Nunca promover automaticamente o conteúdo pessoal de work_views.
alter table app_private.work_pipelines
  add column appearance jsonb,
  add column cover_image text,
  add constraint work_cover_consistent check (
    (coalesce(appearance->>'background'='image',false) = (cover_image is not null))
    and (cover_image is null or length(cover_image)<=1000000)
  );

-- O arquivo e os grupos recolhidos da cópia usam os IDs dos novos campos.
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
  if p ? 'collapsedGroups' then
    p:=jsonb_set(p,'{collapsedGroups}',coalesce((select jsonb_agg(
      case when strpos(v,':')>0 and fields ? split_part(v,':',1)
        then (fields->>split_part(v,':',1))||substr(v,strpos(v,':')) else v end order by n)
      from jsonb_array_elements_text(p->'collapsedGroups') with ordinality a(v,n)),'[]'));
  end if;
  if p ? 'archivedPreferences' then
    p:=jsonb_set(p,'{archivedPreferences}',app_private.copy_view_fields(p->'archivedPreferences',fields));
  end if;
  if p ? 'tabs' then
    p:=jsonb_set(p,'{tabs}',(select jsonb_agg(case when tab ? 'filters' then
      jsonb_set(tab,'{filters}',app_private.copy_view_fields(tab->'filters',fields)) else tab end order by n)
      from jsonb_array_elements(p->'tabs') with ordinality t(tab,n)));
  end if;
  return p;
end $$;

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_before_appearance;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  target uuid;
  stored jsonb;
  expected integer;
  patch jsonb:=p_input->'change';
  background text:=patch->>'background';
  jpeg text;
begin
  if p_input->>'action' is distinct from 'appearance' then
    target:=app_private.configure_before_appearance(p_org,p_actor,p_input);
    if p_input->>'action'='duplicate' then
      update app_private.work_pipelines dest
        set appearance=jsonb_set(src.appearance,'{version}','1'),cover_image=src.cover_image
        from app_private.work_pipelines src
        where src.organization_id=p_org and src.id=(p_input->>'id')::uuid and src.appearance is not null
          and dest.organization_id=p_org and dest.id=target;
    end if;
    return target;
  end if;
  target:=(p_input->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  select appearance into stored from app_private.work_pipelines where organization_id=p_org and id=target for update;
  if not found or app_private.work_role(p_org,p_actor,target) is distinct from 'owner' then raise sqlstate 'PT403'; end if;
  expected:=(p_input->>'version')::integer;
  if expected is distinct from coalesce((stored->>'version')::integer,0) then raise sqlstate 'PT409'; end if;
  if jsonb_typeof(patch) is distinct from 'object' then raise sqlstate 'PT400'; end if;
  if patch ? 'description' and patch-'description'='{}' then
    if jsonb_typeof(patch->'description')<>'string' or length(patch->>'description')>280
      then raise sqlstate 'PT400'; end if;
  elsif patch ? 'background' and patch-'background'='{}' then
    if background like 'data:image/jpeg;base64,%' then
      if length(background)>1000000 or background !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$'
        then raise sqlstate 'PT400'; end if;
      jpeg:=background;
      patch:='{"background":"image"}';
    elsif background is not null and background not in ('gray','blue','purple','teal','orange','red') then
      raise sqlstate 'PT400';
    end if;
  else raise sqlstate 'PT400';
  end if;
  update app_private.work_pipelines
    set appearance=coalesce(stored,'{}')||patch||jsonb_build_object('version',expected+1),
        cover_image=case when patch ? 'background' then jpeg else cover_image end
    where organization_id=p_org and id=target;
  return target;
end $$;

create function app_private.read_work_cover(p_org uuid,p_actor uuid,p_pipeline uuid,p_version integer)
returns text language plpgsql stable security invoker set search_path='' as $$
declare image text;
begin
  if app_private.work_role(p_org,p_actor,p_pipeline) is null then raise sqlstate 'PT403'; end if;
  select cover_image into image from app_private.work_pipelines where organization_id=p_org and id=p_pipeline
    and (appearance->>'version')::integer=p_version;
  if image is null then raise sqlstate 'PT409'; end if;
  return image;
end $$;

alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_before_appearance;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_before_appearance(p_org,p_actor,p_ids,p_items);
begin
  if headers is not null and headers->>'x-symbach-appearance' is distinct from '1' then return data; end if;
  return jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(case when p.appearance is null then entry
      else entry||jsonb_build_object('appearance',p.appearance) end order by pos)
    from jsonb_array_elements(data->'pipelines') with ordinality a(entry,pos)
    join app_private.work_pipelines p on p.organization_id=p_org and p.id=(entry->>'id')::uuid
  ),'[]'::jsonb));
end $$;
revoke all on function app_private.read_work_cover(uuid,uuid,uuid,integer),
  app_private.configure_work_pipeline(uuid,uuid,jsonb),app_private.read_editing_workspace(uuid,uuid,uuid[],boolean)
  from public,anon,authenticated;
grant execute on function app_private.read_work_cover(uuid,uuid,uuid,integer),
  app_private.configure_work_pipeline(uuid,uuid,jsonb),app_private.read_editing_workspace(uuid,uuid,uuid[],boolean)
  to service_role;
