create table app_private.work_items (
  organization_id uuid not null,
  pipeline_id uuid not null,
  id uuid not null default gen_random_uuid(),
  kind text not null check(kind in ('offer','task','product')),
  stage_id uuid not null,
  title text not null check(length(trim(title)) between 1 and 200),
  properties jsonb not null default '{}',
  code text,
  naming_version integer,
  batch integer,
  ad integer,
  hook integer,
  description text not null default '',
  offer_id uuid,
  product_id uuid,
  parent_id uuid,
  assignee_id uuid,
  task_type text,
  priority text check(priority in ('Baixa','Normal','Alta','Urgente')),
  deadline date,
  archived boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid not null,
  primary key(organization_id,id),
  foreign key(organization_id,pipeline_id) references app_private.work_pipelines on delete cascade,
  foreign key(organization_id,offer_id) references app_private.work_items,
  foreign key(organization_id,product_id) references app_private.work_items,
  foreign key(organization_id,parent_id) references app_private.work_items,
  check (kind='task' or (offer_id is null and parent_id is null and task_type is null)),
  check (kind='offer' or product_id is null)
);
create unique index work_batch_sequence on app_private.work_items(organization_id,offer_id,batch)
  where task_type='creative_batch' and batch is not null;
create unique index work_creative_sequence on app_private.work_items(organization_id,offer_id,ad,hook)
  where task_type='creative' and ad is not null;
create index work_items_board on app_private.work_items(organization_id,pipeline_id,stage_id);
create index work_items_offer on app_private.work_items(organization_id,offer_id);
create table app_private.work_events (
  organization_id uuid not null,
  item_id uuid not null,
  version integer not null,
  actor_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  previous_stage uuid,
  current_stage uuid not null,
  stage_title text not null,
  completed boolean not null,
  snapshot jsonb not null,
  primary key(organization_id,item_id,version),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade
);
alter table app_private.work_items enable row level security;
alter table app_private.work_events enable row level security;
revoke all on app_private.work_items,app_private.work_events from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_items to service_role;
grant select,insert on app_private.work_events to service_role;

create function app_private.guard_work_stages() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from app_private.work_items i where i.organization_id=new.organization_id
    and i.pipeline_id=new.id and not exists(
      select from jsonb_array_elements(new.stages) s where (s->>'id')::uuid=i.stage_id
    )) then raise sqlstate 'PT409'; end if;
  if new.properties is distinct from old.properties and exists(
    select from app_private.work_items i, jsonb_each(i.properties) entry
    where i.organization_id=new.organization_id and i.pipeline_id=new.id and not exists(
      select from jsonb_array_elements(new.properties) f, jsonb_array_elements(old.properties) prior
      where f->>'id'=entry.key and prior->>'id'=entry.key and f->>'type'=prior->>'type'
        and (f->>'type' not in ('category','tags') or (f->'options') @> entry.value)
    )
  ) then raise sqlstate 'PT409'; end if;
  return new;
end $$;
revoke all on function app_private.guard_work_stages() from public,anon,authenticated;
create trigger preserve_used_stages before update of stages,properties on app_private.work_pipelines
  for each row execute function app_private.guard_work_stages();

create table app_private.work_transfers (
  organization_id uuid not null,
  source_id uuid not null,
  video_id uuid not null,
  returned boolean not null default false,
  history jsonb not null default '[]',
  primary key(organization_id,source_id),
  unique(organization_id,video_id),
  foreign key(organization_id,source_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,video_id) references app_private.work_items on delete cascade
);
alter table app_private.work_transfers enable row level security;
revoke all on app_private.work_transfers from public,anon,authenticated;
grant select,insert,update on app_private.work_transfers to service_role;

create function app_private.read_work_items(p_org uuid,p_actor uuid,p_pipeline uuid,p_item uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  if app_private.work_role(p_org,p_actor,p_pipeline) is null then raise sqlstate 'PT403'; end if;
  select coalesce(jsonb_agg((to_jsonb(i)-'organization_id') || jsonb_build_object(
    'transfer',(select jsonb_build_object('side',case when i.id=t.source_id then 'copy' else 'video' end,
      'returned',t.returned,'counterpart',case when app_private.work_role(p_org,p_actor,j.pipeline_id) is not null then j.id end,
      'history',case when p_item is not null then t.history else '[]'::jsonb end)
      from app_private.work_transfers t join app_private.work_items j
      on j.organization_id=t.organization_id and j.id=case when i.id=t.source_id then t.video_id else t.source_id end
      where t.organization_id=p_org and i.id in (t.source_id,t.video_id)),
    'events',case when p_item is not null then (
      select jsonb_agg(to_jsonb(e)-'organization_id'-'item_id' order by e.version)
      from app_private.work_events e where e.organization_id=p_org and e.item_id=i.id
    ) else '[]'::jsonb end
  ) order by i.created_at,i.batch,i.ad nulls first,i.hook nulls first,i.id),'[]') into result
  from app_private.work_items i where i.organization_id=p_org and i.pipeline_id=p_pipeline
    and (p_item is null or i.id=p_item);
  if p_item is not null and jsonb_array_length(result)=0 then raise sqlstate 'PT403'; end if;
  return result;
end $$;

create function app_private.write_work_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb;
  board uuid;
  old_item app_private.work_items;
  item app_private.work_items;
  stage jsonb;
  entry record;
  field jsonb;
  result jsonb:='[]';
begin
  if jsonb_array_length(p_commands) not between 1 and 100 then raise sqlstate 'PT400'; end if;
  if p_commands->0->>'action' in ('send','return') then
    return app_private.transfer_work(p_org,p_actor,p_commands);
  end if;
  if p_commands->0 ? 'namingVersion' then
    perform pg_advisory_xact_lock_shared(hashtextextended(p_org::text, 24));
    if (p_commands->0->>'namingVersion')::integer is distinct from
      (select coalesce(max(version),0) from app_private.work_naming where organization_id=p_org)
      then raise sqlstate 'PT409'; end if;
  end if;
  -- A ordem dos locks independe da ordem da seleção na interface.
  perform from app_private.work_pipelines where organization_id=p_org
    and id in (select (c->>'pipelineId')::uuid from jsonb_array_elements(p_commands) c)
    order by id for share;
  perform from app_private.work_items where organization_id=p_org
    and id in (select (c->>'id')::uuid from jsonb_array_elements(p_commands) c)
    order by id for update;
  for cmd in select value from jsonb_array_elements(p_commands) loop
    board:=(cmd->>'pipelineId')::uuid;
    if app_private.work_role(p_org,p_actor,board) is null then raise sqlstate 'PT403'; end if;
    select * into old_item from app_private.work_items
      where organization_id=p_org and pipeline_id=board and id=(cmd->>'id')::uuid;
    if cmd->>'action'='create' then
      item:=null;
      item.id:=gen_random_uuid();
      item.organization_id:=p_org;
      item.pipeline_id:=board;
      item.kind:=cmd->>'kind';
      item.created_by:=p_actor;
      item.created_at:=clock_timestamp();
      item.version:=1;
      item.archived:=false;
      item.code:=cmd->>'code';
      item.naming_version:=(cmd->>'namingVersion')::integer;
      item.batch:=(cmd->>'batch')::integer;
      item.ad:=(cmd->>'ad')::integer;
      item.hook:=(cmd->>'hook')::integer;
      item.parent_id:=(cmd->>'parentId')::uuid;
    else
      if old_item.id is null then raise sqlstate 'PT403'; end if;
      if old_item.version is distinct from (cmd->>'version')::int then raise sqlstate 'PT409'; end if;
      if old_item.batch is not null and cmd->>'action'='update' and
        (old_item.task_type is distinct from cmd->>'taskType' or old_item.offer_id is distinct from (cmd->>'offerId')::uuid)
        then raise sqlstate 'PT409'; end if;
      item:=old_item;
      item.version:=item.version+1;
    end if;
    if cmd->>'action' in ('archive','restore') then
      item.archived:=cmd->>'action'='archive';
      if item.archived=old_item.archived then raise sqlstate 'PT409'; end if;
    elsif cmd->>'action' in ('create','update') then
      if item.archived then raise sqlstate 'PT409'; end if;
      item.properties:=coalesce(cmd->'properties',old_item.properties,'{}');
      if item.properties is distinct from old_item.properties then
        for entry in select * from jsonb_each(item.properties) loop
          select f into field from app_private.work_pipelines p,jsonb_array_elements(p.properties) f
            where p.organization_id=p_org and p.id=board and f->>'id'=entry.key;
          if field is null then raise sqlstate 'PT409'; end if;
          if field->>'type' in ('tags','category') and (not (field->'options') @> entry.value
              or (field->>'type'='category' and jsonb_array_length(entry.value)<>1))
            then raise sqlstate 'PT400'; end if;
          if field->>'type'='url' and exists(select from jsonb_array_elements_text(entry.value) v
            where v !~* '^https?://[a-z0-9][a-z0-9.-]*(:[0-9]+)?([/?#][^[:space:]]*)?$')
            then raise sqlstate 'PT400'; end if;
          if field->>'type'='person' then
            if exists(select from jsonb_array_elements_text(entry.value) v
              where v !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$')
              then raise sqlstate 'PT400'; end if;
            if exists(select from jsonb_array_elements_text(entry.value) v
              where not coalesce((old_item.properties->entry.key) ? v,false)
                and app_private.work_role(p_org,v::uuid,board) is null)
              then raise sqlstate 'PT403'; end if;
          end if;
        end loop;
      end if;
      item.title:=cmd->>'title';
      item.description:=cmd->>'description';
      item.stage_id:=(cmd->>'stageId')::uuid;
      item.assignee_id:=(cmd->>'assigneeId')::uuid;
      item.priority:=cmd->>'priority';
      item.deadline:=(cmd->>'deadline')::date;
      item.offer_id:=(cmd->>'offerId')::uuid;
      item.product_id:=(cmd->>'productId')::uuid;
      item.task_type:=cmd->>'taskType';
      if exists(select from app_private.work_transfers t where t.organization_id=p_org
        and item.id in (t.source_id,t.video_id) and (item.task_type is distinct from old_item.task_type
          or item.offer_id is distinct from old_item.offer_id))
        then raise sqlstate 'PT409'; end if;
      if item.kind is distinct from cmd->>'kind' then raise sqlstate 'PT400'; end if;
      if item.assignee_id is not null and app_private.work_role(p_org,item.assignee_id,board) is null
        then raise sqlstate 'PT403'; end if;
      if item.offer_id is not null and not exists(
        select from app_private.work_items i where i.organization_id=p_org and i.id=item.offer_id
          and i.kind='offer' and (not i.archived or i.id=old_item.offer_id)
          and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
      ) then raise sqlstate 'PT403'; end if;
      if item.product_id is not null and not exists(
        select from app_private.work_items i where i.organization_id=p_org and i.id=item.product_id
          and i.kind='product' and (not i.archived or i.id=old_item.product_id)
          and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
      ) then raise sqlstate 'PT403'; end if;
      if item.parent_id is not null and not exists(
        select from app_private.work_items i where i.organization_id=p_org and i.id=item.parent_id
          and i.kind='task' and i.pipeline_id=board and i.offer_id is not distinct from item.offer_id
          and (not i.archived or i.id=old_item.parent_id)
      ) then raise sqlstate 'PT403'; end if;
      if item.offer_id is distinct from old_item.offer_id and exists(
        select from app_private.work_items i where i.organization_id=p_org and i.parent_id=item.id
      ) then raise sqlstate 'PT409'; end if;
    else raise sqlstate 'PT400'; end if;
    select s into stage from app_private.work_pipelines p,jsonb_array_elements(p.stages) s
      where p.organization_id=p_org and p.id=board and (s->>'id')::uuid=item.stage_id;
    if stage is null then raise sqlstate 'PT409'; end if;
    if old_item.id is null then
      insert into app_private.work_items select item.*;
    else
      update app_private.work_items set title=item.title,properties=item.properties,description=item.description,stage_id=item.stage_id,
        assignee_id=item.assignee_id,priority=item.priority,deadline=item.deadline,offer_id=item.offer_id,
        product_id=item.product_id,task_type=item.task_type,version=item.version,archived=item.archived
      where organization_id=p_org and id=item.id;
    end if;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,
      stage_title,completed,snapshot)
    values(p_org,item.id,item.version,p_actor,old_item.stage_id,item.stage_id,
      stage->>'title',coalesce((stage->>'completed')::boolean,false),to_jsonb(item)-'organization_id');
    result:=result||jsonb_build_object('id',item.id,'version',item.version);
    if cmd ? 'children' then
      result:=result||app_private.write_work_items(p_org,p_actor,(
        select jsonb_agg(child||jsonb_build_object('parentId',item.id) order by position)
        from jsonb_array_elements(cmd->'children') with ordinality as children(child,position)
      ));
    end if;
  end loop;
  return result;
end $$;
revoke all on function app_private.read_work_items(uuid,uuid,uuid,uuid),
  app_private.write_work_items(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.read_work_items(uuid,uuid,uuid,uuid),
  app_private.write_work_items(uuid,uuid,jsonb) to service_role;
