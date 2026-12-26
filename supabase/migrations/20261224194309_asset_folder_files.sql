-- Os arquivos privados mantêm ID, caminho e versão. Apenas o vínculo da pasta muda.
grant update(category_key) on public.customer_documents to service_role;

-- A mesma ordem de bloqueios impede que um envio atrasado recrie um vínculo já retirado.
create function app_private.check_uploaded_asset_category() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.kind = 'asset' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('asset-folder:' || new.organization_id::text, 0));
    if app_private.management_asset_category_title(new.organization_id,new.category_key) is null then
      raise exception 'Categoria desatualizada' using errcode='PT409';
    end if;
  end if;
  return new;
end $$;
revoke all on function app_private.check_uploaded_asset_category() from public,anon,authenticated;
grant execute on function app_private.check_uploaded_asset_category() to service_role;
create trigger check_uploaded_asset_category before insert on public.customer_documents
  for each row execute function app_private.check_uploaded_asset_category();

create function app_private.folder_file_ids(p_org uuid,p_folder text) returns setof uuid
language sql stable security invoker set search_path='' as $$
  select d.id from public.customer_documents d
  where d.organization_id=p_org and d.kind='asset'
    and (d.category_key=p_folder or (p_folder='sem categoria'
      and app_private.management_asset_category_title(p_org,d.category_key) is null))
$$;
revoke all on function app_private.folder_file_ids(uuid,text) from public,anon,authenticated;
grant execute on function app_private.folder_file_ids(uuid,text) to service_role;

create or replace function app_private.management_asset_category_document_count(p_organization_id uuid,p_actor_user_id uuid,p_key text)
returns bigint language plpgsql security invoker set search_path='' as $$
declare v_title text; v_count bigint;
begin
  if not exists(select 1 from public.organization_members where organization_id=p_organization_id and user_id=p_actor_user_id and role='cliente')
    or exists(select 1 from public.organization_members where user_id=p_actor_user_id and role='superadmin') then raise exception 'Acesso negado' using errcode='42501'; end if;
  v_title := app_private.management_asset_category_title(p_organization_id,p_key);
  if p_key='sem categoria' and exists(select from app_private.folder_file_ids(p_organization_id,p_key)) then
    v_title := 'Sem categoria';
  end if;
  if v_title is null then raise exception 'Categoria indisponível' using errcode='PT409'; end if;
  select count(*) into v_count from public.management_assets where organization_id=p_organization_id
    and coalesce(lower(extensions.unaccent(trim(regexp_replace(category,'\s+',' ','g')))),'sem categoria')=lower(extensions.unaccent(v_title));
  return v_count + (select count(*) from app_private.folder_file_ids(p_organization_id,p_key));
end $$;
revoke all on function app_private.management_asset_category_document_count(uuid,uuid,text) from public,anon,authenticated;
grant execute on function app_private.management_asset_category_document_count(uuid,uuid,text) to service_role;

create or replace function app_private.delete_management_asset_category(
  p_organization_id uuid,p_actor_user_id uuid,p_key text,p_expected_title text,p_destination_key text,p_new_title text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_files uuid[]; v_title text; v_destination_title text; v_destination_key text; v_count bigint; v_preferences jsonb; v_categories jsonb; v_result jsonb;
begin
  if not exists(select 1 from public.organization_members where organization_id=p_organization_id and user_id=p_actor_user_id and role='cliente')
    or exists(select 1 from public.organization_members where user_id=p_actor_user_id and role='superadmin') then raise exception 'Acesso negado' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('asset-folder:' || p_organization_id::text, 0));
  insert into public.organization_asset_navigation(organization_id,preferences,updated_by)
    values(p_organization_id,'{"order":[],"icons":{}}',p_actor_user_id) on conflict do nothing;
  select preferences into v_preferences from public.organization_asset_navigation where organization_id=p_organization_id for update;
  v_title := app_private.management_asset_category_title(p_organization_id,p_key);
  v_files := array(select app_private.folder_file_ids(p_organization_id,p_key));
  if p_key='sem categoria' and cardinality(v_files)>0 then v_title := 'Sem categoria'; end if;
  if v_title is null or v_title is distinct from p_expected_title then raise exception 'Categoria desatualizada' using errcode='PT409'; end if;
  if p_destination_key is not null and p_new_title is not null then raise exception 'Escolha um destino' using errcode='22023'; end if;
  -- Bloqueio em ordem estável preserva todos os estados, inclusive rascunhos e arquivados.
  perform id from public.management_assets where organization_id=p_organization_id order by id for update;
  perform id from public.customer_documents where organization_id=p_organization_id
    and kind='asset' and id=any(v_files) order by id for update;
  v_count := app_private.management_asset_category_document_count(p_organization_id,p_actor_user_id,p_key);
  if v_count>0 and p_destination_key is null and nullif(trim(p_new_title),'') is null then
    raise exception 'Escolha ou crie uma categoria de destino' using errcode='22023';
  end if;
  if p_destination_key is not null then
    v_destination_key := p_destination_key;
    v_destination_title := app_private.management_asset_category_title(p_organization_id,p_destination_key);
    if p_destination_key='sem categoria' and exists(select from app_private.folder_file_ids(p_organization_id,p_destination_key)) then
      v_destination_title := 'Sem categoria';
    end if;
    if p_destination_key=p_key or v_destination_title is null or lower(extensions.unaccent(v_destination_title))=lower(extensions.unaccent(v_title)) then
      raise exception 'Destino inválido' using errcode='22023';
    end if;
  elsif p_new_title is not null then
    v_result := app_private.save_management_asset_category(p_organization_id,p_actor_user_id,null,p_new_title,null);
    v_destination_key := v_result->>'key'; v_destination_title := v_result->>'title';
    select preferences into v_preferences from public.organization_asset_navigation where organization_id=p_organization_id;
  end if;
  if v_count>0 then
    update public.customer_documents set category_key=v_destination_key
      where organization_id=p_organization_id and kind='asset' and id=any(v_files);
    -- Uma pasta legada pode existir apenas pelo título de um ativo publicado.
    -- Registre-a para que um arquivo continue acessível mesmo se o ativo sair da pasta.
    if found and v_destination_key not in ('gestao de pessoas','governanca','cultura','comunicacao','sem categoria')
        and not exists(select from jsonb_array_elements(v_preferences->'categories') c where c->>'key'=v_destination_key) then
      v_categories := coalesce(v_preferences->'categories','[]'::jsonb);
      if jsonb_array_length(v_categories)>=104 then raise exception 'Limite de categorias' using errcode='22023'; end if;
      v_preferences := jsonb_set(v_preferences,'{categories}',v_categories || jsonb_build_array(
        jsonb_build_object('key',v_destination_key,'title',v_destination_title)));
    end if;
    update public.management_assets set category=case when v_destination_key='sem categoria' then null else v_destination_title end,updated_at=now()
      where organization_id=p_organization_id and coalesce(lower(extensions.unaccent(trim(regexp_replace(category,'\s+',' ','g')))),'sem categoria')=lower(extensions.unaccent(v_title));
  end if;
  select coalesce(jsonb_agg(c),'[]'::jsonb) into v_categories from jsonb_array_elements(coalesce(v_preferences->'categories','[]'::jsonb)) c where c->>'key'<>p_key;
  if p_key in ('gestao de pessoas','governanca','cultura','comunicacao') then
    v_categories := v_categories || jsonb_build_array(jsonb_build_object('key',p_key,'title',v_title,'deleted',true));
  end if;
  if jsonb_array_length(v_categories)>104 or
      (select count(*) from jsonb_array_elements(v_categories) c where c->>'deleted' is distinct from 'true')>100 then
    raise exception 'Limite de categorias' using errcode='PT409';
  end if;
  v_preferences := jsonb_set(v_preferences,'{categories}',v_categories);
  v_preferences := jsonb_set(v_preferences,'{icons}',coalesce(v_preferences->'icons','{}'::jsonb)-p_key);
  v_preferences := jsonb_set(v_preferences,'{order}',coalesce((select jsonb_agg(k) from jsonb_array_elements(coalesce(v_preferences->'order','[]'::jsonb)) k where k#>>'{}'<>p_key),'[]'::jsonb));
  update public.organization_asset_navigation set preferences=v_preferences,updated_by=p_actor_user_id,updated_at=now() where organization_id=p_organization_id;
  return jsonb_build_object('movedCount',v_count,'destinationKey',v_destination_key);
end $$;
revoke all on function app_private.delete_management_asset_category(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function app_private.delete_management_asset_category(uuid,uuid,text,text,text,text) to service_role;
