-- O plano usa uma única leitura das ofertas e do histórico autorizado.
-- Consultas individuais conservam o formato anterior.
create or replace function app_private.project_work(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare portfolio boolean := p_input = '{"portfolio":true}'::jsonb;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  return (
    with boards as materialized (
      select id,title,version,stages from app_private.work_pipelines
      where organization_id=p_org and app_private.work_role(p_org,p_actor,id) is not null
    ), offers as (
      select i.id,i.title,i.pipeline_id as "pipelineId",b.title as pipeline,i.code,i.version,
        phase->>'title' as phase,i.deadline,i.assignee_id as "assigneeId",person.name as assignee
      from app_private.work_items i join boards b on b.id=i.pipeline_id
      left join lateral jsonb_array_elements(b.stages) phase on phase->>'id'=i.stage_id::text
      left join next_auth.users person on person.id=i.assignee_id
      where i.organization_id=p_org and i.kind='offer' and not i.archived
        and case when portfolio then true when p_input ? 'offerId' then i.id=(p_input->>'offerId')::uuid
          else lower(btrim(i.title))=lower(btrim(p_input->>'offer')) end
    ), visible as materialized (
      select i.id,i.title,i.pipeline_id,i.offer_id,i.stage_id,i.assignee_id,i.task_type,i.parent_id,
        i.version,i.deadline,i.schedule,i.batch,i.ad,i.hook
      from app_private.work_items i join boards b on b.id=i.pipeline_id
      where i.organization_id=p_org and i.kind='task' and not i.archived
        and (portfolio or (select count(*) from offers)=1)
    ), related as (
      select v.* from visible v join offers o on v.offer_id=o.id
    ), links as (
      select distinct on (l.item_id,l.target_id) l.item_id,l.target_id,l.linked
      from app_private.work_task_links l join related r on r.id=l.item_id
      where l.organization_id=p_org order by l.item_id,l.target_id,l.version desc
    ), transfers as (
      select t.source_id,t.video_id,t.returned
      from app_private.work_transfers t join visible a on a.id=t.source_id join visible b on b.id=t.video_id
      where t.organization_id=p_org and (a.id in (select id from related) or b.id in (select id from related))
    ), selected as (
      select v.* from visible v where v.id in (
        select id from related union select source_id from transfers union select video_id from transfers
        union select target_id from links where linked)
    ), history as (
      select v.pipeline_id,v.task_type,entry.current_stage,
        extract(epoch from (finish.recorded_at-entry.recorded_at)) as seconds
      from visible v
      join lateral (select e.recorded_at,e.completed from app_private.work_events e
        where e.organization_id=p_org and e.item_id=v.id and e.current_stage is distinct from e.previous_stage
        order by e.version desc limit 1) finish on finish.completed
      join lateral (select distinct on (e.current_stage) e.current_stage,e.recorded_at
        from app_private.work_events e
        where e.organization_id=p_org and e.item_id=v.id and e.current_stage is distinct from e.previous_stage
          and not e.completed and e.recorded_at<finish.recorded_at
        order by e.current_stage,e.version desc) entry on true
      where exists(select from selected s where s.pipeline_id=v.pipeline_id and s.task_type=v.task_type)
    ), durations as (
      select pipeline_id,task_type,current_stage,count(*) as samples,
        percentile_cont(0.5) within group(order by seconds) as median
      from history group by pipeline_id,task_type,current_stage
    ), tasks as (
      select i.id,i.title,i.version,i.pipeline_id as "pipelineId",b.title as pipeline,b.version as "boardVersion",
        i.stage_id as "stageId",stage->>'title' as stage,coalesce((stage->>'completed')::boolean,false) as done,
        coalesce(i.offer_id in (select id from offers),false) as "inOffer",
        case when i.offer_id in (select id from offers) then i.offer_id end as "offerId",i.task_type as kind,case when i.parent_id in (select id from selected) then i.parent_id end as "parentId",
        i.batch,i.ad,i.hook,i.assignee_id as "assigneeId",u.name as assignee,
        i.deadline,i.schedule->>'dueTime' as "dueTime",events.original as "originalDeadline",
        events.latest as "updatedAt",events.entered as "enteredAt",coalesce(d.samples,0) as samples,d.median,
        coalesce((select jsonb_agg(l.target_id order by l.target_id) from links l join visible v on v.id=l.target_id
          where l.item_id=i.id and l.linked),'[]') as dependencies
      from selected i join boards b on b.id=i.pipeline_id
      join lateral jsonb_array_elements(b.stages) stage on stage->>'id'=i.stage_id::text
      left join next_auth.users u on u.id=i.assignee_id
      left join durations d on d.pipeline_id=i.pipeline_id and d.task_type=i.task_type and d.current_stage=i.stage_id
      left join lateral (select (array_agg(e.snapshot->>'deadline' order by e.version)
          filter(where e.snapshot->>'deadline' is not null))[1] as original,max(e.recorded_at) as latest,
          max(e.recorded_at) filter(where e.current_stage=i.stage_id and e.current_stage is distinct from e.previous_stage) as entered
        from app_private.work_events e where e.organization_id=p_org and e.item_id=i.id) events on true
    ), commitments as (
      select p.id,p.fields->>'title' as title,p.version,nullif(p.fields->>'deadline','') as deadline,
        p.fields->>'status' as status,array_agg(l.item_id order by l.item_id) as "itemIds"
      from app_private.initiatives p join app_private.initiative_members m
        on m.organization_id=p_org and m.project_id=p.id and m.user_id=p_actor
      join app_private.initiative_links l on l.organization_id=p_org and l.project_id=p.id
      join selected s on s.id=l.item_id where p.organization_id=p_org group by p.organization_id,p.id
    )
    select jsonb_build_object('readAt',statement_timestamp(),
      'offers',coalesce((select jsonb_agg(case when portfolio then to_jsonb(o)
        else to_jsonb(o)-array['phase','deadline','assigneeId','assignee'] end order by o.title,o.id) from offers o),'[]'),
      'tasks',coalesce((select jsonb_agg(case when portfolio then to_jsonb(t)
        else to_jsonb(t)-'offerId' end order by t.batch,t.ad,t.hook,t.id) from tasks t),'[]'),
      'transfers',coalesce((select jsonb_agg(jsonb_build_object('sourceId',source_id,'videoId',video_id,
        'returned',returned) order by source_id) from transfers),'[]'),
      'commitments',coalesce((select jsonb_agg(c order by c.id) from commitments c),'[]'))
  );
end $$;
revoke all on function app_private.project_work(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_work(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
