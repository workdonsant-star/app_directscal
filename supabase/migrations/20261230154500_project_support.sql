-- Fila operacional distinta das lacunas do Assistente. Somente uma pessoa pode assumir cada caso.
alter table app_private.project_quality_cases add column reviewer uuid, add column last_event uuid;
create index project_support_queue on app_private.project_quality_cases(state,created_at,protocol);
create table app_private.project_quality_reviews(
  id uuid primary key, organization_id uuid not null, protocol uuid not null, actor uuid not null,
  previous_id uuid, action text not null check(action in ('claim','note','close')),
  created_at timestamptz not null default clock_timestamp(), internal_note text not null,
  evidence text, response text,
  foreign key(organization_id,protocol) references app_private.project_quality_cases(organization_id,protocol) on delete cascade,
  unique(organization_id,protocol,id),
  foreign key(organization_id,protocol,previous_id) references app_private.project_quality_reviews(organization_id,protocol,id),
  check(length(btrim(internal_note)) between 3 and 2000),
  check((action='claim')=(previous_id is null)),
  check((action='close')=(evidence is not null and response is not null)),
  check((action='close') or (evidence is null and response is null)),
  check(length(btrim(evidence)) between 3 and 1200 and length(btrim(response)) between 3 and 1600)
);
create unique index project_support_claim on app_private.project_quality_reviews(protocol) where previous_id is null;
create unique index project_support_continuation on app_private.project_quality_reviews(protocol,previous_id) where previous_id is not null;
alter table app_private.project_quality_reviews enable row level security;
revoke all on app_private.project_quality_reviews from public,anon,authenticated,service_role;
grant select,insert on app_private.project_quality_reviews to service_role;
grant update(reviewer,last_event,state,public_response,responded_at) on app_private.project_quality_cases to service_role;

-- O recibo da correção é independente do histórico de atendimento.
alter table app_private.project_quality_cases add unique(organization_id,protocol,action_id,reporter,item_id,item_version);
create table app_private.project_quality_corrections (
  organization_id uuid not null, protocol uuid primary key, action_id uuid not null, actor uuid not null,
  source_id uuid not null, source_version integer not null, target_id uuid not null, target_version integer not null,
  source_title text not null, target_title text not null, created_at timestamptz not null default clock_timestamp(),
  check(source_id<>target_id and target_version>0),
  foreign key(organization_id,protocol,action_id,actor,source_id,source_version)
    references app_private.project_quality_cases(organization_id,protocol,action_id,reporter,item_id,item_version) on delete cascade,
  unique(organization_id,action_id)
);
alter table app_private.project_quality_corrections enable row level security;
revoke all on app_private.project_quality_corrections from public,anon,authenticated,service_role;
grant select,insert on app_private.project_quality_corrections to service_role;

create function app_private.project_support(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  op text:=p_input->>'action';
  ref uuid:=(p_input->>'protocol')::uuid;
  event uuid:=(p_input->>'id')::uuid;
  prior uuid:=(p_input->>'previous')::uuid;
  note text:=btrim(p_input->>'note');
  proof text:=btrim(p_input->>'evidence');
  response text:=btrim(p_input->>'response');
  page_number int:=coalesce((p_input->>'page')::int,1);
  entry app_private.project_quality_cases;
  previous app_private.project_quality_reviews;
  summary jsonb;
begin
  perform from public.organization_members m where m.user_id=p_actor and m.role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  if op='list' then
    if page_number not between 1 and 100000 then raise sqlstate 'PT400'; end if;
    return (with queue as materialized (
      select c.*,o.name as company,u.name as owner_name from app_private.project_quality_cases c
        join app_private.project_quality_deliveries d using(organization_id,protocol)
        join public.organizations o on o.id=c.organization_id
        left join next_auth.users u on u.id=c.reviewer
        where d.destination='support'
    ), filtered as (select * from queue where (p_org is null or organization_id=p_org)
       and (not p_input?'agent' or agent=p_input->>'agent') and (not p_input?'state' or state=p_input->>'state')
       and (not p_input?'reviewer' or coalesce(reviewer::text,'unassigned')=p_input->>'reviewer')),
    batch as (select * from filtered order by (state='closed'),created_at,protocol limit 30 offset (page_number-1)*30)
    select jsonb_build_object('total',(select count(*) from filtered),'page',page_number,
      'companies',(select coalesce(jsonb_agg(jsonb_build_object('id',organization_id,'name',company) order by company),'[]')
        from (select distinct organization_id,company from queue) companies),
      'reviewers',(select coalesce(jsonb_agg(jsonb_build_object('id',reviewer,'name',coalesce(owner_name,'Suporte')) order by owner_name),'[]')
        from (select distinct reviewer,owner_name from queue where reviewer is not null) reviewers),
      'cases',coalesce(jsonb_agg(jsonb_build_object('protocol',protocol,'organizationId',organization_id,'company',company,
        'agent',agent,'state',state,'reviewer',case when reviewer is not null then coalesce(owner_name,'Suporte') end,
        'createdAt',created_at,'title',snapshot->'title') order by (state='closed'),created_at,protocol),'[]')) from batch);
  end if;
  if op is null or op not in ('read','claim','note','close') or ref is null or p_org is null then raise sqlstate 'PT400'; end if;
  select * into entry from app_private.project_quality_cases c where c.organization_id=p_org and c.protocol=ref for update;
  if not found then raise sqlstate 'PT403'; end if;
  if op<>'read' then
    if event is null or coalesce(length(note),0) not between 3 and 2000 or
      (op='close' and (coalesce(length(proof),0) not between 3 and 1200 or coalesce(length(response),0) not between 3 and 1600))
      or (op<>'close' and (proof is not null or response is not null)) then raise sqlstate 'PT400'; end if;
    select * into previous from app_private.project_quality_reviews r where r.id=event;
    if found then
      if (previous.organization_id,previous.protocol,previous.actor,previous.previous_id,previous.action,previous.internal_note,previous.evidence,previous.response)
        is distinct from (p_org,ref,p_actor,prior,op,note,proof,response) then raise sqlstate 'PT409'; end if;
    else
      if entry.last_event is distinct from prior or entry.state='closed' then raise sqlstate 'PT409'; end if;
      if op='claim' then
        if entry.state<>'open' or entry.reviewer is not null then raise sqlstate 'PT409'; end if;
      elsif entry.state<>'review' or entry.reviewer is distinct from p_actor then raise sqlstate 'PT403'; end if;
      insert into app_private.project_quality_reviews(id,organization_id,protocol,actor,previous_id,action,internal_note,evidence,response)
        values(event,p_org,ref,p_actor,prior,op,note,proof,response);
      update app_private.project_quality_cases set reviewer=p_actor,last_event=event,
        state=case when op='close' then 'closed' else 'review' end,
        public_response=response,responded_at=case when op='close' then clock_timestamp() end
        where organization_id=p_org and protocol=ref returning * into entry;
    end if;
  end if;
  select jsonb_build_object('protocol',entry.protocol,'organizationId',entry.organization_id,'company',o.name,
    'reporter',coalesce(u.name,'Participante anterior'),'reason',entry.reason,'createdAt',entry.created_at,
    'agent',entry.agent,'state',entry.state,'channel',entry.channel,'mine',coalesce(entry.reviewer=p_actor,false),
    'lastEvent',entry.last_event,'title',entry.snapshot->'title','version',entry.item_version,
    'actionId',entry.action_id,'itemId',entry.item_id,'kind',entry.snapshot->'kind','category',entry.snapshot->'category',
    'actionAt',entry.snapshot->'recorded_at','outcome',entry.snapshot->'outcome','pending',entry.snapshot->'pending',
    'basis',(select e.result->>'reason' from app_private.project_distribution_events e
      where e.organization_id=p_org and ((entry.snapshot->>'kind'='batch' and e.request_id=entry.action_id)
        or (entry.snapshot->>'kind'='assignment' and e.activity_id=entry.action_id))),
    'current',case when w.id is not null then jsonb_build_object('version',w.version,'archived',w.archived,
      'stage',(select stage->'title' from jsonb_array_elements(p.stages) stage where stage->>'id'=w.stage_id::text),
      'deadline',w.deadline) end,
    'correction',(select jsonb_build_object('at',r.created_at,'source',r.source_title,'target',r.target_title,
      'sourceVersion',r.source_version,'targetVersion',r.target_version,'protocol',r.protocol)
      from app_private.project_quality_corrections r where r.organization_id=p_org and r.action_id=entry.action_id),
    'history',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'action',r.action,'at',r.created_at,'actor',coalesce(a.name,'Suporte'),
      'note',r.internal_note,'evidence',r.evidence,'response',r.response) order by r.created_at,r.id),'[]')
      from app_private.project_quality_reviews r left join next_auth.users a on a.id=r.actor
        where r.organization_id=p_org and r.protocol=ref))
    into summary from public.organizations o left join next_auth.users u on u.id=entry.reporter
      left join app_private.work_items w on w.organization_id=o.id and w.id=entry.item_id and entry.agent='projetos'
      left join app_private.work_pipelines p on p.organization_id=o.id and p.id=w.pipeline_id
    where o.id=p_org;
  return summary;
end $$;
revoke all on function app_private.project_support(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_support(uuid,uuid,jsonb) to service_role;
