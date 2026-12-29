-- Decisões e disponibilidade da especialidade na data do pedido. Sem dados de outras filas.
create table app_private.project_distribution_events (
  organization_id uuid not null references public.organizations on delete cascade,
  request_id uuid not null, actor_id uuid not null, pipeline_id uuid not null, offer_id uuid,
  recorded_at timestamptz not null default clock_timestamp(),
  command jsonb not null, result jsonb not null,
  primary key(organization_id,request_id)
);
create index project_availability on app_private.project_distribution_events
  (organization_id,pipeline_id,(command->>'personId'),recorded_at desc) where command->>'action'='availability';
create unique index project_assigned_plan on app_private.project_distribution_events(organization_id,(command->>'planId'))
  where result->>'state'='assigned';
alter table app_private.project_distribution_events enable row level security;
revoke all on app_private.project_distribution_events from public,anon,authenticated,service_role;
grant select,insert on app_private.project_distribution_events to service_role;

create function app_private.project_distribution(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  request uuid:=(p_input->>'requestId')::uuid;
  spec jsonb:=p_input;
  existing app_private.project_distribution_events;
  plan app_private.project_distribution_events;
  board app_private.work_pipelines;
  target app_private.work_items;
  offer uuid;
  selected_batch uuid;
  nominee uuid;
  role_name text;
  specialty text;
  guidance jsonb;
  candidates jsonb;
  selected jsonb;
  output jsonb;
  applied jsonb;
  due date;
  moment timestamptz;
  reason text;
begin
  if action is null or action not in ('read','plan','assign','availability') or request is null
    then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  moment:=clock_timestamp();
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or not app_private.project_allowed(p_org,case when action in ('assign','availability')
    then array['panel','read','write'] else array['panel','read'] end) then raise sqlstate 'PT403'; end if;
  select * into existing from app_private.project_distribution_events e where e.organization_id=p_org and e.request_id=request;
  if found then
    if existing.actor_id<>p_actor then raise sqlstate 'PT403'; end if;
    spec:=existing.command;
  elsif action='read' then raise sqlstate 'PT403'; end if;
  if spec->>'action'='assign' then
    select * into plan from app_private.project_distribution_events e where e.organization_id=p_org
      and e.request_id=(spec->>'planId')::uuid and e.actor_id=p_actor and e.command->>'action'='plan';
    if not found then raise sqlstate 'PT403'; end if;
    spec:=plan.command;
  end if;
  select * into board from app_private.work_pipelines p where p.organization_id=p_org and p.id=(spec->>'pipelineId')::uuid for share;
  role_name:=app_private.work_role(p_org,p_actor,board.id);
  if coalesce(role_name,'') not in ('owner','leader') then raise sqlstate 'PT403'; end if;
  specialty:=case translate(lower(btrim(board.title)),'í','i') when 'copywriting' then 'copy' when 'video' then 'video' end;
  if specialty is null then raise sqlstate 'PT400'; end if;
  offer:=(spec->>'offerId')::uuid;
  if offer is not null and not exists(select from app_private.work_items i where i.organization_id=p_org
      and i.id=offer and i.kind='offer' and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null)
    then raise sqlstate 'PT403'; end if;
  if existing.request_id is not null then
    if action<>'read' and existing.command<>p_input then raise sqlstate 'PT409'; end if;
    output:=existing.result;
    if output->>'state'='availability' then
      if app_private.work_role(p_org,(output->>'personId')::uuid,board.id) is null then raise sqlstate 'PT403'; end if;
      return output;
    end if;
    -- A explicação usa os fatos de então, filtrados pelos vínculos de hoje.
    select coalesce(jsonb_agg(c order by n),'[]') into candidates from jsonb_array_elements(output->'candidates') with ordinality a(c,n)
      where app_private.work_role(p_org,(c->>'personId')::uuid,board.id) is not null;
    return output||jsonb_build_object('candidates',candidates,'selectedId',
      case when app_private.work_role(p_org,(output->>'selectedId')::uuid,board.id) is not null then output->'selectedId' end);
  end if;
  if action='availability' then
    if not exists(select from app_private.work_participants a where a.organization_id=p_org
      and a.pipeline_id=board.id and a.user_id=(spec->>'personId')::uuid and a.role='member'
      and app_private.work_role(p_org,a.user_id,board.id)='member') then raise sqlstate 'PT403'; end if;
    if (spec->>'until')::timestamptz<=moment then raise sqlstate 'PT400'; end if;
    output:=jsonb_build_object('state','availability','requestId',request,'pipelineId',board.id,
      'personId',spec->'personId','until',spec->'until','at',moment);
  else
    due:=(spec->>'deadline')::date;
    nominee:=(spec->>'nominee')::uuid;
    if nominee is not null and app_private.work_role(p_org,nominee,board.id) is distinct from 'member'
      and action='plan' then raise sqlstate 'PT403'; end if;
    if spec->>'itemId' is not null then
      select * into target from app_private.work_items i where i.organization_id=p_org and i.pipeline_id=board.id
        and i.id=(spec->>'itemId')::uuid and i.kind='task' and i.offer_id=offer and not i.archived for share;
      if not found then raise sqlstate 'PT403'; end if;
      if target.task_type is distinct from spec->>'taskType' or target.deadline is distinct from due
        or not exists(select from jsonb_array_elements(board.stages) s where s->>'id'=target.stage_id::text
          and not coalesce((s->>'completed')::boolean,false)) then raise sqlstate 'PT409'; end if;
      select b.id into selected_batch from app_private.work_items b where b.organization_id=p_org and b.task_type='creative_batch'
        and b.id=case when target.task_type='creative_batch' then target.id else target.parent_id end;
    end if;
    if action='assign' and (target.id is null or target.version is distinct from (plan.result->>'version')::int
      or exists(select from app_private.project_distribution_events e where e.organization_id=p_org and
        e.command->>'planId'=p_input->>'planId' and e.result->>'state'='assigned')) then raise sqlstate 'PT409'; end if;
    guidance:=app_private.project_guidance(p_org,p_actor,jsonb_build_object('action','resolve','pipelineId',board.id,
      'offerId',offer,'batchId',selected_batch,'taskType',spec->'taskType'));
    with people as (
      select p.user_id as person,u.name,
        (select (e.command->>'until')::timestamptz from app_private.project_distribution_events e
          where e.organization_id=p_org and e.pipeline_id=board.id and e.command->>'action'='availability'
            and e.command->>'personId'=p.user_id::text order by e.recorded_at desc limit 1) as unavailable,
        (guidance->'excluded' ? p.user_id::text) as excluded,(guidance->'preferred' ? p.user_id::text) as preferred,
        coalesce(p.user_id=nominee,false) as indicated
      from app_private.work_participants p join next_auth.users u on u.id=p.user_id
      where p.organization_id=p_org and p.pipeline_id=board.id and p.role='member'
        and app_private.work_role(p_org,p.user_id,board.id)='member'
    ), tasks as (
      select i.id,i.assignee_id,i.offer_id,i.task_type,i.deadline,(stage->>'completed')::boolean as done
      from app_private.work_items i join lateral jsonb_array_elements(board.stages) stage on stage->>'id'=i.stage_id::text
      where i.organization_id=p_org and i.pipeline_id=board.id and i.kind='task' and not i.archived
    ), stats as (
      select p.*,h.* from people p cross join lateral (
        select count(*) filter(where t.done and t.offer_id=offer and t.task_type=spec->>'taskType') as matching,
          count(*) filter(where t.done and t.offer_id=offer) as experience,
          count(*) filter(where t.done and t.task_type=spec->>'taskType') as format_count,
          count(*) filter(where not t.done) as workload,
          count(*) filter(where not t.done and t.deadline<=due) as due_first
        from tasks t where t.assignee_id=p.person
      ) h
    ), ranked as (
      select *,not excluded and coalesce(unavailable<=moment,true) and
        (indicated or preferred or matching>0) as eligible from stats
    )
    select coalesce(jsonb_agg(jsonb_build_object('personId',person,'name',name,'available',coalesce(unavailable<=moment,true),
      'eligible',eligible,'excluded',excluded,'preferred',preferred,'indicated',indicated,'matching',matching,
      'onOffer',experience,'inFormat',format_count,'open',workload,'dueFirst',due_first)
      order by eligible desc,indicated desc,preferred desc,due_first,matching desc,workload,format_count desc,experience desc,person),'[]')
      into candidates from ranked;
    selected:=candidates->0;
    if (spec->>'changePriority')::boolean then reason:='priority';
    elsif (spec->>'moveQueue')::boolean then reason:='queue';
    elsif target.assignee_id is not null then reason:='occupied';
    elsif not coalesce((selected->>'eligible')::boolean,false) then
      reason:=case when exists(select from jsonb_array_elements(candidates) c where c->>'available'='true' and c->>'excluded'='false')
        then 'no_history' else 'unavailable' end;
    elsif selected->>'indicated'='true' then reason:='indication';
    elsif selected->>'preferred'='true' then reason:='guidance';
    else reason:='experience'; end if;
    if reason in ('priority','queue','occupied','no_history','unavailable') then selected:=null; end if;
    if action='assign' and selected is not null then
      applied:=app_private.apply_project_assignment(p_org,p_actor,jsonb_build_object('itemId',target.id,
        'version',target.version,'boardVersion',board.version,'personId',selected->'personId','revision',guidance->'revision'));
    end if;
    output:=jsonb_build_object('requestId',request,'planId',plan.request_id,'at',moment,
      'state',case when applied is not null then 'assigned' when selected is null then 'needs_leader' else 'selected' end,
      'pipelineId',board.id,'specialty',specialty,'offerId',offer,'taskType',spec->'taskType','deadline',due,
      'itemId',target.id,'version',target.version,'boardVersion',board.version,'revision',guidance->'revision',
      'reason',reason,'selectedId',selected->'personId','candidates',candidates,'appliedVersion',applied->0->'version');
  end if;
  insert into app_private.project_distribution_events(organization_id,request_id,actor_id,pipeline_id,offer_id,recorded_at,command,result)
    values(p_org,request,p_actor,board.id,offer,moment,p_input,output);
  return output;
end $$;
revoke all on function app_private.project_distribution(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_distribution(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
