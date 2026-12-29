-- Apenas o sinal global dos dois processos internos. Nenhum conteúdo da fila.
create table app_private.project_worker_runs (
  worker text primary key check(worker in ('schedule','delivery')),
  seen_at timestamptz not null
);
alter table app_private.project_worker_runs enable row level security;
revoke all on app_private.project_worker_runs from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_worker_runs to service_role;

create function app_private.project_worker_seen(p_worker text)
returns void language sql security invoker set search_path='' as $$
  insert into app_private.project_worker_runs values(p_worker,clock_timestamp())
  on conflict(worker) do update set seen_at=greatest(project_worker_runs.seen_at,excluded.seen_at)
$$;

create function app_private.project_readiness(p_org uuid,p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy app_private.routine_contact_policies;
  installation record;
  moment timestamptz:=clock_timestamp();
  local_now timestamp;
  company_used integer;
  result jsonb;
begin
  if not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente')
    or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  select team_id,scope into installation from app_private.slack_installations
    where organization_id=p_org and revoked_at is null order by installed_at desc limit 1;
  select * into policy from app_private.routine_contact_policies
    where organization_id=p_org order by revision desc limit 1;
  local_now:=moment at time zone policy.time_zone;
  select count(*) into company_used from app_private.routine_contact_reservations
    where organization_id=p_org and local_date=local_now::date;

  select jsonb_build_object(
    'teamId',installation.team_id,
    'scopes',coalesce(string_to_array(installation.scope,',')@>array['users:read','im:write','chat:write','im:history'],false),
    'integration',app_private.project_allowed(p_org,array['integration']),
    'contact',app_private.project_allowed(p_org,array['write','contact']),
    'policy',coalesce(policy.enabled,false),
    'window',coalesce(extract(isodow from local_now)::int=any(policy.weekdays)
      and extract(hour from local_now)>=policy.start_hour and extract(hour from local_now)<policy.end_hour,false),
    'companyQuota',coalesce(company_used>=policy.max_company_per_day,false),
    'scheduler',exists(select from app_private.project_worker_runs where worker='schedule' and seen_at>=moment-interval '15 minutes'),
    'consumer',exists(select from app_private.project_worker_runs where worker='delivery' and seen_at>=moment-interval '15 minutes'),
    'people',coalesce(jsonb_agg(jsonb_build_object(
      'id',m.user_id,'name',coalesce(u.name,'Participante'),
      'teamId',l.slack_team_id,'slackUser',l.slack_user_id,
      'board',exists(select from app_private.work_pipelines p where p.organization_id=p_org
        and app_private.work_role(p_org,m.user_id,p.id) is not null),
      'sector',exists(select from public.organization_sectors s where s.organization_id=p_org
        and s.active and s.id=any(policy.sector_ids) and (
          exists(select from public.organization_people person join public.organization_sector_memberships sm
            on sm.person_id=person.id and sm.organization_id=person.organization_id
            where person.organization_id=p_org and person.auth_user_id=m.user_id and person.status='ativo' and sm.sector_id=s.id)
          or exists(select from app_private.organization_sector_slack_leaders z where z.organization_id=p_org
            and z.sector_id=s.id and z.slack_team_id=l.slack_team_id and z.slack_user_id=l.slack_user_id))),
      'quota',coalesce((select count(*) from app_private.routine_contact_reservations r
        where r.organization_id=p_org and r.team_id=l.slack_team_id and r.user_id=l.slack_user_id
          and r.local_date=local_now::date)>=policy.max_person_per_day,false),
      'lastContact',history.last_contact,'delivery',history.latest
    ) order by u.name,m.user_id),'[]'::jsonb)
  ) into result
  from public.organization_members m join next_auth.users u on u.id=m.user_id
  left join app_private.slack_identity_links l on l.organization_id=p_org and l.user_id=m.user_id
  left join lateral (
    select max(j.updated_at) filter(where j.delivered_ts is not null) last_contact,
      (array_agg(case when j.delivered_ts is not null then 'sent'
        when j.status='incerto' then 'uncertain' when j.status='falhou' then 'failed'
        when j.status='concluido' then 'skipped' else 'queued' end order by j.received_at desc,j.id desc))[1] latest
    from app_private.slack_delivery_jobs j where j.organization_id=p_org and j.team_id=installation.team_id
      and j.team_id=l.slack_team_id and j.question->>'kind'='projeto' and j.question->>'userId'=l.slack_user_id
  ) history on true
  where m.organization_id=p_org and m.role in ('cliente','admin')
    and not exists(select from public.organization_members global_admin where global_admin.user_id=m.user_id and global_admin.role='superadmin');
  return result;
end $$;

revoke all on function app_private.project_readiness(uuid,uuid),app_private.project_worker_seen(text) from public,anon,authenticated;
grant execute on function app_private.project_readiness(uuid,uuid),app_private.project_worker_seen(text) to service_role;
