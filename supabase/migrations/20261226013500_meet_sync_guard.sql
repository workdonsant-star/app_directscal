create function app_private.meet_sync_guard(
  p_org uuid, p_actor uuid, p_connected_at timestamptz, p_action text, p_item jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  allow_notes boolean;
  item app_private.meet_transcripts%rowtype;
begin
  perform 1 from public.organization_members
    where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;

  select ai_notes into allow_notes from app_private.meet_connections
    where organization_id=p_org and user_id=p_actor and connected_at=p_connected_at
    for update;
  if not found then raise sqlstate 'PT403'; end if;

  if p_action='check' then return true; end if;
  if p_action='finish' then
    update app_private.meet_connections set failed=false, last_success=now()
      where organization_id=p_org and user_id=p_actor;
    return true;
  end if;
  if p_action is distinct from 'save' or p_item is null then raise sqlstate 'PT400'; end if;
  item := jsonb_populate_record(null::app_private.meet_transcripts, p_item - 'user_id' - 'organization_id');
  if item.notes is not null and not allow_notes then raise sqlstate 'PT403'; end if;
  insert into app_private.meet_transcripts
    (organization_id,user_id,source,title,started_at,minutes,content,participants,notes)
    values (p_org,p_actor,item.source,item.title,item.started_at,item.minutes,item.content,item.participants,item.notes)
    on conflict (organization_id,user_id,source) do nothing;
  return true;
end $$;

revoke all on function app_private.meet_sync_guard(uuid,uuid,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function app_private.meet_sync_guard(uuid,uuid,timestamptz,text,jsonb) to service_role;
notify pgrst,'reload schema';
