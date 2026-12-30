-- IDs próprios para eventos cujo request_id pode vir do cliente.
alter table app_private.project_distribution_events add column activity_id uuid not null default gen_random_uuid() unique;
alter table app_private.project_decisions add column answer_event uuid not null default gen_random_uuid() unique;
alter table app_private.project_deadlines add column activity_id uuid not null default gen_random_uuid() unique;
alter table app_private.project_handoffs add column closing_event uuid not null default gen_random_uuid() unique;
alter table app_private.project_executions add column activity_id uuid not null default gen_random_uuid() unique;

-- Mesmo recorte de autorização na lista, no detalhe e na identificação da ação.
create function app_private.visible_project_actions(tenant uuid,viewer uuid)
returns table(action_id uuid,item_id uuid,item_version int,pipeline_id uuid,pipeline text,title text,
  recorded_at timestamptz,agent text,category text,channel text,kind text,outcome text,pending text,diagnostic uuid)
language sql stable security invoker set search_path='' as $$
  with membership as materialized (
    select role from public.organization_members where organization_id=tenant and user_id=viewer
      and role in ('cliente','admin') and not exists(select from public.organization_members
        where user_id=viewer and role='superadmin') and app_private.project_allowed(tenant,array['panel','read'])
  ), boards as materialized (
    select id,title from app_private.work_pipelines where organization_id=tenant and exists(select from membership)
      and app_private.work_role(tenant,viewer,id) is not null
  ), events(action_id,item_id,item_version,at_time,category,channel,kind,outcome,pending) as (
    select b.decision_id,(b.receipts->0->>'id')::uuid,(b.receipts->0->>'version')::int,e.recorded_at,
      'execution',o.channel,'batch','created',case when b.draft->>'deadline' is null then 'deadline' end
    from app_private.project_batch_positions b join app_private.project_orders o using(organization_id,request_id)
      join app_private.project_distribution_events e on e.organization_id=b.organization_id and e.request_id=b.decision_id
    where b.organization_id=tenant and b.automatic and b.receipts is not null
    union all
    select e.activity_id,(e.result->>'itemId')::uuid,coalesce(e.result->>'appliedVersion',e.result->>'version')::int,
      e.recorded_at,case when e.result->>'state'='assigned' then 'execution' else 'suggestion' end,
      'panel','assignment',e.result->>'state',case when e.result->>'state'<>'assigned' then 'leader' end
    from app_private.project_distribution_events e where e.organization_id=tenant and e.result->>'itemId' is not null
    union all
    select d.id,d.item_id,d.item_version,d.created_at,'suggestion','system',d.action,'requested',
      case when d.answer is null and d.expires_at>statement_timestamp() then 'decision' end
    from app_private.project_decisions d where d.organization_id=tenant
    union all
    select d.answer_event,d.item_id,d.item_version,d.decided_at,'human',d.channel,d.action,d.answer,
      case when d.answer='adjust' then 'adjust' end
    from app_private.project_decisions d where d.organization_id=tenant and d.decided_at is not null
    union all
    select d.activity_id,d.item_id,d.item_version,d.recorded_at,
      case when d.route='apply' then 'execution' else 'suggestion' end,'system','deadline',d.route,
      case when d.route='hold' then 'dependency' end
    from app_private.project_deadlines d where d.organization_id=tenant and d.route<>'decide'
    union all
    select h.file_id,h.video_id,h.video_version,h.received_at,'execution','system','handoff','sent',
      case when h.completed_at is null and h.returned_at is null then 'editing' end
    from app_private.project_handoffs h where h.organization_id=tenant and h.received_at is not null
    union all
    select h.closing_event,h.video_id,h.video_version,coalesce(h.completed_at,h.returned_at),'human','panel','editing',
      case when h.completed_at is null then 'returned' else 'completed' end,null
    from app_private.project_handoffs h where h.organization_id=tenant and coalesce(h.completed_at,h.returned_at) is not null
    union all
    select s.job_id,s.item_id,(choice->>'version')::int,s.recorded_at,'execution','slack','progress','recorded',null
    from app_private.project_slack_progress_events s cross join lateral jsonb_array_elements(s.choices) choice
    where s.organization_id=tenant and s.item_id::text=choice->>'id' and s.recorded_at is not null
    union all
    select x.activity_id,x.item_id,(x.receipt#>>'{evidence,version}')::int,(x.receipt->>'recordedAt')::timestamptz,
      'execution','panel','contact',x.receipt#>>'{result,code}',null
    from app_private.project_executions x where x.organization_id=tenant and x.receipt->>'authority'='manage_contacts'
  )
  select e.action_id,i.id,e.item_version,p.id,p.title,i.title,e.at_time,'projetos',e.category,
    e.channel,e.kind,e.outcome,e.pending,null::uuid from boards p
    join app_private.work_items i on i.organization_id=tenant and i.pipeline_id=p.id and not i.archived
    join events e on e.item_id=i.id
  union all
  select c.id,c.routine_id,r.revision,null,null,'Ciclo de rotina',c.created_at,'rotinas','execution',
    'system','routine','opened',null,r.diagnostic_id
    from app_private.asset_adherence_cycles c join app_private.asset_adherence_rules r
      on r.organization_id=c.organization_id and r.id=c.rule_id
    where c.organization_id=tenant and exists(select from membership where role='cliente')
$$;

create function app_private.project_activity(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  page_no int:=coalesce((p_input->>'page')::int,1);
  board uuid:=(p_input->>'pipelineId')::uuid;
  task uuid:=(p_input->>'itemId')::uuid;
  day_filter date:=(p_input->>'date')::date;
begin
  if not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor and role in ('cliente','admin'))
    or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  if board is not null and app_private.work_role(p_org,p_actor,board) is null then raise sqlstate 'PT403'; end if;
  if task is not null and not exists(select from app_private.work_items i where i.organization_id=p_org and i.id=task
    and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null) then raise sqlstate 'PT403'; end if;
  if page_no not between 1 and 100000 then raise sqlstate 'PT400'; end if;
  return (with visible as materialized (select * from app_private.visible_project_actions(p_org,p_actor)),
    filtered as materialized (select * from visible where
      (not p_input?'agent' or agent=p_input->>'agent') and (board is null or pipeline_id=board)
      and (task is null or item_id=task) and (day_filter is null or (recorded_at at time zone 'America/Sao_Paulo')::date=day_filter)
      and (not p_input?'q' or strpos(lower(title),lower(p_input->>'q'))>0 or item_id::text=lower(p_input->>'q'))),
    slice as (select * from filtered order by recorded_at desc,action_id desc offset (page_no-1)*20 limit 20)
    select jsonb_build_object('hasEvents',exists(select from visible),'page',page_no,'total',(select count(*) from filtered),
      'pipelines',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title) order by title,id),'[]')
        from app_private.work_pipelines where organization_id=p_org and app_private.work_role(p_org,p_actor,id) is not null),
      'entries',coalesce(jsonb_agg(jsonb_build_object('actionId',action_id,'itemId',item_id,'version',item_version,
        'pipelineId',pipeline_id,'pipeline',pipeline,'title',title,'at',recorded_at,'agent',agent,'category',category,
        'channel',channel,'kind',kind,'outcome',outcome,'pending',pending,'diagnostic',diagnostic,
        'basis',case when kind in ('batch','assignment') then (select e.result->>'reason' from app_private.project_distribution_events e
          where e.organization_id=p_org and (case when kind='batch' then e.request_id else e.activity_id end)=action_id) end,
        'details',kind='batch' and exists(select from app_private.project_distribution_events e
          join app_private.work_items offer on offer.organization_id=e.organization_id and offer.id=e.offer_id and not offer.archived
          where e.organization_id=p_org and e.request_id=action_id and e.actor_id=p_actor
          and app_private.work_role(p_org,p_actor,e.pipeline_id) in ('owner','leader')
          and app_private.work_role(p_org,p_actor,offer.pipeline_id) is not null))
        order by recorded_at desc,action_id desc),'[]')) from slice);
end $$;
revoke all on function app_private.visible_project_actions(uuid,uuid),app_private.project_activity(uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function app_private.visible_project_actions(uuid,uuid),app_private.project_activity(uuid,uuid,jsonb) to service_role;
