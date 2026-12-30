-- O identificador da última ocorrência delimita a leitura. Chegadas posteriores permanecem novas.
create function app_private.project_bell(p_org uuid, p_actor uuid, p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  target app_private.project_notices;
  cursor_at timestamptz;
  cursor_id uuid:=(p_input->>'before')::uuid;
  boards uuid[];
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  boards:=array(select id from app_private.work_pipelines where organization_id=p_org
    and app_private.work_role(p_org,p_actor,id) is not null);
  if cursor_id is not null then
    select n.created_at into cursor_at from app_private.project_notices n
      join app_private.work_items i on i.organization_id=n.organization_id and i.id=n.item_id
      where n.id=cursor_id and n.organization_id=p_org and n.recipient=p_actor and n.channel='bell'
        and i.pipeline_id=any(boards);
    if not found then raise sqlstate 'PT409'; end if;
  end if;
  if p_input->>'action'='seen' then
    select n.* into target from app_private.project_notices n
      join app_private.work_items i on i.organization_id=n.organization_id and i.id=n.item_id
      where n.id=(p_input->>'id')::uuid and n.organization_id=p_org and n.recipient=p_actor and n.channel='bell'
        and n.cancelled_at is null and not i.archived and i.pipeline_id=any(boards) for update of n;
    if not found then raise sqlstate 'PT409'; end if;
    update app_private.project_notices n set read_at=clock_timestamp() from app_private.work_items i
      where n.organization_id=p_org and n.recipient=p_actor and n.channel='bell' and n.read_at is null
        and n.cancelled_at is null and n.group_key=target.group_key and (n.created_at,n.id)<=(target.created_at,target.id)
        and i.organization_id=p_org and i.id=n.item_id and not i.archived and i.pipeline_id=any(boards);
  elsif p_input->>'action' is distinct from 'list' then raise sqlstate 'PT400'; end if;
  return (
    with visible as materialized (
      select n.id,n.group_key,n.created_at,n.kind,n.read_at,n.item_id,n.comment_id,i.title,i.pipeline_id
        from app_private.project_notices n join app_private.work_items i
          on i.organization_id=n.organization_id and i.id=n.item_id
        where n.organization_id=p_org and n.recipient=p_actor and n.channel='bell' and n.cancelled_at is null
          and not i.archived and i.pipeline_id=any(boards)
    ), groups as materialized (
      select group_key,(array_agg(id order by created_at,id))[1] as oldest,
        (array_agg(id order by created_at desc,id desc))[1] as latest,max(created_at) as at_time,
        bool_or(read_at is null) as unread,count(*) as total
      from visible group by group_key
    ), page as (
      select * from groups where cursor_id is null or (at_time,latest)<(cursor_at,cursor_id)
        order by at_time desc,latest desc limit 21
    ), entries as (
      select g.*,v.kind from page g join visible v on v.id=g.latest
        order by g.at_time desc,g.latest desc limit 20
    ), sources as (
      select group_key,jsonb_agg(jsonb_build_object('id',item_id,'title',title,'pipelineId',pipeline_id,
        'commentId',comment_id) order by created_at desc,id desc) as links
        from visible where group_key in (select group_key from entries) group by group_key
    )
    select jsonb_build_object('unread',(select count(*) from groups where unread),
      'more',(select count(*)>20 from page),'groups',coalesce(jsonb_agg(jsonb_build_object(
        'groupId',oldest,'id',latest,'unread',unread,'createdAt',at_time,'kind',kind,'sources',links)
        order by at_time desc,latest desc),'[]'::jsonb))
      from entries join sources using(group_key)
  );
end $$;
revoke all on function app_private.project_bell(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_bell(uuid,uuid,jsonb) to service_role;
