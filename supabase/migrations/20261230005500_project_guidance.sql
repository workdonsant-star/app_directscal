-- O último evento de uma orientação define sua vigência. Retiradas não apagam eventos.
create table app_private.project_guidance_events (
  organization_id uuid not null references public.organizations on delete cascade,
  event_id uuid not null, rule_id uuid not null, version integer not null check(version>0),
  agent text not null default 'projetos' check(agent='projetos'),
  pipeline_id uuid not null, offer_id uuid, batch_id uuid, task_type text,
  actor_id uuid not null, actor_role text not null check(actor_role in ('leader','owner')),
  origin text not null default 'panel' check(origin='panel'),
  recorded_at timestamptz not null default clock_timestamp(),
  previous jsonb, value jsonb, digest bytea not null,
  primary key(organization_id,event_id),unique(organization_id,rule_id,version),
  check(previous is not null or value is not null)
);
create index project_guidance_pipeline on app_private.project_guidance_events(organization_id,pipeline_id,rule_id,version desc);
create table app_private.project_guidance_applications (
  organization_id uuid not null references public.organizations on delete cascade,
  item_id uuid not null, item_version integer not null, actor_id uuid not null, assignee_id uuid not null,
  applied_events uuid[] not null, applied_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,item_id,item_version)
);
alter table app_private.project_guidance_events enable row level security;
alter table app_private.project_guidance_applications enable row level security;
revoke all on app_private.project_guidance_events,app_private.project_guidance_applications from public,anon,authenticated,service_role;
grant select,insert on app_private.project_guidance_events,app_private.project_guidance_applications to service_role;

create view app_private.project_guidance_current with (security_invoker=true) as
select g.* from (
  select distinct on(organization_id,rule_id) * from app_private.project_guidance_events
  order by organization_id,rule_id,version desc
) g
where g.value is not null and coalesce((g.value->>'until')::timestamptz,'infinity')>statement_timestamp()
  and (g.offer_id is null or exists(select from app_private.work_items i where i.organization_id=g.organization_id
    and i.id=g.offer_id and i.kind='offer' and not i.archived))
  and (g.batch_id is null or exists(select from app_private.work_items b
    where b.organization_id=g.organization_id and b.id=g.batch_id and not b.archived and b.offer_id=g.offer_id
      and not exists(select from app_private.work_events e where e.organization_id=g.organization_id
        and e.item_id=g.batch_id and e.recorded_at>=g.recorded_at and (e.completed or (e.snapshot->>'archived')::boolean))));
revoke all on app_private.project_guidance_current from public,anon,authenticated,service_role;
grant select on app_private.project_guidance_current to service_role;

create function app_private.project_guidance(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  board uuid:=(p_input->>'pipelineId')::uuid;
  offer uuid:=(p_input->>'offerId')::uuid;
  selected_batch uuid:=(p_input->>'batchId')::uuid;
  kind text:=p_input->>'taskType';
  event uuid:=(p_input->>'eventId')::uuid;
  rule uuid:=(p_input->>'ruleId')::uuid;
  body jsonb:=p_input->'value';
  digest bytea:=sha256(convert_to(p_input::text,'UTF8'));
  prior app_private.project_guidance_events;
  old_event app_private.project_guidance_events;
  authority text;
  allowed uuid[];
  writing boolean:=action in ('add','change','withdraw');
begin
  if action is null or action not in ('list','add','change','withdraw','resolve','style') then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  authority:=app_private.work_role(p_org,p_actor,board);
  if authority is null or (action<>'style' and authority not in ('owner','leader'))
    or not app_private.project_allowed(p_org,case when writing then array['panel','read','write'] else array['panel','read'] end)
    then raise sqlstate 'PT403'; end if;
  if writing then
    if p_input->'explicit' is distinct from 'true'::jsonb or event is null or rule is null then raise sqlstate 'PT400'; end if;
    select * into old_event from app_private.project_guidance_events g where g.organization_id=p_org and g.event_id=event;
    if found then
      if old_event.actor_id<>p_actor or old_event.pipeline_id<>board then raise sqlstate 'PT403'; end if;
      if old_event.digest<>digest then raise sqlstate 'PT409'; end if;
      offer:=old_event.offer_id;
    else
      select * into prior from app_private.project_guidance_events g where g.organization_id=p_org and g.rule_id=rule
        order by version desc limit 1;
      if action='add' then
        if found then raise sqlstate 'PT409'; end if;
      else
        if not found or prior.pipeline_id<>board then raise sqlstate 'PT403'; end if;
        if prior.value is null or prior.version is distinct from (p_input->>'version')::integer then raise sqlstate 'PT409'; end if;
        offer:=prior.offer_id;
        selected_batch:=prior.batch_id;
        kind:=prior.task_type;
      end if;
      if action='withdraw' then body:=null;
      elsif body is null or body->>'type' is null or body->>'type' not in ('exclude','prefer','language')
        or (body->>'until')::timestamptz<=clock_timestamp() then raise sqlstate 'PT400';
      elsif body->>'type'<>'language' and app_private.work_role(p_org,(body->>'personId')::uuid,board) is null
        then raise sqlstate 'PT403'; end if;
    end if;
  end if;
  if offer is not null and not exists(select from app_private.work_items i where i.organization_id=p_org and i.id=offer
      and i.kind='offer' and (not i.archived or action='withdraw') and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null)
    then raise sqlstate 'PT403'; end if;
  if selected_batch is not null and action<>'withdraw' and not exists(
    select from app_private.work_items i join app_private.work_pipelines p on p.organization_id=p_org and p.id=i.pipeline_id
    where i.organization_id=p_org and i.id=selected_batch and i.task_type='creative_batch' and not i.archived
      and i.offer_id=offer and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null
      and (not writing or exists(select from jsonb_array_elements(p.stages) s where s->>'id'=i.stage_id::text
        and not coalesce((s->>'completed')::boolean,false))))
    then raise sqlstate 'PT403'; end if;
  if writing and old_event.event_id is null then
    insert into app_private.project_guidance_events(organization_id,event_id,rule_id,version,pipeline_id,offer_id,batch_id,
      task_type,actor_id,actor_role,previous,value,digest)
    values(p_org,event,rule,coalesce(prior.version,0)+1,board,offer,selected_batch,kind,p_actor,authority,prior.value,body,digest);
  end if;
  if action in ('resolve','style') then
    with applicable as (
      select * from app_private.project_guidance_current g where g.organization_id=p_org and g.pipeline_id=board
        and (g.offer_id is null or g.offer_id=offer) and (g.batch_id is null or g.batch_id=selected_batch)
        and (g.task_type is null or g.task_type=kind)
    )
    select jsonb_build_object('style',(select value->>'style' from applicable where value->>'type'='language'
        order by (batch_id is not null) desc,(offer_id is not null) desc,(task_type is not null) desc,recorded_at desc,event_id limit 1),
      'revision',coalesce(jsonb_agg(event_id order by event_id),'[]'),
      'excluded',coalesce(jsonb_agg(distinct value->'personId') filter(where value->>'type'='exclude'),'[]'),
      'preferred',coalesce(jsonb_agg(distinct value->'personId') filter(where value->>'type'='prefer'),'[]'))
      into body from applicable;
    if action='style' then return jsonb_build_object('style',body->'style'); end if;
    return body;
  end if;
  select array_agg(i.id) into allowed from app_private.work_items i where i.organization_id=p_org
    and (i.kind='offer' or i.task_type='creative_batch') and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null;
  return (select jsonb_build_object('events',coalesce(jsonb_agg(jsonb_build_object(
    'eventId',e.event_id,'ruleId',e.rule_id,'version',e.version,'agent',e.agent,'origin',e.origin,
    'pipelineId',e.pipeline_id,'offerId',e.offer_id,'batchId',e.batch_id,'taskType',e.task_type,
    'actorId',e.actor_id,'role',e.actor_role,'at',e.recorded_at,'previous',e.previous,'value',e.value,
    'active',a.event_id is not null) order by e.recorded_at desc,e.version desc),'[]'))
    from app_private.project_guidance_events e left join app_private.project_guidance_current a
      on a.organization_id=p_org and a.event_id=e.event_id
    where e.organization_id=p_org and e.pipeline_id=board and (e.offer_id is null or e.offer_id=any(allowed))
      and (e.batch_id is null or e.batch_id=any(allowed)));
end $$;

-- Somente o serviço chama esta operação. A atribuição manual continua no fluxo das esteiras.
create function app_private.apply_project_assignment(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  target app_private.work_items;
  selected_batch uuid;
  person uuid:=(p_input->>'personId')::uuid;
  rules jsonb;
  receipt jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  if not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  select * into target from app_private.work_items i where i.organization_id=p_org and i.id=(p_input->>'itemId')::uuid
    and i.kind='task' and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) in ('leader','owner') for update;
  if not found or app_private.work_role(p_org,person,target.pipeline_id) is null then raise sqlstate 'PT403'; end if;
  if target.version is distinct from (p_input->>'version')::int or target.assignee_id is not null or not exists(
    select from app_private.work_pipelines p,jsonb_array_elements(p.stages) s where p.organization_id=p_org
      and p.id=target.pipeline_id and p.version=(p_input->>'boardVersion')::int and s->>'id'=target.stage_id::text
      and not coalesce((s->>'completed')::boolean,false)) then raise sqlstate 'PT409'; end if;
  select b.id into selected_batch from app_private.work_items b where b.organization_id=p_org and b.task_type='creative_batch'
    and b.id=case when target.task_type='creative_batch' then target.id else target.parent_id end;
  rules:=app_private.project_guidance(p_org,p_actor,jsonb_build_object('action','resolve','pipelineId',target.pipeline_id,
    'offerId',target.offer_id,'batchId',selected_batch,'taskType',target.task_type));
  if (rules->'revision') is distinct from p_input->'revision' then raise sqlstate 'PT409'; end if;
  if rules->'excluded' ? person::text then raise sqlstate 'PT403'; end if;
  receipt:=app_private.write_editing_items(p_org,p_actor,jsonb_build_array(jsonb_build_object('action','update',
    'id',target.id,'version',target.version,'kind','task','taskType',target.task_type,'title',target.title,
    'description',target.description,'assigneeId',person,'deadline',target.deadline,'priority',target.priority,
    'offerId',target.offer_id,'pipelineId',target.pipeline_id,'stageId',target.stage_id)));
  insert into app_private.project_guidance_applications(organization_id,item_id,item_version,actor_id,assignee_id,applied_events)
    values(p_org,target.id,(receipt->0->>'version')::int,p_actor,person,
      array(select jsonb_array_elements_text(rules->'revision')::uuid));
  return receipt;
end $$;
revoke all on function app_private.project_guidance(uuid,uuid,jsonb),app_private.apply_project_assignment(uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function app_private.project_guidance(uuid,uuid,jsonb),app_private.apply_project_assignment(uuid,uuid,jsonb)
  to service_role;
notify pgrst,'reload schema';
