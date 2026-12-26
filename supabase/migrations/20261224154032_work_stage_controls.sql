set local lock_timeout='5s';

alter table app_private.work_pipelines add column retired_stages jsonb not null default '[]'
  check (jsonb_typeof(retired_stages)='array' and jsonb_array_length(retired_stages)<=100);

-- A restauração reaproveita o ID e não desfaz a movimentação dos itens.
create function app_private.remember_work_stages() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  select coalesce(jsonb_agg(entry order by pos),'[]') into new.retired_stages from (
    select entry,pos from jsonb_array_elements(old.stages || old.retired_stages) with ordinality a(entry,pos)
    where not exists(select from jsonb_array_elements(new.stages) s where s->>'id'=entry->>'id')
    order by pos limit 100
  ) recent;
  return new;
end $$;
revoke all on function app_private.remember_work_stages() from public,anon,authenticated;
create trigger remember_work_stages before update of stages on app_private.work_pipelines
  for each row when (old.stages is distinct from new.stages) execute function app_private.remember_work_stages();

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_before_stage_controls;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  board app_private.work_pipelines;
  target jsonb;
  origin uuid;
  destination uuid;
begin
  if p_input->>'action' is distinct from 'removeStage' then
    return app_private.configure_before_stage_controls(p_org,p_actor,p_input);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  if app_private.work_role(p_org,p_actor,(p_input->>'id')::uuid) is distinct from 'owner' then
    raise sqlstate 'PT403';
  end if;
  select * into board from app_private.work_pipelines
    where organization_id=p_org and id=(p_input->>'id')::uuid for update;
  if not found or board.version is distinct from (p_input->>'version')::int then raise sqlstate 'PT409'; end if;
  origin:=(p_input->>'stageId')::uuid;
  select s into target from jsonb_array_elements(board.stages) with ordinality a(s,n)
    where not coalesce((s->>'completed')::boolean,false)
    order by (app_private.editing_key(s->>'title')='a fazer') desc,n limit 1;
  destination:=(target->>'id')::uuid;
  if destination is null or origin=destination or not exists(
    select from jsonb_array_elements(board.stages) s where (s->>'id')::uuid=origin
      and not coalesce((s->>'completed')::boolean,false)
  ) then raise sqlstate 'PT409'; end if;

  -- Ambas as etapas são abertas. Não disparar fluxos de conclusão ou edição de conteúdo.
  with moved as (
    update app_private.work_items set stage_id=destination,version=version+1
      where organization_id=p_org and pipeline_id=board.id and stage_id=origin returning *
  )
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,
    stage_title,completed,snapshot)
    select p_org,m.id,m.version,p_actor,origin,destination,target->>'title',false,to_jsonb(m)-'organization_id'
    from moved m;

  update app_private.work_pipelines set stages=(
    select jsonb_agg(s order by n) from jsonb_array_elements(board.stages) with ordinality a(s,n)
    where (s->>'id')::uuid<>origin
  ),version=version+1 where organization_id=p_org and id=board.id;
  return board.id;
end $$;
revoke all on function app_private.configure_work_pipeline(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.configure_work_pipeline(uuid,uuid,jsonb) to service_role;

-- Leitores com o contrato anterior recebem os mesmos filtros que já conheciam.
create function app_private.view_without_stage_controls(p jsonb) returns jsonb
language plpgsql immutable strict security invoker set search_path='' as $$
begin
  p:=p-'stageColors'-'stageOrder';
  if p ? 'tabs' then
    p:=jsonb_set(p,'{tabs}',coalesce((select jsonb_agg(case when t ? 'filters' then
      jsonb_set(t,'{filters}',app_private.view_without_stage_controls(t->'filters'))
      else t end order by pos) from jsonb_array_elements(p->'tabs') with ordinality a(t,pos)),'[]'));
  end if;
  return p;
end $$;
revoke all on function app_private.view_without_stage_controls(jsonb) from public,anon,authenticated;
grant execute on function app_private.view_without_stage_controls(jsonb) to service_role;

create or replace function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_workspace_before_icons(p_org,p_actor,p_ids,p_items);
  controls boolean:=headers is null or coalesce(headers->>'x-symbach-stages'='1',false);
  show_orders boolean:=p_items and (headers is null or coalesce(headers->>'x-symbach-order'='1',false));
  icons boolean:=headers is null or coalesce(headers->>'x-symbach-icons'='1',false);
  groups_enabled boolean:=headers is null or coalesce(headers->>'x-symbach-groups'='1',false);
begin
  if not controls then
    data:=jsonb_set(data,'{pipelines}',coalesce((select jsonb_agg(
      jsonb_set(b,'{preferences}',app_private.view_without_stage_controls(b->'preferences')) order by n)
      from jsonb_array_elements(data->'pipelines') with ordinality a(b,n)),'[]'));
  end if;
  return jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(
      (case when groups_enabled then entry else
        jsonb_set(entry,'{preferences}',app_private.view_without_field_groups(entry->'preferences')) end)
      || (case when controls and entry->>'role'='owner' and p.retired_stages<>'[]'
          then jsonb_build_object('retiredStages',p.retired_stages) else '{}'::jsonb end)
      || (case when show_orders and v.task_orders<>'{}' then jsonb_build_object('taskOrders',v.task_orders)
          else '{}'::jsonb end)
      || (case when icons and p.sidebar_icon is not null then jsonb_build_object('sidebarIcon',p.sidebar_icon)
          else '{}'::jsonb end) order by pos)
    from jsonb_array_elements(data->'pipelines') with ordinality a(entry,pos)
    join app_private.work_pipelines p on p.organization_id=p_org and p.id=(entry->>'id')::uuid
    left join app_private.work_views v on (v.organization_id,v.pipeline_id,v.user_id)=(p_org,p.id,p_actor)
  ),'[]'::jsonb));
end $$;

-- Um item anterior à primeira movimentação pode não ter eventos. Entregar a lista vazia
-- antes de os adaptadores de compatibilidade percorrerem os snapshots.
do $migration$
declare
  reader text:=pg_get_functiondef('app_private.read_production_items(uuid,uuid,uuid,uuid)'::regprocedure);
  aggregation text:=$q$jsonb_agg(to_jsonb(e)-'organization_id'-'item_id' order by e.version)$q$;
begin
  if strpos(reader,aggregation)=0 then raise exception 'Leitor de eventos incompatível'; end if;
  execute replace(reader,aggregation,'coalesce('||aggregation||',''[]''::jsonb)');
end $migration$;
