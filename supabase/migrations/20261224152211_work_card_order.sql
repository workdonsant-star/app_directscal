set local lock_timeout='5s';

-- A ordem é pessoal e não deve ser sobrescrita por uma alteração concorrente de filtros.
alter table app_private.work_views add column task_orders jsonb not null default '{}'
  check (jsonb_typeof(task_orders)='object');

create function app_private.prune_work_orders() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.task_orders <> '{}' then
    select coalesce(jsonb_object_agg(k,v),'{}') into new.task_orders
    from jsonb_each(new.task_orders) a(k,v)
    where k='todas' or exists(select from jsonb_array_elements(new.preferences->'tabs') t where t->>'id'=k);
  end if;
  return new;
end $$;
revoke all on function app_private.prune_work_orders() from public,anon,authenticated;
create trigger prune_work_orders before update of preferences on app_private.work_views
  for each row execute function app_private.prune_work_orders();

alter function app_private.write_editing_items(uuid,uuid,jsonb) rename to write_items_before_position;
create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb:=p_commands->0;
  board uuid:=(cmd->>'pipelineId')::uuid;
  tab text:=cmd->>'tabId';
  anchor uuid;
  dest uuid;
  item app_private.work_items;
  prefs jsonb;
  orders jsonb;
  receipt jsonb;
  ids uuid[];
  pos integer;
begin
  if cmd->>'action' is distinct from 'position' then
    return app_private.write_items_before_position(p_org,p_actor,p_commands);
  end if;
  anchor:=(cmd->>'targetId')::uuid;
  dest:=(cmd->>'stageId')::uuid;
  if jsonb_array_length(p_commands)<>1 or tab is null or coalesce(cmd->>'side','') not in ('before','after')
    or anchor=(cmd->>'id')::uuid then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  perform from app_private.work_pipelines where organization_id=p_org and id=board for share;
  if app_private.work_role(p_org,p_actor,board) is null then raise sqlstate 'PT403'; end if;
  perform from app_private.work_items where organization_id=p_org and pipeline_id=board
    and id in (anchor,(cmd->>'id')::uuid) order by id for update;
  select * into item from app_private.work_items where organization_id=p_org and pipeline_id=board
    and id=(cmd->>'id')::uuid and not archived;
  if not found or item.version is distinct from (cmd->>'version')::int or not exists(
    select from app_private.work_items where organization_id=p_org and pipeline_id=board and id=anchor
      and stage_id=dest and not archived) then raise sqlstate 'PT409'; end if;

  insert into app_private.work_views(organization_id,pipeline_id,user_id,preferences)
    values(p_org,board,p_actor,'{}') on conflict do nothing;
  select preferences,task_orders into prefs,orders from app_private.work_views
    where organization_id=p_org and pipeline_id=board and user_id=p_actor for update;
  if prefs ? 'tabs' then
    select t->'filters' into prefs from jsonb_array_elements(prefs->'tabs') t
      where t->>'id'=tab and t->>'layout'='kanban';
    if not found then raise sqlstate 'PT409'; end if;
  elsif tab<>'todas' or prefs->>'favorite'='list' then raise sqlstate 'PT409';
  end if;
  if prefs ? 'sort' then raise sqlstate 'PT409'; end if;

  if item.stage_id<>dest then
    receipt:=app_private.write_items_before_position(p_org,p_actor,jsonb_build_array(jsonb_build_object(
      'action','update','pipelineId',board,'id',item.id,'version',item.version,'stageId',dest,
      'title',item.title,'description',item.description,'kind',item.kind,'taskType',item.task_type,
      'offerId',item.offer_id,'productId',item.product_id,'assigneeId',item.assignee_id,
      'deadline',item.deadline,'priority',item.priority)));
  else
    receipt:=jsonb_build_array(jsonb_build_object('id',item.id,'version',item.version));
  end if;

  select array_agg(i.id order by a.n,i.created_at,i.batch,i.ad nulls first,i.hook nulls first,i.id)
    into ids from app_private.work_items i
    left join jsonb_array_elements_text(orders->tab) with ordinality a(k,n) on i.id=a.k::uuid
    where i.organization_id=p_org and i.pipeline_id=board and i.id<>item.id;
  pos:=array_position(ids,anchor);
  if pos is null then raise sqlstate 'PT409'; end if;
  if cmd->>'side'='before' then pos:=pos-1; end if;
  update app_private.work_views set task_orders=jsonb_set(orders,array[tab],
    to_jsonb(ids[:pos] || array[item.id] || ids[pos+1:]))
    where organization_id=p_org and pipeline_id=board and user_id=p_actor;
  return receipt;
end $$;
revoke all on function app_private.write_editing_items(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.write_editing_items(uuid,uuid,jsonb) to service_role;

create or replace function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_workspace_before_icons(p_org,p_actor,p_ids,p_items);
  show_orders boolean:=p_items and (headers is null or coalesce(headers->>'x-symbach-order'='1',false));
  icons boolean:=headers is null or coalesce(headers->>'x-symbach-icons'='1',false);
  groups_enabled boolean:=headers is null or coalesce(headers->>'x-symbach-groups'='1',false);
begin
  return jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(
      (case when groups_enabled then entry else
        jsonb_set(entry,'{preferences}',app_private.view_without_field_groups(entry->'preferences')) end)
      || (case when show_orders and v.task_orders<>'{}' then jsonb_build_object('taskOrders',v.task_orders)
          else '{}'::jsonb end)
      || (case when icons and p.sidebar_icon is not null then jsonb_build_object('sidebarIcon',p.sidebar_icon)
          else '{}'::jsonb end) order by pos)
    from jsonb_array_elements(data->'pipelines') with ordinality a(entry,pos)
    join app_private.work_pipelines p on p.organization_id=p_org and p.id=(entry->>'id')::uuid
    left join app_private.work_views v on (v.organization_id,v.pipeline_id,v.user_id)=(p_org,p.id,p_actor)
  ),'[]'::jsonb));
end $$;
