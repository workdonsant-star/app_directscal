-- Ads prontos consolida várias esteiras. A preferência pertence ao usuário na empresa.
create table app_private.work_ad_views (
  organization_id uuid not null,
  user_id uuid not null,
  id uuid not null default gen_random_uuid() unique,
  version integer not null default 1 check (version > 0),
  preferences jsonb not null check (jsonb_typeof(preferences)='object'),
  primary key (organization_id,user_id),
  foreign key (organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
alter table app_private.work_ad_views enable row level security;
revoke all on app_private.work_ad_views from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_ad_views to service_role;

alter function app_private.configure_work_pipeline(uuid,uuid,jsonb) rename to configure_before_ad_views;
create function app_private.configure_work_pipeline(p_org uuid,p_actor uuid,p_input jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  result uuid;
  expected integer;
begin
  if p_input->>'action' is distinct from 'adPreferences' then
    return app_private.configure_before_ad_views(p_org,p_actor,p_input);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  expected:=(p_input->>'version')::integer;
  if expected is null or expected<0 or expected=2147483647 or jsonb_typeof(p_input->'preferences') is distinct from 'object'
    then raise sqlstate 'PT400'; end if;
  if expected=0 then
    insert into app_private.work_ad_views(organization_id,user_id,preferences)
      values(p_org,p_actor,p_input->'preferences') on conflict do nothing returning id into result;
  else
    update app_private.work_ad_views set preferences=p_input->'preferences',version=version+1
      where organization_id=p_org and user_id=p_actor and version=expected returning id into result;
  end if;
  if result is null then raise sqlstate 'PT409'; end if;
  return result;
end $$;
revoke all on function app_private.configure_work_pipeline(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.configure_work_pipeline(uuid,uuid,jsonb) to service_role;

alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_before_ad_views;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_before_ad_views(p_org,p_actor,p_ids,p_items);
  personal jsonb;
begin
  if p_items and data->>'actorId'=p_actor::text and (headers is null or headers->>'x-symbach-ad-views'='1') then
    select jsonb_build_object('version',version,'preferences',preferences) into personal
      from app_private.work_ad_views where organization_id=p_org and user_id=p_actor;
    if found then return data||jsonb_build_object('adView',personal); end if;
  end if;
  return data;
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) to service_role;
