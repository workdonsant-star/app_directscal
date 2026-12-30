-- Interromper revoga as concessões sem apagar o bloqueio do dono. Encerrar não as restaura.
create table app_private.project_incidents(
  organization_id uuid not null references public.organizations on delete cascade,
  revision int not null check(revision>0),
  event text not null check(event in ('exposure','write','recipient','duplicate','approval','release')),
  operator_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,revision)
);
alter table app_private.project_incidents enable row level security;
revoke all on app_private.project_incidents from public,anon,authenticated,service_role;
grant select,insert on app_private.project_incidents to service_role;
alter table app_private.slack_delivery_jobs add column replays bigint not null default 0 check(replays>=0);
create index slack_delivery_inflight on app_private.slack_delivery_jobs(organization_id,lease_until)
  where status='processando';

create function app_private.project_interrupted(tenant uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select coalesce((select event<>'release' from app_private.project_incidents where organization_id=tenant
    order by revision desc limit 1),false)
$$;

create function app_private.project_monitor(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  incident app_private.project_incidents;
  change text:=p_input->>'event';
  current_policy int;
  stats jsonb;
begin
  perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  if not exists(select from public.organization_members where organization_id=p_org and role='cliente')
    then raise sqlstate 'PT404'; end if;
  if p_input<>'{}' then
    if change is null or change not in ('exposure','write','recipient','duplicate','approval','release')
      or p_input-array['event','revision']<>'{}' then raise sqlstate 'PT400'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,852));
  end if;
  select * into incident from app_private.project_incidents where organization_id=p_org order by revision desc limit 1;
  if change is not null then
    if coalesce(incident.revision,0) is distinct from (p_input->>'revision')::integer
      or (change='release') is distinct from coalesce(incident.event<>'release',false) then raise sqlstate 'PT409'; end if;
    if change<>'release' then
      select revision into current_policy from app_private.project_pilots where organization_id=p_org;
      perform app_private.project_pilot(p_org,p_actor,jsonb_build_object('mode','admin','flags','[]'::jsonb,
        'revision',coalesce(current_policy,0)));
    end if;
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,864));
    if change='release' and exists(select from app_private.slack_delivery_jobs where organization_id=p_org
      and status='processando' and lease_until>=clock_timestamp()) then raise sqlstate 'PT409'; end if;
    insert into app_private.project_incidents(organization_id,revision,event,operator_id)
      values(p_org,coalesce(incident.revision,0)+1,change,p_actor) returning * into incident;
  end if;

  with queue as (
    select *, (status in ('recebido','processando') or (status='falhou' and retryable)) as pending
    from app_private.slack_delivery_jobs where organization_id=p_org
  )
  select jsonb_build_object(
    'queued',count(*) filter(where pending),
    'oldestSeconds',case when bool_or(pending) then greatest(0,floor(extract(epoch from
      (clock_timestamp()-min(received_at) filter(where pending))))) end,
    'lastProcessing',max(updated_at) filter(where attempts>0),
    'attempts',coalesce(sum(attempts),0),
    'stuck',count(*) filter(where status='processando' and lease_until<clock_timestamp()),
    'inFlight',count(*) filter(where status='processando' and lease_until>=clock_timestamp()),
    'failures',count(*) filter(where status='falhou'),
    'uncertain',count(*) filter(where status='incerto'),
    'replays',coalesce(sum(replays),0)
  ) into stats from queue;
  return stats||jsonb_build_object('revision',coalesce(incident.revision,0),'event',incident.event,'changedAt',incident.recorded_at,
    'duplicates',(select count(*) from app_private.project_incidents where organization_id=p_org and event='duplicate'),
    'corrections',(select count(*) from app_private.project_quality_corrections where organization_id=p_org),
    'openCases',(select count(*) from app_private.project_quality_cases where organization_id=p_org and state<>'closed'),
    'unresolved',(select count(*) from (
      select request_id from app_private.project_intents where organization_id=p_org and outcome is null
      union select request_id from app_private.project_batch_positions where organization_id=p_org and receipts is null
    ) requests));
end $$;
revoke all on function app_private.project_monitor(uuid,uuid,jsonb),app_private.project_interrupted(uuid)
  from public,anon,authenticated;
grant execute on function app_private.project_monitor(uuid,uuid,jsonb),app_private.project_interrupted(uuid) to service_role;


do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_pilot(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if not admin and policy.revision is null$old$,$new$if admin and cardinality(flags)>0 and app_private.project_interrupted(p_org) then raise sqlstate 'PT409'; end if;
    if not admin and policy.revision is null$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_pilot'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_recovery(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$select * into pilot from app_private.project_pilots$old$,$new$if app_private.project_interrupted(p_org) then
    if req is not null then raise sqlstate 'PT403'; end if;
    return '{"ai":"interrupted","slack":"interrupted","requests":[]}';
  end if;
  select * into pilot from app_private.project_pilots$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_recovery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.enqueue_slack_delivery(text,text,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$on conflict(event_id) do nothing;$old$,$new$on conflict(event_id) do update set replays=app_private.slack_delivery_jobs.replays+1;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em enqueue_slack_delivery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.claim_slack_delivery(uuid)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$(p_job_id is null or id=p_job_id) and attempts<5$old$,$new$(p_job_id is null or id=p_job_id)
    and not app_private.project_interrupted(j.organization_id)
    and (select count(*) from app_private.slack_delivery_jobs active where active.organization_id=j.organization_id
      and active.status='processando' and active.lease_until>=clock_timestamp())<4 and attempts<5$new$),
    ($old$if not found then return null; end if;$old$,$new$if not found then return null; end if;
  -- Serializa a reserva da última vaga. Outra empresa pode continuar na mesma rodada.
  if not pg_try_advisory_xact_lock(hashtextextended(v_job.organization_id::text,865))
    or not pg_try_advisory_xact_lock_shared(hashtextextended(v_job.organization_id::text,864)) then return null; end if;
  if app_private.project_interrupted(v_job.organization_id)
    or (select count(*) from app_private.slack_delivery_jobs active where active.organization_id=v_job.organization_id
      and active.status='processando' and active.lease_until>=clock_timestamp())>=4 then return null; end if;$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em claim_slack_delivery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.transition_slack_delivery(uuid,uuid,text,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if p_operation='preparar' then$old$,$new$if p_operation in ('preparar','enviar') then
    if not pg_try_advisory_xact_lock_shared(hashtextextended(v_job.organization_id::text,864))
      or app_private.project_interrupted(v_job.organization_id) then raise sqlstate 'PT409'; end if;
  end if;
  if p_operation='preparar' then$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em transition_slack_delivery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.retry_slack_delivery(uuid,uuid,uuid,timestamp with time zone)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$retryable=true,attempts=0,available_at=$old$,$new$retryable=true,available_at=$new$),
    ($old$and status='falhou' and updated_at=p_expected_updated_at$old$,$new$and status='falhou' and not retryable and attempts<5
      and not app_private.project_interrupted(p_organization_id) and updated_at=p_expected_updated_at$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em retry_slack_delivery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

notify pgrst,'reload schema';
