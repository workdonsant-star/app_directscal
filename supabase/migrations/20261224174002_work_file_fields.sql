set local lock_timeout='5s';

alter table app_private.work_attachments add column field_id uuid;
create index work_attachments_field on app_private.work_attachments(organization_id,item_id,field_id) where field_id is not null;

-- Valores de Arquivo só entram pela RPC de anexos. Não aceitar IDs ou nomes forjados em properties.
create function app_private.guard_file_field_values() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from app_private.work_pipelines p,jsonb_array_elements(p.properties) f
    where p.organization_id=new.organization_id and p.id=new.pipeline_id
    and f->>'type'='file' and new.properties ? (f->>'id')) then raise sqlstate 'PT400'; end if;
  return new;
end $$;
revoke all on function app_private.guard_file_field_values() from public,anon,authenticated;
create trigger guard_file_field_values before insert or update of properties on app_private.work_items
  for each row execute function app_private.guard_file_field_values();

create function app_private.guard_file_fields() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
begin
  if headers is not null and headers->>'x-symbach-files' is distinct from '1' and exists(
    select from jsonb_array_elements(old.properties) prior where prior->>'type'='file' and not exists(
      select from jsonb_array_elements(new.properties) current_field
        where current_field->>'type'='file' and current_field->>'id'=prior->>'id'))
    then raise sqlstate 'PT409'; end if;
  if exists(select from app_private.work_attachments a join app_private.work_items i
    on (i.organization_id,i.id)=(a.organization_id,a.item_id)
    where i.organization_id=new.organization_id and i.pipeline_id=new.id and a.field_id is not null
    and not exists(select from jsonb_array_elements(new.properties) f where f->>'type'='file' and f->>'id'=a.field_id::text))
    then raise sqlstate 'PT409'; end if;
  return new;
end $$;
revoke all on function app_private.guard_file_fields() from public,anon,authenticated;
create trigger guard_file_fields before update of properties on app_private.work_pipelines
  for each row when (old.properties is distinct from new.properties) execute function app_private.guard_file_fields();

alter function app_private.work_files(uuid,uuid,uuid,jsonb) rename to work_files_before_fields;
create function app_private.work_files(p_org uuid,p_actor uuid,p_item uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  field uuid:=(p_input->>'fieldId')::uuid;
  operation text:=p_input->>'action';
  targets jsonb:=p_input->'targets';
  files jsonb:=p_input->'files';
  replacing boolean:=p_input->>'mode'='replace';
  target jsonb;
  task app_private.work_items;
  board_role text;
  existing jsonb;
  result jsonb;
begin
  if operation in ('writeField','remove') then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
    perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  end if;
  if operation='writeField' then
    if field is null or targets is null or files is null or replacing is null or p_input->>'mode' not in ('append','replace')
      or jsonb_array_length(targets) not between 1 and 100 or (targets->0->>'id')::uuid is distinct from p_item
      or (select count(distinct (t->>'id')::uuid) from jsonb_array_elements(targets) t)<>jsonb_array_length(targets)
      or jsonb_array_length(files)>10 or (not replacing and jsonb_array_length(files)=0)
      or (select sum(octet_length(decode(f->>'bytes','base64'))) from jsonb_array_elements(files) f)*jsonb_array_length(targets)>41943040
      then raise sqlstate 'PT400'; end if;
    perform from app_private.work_pipelines p where p.organization_id=p_org and exists(
      select from app_private.work_items i,jsonb_array_elements(targets) t where i.organization_id=p_org
        and i.pipeline_id=p.id and i.id=(t->>'id')::uuid) order by p.id for share;
    for target in select t from jsonb_array_elements(targets) t order by t->>'id' loop
      select * into task from app_private.work_items where organization_id=p_org and id=(target->>'id')::uuid for update;
      board_role:=app_private.work_role(p_org,p_actor,task.pipeline_id);
      if board_role is null then raise sqlstate 'PT403'; end if;
      if task.archived or not exists(select from app_private.work_pipelines p,jsonb_array_elements(p.properties) f
        where p.organization_id=p_org and p.id=task.pipeline_id and f->>'id'=field::text and f->>'type'='file')
        then raise sqlstate 'PT409'; end if;
      select coalesce(jsonb_agg(id order by id),'[]') into existing from app_private.work_attachments
        where organization_id=p_org and item_id=task.id and field_id=field;
      if target->'expected' is null or existing is distinct from
        (select coalesce(jsonb_agg(v order by v),'[]') from jsonb_array_elements_text(target->'expected') v)
        then raise sqlstate 'PT409'; end if;
      if replacing then
        if board_role<>'owner' and exists(select from app_private.work_attachments
          where organization_id=p_org and item_id=task.id and field_id=field and author_id<>p_actor)
          then raise sqlstate 'PT403'; end if;
        delete from app_private.work_attachments where organization_id=p_org and item_id=task.id and field_id=field;
      elsif jsonb_array_length(existing)+jsonb_array_length(files)>30 then raise sqlstate 'PT409'; end if;
      insert into app_private.work_attachments(organization_id,item_id,author_id,field_id,filename,media_type,content)
        select p_org,task.id,p_actor,field,f->>'filename',f->>'mediaType',decode(f->>'bytes','base64')
          from jsonb_array_elements(files) f;
    end loop;
  elsif operation in ('download','remove') then
    if not exists(select from app_private.work_attachments where organization_id=p_org and item_id=p_item
      and id=(p_input->>'id')::uuid and field_id is not distinct from field) then raise sqlstate 'PT403'; end if;
    return app_private.work_files_before_fields(p_org,p_actor,p_item,p_input);
  elsif operation='upload' and field is null then
    return app_private.work_files_before_fields(p_org,p_actor,p_item,p_input);
  elsif operation is distinct from 'list' then raise sqlstate 'PT400'; end if;

  select * into task from app_private.work_items where organization_id=p_org and id=p_item;
  if app_private.work_role(p_org,p_actor,task.pipeline_id) is null then raise sqlstate 'PT403'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'filename',filename,'mediaType',media_type,
    'size',octet_length(content),'authorId',author_id,'createdAt',created_at) order by created_at,id),'[]')
    into result from app_private.work_attachments
    where organization_id=p_org and item_id=p_item and field_id is not distinct from field;
  return result;
end $$;
revoke all on function app_private.work_files(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_files(uuid,uuid,uuid,jsonb) to service_role;

-- A cópia de esteira remapeia UUIDs. A cópia de tarefa conserva a definição no mesmo quadro.
do $migration$
declare
  writer text:=pg_get_functiondef('app_private.work_lifecycle(uuid,uuid,uuid,uuid,int,boolean)'::regprocedure);
  source text:='select p_org,dest.id,p_actor,filename,media_type,content from app_private.work_attachments';
begin
  if strpos(writer,source)=0 then raise exception 'Cópia de anexos incompatível'; end if;
  execute replace(replace(writer,'author_id,filename,media_type,content)','author_id,filename,media_type,content,field_id)'),
    source,'select p_org,dest.id,p_actor,filename,media_type,content,case when p_task is null then (fields->>field_id::text)::uuid else field_id end from app_private.work_attachments');
end $migration$;

alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_before_file_fields;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_before_file_fields(p_org,p_actor,p_ids,p_items);
begin
  if headers is not null and headers->>'x-symbach-files' is distinct from '1' then
    return jsonb_set(data,'{pipelines}',coalesce((select jsonb_agg(jsonb_set(b,'{properties}',coalesce((
      select jsonb_agg(f order by pos) from jsonb_array_elements(b->'properties') with ordinality a(f,pos)
      where f->>'type'<>'file'
    ),'[]')) order by n) from jsonb_array_elements(data->'pipelines') with ordinality boards(b,n)),'[]'));
  end if;
  if not p_items then return data; end if;
  return data||jsonb_build_object('fieldFiles',coalesce((
    select jsonb_agg(jsonb_build_object('itemId',a.item_id,'fieldId',a.field_id,'id',a.id,'filename',a.filename,
      'mediaType',a.media_type,'size',octet_length(a.content),'authorId',a.author_id,'createdAt',a.created_at)
      order by a.created_at,a.id)
    from jsonb_array_elements(data->'rows') r join app_private.work_attachments a
      on a.organization_id=p_org and a.item_id=(r->>'id')::uuid and a.field_id is not null
  ),'[]'));
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) to service_role;

-- Use o mesmo mapeamento da produção automática, inclusive quando há colisão de nomes.
do $migration$
declare
  writer text:=pg_get_functiondef('app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid)'::regprocedure);
  manual text:=pg_get_functiondef('app_private.transfer_work(uuid,uuid,jsonb)'::regprocedure);
  cols text:='author_id,filename,media_type,content)';
  expanded text:='author_id,filename,media_type,content,field_id)';
  skip_empty text:=$q$if incoming is null and src.task_type<>'vsl' then continue; end if;$q$;
  record_value text:='if incoming is not null then';
  auto_copy text:='select p_org,target_id,p_actor,filename,media_type,content from app_private.work_attachments';
  manual_copy text:='select p_org,video.id,p_actor,filename,media_type,content from app_private.work_attachments';
begin
  if strpos(writer,skip_empty)=0 or strpos(writer,record_value)=0 or strpos(writer,auto_copy)=0 or
    strpos(writer,'matched jsonb;')=0 or strpos(manual,manual_copy)=0 or strpos(manual,cols)=0 or strpos(writer,cols)=0
    then raise exception 'Transferência de anexos incompatível'; end if;
  writer:=replace(writer,'matched jsonb;',$q$matched jsonb; file_map jsonb:='{}';$q$);
  writer:=replace(writer,skip_empty,$q$if incoming is null and src.task_type<>'vsl' and not (
    field->>'type'='file' and exists(select from app_private.work_attachments a where a.organization_id=p_org
      and a.item_id=src.id and a.field_id=(field->>'id')::uuid)) then continue; end if;$q$);
  writer:=replace(writer,record_value,$q$if field->>'type'='file' then
      file_map:=file_map||jsonb_build_object(field->>'id',matched->>'id');
    end if;
    if incoming is not null then$q$);
  execute replace(replace(writer,cols,expanded),auto_copy,
    'select p_org,target_id,p_actor,filename,media_type,content,(file_map->>field_id::text)::uuid from app_private.work_attachments');
  -- O envio manual não cria definições. Sem campo compatível, mantém o anexo geral no destino.
  execute replace(replace(manual,cols,expanded),manual_copy,$q$select p_org,video.id,p_actor,filename,media_type,content,
    (select (g->>'id')::uuid from app_private.work_pipelines p,app_private.work_pipelines d,
      jsonb_array_elements(p.properties) f,jsonb_array_elements(d.properties) g
      where p.organization_id=p_org and d.organization_id=p_org and p.id=source.pipeline_id and d.id=dest
        and f->>'id'=a.field_id::text and g->>'type'='file'
        and app_private.editing_key(g->>'title')=app_private.editing_key(f->>'title')
      order by (g->>'id'=f->>'id') desc,g->>'id' limit 1)
    from app_private.work_attachments a$q$);
end $migration$;
