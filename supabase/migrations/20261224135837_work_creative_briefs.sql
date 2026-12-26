set local lock_timeout='5s';
create table app_private.work_creative_briefs (
  organization_id uuid not null,
  item_id uuid not null,
  bodies integer not null check (bodies between 1 and 500),
  hooks integer not null check (hooks between 1 and 500),
  modeled boolean not null,
  source_id uuid,
  primary key(organization_id,item_id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,source_id) references app_private.work_items on delete set null (source_id),
  check (bodies*hooks<=500 and (modeled or source_id is null))
);
create index work_brief_origin on app_private.work_creative_briefs(organization_id,source_id);
alter table app_private.work_creative_briefs enable row level security;
revoke all on app_private.work_creative_briefs from public,anon,authenticated,service_role;
grant select,insert on app_private.work_creative_briefs to service_role;

create function app_private.visible_creative(p_org uuid,p_actor uuid,p_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select from app_private.work_items i join app_private.work_pipelines p
      on p.organization_id=i.organization_id and p.id=i.pipeline_id
    where i.organization_id=p_org and i.id=p_id and i.kind='task' and not i.archived
      and (i.task_type='creative' or (i.task_type='operational' and app_private.editing_key(p.title)='trafego'))
      and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
      and not exists(select from app_private.work_transfers t where t.organization_id=p_org and t.video_id=i.id)
      and not exists(select from app_private.work_items parent where parent.organization_id=p_org
        and parent.id=i.parent_id and parent.archived)
  )
$$;

alter function app_private.write_editing_items(uuid,uuid,jsonb) rename to write_items_before_briefs;
create function app_private.write_editing_items(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb:=p_commands->0;
  brief jsonb:=cmd->'brief';
  origin uuid:=(brief->>'sourceId')::uuid;
  draft jsonb:=cmd->'offerDraft';
  created jsonb:='[]';
  result jsonb;
begin
  if brief is null then return app_private.write_items_before_briefs(p_org,p_actor,p_commands); end if;
  if jsonb_array_length(p_commands)<>1 or cmd->>'action'<>'create' or cmd->>'taskType'<>'creative_batch'
    or jsonb_array_length(cmd->'children')<>(brief->>'bodies')::int*(brief->>'hooks')::int then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  if origin is not null then
    perform from app_private.work_items where organization_id=p_org and id=origin for share;
    if not app_private.visible_creative(p_org,p_actor,origin) then raise sqlstate 'PT403'; end if;
  end if;
  if draft is not null then
    if draft->>'kind'<>'offer' or draft->>'action'<>'create' or draft->>'pipelineId'<>cmd->>'pipelineId'
      or cmd->>'offerId' is not null then raise sqlstate 'PT400'; end if;
    if exists(select from app_private.work_items i where i.organization_id=p_org and i.kind='offer'
      and not i.archived and lower(regexp_replace(i.title,'\s+',' ','g'))=lower(draft->>'title')
      and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null) then raise sqlstate 'PT409'; end if;
    created:=app_private.write_items_before_briefs(p_org,p_actor,jsonb_build_array(draft));
    cmd:=(cmd-'offerDraft')||jsonb_build_object('offerId',created->0->'id','children',(
      select jsonb_agg(c||jsonb_build_object('offerId',created->0->'id') order by n)
      from jsonb_array_elements(cmd->'children') with ordinality a(c,n)));
  end if;
  result:=app_private.write_items_before_briefs(p_org,p_actor,jsonb_build_array(cmd-'brief'));
  insert into app_private.work_creative_briefs values(p_org,(result->0->>'id')::uuid,
    (brief->>'bodies')::int,(brief->>'hooks')::int,origin is not null,origin);
  return result||created;
end $$;

alter function app_private.read_work_items(uuid,uuid,uuid,uuid) rename to read_items_before_briefs;
create function app_private.read_work_items(p_org uuid,p_actor uuid,p_pipeline uuid,p_item uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers text:=nullif(current_setting('request.headers',true),'');
  data jsonb:=app_private.read_items_before_briefs(p_org,p_actor,p_pipeline,p_item);
begin
  if headers is not null and headers::jsonb->>'x-symbach-briefs' is distinct from '1' then return data; end if;
  return (select coalesce(jsonb_agg(case when b.item_id is null then entry else entry||jsonb_build_object(
    'creative_brief',jsonb_build_object('bodies',b.bodies,'hooks',b.hooks,'modeled',b.modeled,
      'sourceId',case when b.source_id is not null and app_private.visible_creative(p_org,p_actor,b.source_id)
        then b.source_id end)) end order by n),'[]')
    from jsonb_array_elements(data) with ordinality a(entry,n)
    left join app_private.work_creative_briefs b on b.organization_id=p_org and b.item_id=(entry->>'id')::uuid);
end $$;
revoke all on function app_private.read_work_items(uuid,uuid,uuid,uuid),
  app_private.visible_creative(uuid,uuid,uuid),app_private.write_editing_items(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.read_work_items(uuid,uuid,uuid,uuid),
  app_private.visible_creative(uuid,uuid,uuid),app_private.write_editing_items(uuid,uuid,jsonb) to service_role;
