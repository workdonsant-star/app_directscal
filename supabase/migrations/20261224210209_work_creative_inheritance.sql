set local lock_timeout='5s';

-- A peça mantém valores efetivos para os leitores existentes. Apenas as exceções são privadas.
create table app_private.work_creative_overrides (
  organization_id uuid not null,
  item_id uuid not null,
  fields text[] not null,
  primary key(organization_id,item_id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade
);
alter table app_private.work_creative_overrides enable row level security;
revoke all on app_private.work_creative_overrides from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_creative_overrides to service_role;

create function app_private.batch_field(f jsonb) returns boolean
language sql immutable security invoker set search_path='' as $$
  select f->>'type'<>'file' and app_private.editing_key(f->>'title') in
    ('canal','editor','pais','produto','kpi','categoria','link-copy','link copy','link da copy')
$$;

-- Valores antigos diferentes da mãe, inclusive ausências, são preservados.
insert into app_private.work_creative_overrides
select c.organization_id,c.id,array_remove(array_agg(case when c.properties->(f->>'id') is distinct from
  m.properties->(f->>'id') then f->>'id' end) ||
  case when m.assignee_id is distinct from c.assignee_id then array['owner'] else '{}'::text[] end,null)
from app_private.work_items c join app_private.work_items m on m.organization_id=c.organization_id
  and m.pipeline_id=c.pipeline_id and m.id=c.parent_id
join app_private.work_pipelines p on p.organization_id=c.organization_id and p.id=c.pipeline_id
left join lateral jsonb_array_elements(p.properties) f on app_private.batch_field(f)
where m.task_type='creative_batch' and c.task_type='creative'
group by c.organization_id,c.id,m.organization_id,m.id;

-- A mesma resolução atende edição direta, restauração e propagação.
create function app_private.resolve_creative(piece app_private.work_items, prior app_private.work_items,
  parent app_private.work_items, catalog jsonb, out resolved app_private.work_items, out exceptions text[])
language plpgsql security invoker set search_path='' as $$
declare
  k text;
begin
  resolved:=piece;
  select fields into exceptions from app_private.work_creative_overrides
    where organization_id=piece.organization_id and item_id=piece.id;
  exceptions:=coalesce(exceptions,'{}');
  if piece.assignee_id is distinct from (case when prior.id is null then parent.assignee_id else prior.assignee_id end)
    and not ('owner'=any(exceptions)) then exceptions:=array_append(exceptions,'owner'); end if;
  if not ('owner'=any(exceptions)) then resolved.assignee_id:=parent.assignee_id; end if;
  for k in select f->>'id' from jsonb_array_elements(catalog) f where app_private.batch_field(f) loop
    if k=any(exceptions) then continue; end if;
    if (case when prior.id is null then (piece.properties ? k and piece.properties->k is distinct from parent.properties->k)
      else piece.properties->k is distinct from prior.properties->k end) then
      exceptions:=array_append(exceptions,k);
    elsif parent.properties ? k then
      resolved.properties:=jsonb_set(resolved.properties,array[k],parent.properties->k);
    else
      resolved.properties:=resolved.properties-k;
    end if;
  end loop;
  if octet_length(resolved.properties::text)>32000 and resolved.properties is distinct from piece.properties
    then raise sqlstate 'PT409'; end if;
end $$;

-- A mãe e suas peças ficam na mesma transação. Uma peça no lote de comandos terá seu próprio evento.
create function app_private.sync_creatives(parent app_private.work_items, actor uuid, commands jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare
  board app_private.work_pipelines;
  original app_private.work_items;
  piece app_private.work_items;
  stage jsonb;
begin
  select * into board from app_private.work_pipelines where organization_id=parent.organization_id and id=parent.pipeline_id;
  if app_private.work_role(parent.organization_id,actor,board.id) is null then raise sqlstate 'PT403'; end if;
  for original in select i.* from app_private.work_items i where i.organization_id=parent.organization_id
      and i.pipeline_id=board.id and i.parent_id=parent.id and i.task_type='creative' and not i.archived
      and not exists(select from jsonb_array_elements(commands) c where (c->>'id')::uuid=i.id)
      order by i.id for update loop
    select (r.resolved).* into piece from app_private.resolve_creative(original,original,parent,board.properties) r;
    if piece.properties is not distinct from original.properties and piece.assignee_id is not distinct from original.assignee_id
      then continue; end if;
    update app_private.work_items set properties=piece.properties,assignee_id=piece.assignee_id,version=version+1
      where organization_id=parent.organization_id and id=piece.id returning * into piece;
    select s into stage from jsonb_array_elements(board.stages) s where (s->>'id')::uuid=piece.stage_id;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      values(parent.organization_id,piece.id,piece.version,actor,piece.stage_id,piece.stage_id,stage->>'title',
        coalesce((stage->>'completed')::boolean,false),to_jsonb(piece)-'organization_id');
  end loop;
end $$;

revoke all on function app_private.batch_field(jsonb),
 app_private.resolve_creative(app_private.work_items,app_private.work_items,app_private.work_items,jsonb),
 app_private.sync_creatives(app_private.work_items,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.batch_field(jsonb),
 app_private.resolve_creative(app_private.work_items,app_private.work_items,app_private.work_items,jsonb),
 app_private.sync_creatives(app_private.work_items,uuid,jsonb) to service_role;

-- Manter validações e gravações acumuladas das versões anteriores, incluindo horários e arquivos.
do $migration$
declare
  writer text:=pg_get_functiondef('app_private.write_work_items(uuid,uuid,jsonb)'::regprocedure);
  delivery text:=pg_get_functiondef('app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid)'::regprocedure);
  iter text:='for cmd in select value from jsonb_array_elements(p_commands) loop';
  before_stage text:='select s into stage from app_private.work_pipelines p,jsonb_array_elements(p.stages) s';
  receipt text:='result:=result||jsonb_build_object(''id'',item.id,''version'',item.version);';
  fallback text:=$q$incoming:=coalesce(src.properties->(field->>'id'),base.properties->(field->>'id'));$q$;
begin
  if strpos(writer,iter)=0 or strpos(writer,before_stage)=0 or strpos(writer,receipt)=0
    or strpos(writer,'cmd jsonb;')=0 or strpos(writer,'return result;')=0 or strpos(delivery,fallback)=0
    or strpos(delivery,'if jsonb_array_length(merged)>50')=0 then raise exception 'Versão incompatível das esteiras'; end if;
  writer:=replace(writer,'cmd jsonb;',$q$cmd jsonb;
  parent_row app_private.work_items;
  resolution record;
  overrides text[];
  reorder boolean:=false;$q$);
  writer:=replace(writer,iter,$q$
  reorder:=jsonb_array_length(p_commands)>1 and not exists(
    select from jsonb_array_elements(p_commands) c where c->>'action'='create');
  for cmd in select c from jsonb_array_elements(p_commands) with ordinality a(c,pos)
    order by reorder and exists(select from app_private.work_items i where i.organization_id=p_org
      and i.id=(c->>'id')::uuid and i.parent_id is not null),pos loop$q$);
  writer:=replace(writer,before_stage,$q$
    overrides:=null;
    if item.task_type='creative' and item.parent_id is not null and not item.archived then
      select * into parent_row from app_private.work_items where organization_id=p_org and pipeline_id=board
        and id=item.parent_id and task_type='creative_batch';
      if found then
        if old_item.id is null and item.batch is not null then
          -- O gerador anterior enviava todas as propriedades da mãe.
          item.properties:='{}';
        end if;
        select r.* into resolution
        from app_private.work_pipelines p cross join lateral app_private.resolve_creative(item,
          case when old_item.id is null and exists(select from app_private.work_transfers t
            where t.organization_id=p_org and t.video_id=parent_row.id) then parent_row else old_item end,
          parent_row,p.properties) r where p.organization_id=p_org and p.id=board;
        item:=resolution.resolved;
        overrides:=resolution.exceptions;
      end if;
    end if;
    $q$||before_stage);
  writer:=replace(writer,receipt,$q$
    if cardinality(overrides)>0 then
      insert into app_private.work_creative_overrides values(p_org,item.id,overrides)
      on conflict(organization_id,item_id) do update set fields=excluded.fields
        where work_creative_overrides.fields is distinct from excluded.fields;
    end if;
    if item.task_type='creative_batch' and not item.archived and old_item.id is not null
       and (item.properties is distinct from old_item.properties or item.assignee_id is distinct from old_item.assignee_id)
      then perform app_private.sync_creatives(item,p_actor,p_commands); end if;
    $q$||receipt);
  execute replace(writer,'return result;',$q$
  if reorder then
    return (select jsonb_agg(r order by pos) from jsonb_array_elements(p_commands) with ordinality a(c,pos)
      join jsonb_array_elements(result) r on (r->>'id')::uuid=(c->>'id')::uuid);
  end if;
  return result;$q$);

  delivery:=replace(delivery,fallback,$q$
   if base.task_type='creative_batch' and src.task_type='creative' and (app_private.batch_field(field)
       or app_private.editing_key(field->>'title') in ('link video','link-video','link do video')) then
     incoming:=src.properties->(field->>'id');
   else
     incoming:=coalesce(src.properties->(field->>'id'),base.properties->(field->>'id'));
   end if;$q$);
  delivery:=replace(delivery,'assigned:=coalesce(src.assignee_id,base.assignee_id);',$q$
   assigned:=case when base.task_type='creative_batch' and src.task_type='creative' then src.assignee_id
     else coalesce(src.assignee_id,base.assignee_id) end;$q$);
  execute replace(delivery,'if jsonb_array_length(merged)>50',$q$merged:=coalesce(merged,'[]'::jsonb);
     if jsonb_array_length(merged)>50$q$);
end $migration$;

-- Uma cópia da esteira usa novos IDs de campo. A cópia de tarefa conserva os existentes.
do $migration$
declare
  lifecycle regprocedure:=to_regprocedure('app_private.work_lifecycle(uuid,uuid,uuid,uuid,integer,boolean)');
  body text;
  marker text:='insert into app_private.work_items select dest.*;';
begin
  if lifecycle is null then return; end if;
  body:=pg_get_functiondef(lifecycle);
  if strpos(body,marker)=0 then raise exception 'Duplicação incompatível'; end if;
  execute replace(body,marker,marker||$q$
    insert into app_private.work_creative_overrides(organization_id,item_id,fields)
      select p_org,dest.id,array_remove(array_agg(case when p_task is not null or k='owner'
        then k else fields->>k end),null)
      from unnest((select o.fields from app_private.work_creative_overrides o
        where o.organization_id=p_org and o.item_id=src.id)) k having count(*)>0;$q$);
end $migration$;
