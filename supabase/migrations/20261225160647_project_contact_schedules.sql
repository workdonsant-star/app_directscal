-- O contato avulso mantém sua chave histórica. Cada série exige opt-in do dono.
create table app_private.project_contact_schedules (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  item_id uuid not null,
  item_version integer not null,
  routine jsonb not null,
  exceptions date[] not null,
  active boolean not null default true,
  primary key(organization_id,id),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade
);
create unique index project_one_active_schedule on app_private.project_contact_schedules
  (organization_id,item_id,item_version) where active;
alter table app_private.project_contact_schedules enable row level security;
revoke all on app_private.project_contact_schedules from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_contact_schedules to service_role;

alter table app_private.project_contacts
  drop constraint project_contacts_organization_id_item_id_item_version_key,
  add column schedule_id uuid,
  add foreign key(organization_id,schedule_id)
    references app_private.project_contact_schedules(organization_id,id) on delete cascade;
create unique index project_single_contact on app_private.project_contacts
  (organization_id,item_id,item_version) where schedule_id is null;
create unique index project_slot on app_private.project_contacts
  (organization_id,schedule_id,scheduled_at) where schedule_id is not null;
create index project_due_contacts on app_private.project_contacts(scheduled_at) where state='agendado';

create function app_private.next_project_slot(p_rule jsonb,p_after timestamptz,p_skip date[])
returns timestamptz language sql stable security invoker set search_path='' as $$
  select min(at_time) from (
    select (day_local + t::time) at time zone 'America/Sao_Paulo' at_time
    from generate_series(0,7*(1+cardinality(p_skip))) n
    cross join lateral (select (p_after at time zone 'America/Sao_Paulo')::date+n day_local) d
    cross join jsonb_array_elements_text(p_rule->'times') t
    where (p_rule->'days') @> to_jsonb(extract(isodow from day_local)::int-1)
      and day_local<>all(p_skip)
  ) slots where at_time>p_after;
$$;

-- Uma edição exige nova autorização. Nunca religar automaticamente ao reativar.
create function app_private.stop_changed_project_routines() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update app_private.project_contact_schedules s set active=false
   where s.organization_id=new.organization_id and s.active
     and new.catalog->'routines' ? 'projetos'
     and not exists (select from jsonb_array_elements(new.catalog->'routines'->'projetos') r where r=s.routine);
  return new;
end $$;
create trigger invalidate_project_schedules after insert or update of catalog on app_private.company_agent_profiles
  for each row execute function app_private.stop_changed_project_routines();

create or replace view app_private.eligible_project_contacts with (security_invoker=true) as
select c.id,c.organization_id,c.item_id,c.question,c.target,i.title,i.assignee_id,i.deadline,
 l.slack_team_id,l.slack_user_id,policy.id as policy_id,policy.time_zone,policy.weekdays,policy.start_hour,
 policy.end_hour,policy.max_person_per_day,policy.max_company_per_day,
 (select s->>'title' from jsonb_array_elements(p.stages) s where s->>'id'=c.target::text) as destination
from app_private.project_contacts c
join app_private.work_items i on i.id=c.item_id and i.organization_id=c.organization_id and i.version=c.item_version
join app_private.work_pipelines p on p.organization_id=i.organization_id and p.id=i.pipeline_id and p.version=c.board_version
join app_private.slack_identity_links l on l.organization_id=c.organization_id and l.user_id=i.assignee_id
join app_private.slack_installations a on a.organization_id=c.organization_id and a.team_id=l.slack_team_id and a.revoked_at is null
join lateral (select * from app_private.routine_contact_policies where organization_id=c.organization_id order by revision desc limit 1) policy on policy.enabled
left join app_private.project_contact_schedules series on series.organization_id=c.organization_id and series.id=c.schedule_id
where (c.schedule_id is null or series.active) and not i.archived and i.kind='task' and app_private.work_role(c.organization_id,c.authorized_by,p.id)='owner'
 and app_private.work_role(c.organization_id,i.assignee_id,p.id) is not null
 and string_to_array(a.scope,',')@>array['users:read','im:write','chat:write','im:history']
 and exists(select from public.organization_sectors s
   where s.organization_id=c.organization_id and s.id=any(policy.sector_ids) and s.active and (
     exists(select from public.organization_people person join public.organization_sector_memberships m
       on m.person_id=person.id and m.organization_id=person.organization_id
       where person.organization_id=c.organization_id and person.auth_user_id=i.assignee_id and person.status='ativo' and m.sector_id=s.id)
     or exists(select from app_private.organization_sector_slack_leaders z where z.organization_id=c.organization_id
       and z.sector_id=s.id and z.slack_team_id=l.slack_team_id and z.slack_user_id=l.slack_user_id)));
revoke all on app_private.eligible_project_contacts from public,anon,authenticated;
grant select on app_private.eligible_project_contacts to service_role;

create or replace function app_private.project_settings(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  task app_private.work_items;
  board app_private.work_pipelines;
  target_id uuid:=(p_input->>'target')::uuid;
  contact uuid;
  series_id uuid;
  rule jsonb;
  catalog app_private.company_agent_profiles;
  skip_days date[];
  send_at timestamptz;
  prompt text;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin') then raise sqlstate 'PT403'; end if;
  if action in ('schedule','repeat') then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,851));
    select * into task from app_private.work_items where organization_id=p_org and id=(p_input->>'itemId')::uuid
      and kind='task' and version=(p_input->>'version')::int and not archived and assignee_id is not null for share;
    if not found then raise sqlstate 'PT409'; end if;
    select * into board from app_private.work_pipelines where organization_id=p_org and id=task.pipeline_id for share;
    if board.version is distinct from (p_input->>'boardVersion')::int or not exists(
       select from jsonb_array_elements(board.stages) with ordinality a(stage,n)
       where a.stage->>'id'=task.stage_id::text and not coalesce((a.stage->>'completed')::boolean,false)
       and (target_id is null or (board.stages->(n::int)->>'id'=target_id::text and
         not coalesce((board.stages->(n::int)->>'completed')::boolean,false)))
    ) then raise sqlstate 'PT409'; end if;
    if exists(select from app_private.project_contacts where organization_id=p_org and item_id=task.id
          and item_version=task.version and schedule_id is null)
       or exists(select from app_private.project_contact_schedules where organization_id=p_org
          and item_id=task.id and item_version=task.version and active) then raise sqlstate 'PT409'; end if;
    if action='repeat' then
      select * into catalog from app_private.company_agent_profiles where organization_id=p_org;
      if coalesce(catalog.revision,0) is distinct from (p_input->>'catalogRevision')::int then raise sqlstate 'PT409'; end if;
      select r into rule from jsonb_array_elements(coalesce(catalog.catalog->'routines'->'projetos',
        jsonb_build_array(p_input->'defaultRoutine'))) r
        where r->>'id'=p_input->>'routineId' and r->>'active'='true';
      if not found then raise sqlstate 'PT409'; end if;
      prompt:=rule->>'question';
      if (rule->>'blockers')::boolean then prompt:=prompt||' '||(p_input->>'blockerQuestion'); end if;
      if prompt is null or length(prompt) not between 1 and 280 then raise sqlstate 'PT400'; end if;
      skip_days:=array(select value::date from jsonb_array_elements_text(p_input->'exceptions'));
      send_at:=app_private.next_project_slot(rule,clock_timestamp(),skip_days);
      if send_at is null then raise sqlstate 'PT400'; end if;
      insert into app_private.project_contact_schedules(organization_id,item_id,item_version,routine,exceptions)
        values(p_org,task.id,task.version,rule,skip_days) returning id into series_id;
    else
      send_at:=(p_input->>'scheduledAt')::timestamptz;
      prompt:=p_input->>'question';
    end if;
    insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,target,escalate,question,scheduled_at,schedule_id)
      values(p_org,task.id,task.version,board.version,p_actor,target_id,(p_input->>'escalate')::boolean,
        prompt,send_at,series_id) returning id into contact;
    if not exists(select from app_private.eligible_project_contacts where id=contact) then raise sqlstate 'PT403'; end if;
  elsif action='stop' then
    update app_private.project_contact_schedules set active=false
      where organization_id=p_org and id=(p_input->>'id')::uuid and active;
    if not found then raise sqlstate 'PT409'; end if;
  elsif action='cancel' then
    update app_private.project_contacts set state='cancelado' where id=(p_input->>'id')::uuid and organization_id=p_org
      and schedule_id is null and state in ('agendado','fila','esclarecer','confirmar');
    if not found then raise sqlstate 'PT409'; end if;
  elsif action is distinct from 'list' then raise sqlstate 'PT400'; end if;
  return jsonb_build_object('tasks',coalesce((select jsonb_agg(jsonb_build_object(
    'id',i.id,'title',i.title,'version',i.version,'boardVersion',p.version,'board',p.title,
    'stage',s->>'title','deadline',i.deadline,'next',case when not coalesce((p.stages->(n::int)->>'completed')::boolean,false)
      then p.stages->(n::int) end) order by i.deadline,i.title)
    from app_private.work_items i join app_private.work_pipelines p on p.organization_id=p_org and p.id=i.pipeline_id
    cross join lateral jsonb_array_elements(p.stages) with ordinality a(s,n)
    where i.organization_id=p_org and i.kind='task' and i.assignee_id is not null and not i.archived and s->>'id'=i.stage_id::text
      and not coalesce((s->>'completed')::boolean,false)
      and not exists(select from app_private.project_contacts c where c.organization_id=p_org and c.item_id=i.id and c.item_version=i.version and c.schedule_id is null)
      and not exists(select from app_private.project_contact_schedules r where r.organization_id=p_org and r.item_id=i.id
        and r.item_version=i.version and r.active)),'[]'),
    'contacts',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',i.title,'scheduledAt',c.scheduled_at,
    'scheduleId',c.schedule_id,'active',coalesce(series.active,false),'routine',series.routine->>'name','state',
    case when not series.active and c.state in ('agendado','fila','confirmar','esclarecer')
      and j.delivered_ts is null and j.status is distinct from 'incerto' then 'suspenso'
    when c.state='fila' and j.delivered_ts is not null then
      case when j.updated_at<now()-interval '24 hours' then case when c.escalate then 'supervisão por silêncio' else 'sem resposta' end
      else 'aguardando resposta' end
    when c.state='fila' and j.status in ('incerto','falhou') then j.status
    when c.state='fila' and j.status='concluido' then 'cancelado'
    else c.state end) order by c.scheduled_at desc)
    from app_private.project_contacts c join app_private.work_items i on i.organization_id=p_org and i.id=c.item_id
    left join app_private.project_contact_schedules series on series.organization_id=p_org and series.id=c.schedule_id
    left join app_private.slack_delivery_jobs j on j.id=c.job_id where c.organization_id=p_org),'[]'));
end $$;

create or replace function app_private.schedule_projects() returns integer language plpgsql security invoker set search_path='' as $$
declare c app_private.project_contacts; eligible app_private.eligible_project_contacts; job uuid; total integer:=0;
  series app_private.project_contact_schedules;
  next_time timestamptz;
  tick timestamptz:=clock_timestamp();
  today date:=(tick at time zone 'America/Sao_Paulo')::date;
  latest timestamptz;
begin
 for c in select * from app_private.project_contacts where state='agendado' and scheduled_at<=tick
    order by scheduled_at limit 25 for update skip locked loop
   if c.schedule_id is not null then
     select * into series from app_private.project_contact_schedules
       where organization_id=c.organization_id and id=c.schedule_id for update;
     if not series.active then
       update app_private.project_contacts set state='suspenso' where id=c.id;
       continue;
     end if;
   end if;
   select * into eligible from app_private.eligible_project_contacts where id=c.id;
   if not found then
     update app_private.project_contact_schedules set active=false where organization_id=c.organization_id and id=c.schedule_id;
     update app_private.project_contacts set state='reavaliar' where id=c.id;
     continue;
   end if;
   if c.schedule_id is not null then
     next_time:=app_private.next_project_slot(series.routine,tick,series.exceptions);
     -- Uma pausa do agendador não deve disparar contatos acumulados.
     select max(slot) into latest from (
       select (today + t::time) at time zone 'America/Sao_Paulo' slot
       from jsonb_array_elements_text(series.routine->'times') t
       where (series.routine->'days') @> to_jsonb(extract(isodow from today)::int-1)
         and today<>all(series.exceptions)
     ) due where slot between c.scheduled_at and tick;
     if latest>c.scheduled_at then
       update app_private.project_contacts set scheduled_at=latest where id=c.id;
     end if;
     insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,target,escalate,question,scheduled_at,schedule_id)
       values(c.organization_id,c.item_id,c.item_version,c.board_version,c.authorized_by,c.target,c.escalate,c.question,next_time,c.schedule_id);
     if latest is null then
       update app_private.project_contacts set state='expirado' where id=c.id;
       continue;
     end if;
   end if;
   insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question)
     values('project:'||c.id,c.organization_id,eligible.slack_team_id,jsonb_build_object('kind','projeto',
     'teamId',eligible.slack_team_id,'userId',eligible.slack_user_id,'channel','pendente','ts','0.0','cycleId',c.id))
     returning id into job;
   update app_private.project_contacts set job_id=job,state='fila' where id=c.id;
   total:=total+1;
 end loop;
 return total;
end $$;

create or replace function app_private.project_contact_context(p_job uuid,p_lease uuid,p_reserve boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  j app_private.slack_delivery_jobs;
  e app_private.eligible_project_contacts;
  local_now timestamp;
  cancelled jsonb:='{"disposition":"cancelar"}';
begin
 select * into j from app_private.slack_delivery_jobs where id=p_job and lease_id=p_lease and status='processando'
   and lease_until>clock_timestamp() and question->>'kind'='projeto' for update;
 if not found then raise sqlstate 'PT409'; end if;
 perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||j.organization_id::text,0));
 select eligible.* into e from app_private.project_contacts c join app_private.eligible_project_contacts eligible on eligible.id=c.id
   where c.job_id=j.id and c.organization_id=j.organization_id and c.state='fila' and eligible.slack_team_id=j.team_id
     and eligible.slack_user_id=j.question->>'userId' and c.id::text=j.question->>'cycleId';
 if not found then return cancelled; end if;
 if exists(select from app_private.project_contacts c
   join app_private.project_contact_schedules r on r.organization_id=c.organization_id and r.id=c.schedule_id
   where c.job_id=j.id and (not r.active
     or (clock_timestamp() at time zone 'America/Sao_Paulo')::date<>(c.scheduled_at at time zone 'America/Sao_Paulo')::date
     or clock_timestamp()>=app_private.next_project_slot(r.routine,c.scheduled_at,r.exceptions)))
 then return cancelled; end if;
 local_now:=clock_timestamp() at time zone e.time_zone;
 if extract(isodow from local_now)::int<>all(e.weekdays) or extract(hour from local_now)<e.start_hour or extract(hour from local_now)>=e.end_hour
   or (not exists(select from app_private.routine_contact_reservations where job_id=j.id and local_date=local_now::date)
       and exists(select from app_private.routine_contact_reservations where organization_id=j.organization_id and local_date=local_now::date
         having count(*)>=e.max_company_per_day or count(*) filter(where team_id=j.team_id and user_id=e.slack_user_id)>=e.max_person_per_day))
 then return jsonb_build_object('disposition','adiar','availableAt',clock_timestamp()+interval '30 minutes'); end if;
 if p_reserve then
   insert into app_private.routine_contact_reservations(job_id,organization_id,local_date,team_id,user_id)
     values(j.id,j.organization_id,local_now::date,j.team_id,e.slack_user_id) on conflict do nothing;
 end if;
 return jsonb_build_object('disposition','enviar','title',e.title,'deadline',e.deadline,'question',e.question,'destination',e.destination);
end $$;

revoke all on function app_private.next_project_slot(jsonb,timestamptz,date[]),app_private.stop_changed_project_routines() from public,anon,authenticated;
grant execute on function app_private.next_project_slot(jsonb,timestamptz,date[]),app_private.stop_changed_project_routines() to service_role;
notify pgrst,'reload schema';
