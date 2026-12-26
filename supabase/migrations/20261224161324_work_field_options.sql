set local lock_timeout='5s';

-- Clientes antigos reenviam as opções sem a paleta. Preserve apenas os rótulos mantidos.
create function app_private.retain_work_option_colors() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  select coalesce(jsonb_agg(case when f ? 'colors' or not coalesce(prior ? 'colors',false) then f
    else f||jsonb_build_object('colors',coalesce((
      select jsonb_agg(c order by pos) from jsonb_array_elements(prior->'colors') with ordinality a(c,pos)
        where f->'options' ? (c->>'option')
    ),'[]')) end order by n),'[]') into new.properties
    from jsonb_array_elements(new.properties) with ordinality b(f,n)
    left join jsonb_array_elements(old.properties) prior
      on prior->>'id'=f->>'id' and prior->>'type'=f->>'type';
  return new;
end $$;
revoke all on function app_private.retain_work_option_colors() from public,anon,authenticated;
create trigger retain_work_option_colors before update of properties on app_private.work_pipelines
  for each row when (old.properties is distinct from new.properties) execute function app_private.retain_work_option_colors();

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_before_field_options;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  board app_private.work_pipelines;
  field jsonb;
  key_id text:=p_input->>'fieldId';
  prior text:=p_input->>'option';
  label text:=p_input->>'label';
  tone text:=p_input->>'color';
  choices jsonb;
  colors jsonb;
  oversized boolean;
begin
  if p_input->>'action' is distinct from 'editOption' then
    return app_private.configure_before_field_options(p_org,p_actor,p_input);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  if app_private.work_role(p_org,p_actor,(p_input->>'id')::uuid) is distinct from 'owner' then raise sqlstate 'PT403'; end if;
  select * into board from app_private.work_pipelines where organization_id=p_org and id=(p_input->>'id')::uuid for update;
  if not found or board.version is distinct from (p_input->>'version')::int then raise sqlstate 'PT409'; end if;
  select f into field from jsonb_array_elements(board.properties) f
    where f->>'id'=key_id and f->>'type' in ('category','tags');
  if not found or prior is null or not (field->'options' ? prior) then raise sqlstate 'PT409'; end if;
  if not (p_input ? 'label') or (label is null and (tone is not null or jsonb_array_length(field->'options')=1))
    or (label is not null and (length(trim(label)) not between 1 and 100 or strpos(label,',')>0
      or tone is null or tone not in ('gray','blue','purple','teal','orange','red'))) then raise sqlstate 'PT400'; end if;
  if label is not null and label<>prior and exists(select from jsonb_array_elements_text(field->'options') v
    where v<>prior and app_private.editing_key(v)=app_private.editing_key(label)) then raise sqlstate 'PT409'; end if;

  perform from app_private.work_pipelines p where p.organization_id=p_org
    and exists(select from jsonb_array_elements(p.properties) f where f->>'id'=key_id) order by p.id for update;
  if label is not null and label<>prior then
    -- Trocar o valor nas tarefas antes de validar o novo catálogo, inclusive nas arquivadas.
    with changed as (
      update app_private.work_items i set properties=jsonb_set(i.properties,array[key_id],(
        select jsonb_agg(case when v=prior then label else v end order by n)
        from jsonb_array_elements_text(i.properties->key_id) with ordinality a(v,n)
      )),version=i.version+1
      from app_private.work_pipelines p where p.organization_id=p_org and i.organization_id=p_org and i.pipeline_id=p.id
        and i.properties->key_id ? prior and exists(select from jsonb_array_elements(p.properties) f where f->>'id'=key_id)
      returning i.*,p.stages
    ), logged as (
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      select p_org,m.id,m.version,p_actor,m.stage_id,m.stage_id,s->>'title',coalesce((s->>'completed')::boolean,false),
        to_jsonb(m)-'organization_id'-'stages'
      from changed m,jsonb_array_elements(m.stages) s where (s->>'id')::uuid=m.stage_id
      returning snapshot
    )
    select exists(select from logged where octet_length((snapshot->'properties')::text)>32000) into oversized;
    if oversized then raise sqlstate 'PT409'; end if;
  end if;

  select jsonb_agg(case when v=prior then label else v end order by n) into choices
    from jsonb_array_elements_text(field->'options') with ordinality a(v,n) where v<>prior or label is not null;
  select coalesce(jsonb_agg(c order by n),'[]') into colors
    from jsonb_array_elements(field->'colors') with ordinality a(c,n) where c->>'option'<>prior;
  if label is not null then colors:=colors||jsonb_build_object('option',label,'color',tone); end if;
  field:=field||jsonb_build_object('options',choices,'colors',colors);
  -- preserve_used_stages impede apagar valores usados. sync_shared_fields propaga a definição.
  update app_private.work_pipelines set properties=(
    select jsonb_agg(case when f->>'id'=key_id then field else f end order by n)
    from jsonb_array_elements(board.properties) with ordinality a(f,n)
  ),version=version+1 where organization_id=p_org and id=board.id;
  return board.id;
end $$;
revoke all on function app_private.configure_work_pipeline(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.configure_work_pipeline(uuid,uuid,jsonb) to service_role;

alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_before_field_options;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_before_field_options(p_org,p_actor,p_ids,p_items);
begin
  if headers is null or headers->>'x-symbach-options'='1' then return data; end if;
  return jsonb_set(data,'{pipelines}',coalesce((select jsonb_agg(jsonb_set(b,'{properties}',coalesce((
    select jsonb_agg(f-'colors' order by pos) from jsonb_array_elements(b->'properties') with ordinality a(f,pos)
  ),'[]')) order by n) from jsonb_array_elements(data->'pipelines') with ordinality boards(b,n)),'[]'));
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) to service_role;
