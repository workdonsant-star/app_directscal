-- Serialize reservations per routine, including after the previous delivery finished.
create function app_private.reserve_manual_followup(
  p_id uuid, p_org uuid, p_actor uuid, p_point uuid, p_updated_at timestamptz,
  p_previous uuid, p_slot text, p_question text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  point app_private.admin_company_action_points%rowtype;
  latest uuid;
  last_created timestamptz;
begin
  if p_slot is null then
    perform from public.organization_members where user_id = p_actor and role = 'superadmin' for share;
    if not found then raise sqlstate 'PT403'; end if;
  elsif p_actor is not null or btrim(p_slot) = '' then
    raise sqlstate 'PT403';
  end if;

  select * into point from app_private.admin_company_action_points
    where organization_id = p_org and id = p_point for update;
  if not found then raise sqlstate 'PT404'; end if;
  if point.updated_at is distinct from p_updated_at then raise sqlstate 'PT409'; end if;

  perform from public.management_assets where id = point.asset_id and organization_id = p_org
    and status = 'publicado' and archived_at is null
    and current_published_version_id = point.asset_version_id for share;
  if not found then raise sqlstate 'PT409'; end if;

  select id, created_at into latest, last_created from app_private.manual_action_point_followups
    where action_point_id = p_point and organization_id = p_org order by created_at desc, id desc limit 1;
  if (p_slot is null and latest is distinct from p_previous) or exists (
    select from app_private.manual_action_point_followups where action_point_id = p_point
      and status in ('preparado','enviando','incerto')
  ) then raise sqlstate 'PT409'; end if;

  insert into app_private.manual_action_point_followups (
    id, action_point_id, organization_id, asset_version_id, slack_team_id, slack_user_id,
    title, action, question, status, scheduled_slot, started_by, created_at
  ) values (
    p_id, p_point, p_org, point.asset_version_id, point.slack_team_id, point.slack_user_id,
    point.title, point.action, p_question, 'preparado', p_slot, p_actor,
    greatest(clock_timestamp(), last_created + interval '1 microsecond')
  );
  return p_id;
end;
$$;
revoke all on function app_private.reserve_manual_followup(uuid,uuid,uuid,uuid,timestamptz,uuid,text,text) from public, anon, authenticated;
grant execute on function app_private.reserve_manual_followup(uuid,uuid,uuid,uuid,timestamptz,uuid,text,text) to service_role;
