set local lock_timeout='3s';
-- Acompanhamento do teste sem reabrir a produção nem criar outra tarefa.
alter table app_private.work_items add column ad_status text
  check (ad_status in ('Aguardando teste','Em teste','Em análise','Validado','Rejeitado','Backlog'));

alter function app_private.write_editing_items(uuid,uuid,jsonb) rename to write_production_items;
create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb;
  item app_private.work_items;
  stage text;
  result jsonb := '[]';
begin
  if not exists(select from jsonb_array_elements(p_commands) c where c->>'action'='adStatus') then
    return app_private.write_production_items(p_org,p_actor,p_commands);
  end if;
  if jsonb_array_length(p_commands)>100 or exists(
    select from jsonb_array_elements(p_commands) c where c->>'action' is distinct from 'adStatus' or c->>'status' is null
  ) then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from app_private.work_pipelines where organization_id=p_org
    and id in (select (c->>'pipelineId')::uuid from jsonb_array_elements(p_commands) c)
    order by id for share;
  perform from app_private.work_items where organization_id=p_org
    and id in (select (c->>'id')::uuid from jsonb_array_elements(p_commands) c)
    order by id for update;
  for cmd in select value from jsonb_array_elements(p_commands) loop
    select * into item from app_private.work_items where organization_id=p_org
      and pipeline_id=(cmd->>'pipelineId')::uuid and id=(cmd->>'id')::uuid;
    if item.id is null or app_private.work_role(p_org,p_actor,item.pipeline_id) is null then raise sqlstate 'PT403'; end if;
    select s->>'title' into stage from app_private.work_pipelines p
      cross join lateral jsonb_array_elements(p.stages) s
      left join app_private.work_transfers t on t.organization_id=p_org and (t.video_id=item.id or t.source_id=item.id)
      where p.organization_id=p_org and p.id=item.pipeline_id and s->>'id'=item.stage_id::text
      and (s->>'completed')::boolean and ((t.video_id=item.id and not t.returned)
        or (t.video_id is null and app_private.editing_key(p.title)='video'));
    if item.version is distinct from (cmd->>'version')::int or item.archived
      or item.task_type is distinct from 'creative' or stage is null then raise sqlstate 'PT409'; end if;
    update app_private.work_items set ad_status=cmd->>'status',version=version+1
      where organization_id=p_org and id=item.id returning * into item;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      values(p_org,item.id,item.version,p_actor,item.stage_id,item.stage_id,stage,true,to_jsonb(item)-'organization_id');
    result:=result||jsonb_build_object('id',item.id,'version',item.version);
  end loop;
  return result;
end $$;
revoke all on function app_private.write_editing_items(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.write_editing_items(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';

-- Clientes PostgREST anteriores usam contratos estritos, inclusive nos snapshots.
create function app_private.work_format_v2() returns boolean language sql stable security invoker set search_path='' as $$
  select case when nullif(current_setting('request.headers',true),'') is null then true
    else coalesce(current_setting('request.headers',true)::jsonb->>'x-symbach-work'='2',false) end
$$;
revoke all on function app_private.work_format_v2() from public,anon,authenticated;
grant execute on function app_private.work_format_v2() to service_role;

-- Data da última entrada em conclusão, sem transportar os snapshots na lista.
alter function app_private.read_work_items(uuid,uuid,uuid,uuid) rename to read_production_items;
create function app_private.read_work_items(p_org uuid,p_actor uuid,p_pipeline uuid,p_item uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(case when not app_private.work_format_v2() then
    jsonb_set(row_data-'ad_status','{events}',coalesce((
      select jsonb_agg(event #- '{snapshot,ad_status}' order by pos)
      from jsonb_array_elements(row_data->'events') with ordinality a(event,pos)
    ),'[]'))
    when row_data->>'task_type'='creative' then
    row_data || jsonb_build_object('completed_at',(
      select e.recorded_at from app_private.work_events e
      where e.organization_id=p_org and e.item_id=(row_data->>'id')::uuid
        and e.completed and e.previous_stage is distinct from e.current_stage
      order by e.version desc limit 1
    )) else row_data end order by n),'[]'::jsonb)
  from jsonb_array_elements(app_private.read_production_items(p_org,p_actor,p_pipeline,p_item))
    with ordinality as entries(row_data,n)
$$;
revoke all on function app_private.read_work_items(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.read_work_items(uuid,uuid,uuid,uuid) to service_role;

-- Comentários antigos já marcados preservam a oferta visível no momento da migração.
alter table app_private.work_comments add column decision_offer_id uuid,
  add foreign key (organization_id,decision_offer_id) references app_private.work_items;
update app_private.work_comments c set decision_offer_id=case when i.kind='offer' then i.id else i.offer_id end
  from app_private.work_items i where i.organization_id=c.organization_id and i.id=c.item_id
    and c.body like '[Decisão] %' and c.deleted_at is null;
create index work_decisions_by_offer on app_private.work_comments(organization_id,decision_offer_id)
  where decision_offer_id is not null;

create function app_private.protect_work_decision() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  item app_private.work_items;
begin
  if tg_op='UPDATE' and old.decision_offer_id is not null then raise sqlstate 'PT409'; end if;
  if new.body like '[Decisão] %' then
    if tg_op<>'INSERT' or new.parent_id is not null or length(trim(substr(new.body,11)))=0 then raise sqlstate 'PT400'; end if;
    select * into item from app_private.work_items where organization_id=new.organization_id and id=new.item_id for share;
    if coalesce(app_private.work_role(new.organization_id,new.author_id,item.pipeline_id),'') not in ('owner','leader')
      then raise sqlstate 'PT403'; end if;
    new.decision_offer_id:=case when item.kind='offer' then item.id else item.offer_id end;
    if not exists(select from app_private.work_items o where o.organization_id=new.organization_id and o.id=new.decision_offer_id
      and o.kind='offer' and not o.archived and app_private.work_role(new.organization_id,new.author_id,o.pipeline_id) is not null)
      then raise sqlstate 'PT409'; end if;
  end if;
  return new;
end $$;
revoke all on function app_private.protect_work_decision() from public,anon,authenticated;
create trigger protect_work_decision before insert or update on app_private.work_comments
  for each row execute function app_private.protect_work_decision();

alter function app_private.work_portfolio(uuid,uuid,jsonb) rename to work_portfolio_metrics;
create function app_private.work_portfolio(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  portfolio jsonb:=app_private.work_portfolio_metrics(p_org,p_actor,p_input);
  offer uuid:=(p_input->>'offerId')::uuid;
begin
  if offer is null then return portfolio; end if;
  return jsonb_set(portfolio,'{decisions}',coalesce((
    select jsonb_agg(jsonb_build_object('itemId',i.id,'id',c.id,'authorId',c.author_id,
      'body',c.body,'createdAt',c.created_at) order by c.created_at desc)
    from app_private.work_comments c join app_private.work_items i on i.organization_id=p_org and i.id=c.item_id
    where c.organization_id=p_org and c.decision_offer_id=offer and c.item_id<>offer and c.deleted_at is null
      and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
  ),'[]'));
end $$;
revoke all on function app_private.work_portfolio(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_portfolio(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';

-- Permissão de reutilização da definição, sem acesso aos valores das tarefas de origem.
create table app_private.work_field_shares (
  organization_id uuid not null, source_id uuid not null, field_id uuid not null, target_id uuid not null,
  primary key(organization_id,source_id,field_id,target_id),
  foreign key(organization_id,source_id) references app_private.work_pipelines on delete cascade,
  foreign key(organization_id,target_id) references app_private.work_pipelines on delete cascade,
  check(source_id<>target_id)
);
create index work_field_shares_target on app_private.work_field_shares(organization_id,target_id);
alter table app_private.work_field_shares enable row level security;
revoke all on app_private.work_field_shares from public,anon,authenticated,service_role;
grant select,insert,delete on app_private.work_field_shares to service_role;

create function app_private.legacy_work_filters(p jsonb) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select (p - array['direction','columnOrder','colorColumns','collapsedStages','offer','priority'])
    - (case when p->>'sort' not in ('title','deadline','priority','createdAt') then 'sort' else '' end)
    - (case when p->>'groupBy'='offer' then 'groupBy' else '' end)
$$;
revoke all on function app_private.legacy_work_filters(jsonb) from public,anon,authenticated;
grant execute on function app_private.legacy_work_filters(jsonb) to service_role;

alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_production_workspace;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
  with workspace as materialized (select app_private.read_production_workspace(p_org,p_actor,p_ids,p_items) as data)
  select case when not app_private.work_format_v2() then jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(jsonb_set(board,'{preferences}',app_private.legacy_work_filters(board->'preferences') ||
      case when board->'preferences' ? 'tabs' then jsonb_build_object('tabs',(
        select jsonb_agg(case when tab ? 'filters' then jsonb_set(tab,'{filters}',app_private.legacy_work_filters(tab->'filters'))
          else tab end order by pos) from jsonb_array_elements(board->'preferences'->'tabs') with ordinality t(tab,pos)
      )) else '{}'::jsonb end) order by n) from jsonb_array_elements(data->'pipelines') with ordinality b(board,n)
  ),'[]')) when not (data->>'owner')::boolean then data else jsonb_set(data,'{pipelines}',coalesce((
    select jsonb_agg(board||jsonb_build_object('sharing',coalesce((
      select jsonb_object_agg(field_id,targets) from (
        select field_id,jsonb_agg(target_id order by target_id) as targets from app_private.work_field_shares
        where organization_id=p_org and source_id=(board->>'id')::uuid group by field_id
      ) grants_by_field
    ),'{}')) order by n)
    from jsonb_array_elements(data->'pipelines') with ordinality as entries(board,n)
  ),'[]')) end from workspace
$$;

-- Atualiza definições adotadas. As verificações existentes de uso também se aplicam a cada destino.
create function app_private.sync_shared_fields() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  other app_private.work_pipelines;
  merged jsonb;
begin
  if pg_trigger_depth()>1 then return new; end if;
  for other in select * from app_private.work_pipelines p
    where p.organization_id=new.organization_id and p.id<>new.id
      and exists(select from jsonb_array_elements(p.properties) f join jsonb_array_elements(new.properties) g
        on f->>'id'=g->>'id' and f<>g) order by p.id for update
  loop
    select jsonb_agg(coalesce(g,f) order by n) into merged from jsonb_array_elements(other.properties)
      with ordinality as a(f,n) left join jsonb_array_elements(new.properties) g on f->>'id'=g->>'id';
    if (select count(distinct lower(f->>'title')) from jsonb_array_elements(merged) f)<>jsonb_array_length(merged)
      then raise sqlstate 'PT409'; end if;
    update app_private.work_pipelines set properties=merged,version=version+1
      where organization_id=new.organization_id and id=other.id;
  end loop;
  return new;
end $$;
create trigger sync_shared_fields after update of properties on app_private.work_pipelines
  for each row when (new.properties is distinct from old.properties) execute function app_private.sync_shared_fields();

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_production_pipeline;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  board uuid:=(p_input->>'id')::uuid;
  field jsonb;
  prior jsonb;
begin
  if p_input->>'action'='preferences' then return app_private.configure_production_pipeline(p_org,p_actor,p_input); end if;
  if not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente')
    then raise sqlstate 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  select properties into prior from app_private.work_pipelines where organization_id=p_org and id=board for update;
  for field in select value from jsonb_array_elements(p_input->'properties') loop
    if not exists(select from jsonb_array_elements(prior) f where f->>'id'=field->>'id')
      and exists(select from app_private.work_pipelines p,jsonb_array_elements(p.properties) f
        where p.organization_id=p_org and f->>'id'=field->>'id')
      and not exists(select from app_private.work_field_shares s join app_private.work_pipelines p
          on p.organization_id=s.organization_id and p.id=s.source_id
        where s.organization_id=p_org and s.target_id=board and s.field_id=(field->>'id')::uuid
          and exists(select from jsonb_array_elements(p.properties) f where f=field))
      then raise sqlstate 'PT409'; end if;
  end loop;
  board:=app_private.configure_production_pipeline(p_org,p_actor,p_input-'sharing');
  delete from app_private.work_field_shares s where organization_id=p_org and source_id=board
    and (p_input ? 'sharing' or (p_input ? 'properties' and not exists(
      select from jsonb_array_elements(p_input->'properties') f where f->>'id'=s.field_id::text)));
  if p_input ? 'sharing' then
    if exists(select from jsonb_object_keys(p_input->'sharing') k where not exists(
      select from app_private.work_pipelines p,jsonb_array_elements(p.properties) f
      where p.organization_id=p_org and p.id=board and f->>'id'=k)) then raise sqlstate 'PT400'; end if;
    insert into app_private.work_field_shares
      select p_org,board,entry.key::uuid,target::uuid from jsonb_each(p_input->'sharing') entry,
        jsonb_array_elements_text(entry.value) target;
  end if;
  return board;
end $$;
revoke all on function app_private.sync_shared_fields(),app_private.read_editing_workspace(uuid,uuid,uuid[],boolean),
  app_private.configure_work_pipeline(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean),
  app_private.configure_work_pipeline(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';

do $$ begin
 if has_function_privilege('anon','app_private.write_editing_items(uuid,uuid,jsonb)','execute') or
 has_function_privilege('authenticated','app_private.read_editing_workspace(uuid,uuid,uuid[],boolean)','execute')
 then raise exception 'invalid grants'; end if;
 perform set_config('request.headers','{"x-symbach-work":"2"}',true);
 perform app_private.read_editing_workspace(p.organization_id,m.user_id,null,true)
 from app_private.work_pipelines p join public.organization_members m on m.organization_id=p.organization_id and m.role='cliente'
 where app_private.work_role(p.organization_id,m.user_id,p.id)='owner' limit 1;
end $$;
