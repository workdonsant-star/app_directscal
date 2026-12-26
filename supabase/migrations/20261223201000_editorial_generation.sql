create table app_private.editorial_generation (
  organization_id uuid not null,
  recommendation_id uuid not null,
  asset_id uuid unique not null,
  initial_content jsonb not null,
  generation_ms integer not null,
  review_minutes integer,
  corrections integer,
  reviewer uuid,
  reviewed_at timestamptz,
  primary key(organization_id,recommendation_id),
  foreign key(organization_id,recommendation_id) references app_private.method_uses on delete cascade,
  foreign key(asset_id,organization_id) references public.management_assets(id,organization_id) on delete cascade
);
alter table app_private.editorial_generation enable row level security;
revoke all on app_private.editorial_generation from public,anon,authenticated,service_role;
grant select,insert,update on app_private.editorial_generation to service_role;

create function app_private.editorial_generation(p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  operation text:=p_input->>'action';
  started timestamptz:=clock_timestamp();
  chosen app_private.process_interventions;
  model jsonb;
  body jsonb;
  asset public.management_assets;
  link app_private.method_uses;
  org uuid:=(p_input->>'organizationId')::uuid;
  target uuid:=(p_input->>'id')::uuid;
begin
  perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  if operation in ('generate','review','reject') then
    select * into chosen from app_private.process_interventions where organization_id=org and id=target;
    if not found then raise sqlstate 'PT404'; end if;
    if operation='generate' then
      select document into model from app_private.method_versions
        where framework_id=(p_input->>'frameworkId')::uuid and version=(p_input->>'version')::int;
      if not found then raise sqlstate 'PT404'; end if;
      if length(model->>'category')>80 or jsonb_array_length(model->'content'->'content')>=2000 then
        raise sqlstate 'PT400'; end if;
      insert into app_private.method_uses(organization_id,recommendation_id,framework_id,version,created_by)
        values(org,target,(p_input->>'frameworkId')::uuid,(p_input->>'version')::int,p_actor)
        on conflict do nothing;
      if found then
        body:=jsonb_set(model->'content','{content}',jsonb_build_array(jsonb_build_object('type','paragraph',
          'content',jsonb_build_array(jsonb_build_object('type','text','text',chosen.proposal)))) || (model->'content'->'content'));
        insert into public.management_assets(organization_id,type,title,description,category,owner_label,created_by_user_id)
          values(org,(model->>'type')::public.management_asset_type,left((model->>'title')||' · '||chosen.proposal,240),
          chosen.proposal,model->>'category','Responsável a definir',p_actor) returning * into asset;
        insert into public.management_asset_versions(asset_id,organization_id,version_number,content_format,content,summary,
          created_by_user_id,last_edited_by_user_id,review_status)
          values(asset.id,org,'1','json',body,chosen.proposal,p_actor,p_actor,'rascunho');
        insert into app_private.editorial_generation(organization_id,recommendation_id,asset_id,initial_content,generation_ms)
          values(org,target,asset.id,body,ceil(extract(epoch from clock_timestamp()-started)*1000)::int);
      else
        select * into link from app_private.method_uses where organization_id=org and recommendation_id=target;
        if link.framework_id is distinct from (p_input->>'frameworkId')::uuid or link.version is distinct from (p_input->>'version')::int
          or not exists(select from app_private.editorial_generation where organization_id=org and recommendation_id=target)
          then raise sqlstate 'PT409'; end if;
      end if;
    else
      select a.* into asset from public.management_assets a join app_private.editorial_generation g on a.id=g.asset_id
        where g.organization_id=org and g.recommendation_id=target and a.id=(p_input->>'assetId')::uuid for update of a;
      if not found or asset.archived_at is not null or asset.updated_at is distinct from (p_input->>'updatedAt')::timestamptz
        then raise sqlstate 'PT409'; end if;
      if operation='reject' then
        if asset.current_published_version_id is not null then raise sqlstate 'PT409'; end if;
        update public.management_assets set archived_at=clock_timestamp(),status='arquivado' where id=asset.id;
      end if;
      update app_private.editorial_generation set review_minutes=(p_input->>'minutes')::int,corrections=(p_input->>'corrections')::int,
        reviewer=p_actor,reviewed_at=clock_timestamp() where asset_id=asset.id;
    end if;
  elsif operation is distinct from 'list' then raise sqlstate 'PT400'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'organizationId',i.organization_id,'company',o.name,
    'diagnosisId',i.diagnosis_id,'proposal',i.proposal,'reference',i.reference,
    'asset',case when a.id is null then null else jsonb_build_object('id',a.id,'updatedAt',a.updated_at,'status',a.status,
    'frameworkId',u.framework_id,'version',u.version,'ms',g.generation_ms,'minutes',g.review_minutes,'corrections',g.corrections,
    'owner',a.owner_label,'initial',g.initial_content,'current',v.content) end) order by o.name,i.proposal)
    from app_private.process_interventions i join public.organizations o on o.id=i.organization_id
    left join app_private.method_uses u on u.organization_id=i.organization_id and u.recommendation_id=i.id
    left join app_private.editorial_generation g on g.organization_id=i.organization_id and g.recommendation_id=i.id
    left join public.management_assets a on a.id=g.asset_id
    left join lateral (select content from public.management_asset_versions where asset_id=a.id
      order by published_at desc nulls first limit 1) v on true
    where target is null or i.id=target),'[]'::jsonb);
end $$;
revoke all on function app_private.editorial_generation(uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.editorial_generation(uuid,jsonb) to service_role;
