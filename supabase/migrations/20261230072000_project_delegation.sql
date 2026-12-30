-- A escolha é do titular. Nenhum papel de empresa ou de esteira muda.
create table app_private.project_delegations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  holder uuid not null, director uuid not null, holder_membership uuid not null, director_membership uuid not null,
  seq integer not null check(seq between 1 and 1073741823),
  created_at timestamptz not null default clock_timestamp(), starts_at timestamptz not null, ends_at timestamptz not null,
  revoked_at timestamptz, unique(organization_id,holder,seq), unique(organization_id,holder,id),
  check(holder<>director and starts_at<ends_at and (revoked_at is null or revoked_at<ends_at))
);
alter table app_private.project_delegations enable row level security;
revoke all on app_private.project_delegations from public,anon,authenticated,service_role;
grant select,insert,update(revoked_at) on app_private.project_delegations to service_role;
alter table app_private.project_decisions add column delegation_id uuid,
  add foreign key(organization_id,holder,delegation_id)
    references app_private.project_delegations(organization_id,holder,id),
  add check(delegation_id is null or answer is not null);
grant update(delegation_id,revision) on app_private.project_decisions to service_role;

-- Uma conta removida e reconvidada tem outro vínculo. A autorização anterior não volta com ela.
create view app_private.project_delegation_state with (security_invoker=true) as
  select g.*,case when revoked_at is not null then 'revoked' when ends_at<=clock_timestamp() then 'ended'
    when not exists(select from public.organization_members where organization_id=g.organization_id
        and user_id=g.holder and role='cliente' and id=g.holder_membership)
      or not exists(select from public.organization_members where organization_id=g.organization_id
        and user_id=g.director and role='admin' and id=g.director_membership)
      or exists(select from public.organization_members where user_id in (g.holder,g.director) and role='superadmin') then 'invalid'
    when starts_at>clock_timestamp() then 'scheduled' else 'active' end as state
  from app_private.project_delegations g;
revoke all on app_private.project_delegation_state from public,anon,authenticated;
grant select on app_private.project_delegation_state to service_role;

-- A revisão muda na entrada e na saída. Uma resposta examinada antes da viagem não vale no retorno.
create or replace view app_private.project_decision_state with (security_invoker=true) as
  select d.id,d.organization_id,d.request_id,d.requester,d.holder,d.item_id,d.item_version,d.board_version,
    case when d.answer is not null or g.id is null then d.revision
      when g.state='active' then g.seq*2 else g.seq*2+1 end as revision,
    d.action,d.original,d.proposed,d.reason,d.evidence,d.impact,d.created_at,d.expires_at,d.answer,d.justification,
    d.decided_at,d.decided_by,d.channel,d.answer_id,d.comment_id,i.pipeline_id,i.title,
    coalesce(d.decided_by,case when g.state='active' then g.director end,d.holder) as recipient,
    case when d.answer is not null then 'answered'
      when d.expires_at<=clock_timestamp() then 'expired'
      when d.item_version<>i.version or d.board_version<>p.version or i.archived or i.assignee_id is distinct from d.requester
        or app_private.work_role(d.organization_id,d.requester,p.id) is null
        or coalesce(app_private.work_role(d.organization_id,d.holder,p.id),'') not in ('owner','leader') then 'changed'
      else 'open' end as state,
    case when d.answer is not null or g.state='active' then g.id end as delegation_id
  from app_private.project_decisions d
    join app_private.work_items i on i.organization_id=d.organization_id and i.id=d.item_id
    join app_private.work_pipelines p on p.organization_id=d.organization_id and p.id=i.pipeline_id
    left join lateral (
      select z.* from app_private.project_delegation_state z where z.organization_id=d.organization_id and z.holder=d.holder
        and (z.id=d.delegation_id or (d.answer is null and z.starts_at<=clock_timestamp()
          and (z.revoked_at is null or z.revoked_at>=z.starts_at)))
      order by z.seq desc limit 1
    ) g on g.director<>d.requester;
drop function app_private.project_decision_actor(app_private.project_decisions);

create view app_private.project_decision_destinations with (security_invoker=true) as
  select organization_id,id,recipient,requester,item_id,item_version,'decisao/'||id||'/'||revision as event_key
  from app_private.project_decision_state where state='open';
revoke all on app_private.project_decision_destinations from public,anon,authenticated;
grant select on app_private.project_decision_destinations to service_role;

create function app_private.route_project_decisions(p_org uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
  with current_destinations as materialized (
    select * from app_private.project_decision_destinations where organization_id=p_org
  ), retired as (
    update app_private.project_notices n set cancelled_at=clock_timestamp()
      where n.organization_id=p_org and n.kind='decision' and n.cancelled_at is null
        and not exists(select from current_destinations d where d.event_key=n.event_key and d.recipient=n.recipient)
  )
  insert into app_private.project_notices(organization_id,event_key,recipient,actor_id,item_id,item_version,channel,kind,group_key)
    select p_org,d.event_key,d.recipient,d.requester,d.item_id,d.item_version,c,'decision',d.event_key
    from current_destinations d cross join unnest(array['bell','slack']) c
    where c='bell' or app_private.project_allowed(p_org,array['panel','read','write','contact','integration'])
    on conflict(organization_id,event_key,recipient,channel) do nothing;
end $$;

create function app_private.project_delegation(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_input->>'action';
  current_grant app_private.project_delegation_state;
  owner_link uuid;
  director_link uuid;
  director_id uuid:=(p_input->>'director')::uuid;
  tz text;
  start_at timestamptz;
  end_at timestamptz;
  tick timestamptz;
  v integer;
begin
  if op is null or op not in ('read','grant','revoke') then raise sqlstate 'PT400'; end if;
  if op<>'read' then perform pg_advisory_xact_lock(hashtextextended(p_org::text,945)); end if;
  select id into owner_link from public.organization_members where organization_id=p_org
    and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or (op<>'revoke' and not app_private.project_allowed(p_org,array['panel','read'])) then raise sqlstate 'PT403'; end if;
  tz:=coalesce((select time_zone from app_private.routine_contact_policies where organization_id=p_org
    order by revision desc limit 1),'America/Sao_Paulo');
  select * into current_grant from app_private.project_delegation_state
    where organization_id=p_org and holder=p_actor order by seq desc limit 1;
  v:=coalesce(current_grant.seq,0);
  if op<>'read' then
    if v is distinct from (p_input->>'version')::int then raise sqlstate 'PT409'; end if;
    if op='grant' then
      if not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
      if current_grant.revoked_at is null and current_grant.ends_at>clock_timestamp() then raise sqlstate 'PT409'; end if;
      select id into director_link from public.organization_members where organization_id=p_org
        and user_id=director_id and role='admin' for share;
      if not found or director_id=p_actor or exists(select from public.organization_members
        where user_id=director_id and role='superadmin') then raise sqlstate 'PT403'; end if;
      tick:=clock_timestamp();
      start_at:=coalesce((p_input->>'startsAt')::timestamp at time zone tz,tick);
      end_at:=(p_input->>'endsAt')::timestamp at time zone tz;
      if start_at<tick or end_at is null or end_at<=start_at or not isfinite(end_at) then raise sqlstate 'PT400'; end if;
      insert into app_private.project_delegations(organization_id,holder,director,holder_membership,director_membership,
        seq,starts_at,ends_at) values(p_org,p_actor,director_id,owner_link,director_link,v+1,start_at,end_at);
    else
      update app_private.project_delegations set revoked_at=clock_timestamp() where organization_id=p_org and holder=p_actor
        and id=(p_input->>'id')::uuid and seq=v and revoked_at is null and ends_at>clock_timestamp();
      if not found then raise sqlstate 'PT409'; end if;
    end if;
    perform app_private.route_project_decisions(p_org);
    select * into current_grant from app_private.project_delegation_state
      where organization_id=p_org and holder=p_actor order by seq desc limit 1;
  end if;
  return jsonb_build_object('version',coalesce(current_grant.seq,0),'timeZone',tz,
    'canGrant',app_private.project_allowed(p_org,array['panel','read','write']),
    'candidates',(select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(u.name,''),'Participante'))
      order by u.name,m.user_id),'[]') from public.organization_members m join next_auth.users u on u.id=m.user_id
      where m.organization_id=p_org and m.role='admin' and not exists(select from public.organization_members x
        where x.user_id=m.user_id and x.role='superadmin')),
    'latest',case when current_grant.id is not null then jsonb_build_object('id',current_grant.id,
      'director',coalesce((select nullif(name,'') from next_auth.users where id=current_grant.director),'Participante'),
      'startsAt',current_grant.starts_at,'endsAt',current_grant.ends_at,'state',current_grant.state,
      'revokedAt',current_grant.revoked_at) end);
end $$;
revoke all on function app_private.project_delegation(uuid,uuid,jsonb),app_private.route_project_decisions(uuid) from public,anon,authenticated;
grant execute on function app_private.project_delegation(uuid,uuid,jsonb),app_private.route_project_decisions(uuid) to service_role;

create or replace view app_private.project_notice_delivery with (security_invoker=true) as
select n.id,n.organization_id,n.recipient,n.item_id,n.kind,n.group_key,n.job_id,n.available_at,
  a.team_id,l.slack_user_id,policy.time_zone,policy.max_company_per_day,policy.max_person_per_day
from app_private.project_notices n
join app_private.work_items i on i.organization_id=n.organization_id and i.id=n.item_id
join app_private.work_pipelines p on p.organization_id=n.organization_id and p.id=i.pipeline_id
join app_private.slack_identity_links l on l.organization_id=n.organization_id and l.user_id=n.recipient
join app_private.slack_installations a on a.organization_id=n.organization_id and a.team_id=l.slack_team_id and a.revoked_at is null
join lateral (select * from app_private.routine_contact_policies where organization_id=n.organization_id order by revision desc limit 1) policy on policy.enabled
where n.channel='slack' and n.cancelled_at is null and not i.archived and (
    (n.kind='decision' and exists(select from app_private.project_decision_destinations d
      where d.organization_id=n.organization_id and d.recipient=n.recipient and d.event_key=n.event_key))
    or (n.kind<>'decision' and i.assignee_id=n.recipient
  and app_private.work_role(n.organization_id,n.recipient,p.id) is not null
  and exists(select from jsonb_array_elements(p.stages) s where s->>'id'=i.stage_id::text
    and not coalesce((s->>'completed')::boolean,false)
    and lower(btrim(s->>'title')) not in ('revisão','em revisão','pausada','pausado','em pausa'))
    ))
  and string_to_array(a.scope,',')@>array['users:read','im:write','chat:write','im:history']
  and exists(select from public.organization_sectors s
    where s.organization_id=n.organization_id and s.id=any(policy.sector_ids) and s.active and (
      exists(select from public.organization_people person join public.organization_sector_memberships m
        on m.person_id=person.id and m.organization_id=person.organization_id
        where person.organization_id=n.organization_id and person.auth_user_id=n.recipient and person.status='ativo' and m.sector_id=s.id)
      or exists(select from app_private.organization_sector_slack_leaders z where z.organization_id=n.organization_id
        and z.sector_id=s.id and z.slack_team_id=l.slack_team_id and z.slack_user_id=l.slack_user_id)));

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$  perform from public.organization_members where organization_id=p_org$old$,$new$  if op<>'list' then perform pg_advisory_xact_lock(hashtextextended(p_org::text,945)); end if;
  perform from public.organization_members where organization_id=p_org$new$),
    ($old$and p_actor in (v.recipient,v.requester,v.decided_by)
        and app_private.work_role(p_org,p_actor,v.pipeline_id) is not null$old$,$new$and (
        (p_actor in (v.recipient,v.requester,v.holder) and app_private.work_role(p_org,p_actor,v.pipeline_id) is not null)
        or (v.state='open' and v.recipient=p_actor and v.delegation_id is not null))$new$),
    ($old$where state<>'open' or requester=p_actor$old$,$new$where state<>'open' or recipient<>p_actor$new$),
    ($old$'requester',coalesce(nullif(r.name$old$,$new$'canOpen',app_private.work_role(p_org,p_actor,v.pipeline_id) is not null,
      'delegation',case when g.id is not null then jsonb_build_object('id',g.id,
        'holder',coalesce(nullif(o.name,''),'Titular'),'startsAt',g.starts_at,'endsAt',least(g.ends_at,g.revoked_at)) end,
      'requester',coalesce(nullif(r.name$new$),
    ($old$left join next_auth.users a on a.id=v.decided_by);$old$,$new$left join next_auth.users a on a.id=v.decided_by left join next_auth.users o on o.id=v.holder
      left join app_private.project_delegations g on g.organization_id=p_org and g.holder=v.holder and g.id=v.delegation_id);$new$),
    ($old$if not found or app_private.work_role(p_org,p_actor,board.id) is null then raise sqlstate 'PT403'; end if;$old$,$new$if not found or (app_private.work_role(p_org,p_actor,board.id) is null and
    (op<>'respond' or not exists(select from app_private.project_decision_state v where v.organization_id=p_org
      and v.id=ref and v.recipient=p_actor and v.delegation_id is not null and v.state='open')))
    then raise sqlstate 'PT403'; end if;$new$),
    ($old$perform app_private.project_emit(task,p_actor,d.recipient,'decision','decisao/'||ref);$old$,$new$perform app_private.route_project_decisions(p_org);$new$),
    ($old$update app_private.project_decisions set answer=decision,justification=explanation,decided_at=clock_timestamp(),$old$,$new$if not exists(select from app_private.project_decision_state v
    where v.organization_id=p_org and v.id=d.id and v.recipient=p_actor and v.revision=d.revision
      and v.expires_at>clock_timestamp() and v.delegation_id is not distinct from d.delegation_id)
    then raise sqlstate 'PT409'; end if;
  update app_private.project_decisions set revision=d.revision,delegation_id=d.delegation_id,
    answer=decision,justification=explanation,decided_at=clock_timestamp(),$new$),
    ($old$  update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=p_org
    and event_key='decisao/'||ref and cancelled_at is null;$old$,$new$  perform app_private.route_project_decisions(p_org);$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.schedule_project_notices()'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$  for n in select * from app_private.project_notices where channel='slack'$old$,$new$  declare tenant uuid;
  begin
    for tenant in select organization_id from app_private.project_decisions where answer is null and expires_at>clock_timestamp()
      union select organization_id from app_private.project_notices where kind='decision' and cancelled_at is null
    loop
      if pg_try_advisory_xact_lock(hashtextextended(tenant::text,945)) then
        perform app_private.route_project_decisions(tenant);
      end if;
    end loop;
  end;
  for n in select * from app_private.project_notices where channel='slack'$new$),
    ($old$and job_id is null and available_at<=statement_timestamp()$old$,$new$and job_id is null and available_at<=clock_timestamp()$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em schedule_project_notices'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_bell(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$          and not i.archived and i.pipeline_id=any(boards)$old$,$new$          and not i.archived and i.pipeline_id=any(boards)
          and (n.kind<>'decision' or exists(select from app_private.project_decision_destinations d
            where d.organization_id=p_org and d.recipient=p_actor and d.event_key=n.event_key))$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_bell'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;
