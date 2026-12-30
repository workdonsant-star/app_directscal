-- O expediente acumula tempo útil. O silêncio pessoal só adia o disparo.
create function app_private.project_business_time(p_org uuid,p_start timestamptz,p_minutes integer)
returns timestamptz language plpgsql stable security invoker set search_path='' as $$
declare
  policy app_private.routine_contact_policies;
  work jsonb;
  zone_name text;
  days int[];
  opening time;
  closing time;
  moment timestamp;
  day date;
  first_slot timestamp;
  last_slot timestamp;
  remaining interval:=make_interval(mins=>p_minutes);
begin
  if p_minutes not between 0 and 120 or p_start is null then return null; end if;
  select * into policy from app_private.routine_contact_policies where organization_id=p_org order by revision desc limit 1;
  select settings into work from app_private.project_preferences where organization_id=p_org and subject=p_org and kind='workday';
  zone_name:=coalesce(policy.time_zone,'America/Sao_Paulo');
  days:=case when work is not null then array(select jsonb_array_elements_text(work->'days')::int)
    else coalesce(policy.weekdays::int[],array[1,2,3,4,5]) end;
  opening:=coalesce((work->>'start')::time,make_time(coalesce(policy.start_hour,9),0,0));
  closing:=coalesce((work->>'end')::time,make_time(coalesce(policy.end_hour,18),0,0));
  moment:=p_start at time zone zone_name;
  -- Mesmo uma janela semanal de um minuto acumula as duas horas no limite abaixo.
  for i in 0..840 loop
    day:=moment::date+i;
    if extract(isodow from day)::int<>all(days) then continue; end if;
    first_slot:=greatest(day+opening,moment);
    last_slot:=day+closing;
    if first_slot>=last_slot then continue; end if;
    if last_slot-first_slot>=remaining then return (first_slot+remaining) at time zone zone_name; end if;
    remaining:=remaining-(last_slot-first_slot);
  end loop;
  return null;
end $$;

-- A urgência exige uma dependência aberta com entrega antes da próxima abertura,
-- um único titular e nenhuma liderança habilitada. Prioridade sozinha não basta.
create function app_private.project_decision_risk(p_org uuid,p_notice uuid,p_at timestamptz)
returns table(affected uuid,limit_at timestamptz) language sql stable security invoker set search_path='' as $$
  select i.id,limit_at
    from app_private.project_notices n
    join app_private.project_decision_state d on d.organization_id=n.organization_id and d.item_id=n.item_id
      and n.event_key='decisao/'||d.id||'/'||d.revision and d.recipient=n.recipient and d.state='open'
    join app_private.work_items source on source.organization_id=p_org and source.id=d.item_id
    join lateral (select distinct on (l.item_id) l.item_id,l.linked from app_private.work_task_links l
      where l.organization_id=p_org and l.target_id=source.id order by l.item_id,l.version desc) edge on edge.linked
    join app_private.work_items i on i.organization_id=p_org and i.id=edge.item_id and not i.archived
    join app_private.work_events e on e.organization_id=p_org and e.item_id=i.id and e.version=i.version and not e.completed
    join lateral (select time_zone from app_private.routine_contact_policies where organization_id=p_org
      order by revision desc limit 1) policy on true
    cross join lateral (select (i.deadline+coalesce((i.schedule->>'dueTime')::time,time '23:59'))
      at time zone policy.time_zone as limit_at) cutoff
    where n.organization_id=p_org and n.id=p_notice and n.kind='decision' and n.cancelled_at is null
      and d.holder=d.recipient and d.delegation_id is null
      and app_private.work_role(p_org,d.holder,d.pipeline_id)='owner'
      and not exists(select from app_private.project_heads(source) head where head<>d.holder)
      and limit_at>p_at and limit_at<=app_private.project_business_time(p_org,p_at,0)
    order by limit_at,i.id limit 1
$$;

create table app_private.project_decision_alerts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, decision_id uuid not null,
  holder uuid not null, revision integer not null, notice_id uuid not null unique, job_id uuid not null unique,
  received_at timestamptz not null, affected uuid, limit_at timestamptz, due_at timestamptz not null,
  reason text generated always as (case when affected is not null then 'owner_only_dependency_before_opening'
    else 'unanswered_business_hours' end) stored,
  binding_id uuid, attempt_id uuid, attempted_at timestamptz, attempts integer not null default 0 check(attempts between 0 and 3),
  retry_at timestamptz, receipt text, finished_at timestamptz,
  state text not null default 'waiting' check(state in ('waiting','sending','accepted','failed','uncertain','cancelled')),
  unique(organization_id,decision_id,revision),
  check((affected is null)=(limit_at is null)), check(due_at>=received_at+interval '15 minutes'),
  check((state='accepted')=(receipt is not null)),
  foreign key(decision_id) references app_private.project_decisions on delete cascade,
  foreign key(organization_id) references public.organizations on delete cascade
);
create index project_decision_alerts_ready on app_private.project_decision_alerts(organization_id,holder,due_at) where state='waiting';
alter table app_private.project_decision_alerts enable row level security;
revoke all on app_private.project_decision_alerts from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_decision_alerts to service_role;

create function app_private.project_alert_receipt() returns trigger
language plpgsql security invoker set search_path='' as $$
declare tick timestamptz:=clock_timestamp();
begin
  if old.delivered_ts is not null or new.delivered_ts is null or new.status<>'concluido'
    or new.question->>'kind'<>'aviso' then return new; end if;
  insert into app_private.project_decision_alerts(organization_id,decision_id,holder,revision,notice_id,job_id,
    received_at,affected,limit_at,due_at)
    select n.organization_id,d.id,d.holder,d.revision,n.id,new.id,tick,r.affected,r.limit_at,
      case when r.affected is not null then tick+interval '15 minutes'
        else app_private.project_business_time(n.organization_id,tick,120) end
    from app_private.project_notices n
    join app_private.project_decision_state d on d.organization_id=n.organization_id and d.item_id=n.item_id
      and n.event_key='decisao/'||d.id||'/'||d.revision and d.state='open' and d.holder=n.recipient and d.recipient=d.holder
    left join lateral app_private.project_decision_risk(n.organization_id,n.id,tick) r on true
    where n.organization_id=new.organization_id and n.job_id=new.id and n.kind='decision' and n.channel='slack'
      and n.cancelled_at is null and app_private.work_role(d.organization_id,d.holder,d.pipeline_id)='owner'
      and not exists(select from app_private.project_decision_alerts a where a.decision_id=d.id
        and a.state in ('accepted','sending','uncertain'))
    on conflict do nothing;
  return new;
end $$;
create trigger project_alert_receipt after update of delivered_ts on app_private.slack_delivery_jobs
  for each row when (new.delivered_ts is not null and old.delivered_ts is null) execute function app_private.project_alert_receipt();

create function app_private.project_alert_cancel() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update app_private.project_decision_alerts set state='cancelled',finished_at=clock_timestamp()
    where notice_id=new.id and organization_id=new.organization_id and state='waiting';
  return new;
end $$;
create trigger project_alert_cancel after update of cancelled_at on app_private.project_notices
  for each row when (new.kind='decision' and new.cancelled_at is not null and old.cancelled_at is null)
    execute function app_private.project_alert_cancel();

-- O consumidor só conhece uma empresa, um titular e um vínculo verificado por chamada.
-- Nenhum número ou corpo da mensagem passa pelo banco.
create function app_private.project_decision_alert(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  op text:=p_input->>'action';
  tick timestamptz:=clock_timestamp();
  binding uuid:=(p_input->>'binding')::uuid;
  outcome text:=p_input->>'state';
  proof text:=p_input->>'receipt';
  a app_private.project_decision_alerts;
  critical boolean;
begin
  if binding is null or op is null or op not in ('claim','finish') then raise sqlstate 'PT400'; end if;
  if op='finish' then
    if outcome is null or outcome not in ('accepted','failed','uncertain','retry','cancelled')
      or (outcome='accepted' and coalesce(proof,'')!~'^[a-f0-9]{64}$') then raise sqlstate 'PT400'; end if;
    update app_private.project_decision_alerts set
      state=case when outcome='retry' then case when attempts<3 then 'waiting' else 'failed' end else outcome end,
      finished_at=case when outcome<>'retry' or attempts>=3 then tick end,
      retry_at=case when outcome='retry' and attempts<3 then tick+interval '5 minutes' end,
      receipt=case when outcome='accepted' then proof end
    where organization_id=p_org and holder=p_actor and binding_id=binding and state='sending'
      and attempt_id=(p_input->>'attempt')::uuid returning * into a;
    if not found then raise sqlstate 'PT409'; end if;
    return to_jsonb(a.state);
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text,945));
  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||p_org::text,0));
  update app_private.project_decision_alerts set state='uncertain',finished_at=tick
    where organization_id=p_org and holder=p_actor and state='sending' and attempted_at<tick-interval '2 minutes';
  if not app_private.project_allowed(p_org,array['panel','read','write','integration','contact'])
    or not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor
      and role='cliente' and id=(p_input->>'membership')::uuid for share)
    or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or (p_input->>'until')::timestamptz is null or (p_input->>'until')::timestamptz<=tick then return null; end if;
  for a in select * from app_private.project_decision_alerts x where x.organization_id=p_org and x.holder=p_actor
    and x.state='waiting' and x.due_at<=tick and (x.retry_at is null or x.retry_at<=tick)
    and x.received_at>=(p_input->>'authorizedAt')::timestamptz and (binding_id is null or binding_id=binding)
    order by x.due_at,x.id for update skip locked
  loop
    if not exists(select from app_private.project_notice_delivery n
      join app_private.slack_delivery_jobs j on j.organization_id=p_org and j.id=n.job_id
      where n.id=a.notice_id and n.organization_id=p_org and n.recipient=p_actor and n.job_id=a.job_id
        and j.status='concluido' and j.delivered_ts is not null and j.team_id=n.team_id and j.question->>'userId'=n.slack_user_id)
      or exists(select from app_private.project_decision_alerts x where x.organization_id=p_org
        and x.decision_id=a.decision_id and x.id<>a.id and x.state in ('accepted','uncertain','sending')) then
      update app_private.project_decision_alerts set state='cancelled',finished_at=tick where id=a.id;
      continue;
    end if;
    critical:=a.affected is not null and exists(select from app_private.project_decision_risk(p_org,a.notice_id,tick) r
      where r.affected=a.affected and r.limit_at=a.limit_at);
    if not critical and (tick<app_private.project_business_time(p_org,a.received_at,120)
      or app_private.project_next_window(p_org,p_actor,tick) is distinct from tick) then continue; end if;
    update app_private.project_decision_alerts set state='sending',attempted_at=tick,binding_id=binding,
      attempt_id=gen_random_uuid(),attempts=attempts+1 where id=a.id returning * into a;
    return jsonb_build_object('attempt',a.attempt_id,'reference',right(a.decision_id::text,12));
  end loop;
  return null;
end $$;
revoke all on function app_private.project_business_time(uuid,timestamptz,integer),
  app_private.project_decision_risk(uuid,uuid,timestamptz),app_private.project_alert_receipt(),
  app_private.project_alert_cancel(),app_private.project_decision_alert(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_business_time(uuid,timestamptz,integer),
  app_private.project_decision_risk(uuid,uuid,timestamptz),app_private.project_alert_receipt(),
  app_private.project_alert_cancel(),app_private.project_decision_alert(uuid,uuid,jsonb) to service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_notice_dispatch(jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$available:=app_private.project_next_window(j.organization_id,e.recipient,tick);$old$,$new$available:=case when e.kind='decision' and exists(select from app_private.project_decision_risk(j.organization_id,e.id,tick))
    then tick else app_private.project_next_window(j.organization_id,e.recipient,tick) end;$new$),
    ($old$return jsonb_build_object('disposition','enviar','kind',e.kind);$old$,$new$if e.kind='decision' then
    return jsonb_build_object('disposition','enviar','kind',e.kind,'reference',right(split_part(e.group_key,'/',2),12));
  end if;
  return jsonb_build_object('disposition','enviar','kind',e.kind);$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_notice_dispatch'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

create or replace view app_private.project_notice_transport with (security_invoker=true) as
select n.id,n.organization_id,n.recipient,n.job_id,j.delivered_ts,j.attempts,coalesce(j.available_at,n.available_at) as next_at,
  case when j.delivered_ts is not null then 'sent'
       when j.status='incerto' then 'uncertain'
       when n.cancelled_at is not null or j.status='concluido' then 'cancelled'
       when j.status='falhou' then 'failed'
       when n.available_at<=statement_timestamp() and
         (n.kind<>'decision' or not exists(select from app_private.project_decision_risk(n.organization_id,n.id,statement_timestamp()))) and
         app_private.project_next_window(n.organization_id,n.recipient,statement_timestamp()) is distinct from statement_timestamp()
         then 'silenced'
       else 'scheduled' end as state
from app_private.project_notices n left join app_private.slack_delivery_jobs j on j.organization_id=n.organization_id and j.id=n.job_id
where n.channel='slack';

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$clock_timestamp()+interval '24 hours'$old$,$new$case when app_private.work_role(p_org,responsible,board.id)='owner'
          then app_private.project_business_time(p_org,clock_timestamp(),120)+interval '24 hours'
          else clock_timestamp()+interval '24 hours' end$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;
