create table app_private.method_frameworks (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1,
  draft jsonb,
  published integer not null default 0,
  edited_by uuid not null,
  edited_at timestamptz not null default clock_timestamp(),
  check(draft is not null or published>0)
);
create table app_private.method_versions (
  framework_id uuid not null references app_private.method_frameworks,
  version integer not null check(version>0),
  document jsonb not null,
  published_by uuid not null,
  published_at timestamptz not null default clock_timestamp(),
  primary key(framework_id,version)
);
create table app_private.method_uses (
  organization_id uuid not null references public.organizations on delete cascade,
  recommendation_id uuid not null,
  framework_id uuid not null,
  version integer not null,
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,recommendation_id),
  foreign key(framework_id,version) references app_private.method_versions
);
alter table app_private.method_frameworks enable row level security;
alter table app_private.method_versions enable row level security;
alter table app_private.method_uses enable row level security;
revoke all on app_private.method_frameworks,app_private.method_versions,app_private.method_uses from public,anon,authenticated,service_role;
grant select,insert,update on app_private.method_frameworks to service_role;
grant select,insert on app_private.method_versions,app_private.method_uses to service_role;

create function app_private.method_catalog(p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  operation text:=p_input->>'action';
  item app_private.method_frameworks;
  result jsonb;
begin
  perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  if operation='create' then
    insert into app_private.method_frameworks(draft,edited_by) values(p_input->'document',p_actor) returning * into item;
  elsif operation in ('save','publish') then
    select * into item from app_private.method_frameworks where id=(p_input->>'id')::uuid for update;
    if not found then raise sqlstate 'PT404'; end if;
    if item.revision is distinct from (p_input->>'revision')::int then raise sqlstate 'PT409'; end if;
    if operation='publish' then
      if item.draft is null then raise sqlstate 'PT409'; end if;
      item.published:=item.published+1;
      insert into app_private.method_versions(framework_id,version,document,published_by)
        values(item.id,item.published,item.draft,p_actor);
      item.draft:=null;
    else
      item.draft:=p_input->'document';
    end if;
    update app_private.method_frameworks set revision=revision+1,draft=item.draft,published=item.published,
      edited_by=p_actor,edited_at=clock_timestamp() where id=item.id;
  elsif operation is distinct from 'list' then raise sqlstate 'PT400'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'revision',f.revision,'draft',f.draft,'editedAt',f.edited_at,'editedBy',f.edited_by,
    'versions',coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'document',v.document,
      'publishedAt',v.published_at,'publishedBy',v.published_by) order by v.version desc)
      from app_private.method_versions v where v.framework_id=f.id),'[]')
    ) order by f.edited_at desc,f.id),'[]') into result from app_private.method_frameworks f;
  return jsonb_build_object('items',result,'selected',item.id);
end $$;
revoke all on function app_private.method_catalog(uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.method_catalog(uuid,jsonb) to service_role;
