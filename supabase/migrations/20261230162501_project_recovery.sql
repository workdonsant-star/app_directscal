-- O próximo lote só pode ser gravado se as partes anteriores continuarem válidas.
create function app_private.project_resume_reason(tenant uuid,request uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare saved app_private.project_orders;
begin
  select * into saved from app_private.project_orders where organization_id=tenant and request_id=request;
  if not found then return 'changed'; end if;
  if not exists(select from app_private.project_pilots where organization_id=tenant and revision=saved.policy_version)
    or not app_private.project_allowed(tenant,array['panel','read','integration','write']) then return 'policy'; end if;
  if not exists(select from app_private.work_pipelines p join app_private.work_items o on o.organization_id=tenant
     and o.id=saved.offer_id and not o.archived and o.version=saved.offer_version
     where p.organization_id=tenant and p.id=saved.pipeline_id and p.version=saved.board_version
       and app_private.work_role(tenant,saved.actor_id,p.id) in ('leader','owner')
       and app_private.work_role(tenant,saved.actor_id,o.pipeline_id) in ('leader','owner')) then return 'changed'; end if;
  if exists(select from app_private.project_batch_positions b where b.organization_id=tenant and b.request_id=request
    and (b.draft->>'deadline')::date<(statement_timestamp() at time zone 'America/Sao_Paulo')::date)
    then return 'expired'; end if;
  if exists(select from app_private.project_batch_positions b cross join lateral jsonb_array_elements(b.receipts) r
    left join app_private.work_items i on i.organization_id=tenant and i.id=(r->>'id')::uuid
    where b.organization_id=tenant and b.request_id=request and (i.id is null or i.archived or i.version<>(r->>'version')::int))
    then return 'changed'; end if;
  if exists(select from app_private.project_batch_positions b cross join lateral jsonb_array_elements(b.receipts) r
    join app_private.project_quality_cases c on c.organization_id=tenant and c.item_id=(r->>'id')::uuid
    where b.organization_id=tenant and b.request_id=request and (c.state<>'closed' or exists(
      select from app_private.project_quality_corrections x where x.organization_id=tenant and x.action_id=c.action_id)))
    then return 'reported'; end if;
  return null;
end $$;

create function app_private.project_recovery(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  pilot app_private.project_pilots;
  req uuid:=(p_input->>'requestId')::uuid;
  recent app_private.project_intents;
  ai text:='normal'; slack text:='normal';
  queue jsonb:='[]';
begin
  if not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor and role in ('cliente','admin'))
    or exists(select from public.organization_members where user_id=p_actor and role='superadmin') then raise sqlstate 'PT403'; end if;
  select * into pilot from app_private.project_pilots where organization_id=p_org for share;
  if not found or not pilot.granted @> array['panel','read'] then
    if req is not null then raise sqlstate 'PT403'; end if;
    return '{"ai":"off","slack":"off","requests":[]}';
  end if;
  if req is not null then
    if not app_private.project_allowed(p_org,array['panel','read','write','integration'])
      or not exists(select from app_private.project_orders o where o.organization_id=p_org and o.request_id=req
        and o.actor_id=p_actor and o.channel='panel') then raise sqlstate 'PT403'; end if;
    if exists(select from app_private.project_batch_positions b where b.organization_id=p_org and b.request_id=req and b.receipts is null)
      and app_private.project_resume_reason(p_org,req) is not null then raise sqlstate 'PT409'; end if;
    return '{"allowed":true}';
  end if;
  if pilot.blocked && array['panel','read'] then return '{"ai":"paused","slack":"paused","requests":[]}'; end if;
  select * into recent from app_private.project_intents where organization_id=p_org and outcome is not null
    order by finished_at desc,request_id limit 1;
  if pilot.blocked && array['integration'] then ai:='paused';
  elsif not 'integration'=any(pilot.granted) then ai:='off';
  elsif recent.outcome->>'reason' in ('provider_unavailable','invalid_output') then ai:='unavailable'; end if;
  if pilot.blocked && array['integration','contact'] then slack:='paused';
  elsif not pilot.granted @> array['integration','contact'] then slack:='off';
  elsif not exists(select from app_private.slack_installations where organization_id=p_org and revoked_at is null)
    then slack:='disconnected';
  elsif exists(select from app_private.slack_delivery_jobs j join app_private.slack_installations s
    using(organization_id,team_id) where j.organization_id=p_org and s.revoked_at is null
    and j.status='falhou' and j.retryable and j.error_code in ('rate_limited','instalacao_indisponivel','envio_recusado'))
    then slack:='unavailable'; end if;

  with requests as (
    select o.request_id,o.channel,o.recorded_at,i.title as offer,
      case when j.status='incerto' then 'uncertain'
        when missing and o.channel='panel' then coalesce(app_private.project_resume_reason(p_org,o.request_id),'ready')
        when j.status='falhou' and not j.retryable then 'failed'
        else 'waiting' end as reason
    from app_private.project_orders o join app_private.work_items i on i.organization_id=p_org and i.id=o.offer_id
    cross join lateral (select exists(select from app_private.project_batch_positions b
      where b.organization_id=p_org and b.request_id=o.request_id and b.receipts is null) as missing) q
    left join app_private.slack_delivery_jobs j on j.organization_id=p_org and j.id=o.request_id and o.channel='slack'
    where o.organization_id=p_org and o.actor_id=p_actor and not i.archived
      and (missing or j.status in ('incerto','falhou','recebido','processando'))
      and app_private.work_role(p_org,p_actor,o.pipeline_id) in ('leader','owner')
      and app_private.work_role(p_org,p_actor,i.pipeline_id) in ('leader','owner')
  ), all_requests as (
    select * from requests
    union all
    select t.request_id,case when j.id is null then 'panel' else 'slack' end,t.started_at,null,
      case when t.outcome is null then 'waiting' else 'uninterpreted' end
      from app_private.project_intents t left join app_private.slack_delivery_jobs j on j.organization_id=p_org and j.id=t.request_id
      where t.organization_id=p_org and t.actor_id=p_actor and t.started_at>clock_timestamp()-interval '24 hours'
        and ((t.outcome is null and t.started_at>clock_timestamp()-interval '3 minutes') or
          (t.outcome->>'status'='failed' and ai='unavailable' and not exists(
            select from app_private.project_intents ok where ok.organization_id=p_org
              and ok.finished_at>t.finished_at and ok.outcome->>'status'<>'failed')))
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',request_id,'channel',channel,'at',recorded_at,'offer',offer,
    'reason',reason) order by recorded_at desc,request_id),'[]') into queue
    from (select * from all_requests order by recorded_at desc,request_id limit 50) recent_requests;
  return jsonb_build_object('ai',ai,'slack',slack,'requests',queue);
end $$;
revoke all on function app_private.project_recovery(uuid,uuid,jsonb),app_private.project_resume_reason(uuid,uuid)
  from public,anon,authenticated;
grant execute on function app_private.project_recovery(uuid,uuid,jsonb),app_private.project_resume_reason(uuid,uuid)
  to service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.check_order_version()'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if not found or saved.actor_id<>new.actor_id$old$,$new$if not found or app_private.project_resume_reason(new.organization_id,new.request_id) is not null
    or saved.actor_id<>new.actor_id$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em check_order_version'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_order(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if saved.channel<>origin or saved.actor_id<>p_actor then$old$,$new$if exists(select from app_private.project_batch_positions b where b.organization_id=p_org
      and b.request_id=request and b.receipts is null) and app_private.project_resume_reason(p_org,request) is not null
      then raise sqlstate 'PT409'; end if;
    if saved.channel<>origin or saved.actor_id<>p_actor then$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_order'; end if;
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
    ($old$and attempts<5 and$old$,$new$and attempts<5
    and exists(select from app_private.slack_installations s where s.team_id=j.team_id
      and s.organization_id=j.organization_id and s.revoked_at is null) and$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em claim_slack_delivery'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;
-- Um erro da sessão anterior não pode revogar uma reinstalação mais recente.
create function app_private.suspend_slack_installation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update app_private.slack_installations set revoked_at=clock_timestamp()
    where organization_id=old.organization_id and team_id=old.team_id and revoked_at is null
      and installed_at<=old.lease_until-interval '3 minutes';
  return new;
end $$;
create trigger suspend_slack_installation after update of status on app_private.slack_delivery_jobs
  for each row when(old.status='processando' and new.status='falhou' and new.error_code='invalid_auth')
  execute function app_private.suspend_slack_installation();
revoke all on function app_private.suspend_slack_installation() from public,anon,authenticated;
grant execute on function app_private.suspend_slack_installation() to service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.check_project_slack()'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$or exists(select from app_private.project_intents intent$old$,$new$or exists(select from app_private.project_orders o where o.organization_id=old.organization_id and o.request_id=old.id
        and app_private.project_resume_reason(old.organization_id,old.id) is not null)
      or exists(select from app_private.project_intents intent$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em check_project_slack'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;
notify pgrst,'reload schema';
