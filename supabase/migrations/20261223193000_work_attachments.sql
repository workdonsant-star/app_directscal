-- Anexos pequenos: a transação grava os bytes e a referência ou não grava nenhum dos dois.
create table app_private.work_attachments (
  organization_id uuid not null,
  item_id uuid not null,
  id uuid not null default gen_random_uuid(),
  author_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  filename text not null check (length(filename) between 1 and 180),
  media_type text not null check (media_type in ('application/pdf','image/png','image/jpeg','image/webp','text/plain')),
  content bytea not null check (octet_length(content) between 1 and 4194304),
  primary key (organization_id,item_id,id),
  foreign key (organization_id,item_id) references app_private.work_items on delete cascade
);
alter table app_private.work_attachments enable row level security;
revoke all on app_private.work_attachments from public,anon,authenticated,service_role;
grant select,insert,delete on app_private.work_attachments to service_role;

create function app_private.work_files(p_org uuid,p_actor uuid,p_item uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  board uuid;
  operation text:=p_input->>'action';
  target uuid:=(p_input->>'id')::uuid;
  board_role text;
  archived_item boolean;
  result jsonb;
begin
  select pipeline_id into board from app_private.work_items where organization_id=p_org and id=p_item;
  if operation in ('upload','remove') then
    perform from app_private.work_pipelines where organization_id=p_org and id=board for share;
    select archived into archived_item from app_private.work_items where organization_id=p_org and id=p_item for share;
  end if;
  board_role:=app_private.work_role(p_org,p_actor,board);
  if board_role is null then raise sqlstate 'PT403'; end if;
  if archived_item then raise sqlstate 'PT409'; end if;
  if operation='upload' then
    insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)
      values(p_org,p_item,p_actor,p_input->>'filename',p_input->>'mediaType',decode(p_input->>'bytes','base64'))
      returning id into target;
  elsif operation='remove' then
    delete from app_private.work_attachments
      where organization_id=p_org and item_id=p_item and id=target and (author_id=p_actor or board_role='owner');
    if not found then raise sqlstate 'PT403'; end if;
    return jsonb_build_object('id',target);
  elsif operation='download' then
    select jsonb_build_object('filename',filename,'mediaType',media_type,'bytes',encode(content,'base64'))
      into result from app_private.work_attachments
      where organization_id=p_org and item_id=p_item and id=target;
    if result is null then raise sqlstate 'PT403'; end if;
    return result;
  elsif operation is distinct from 'list' then raise sqlstate 'PT400';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'filename',filename,'mediaType',media_type,
    'size',octet_length(content),'authorId',author_id,'createdAt',created_at) order by created_at,id),'[]')
    into result from app_private.work_attachments
    where organization_id=p_org and item_id=p_item and (target is null or id=target);
  return result;
end $$;
revoke all on function app_private.work_files(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_files(uuid,uuid,uuid,jsonb) to service_role;
