create table app_private.work_comments (
  organization_id uuid not null,
  item_id uuid not null,
  id uuid not null default gen_random_uuid(),
  parent_id uuid,
  author_id uuid not null,
  body text,
  created_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz,
  deleted_at timestamptz,
  version integer not null default 1,
  primary key(organization_id,item_id,id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,item_id,parent_id) references app_private.work_comments,
  check ((deleted_at is null and body is not null and length(trim(body)) between 1 and 5000)
      or (deleted_at is not null and body is null))
);

create table app_private.work_comment_events (
  organization_id uuid not null,
  item_id uuid not null,
  comment_id uuid not null,
  version integer not null,
  actor_id uuid not null,
  action text not null check(action in ('create','reply','edit','delete')),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,item_id,comment_id,version),
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade
);
alter table app_private.work_comments enable row level security;
alter table app_private.work_comment_events enable row level security;
revoke all on app_private.work_comments,app_private.work_comment_events from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_comments to service_role;
grant select,insert on app_private.work_comment_events to service_role;

create function app_private.work_conversation(p_org uuid,p_actor uuid,p_item uuid,p_input jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  board uuid;
  archived_item boolean;
  current_comment app_private.work_comments;
  operation text:=p_input->>'action';
  parent uuid:=(p_input->>'parentId')::uuid;
begin
  select pipeline_id into board from app_private.work_items where organization_id=p_org and id=p_item;
  if p_input is not null then
    perform from app_private.work_pipelines where organization_id=p_org and id=board for share;
    select archived into archived_item from app_private.work_items where organization_id=p_org and id=p_item for share;
  end if;
  if app_private.work_role(p_org,p_actor,board) is null then raise sqlstate 'PT403'; end if;
  if archived_item then raise sqlstate 'PT409'; end if;
  if p_input is not null then
    if operation='create' then
      if parent is not null then
        select coalesce(parent_id,id) into parent from app_private.work_comments
          where organization_id=p_org and item_id=p_item and id=parent and deleted_at is null for share;
        if not found then raise sqlstate 'PT409'; end if;
        operation:='reply';
      end if;
      insert into app_private.work_comments(organization_id,item_id,parent_id,author_id,body)
        values(p_org,p_item,parent,p_actor,p_input->>'body') returning * into current_comment;
    elsif operation in ('edit','delete') then
      select * into current_comment from app_private.work_comments
        where organization_id=p_org and item_id=p_item and id=(p_input->>'id')::uuid and author_id=p_actor for update;
      if not found then raise sqlstate 'PT403'; end if;
      if current_comment.deleted_at is not null or current_comment.version is distinct from (p_input->>'version')::int
        then raise sqlstate 'PT409'; end if;
      update app_private.work_comments set version=version+1,
        body=case when operation='edit' then p_input->>'body' end,
        edited_at=case when operation='edit' then clock_timestamp() else edited_at end,
        deleted_at=case when operation='delete' then clock_timestamp() end
        where organization_id=p_org and item_id=p_item and id=current_comment.id returning * into current_comment;
    else raise sqlstate 'PT400'; end if;
    insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
      values(p_org,p_item,current_comment.id,current_comment.version,p_actor,operation);
  end if;
  return jsonb_build_object(
    'comments',coalesce((select jsonb_agg(jsonb_build_object('id',id,'parentId',parent_id,'authorId',author_id,
        'body',body,'version',version,'createdAt',created_at,'editedAt',edited_at,'deletedAt',deleted_at) order by created_at,id)
      from app_private.work_comments where organization_id=p_org and item_id=p_item),'[]'),
    'activity',coalesce((select jsonb_agg(jsonb_build_object('id',comment_id,'actorId',actor_id,
        'action',action,'version',version,'recordedAt',recorded_at) order by recorded_at,version)
      from app_private.work_comment_events where organization_id=p_org and item_id=p_item),'[]')
  );
end $$;
revoke all on function app_private.work_conversation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_conversation(uuid,uuid,uuid,jsonb) to service_role;
