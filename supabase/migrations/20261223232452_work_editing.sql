create index if not exists work_children_by_parent on app_private.work_items(organization_id,parent_id) where parent_id is not null;

-- O modo é da esteira, independente da visualização pessoal.
create table app_private.work_editing_modes (
 organization_id uuid not null, pipeline_id uuid not null,
 mode text not null check(mode in ('individual','batch')),
 primary key(organization_id,pipeline_id),
 foreign key(organization_id,pipeline_id) references app_private.work_pipelines on delete cascade
);
alter table app_private.work_editing_modes enable row level security;
revoke all on app_private.work_editing_modes from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_editing_modes to service_role;

create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
 target:=app_private.write_work_pipeline(p_org,p_actor,p_input-'editingMode');
 if p_input ? 'editingMode' then
   if p_input->>'action' not in ('create','update') or lower(trim(p_input->>'title'))<>'copywriting'
     or app_private.work_role(p_org,p_actor,target) is distinct from 'owner' then raise sqlstate 'PT400'; end if;
   insert into app_private.work_editing_modes values(p_org,target,p_input->>'editingMode')
   on conflict(organization_id,pipeline_id) do update set mode=excluded.mode;
 end if;
 return target;
end $$;

create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
 with w as materialized (select case when p_items then app_private.read_work_workspace(p_org,p_actor,p_ids)
   else app_private.read_work_pipelines(p_org,p_actor,p_ids) end as data)
 select jsonb_set(data,'{pipelines}',coalesce((
   select jsonb_agg(case when lower(trim(b->>'title'))='copywriting'
     then b||jsonb_build_object('editingMode',coalesce(m.mode,'batch')) else b end order by n)
   from jsonb_array_elements(data->'pipelines') with ordinality as a(b,n)
   left join app_private.work_editing_modes m on m.organization_id=p_org and m.pipeline_id=(b->>'id')::uuid
 ),'[]')) from w
$$;

create function app_private.editing_key(label text) returns text language sql immutable strict
security invoker set search_path='' as $$
 select translate(lower(trim(label)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')
$$;

-- Cria apenas o destino. write_work_items valida vínculos, campos e participantes e grava o evento.
create function app_private.create_work_edit(p_org uuid,p_actor uuid,p_source uuid,p_dest uuid,p_parent uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 src app_private.work_items;
 base app_private.work_items;
 dest app_private.work_pipelines;
 target_stage uuid;
 target_id uuid;
 field jsonb;
 matched jsonb;
 fields jsonb;
 vals jsonb:='{}';
 incoming jsonb;
 merged jsonb;
 label text;
 suffix text;
 attempt int;
 assigned uuid;
begin
 select * into src from app_private.work_items where organization_id=p_org and id=p_source;
 if src.id is null or app_private.work_role(p_org,p_actor,src.pipeline_id) is null
   or app_private.work_role(p_org,p_actor,p_dest) is null then raise sqlstate 'PT403'; end if;
 if src.archived or src.pipeline_id=p_dest or src.kind<>'task' then raise sqlstate 'PT409'; end if;
 if src.offer_id is not null and not exists(select from app_private.work_items o where o.organization_id=p_org
    and o.id=src.offer_id and not o.archived and app_private.work_role(p_org,p_actor,o.pipeline_id) is not null)
    then raise sqlstate 'PT403'; end if;
 select * into base from app_private.work_items where organization_id=p_org and pipeline_id=src.pipeline_id and id=src.parent_id;
 if base.archived then raise sqlstate 'PT409'; end if;
 select * into dest from app_private.work_pipelines where organization_id=p_org and id=p_dest for update;
 select (s->>'id')::uuid into target_stage from jsonb_array_elements(dest.stages) with ordinality a(s,n)
   where not coalesce((s->>'completed')::boolean,false)
   order by (app_private.editing_key(s->>'title')='a fazer') desc,n limit 1;
 if target_stage is null then raise sqlstate 'PT422' using message='video'; end if;

 fields:=dest.properties;
 for field in select f from app_private.work_pipelines p,jsonb_array_elements(p.properties) f
   where p.organization_id=p_org and p.id=src.pipeline_id loop
   incoming:=coalesce(src.properties->(field->>'id'),base.properties->(field->>'id'));
   if incoming is null and src.task_type<>'vsl' then continue; end if;
   if field->>'type'='person' and exists(select from jsonb_array_elements_text(incoming) u
     where app_private.work_role(p_org,u::uuid,p_dest) is null) then raise sqlstate 'PT422' using message='people'; end if;
   label:=field->>'title';
   attempt:=0;
   loop
     select f into matched from jsonb_array_elements(fields) f
       where app_private.editing_key(f->>'title')=app_private.editing_key(label)
       order by (f->>'type'=field->>'type') desc limit 1;
     exit when matched is null or matched->>'type'=field->>'type';
     attempt:=attempt+1;
     suffix:=' ('||case when src.task_type='vsl' then 'VSL' else 'Copy' end||
       case when attempt=1 then '' else ' '||attempt end||')';
     label:=left(field->>'title',100-length(suffix))||suffix;
   end loop;
   if matched is null then
     matched:=field||jsonb_build_object('id',gen_random_uuid(),'title',label);
     fields:=fields||matched;
   elsif field->>'type' in ('category','tags') then
     select jsonb_agg(v order by pos) into merged from (
       select v,min(n) pos from jsonb_array_elements_text((matched->'options')||(field->'options')) with ordinality a(v,n) group by v
     ) opts;
     if jsonb_array_length(merged)>50 then raise sqlstate 'PT422' using message='fields'; end if;
     select jsonb_agg(case when f->>'id'=matched->>'id' then jsonb_set(f,'{options}',merged) else f end order by n)
       into fields from jsonb_array_elements(fields) with ordinality a(f,n);
   end if;
   if incoming is not null then
     if vals ? (matched->>'id') then raise sqlstate 'PT422' using message='fields'; end if;
     vals:=vals||jsonb_build_object(matched->>'id',incoming);
   end if;
 end loop;
 if jsonb_array_length(fields)>30 or octet_length(vals::text)>32000 then raise sqlstate 'PT422' using message='fields'; end if;
 if fields is distinct from dest.properties then
   update app_private.work_pipelines set properties=fields,version=version+1 where organization_id=p_org and id=p_dest;
 end if;
 assigned:=coalesce(src.assignee_id,base.assignee_id);
 if app_private.work_role(p_org,assigned,p_dest) is null then assigned:=case when src.task_type='vsl' then p_actor end; end if;
 target_id:=(app_private.write_work_items(p_org,p_actor,jsonb_build_array(jsonb_build_object(
   'action','create','kind','task','taskType',case when src.task_type in ('creative','vsl') then src.task_type else 'creative_batch' end,
   'parentId',p_parent,'pipelineId',p_dest,'stageId',target_stage,'title',src.title,
   'description',coalesce(nullif(src.description,''),base.description,''),'priority',coalesce(src.priority,base.priority),
   'deadline',coalesce(src.deadline,base.deadline),'assigneeId',assigned,'offerId',src.offer_id,'properties',vals
 )))->0->>'id')::uuid;
 insert into app_private.work_transfers(organization_id,source_id,video_id,history) values(p_org,src.id,target_id,
   jsonb_build_array(jsonb_build_object('action','send','at',clock_timestamp(),'actorId',p_actor,'reason',null)));
 insert into app_private.work_attachments(organization_id,item_id,author_id,filename,media_type,content)
   select p_org,target_id,p_actor,filename,media_type,content from app_private.work_attachments
     where organization_id=p_org and item_id=src.id;
 insert into app_private.work_checks(organization_id,item_id,title,done)
   select p_org,target_id,title,done from app_private.work_checks where organization_id=p_org and item_id=src.id and not removed order by created_at,id;
 return target_id;
end $$;

create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 result jsonb;
 src app_private.work_items;
 piece app_private.work_items;
 video app_private.work_items;
 board_name text;
 grouped boolean;
 dest uuid;
 targets uuid[];
 group_id uuid;
 pair app_private.work_transfers;
 pending boolean;
 child_stage uuid;
 children jsonb;
 slice jsonb;
begin
 if exists(select from jsonb_array_elements(p_commands) c join app_private.work_items parent
   on parent.organization_id=p_org and parent.id=(c->>'parentId')::uuid
   where c->>'action'='create' and parent.parent_id is not null and app_private.work_role(p_org,p_actor,parent.pipeline_id) is not null)
   then raise sqlstate 'PT400'; end if;
 if p_commands->0->>'action' in ('send' ,'return','archive','restore') and not exists(
   select from jsonb_array_elements(p_commands) c where c->>'action'='update'
 ) then return app_private.write_work_items(p_org,p_actor,p_commands); end if;
 -- As gravações manuais usam a mesma trava. Ordenar as esteiras evita inversão de locks.
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
 perform from app_private.work_pipelines p where p.organization_id=p_org and
   (app_private.editing_key(p.title)='video' or p.id in (select (c->>'pipelineId')::uuid from jsonb_array_elements(p_commands) c))
   order by p.id for update;
 children:=p_commands->0->'children';
 if jsonb_array_length(children)>100 then
   if jsonb_array_length(children)>500 or jsonb_array_length(p_commands)<>1 then raise sqlstate 'PT400'; end if;
   result:=app_private.write_work_items(p_org,p_actor,jsonb_build_array((p_commands->0)-'children'));
   for slice in select jsonb_agg(c||jsonb_build_object('parentId',result->0->>'id') order by n)
      from jsonb_array_elements(children) with ordinality a(c,n) group by (n-1)/100 order by (n-1)/100
   loop
     result:=result||app_private.write_work_items(p_org,p_actor,slice);
   end loop;
 else
   result:=app_private.write_work_items(p_org,p_actor,p_commands);
 end if;
 for src in
   select i.* from jsonb_array_elements(result) r join app_private.work_items i on i.organization_id=p_org and i.id=(r->>'id')::uuid
   join app_private.work_events e on e.organization_id=p_org and e.item_id=i.id and e.version=i.version
   left join app_private.work_events prev on prev.organization_id=p_org and prev.item_id=i.id and prev.version=i.version-1
   where i.kind='task' and not i.archived and e.completed and not coalesce(prev.completed,false)
   order by i.parent_id nulls first,i.id
 loop
   select app_private.editing_key(title) into board_name from app_private.work_pipelines where organization_id=p_org and id=src.pipeline_id;
   if board_name not in ('copywriting','video') and src.task_type<>'vsl' then continue; end if;
   if board_name='video' and exists(select from app_private.work_transfers where organization_id=p_org and video_id=src.id and returned)
     then raise sqlstate 'PT422' using message='returned'; end if;
   if board_name='video' and (src.parent_id is not null or src.task_type='vsl') then continue; end if;
   if board_name<>'video' and exists(select from app_private.work_transfers where organization_id=p_org and video_id=src.id)
     then continue; end if;
   select not exists(select from app_private.work_editing_modes where organization_id=p_org and pipeline_id=src.pipeline_id
      and mode='individual') into grouped;
   if src.parent_id is not null and (src.task_type<>'creative' or
     (grouped and not exists(select from app_private.work_transfers where organization_id=p_org and source_id=src.id and returned)))
     then continue; end if;
   if src.parent_id is null and src.task_type<>'vsl' and not exists(
     select from app_private.work_items where organization_id=p_org and parent_id=src.id and task_type='creative' and not archived
   ) then continue; end if;
   dest:=null;
   group_id:=null;
   if board_name<>'video' then
     select exists(select from app_private.work_items i where i.organization_id=p_org and not i.archived
       and (case when src.task_type='vsl' or src.parent_id is not null then i.id=src.id
         else i.parent_id=src.id and i.task_type='creative' end)
       and not exists(select from app_private.work_transfers t where t.organization_id=p_org and t.source_id=i.id and not t.returned)
     ) into pending;
     if pending then
       select array_agg(id) into targets from app_private.work_pipelines
         where organization_id=p_org and app_private.editing_key(title)='video';
       if coalesce(cardinality(targets),0)<>1 then raise sqlstate 'PT422' using message='video'; end if;
       dest:=targets[1];
       if app_private.work_role(p_org,p_actor,dest) is null then raise sqlstate 'PT403'; end if;
       if grouped and src.parent_id is null and src.task_type<>'vsl' and exists(
         select from app_private.work_items i where i.organization_id=p_org and i.parent_id=src.id and i.task_type='creative'
           and not i.archived and not exists(select from app_private.work_transfers t where t.organization_id=p_org and t.source_id=i.id)
       ) then
         select video_id into group_id from app_private.work_transfers where organization_id=p_org and source_id=src.id;
         if group_id is null then group_id:=app_private.create_work_edit(p_org,p_actor,src.id,dest,null); end if;
       end if;
     end if;
   end if;
   for piece in select * from app_private.work_items i where i.organization_id=p_org and i.pipeline_id=src.pipeline_id
     and not i.archived and (case when src.task_type='vsl' or src.parent_id is not null then i.id=src.id
        else i.parent_id=src.id and i.task_type='creative' end) order by i.created_at,i.id for update
   loop
     if board_name='video' and exists(select from app_private.work_transfers where organization_id=p_org and video_id=piece.id and returned)
       then raise sqlstate 'PT422' using message='returned'; end if;
     if piece.id<>src.id and not exists(select from app_private.work_events where organization_id=p_org
       and item_id=piece.id and version=piece.version and completed) then
       perform app_private.write_work_items(p_org,p_actor,jsonb_build_array(jsonb_build_object(
         'action','update','id',piece.id,'version',piece.version,'kind','task','taskType',piece.task_type,
         'pipelineId',piece.pipeline_id,'stageId',src.stage_id,'title',piece.title,'description',piece.description,
         'assigneeId',piece.assignee_id,'offerId',piece.offer_id,'priority',piece.priority,'deadline',piece.deadline)));
     end if;
     if board_name='video' then continue; end if;
     select * into pair from app_private.work_transfers where organization_id=p_org and source_id=piece.id;
     if pair.source_id is null then
       perform app_private.create_work_edit(p_org,p_actor,piece.id,dest,group_id);
     elsif pair.returned then
       select * into video from app_private.work_items where organization_id=p_org and id=pair.video_id for update;
       if video.archived or video.pipeline_id<>dest then raise sqlstate 'PT409'; end if;
       select (s->>'id')::uuid into child_stage from app_private.work_pipelines p,jsonb_array_elements(p.stages) with ordinality a(s,n)
         where p.organization_id=p_org and p.id=dest and not coalesce((s->>'completed')::boolean,false)
         order by (app_private.editing_key(s->>'title')='a fazer') desc,n limit 1;
       if child_stage is null then raise sqlstate 'PT422' using message='video'; end if;
       perform app_private.write_work_items(p_org,p_actor,jsonb_build_array(jsonb_build_object(
         'action','update','id',video.id,'version',video.version,'kind','task','taskType',video.task_type,
         'pipelineId',dest,'stageId',child_stage,'title',video.title,'description',piece.description,
         'assigneeId',video.assignee_id,'offerId',video.offer_id,'priority',video.priority,'deadline',video.deadline)));
       update app_private.work_transfers set returned=false,history=history||jsonb_build_object(
         'action','send','at',clock_timestamp(),'actorId',p_actor,'reason',null)
         where organization_id=p_org and source_id=piece.id;
     end if;
   end loop;
 end loop;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'version',i.version) order by n),'[]')
   from jsonb_array_elements(result) with ordinality a(r,n) join app_private.work_items i on i.organization_id=p_org and i.id=(r->>'id')::uuid);
end $$;
revoke all on function app_private.configure_work_pipeline(uuid,uuid,jsonb),app_private.read_editing_workspace(uuid,uuid,uuid[],boolean),
 app_private.editing_key(text),app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid),app_private.write_editing_items(uuid,uuid,jsonb)
 from public,anon,authenticated;
grant execute on function app_private.configure_work_pipeline(uuid,uuid,jsonb),app_private.read_editing_workspace(uuid,uuid,uuid[],boolean),
 app_private.editing_key(text),app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid),app_private.write_editing_items(uuid,uuid,jsonb)
 to service_role;
notify pgrst,'reload schema';
