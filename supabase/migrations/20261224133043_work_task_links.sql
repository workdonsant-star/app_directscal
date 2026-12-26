set local lock_timeout='5s';

-- O último evento de cada par determina se o vínculo está ativo.
create table app_private.work_task_links (
  organization_id uuid not null,
  item_id uuid not null,
  version integer not null,
  target_id uuid not null,
  linked boolean not null,
  primary key(organization_id,item_id,version),
  foreign key(organization_id,item_id,version) references app_private.work_events on delete cascade,
  foreign key(organization_id,target_id) references app_private.work_items on delete cascade,
  check(item_id <> target_id)
);
create index work_task_links_pair on app_private.work_task_links(organization_id,item_id,target_id,version desc);
create index work_task_links_target on app_private.work_task_links(organization_id,target_id);
alter table app_private.work_task_links enable row level security;
revoke all on app_private.work_task_links from public,anon,authenticated,service_role;
grant select,insert on app_private.work_task_links to service_role;

alter function app_private.write_editing_items(uuid,uuid,jsonb) rename to write_unrelated_items;
create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb:=p_commands->0;
  src app_private.work_items;
  dest app_private.work_items;
  stage jsonb;
  linking boolean:=cmd->>'action'='link';
  current_link boolean;
begin
  if not exists(select from jsonb_array_elements(p_commands) c where c->>'action' in ('link','unlink')) then
    return app_private.write_unrelated_items(p_org,p_actor,p_commands);
  end if;
  if jsonb_array_length(p_commands)<>1 or cmd->>'id'=cmd->>'targetId' then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  perform from app_private.work_pipelines p where p.organization_id=p_org and p.id in (
    select pipeline_id from app_private.work_items where organization_id=p_org
      and id in ((cmd->>'id')::uuid,(cmd->>'targetId')::uuid)
  ) order by p.id for share;
  perform from app_private.work_items where organization_id=p_org
    and id in ((cmd->>'id')::uuid,(cmd->>'targetId')::uuid) order by id for update;
  select * into src from app_private.work_items where organization_id=p_org and id=(cmd->>'id')::uuid
    and pipeline_id=(cmd->>'pipelineId')::uuid;
  select * into dest from app_private.work_items where organization_id=p_org and id=(cmd->>'targetId')::uuid;
  if src.id is null or dest.id is null or app_private.work_role(p_org,p_actor,src.pipeline_id) is null
    or app_private.work_role(p_org,p_actor,dest.pipeline_id) is null then raise sqlstate 'PT403'; end if;
  select linked into current_link from app_private.work_task_links where organization_id=p_org
    and item_id=src.id and target_id=dest.id order by version desc limit 1;
  if src.version is distinct from (cmd->>'version')::int or src.archived or (linking and dest.archived)
    or src.kind<>'task' or dest.kind<>'task' or coalesce(current_link,false)=linking then raise sqlstate 'PT409'; end if;

  select s into stage from app_private.work_pipelines p,jsonb_array_elements(p.stages) s
    where p.organization_id=p_org and p.id=src.pipeline_id and (s->>'id')::uuid=src.stage_id;
  update app_private.work_items set version=version+1 where organization_id=p_org and id=src.id returning * into src;
  insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
    values(p_org,src.id,src.version,p_actor,src.stage_id,src.stage_id,stage->>'title',
      coalesce((stage->>'completed')::boolean,false),to_jsonb(src)-'organization_id');
  insert into app_private.work_task_links values(p_org,src.id,src.version,dest.id,linking);
  return jsonb_build_array(jsonb_build_object('id',src.id,'version',src.version));
end $$;
revoke all on function app_private.write_editing_items(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.write_editing_items(uuid,uuid,jsonb) to service_role;

-- Só expõe referências enquanto a outra esteira permanece acessível.
alter function app_private.read_work_items(uuid,uuid,uuid,uuid) rename to read_scheduled_items;
create function app_private.read_work_items(p_org uuid,p_actor uuid,p_pipeline uuid,p_item uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers text:=nullif(current_setting('request.headers',true),'');
  data jsonb:=app_private.read_scheduled_items(p_org,p_actor,p_pipeline,p_item);
begin
  if headers is not null and headers::jsonb->>'x-symbach-links' is distinct from '1' then return data; end if;
  return (select coalesce(jsonb_agg(entry||jsonb_build_object('related_task_ids',coalesce(links.ids,'[]'),
    'link_history',coalesce(links.history,'[]')) order by n),'[]')
    from jsonb_array_elements(data) with ordinality a(entry,n)
    cross join lateral (
      select jsonb_agg(target_id order by version) filter(where latest and linked) ids,
        jsonb_agg(jsonb_build_object('version',version,'linked',linked,'targetId',target_id) order by version)
          filter(where p_item is not null) history
      from (
        select l.target_id,l.version,l.linked,
          row_number() over(partition by l.target_id order by l.version desc)=1 latest
        from app_private.work_task_links l join app_private.work_items t
          on t.organization_id=l.organization_id and t.id=l.target_id
        where l.organization_id=p_org and l.item_id=(entry->>'id')::uuid
          and app_private.work_role(p_org,p_actor,t.pipeline_id) is not null
      ) visible
    ) links);
end $$;
revoke all on function app_private.read_work_items(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.read_work_items(uuid,uuid,uuid,uuid) to service_role;
notify pgrst,'reload schema';
