create function app_private.project_day_comparison(plan jsonb,actual jsonb)
returns jsonb language sql immutable strict security invoker set search_path='' as $$
  with expected as (select r->>'id' id from jsonb_array_elements(plan) r),
    observed as (select r->>'id' id,(r->>'delivered')::boolean done from jsonb_array_elements(actual) r)
  select jsonb_build_object('planned',count(e.id),
    'completed',count(*) filter(where e.id is not null and o.done),
    'pending',count(*) filter(where e.id is not null and not o.done),
    'unavailable',count(*) filter(where o.id is null),
    'added',count(*) filter(where e.id is null))
  from expected e full join observed o using(id)
$$;
revoke all on function app_private.project_day_comparison(jsonb,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_day_comparison(jsonb,jsonb) to service_role;

-- O plano aberto é histórico. A prévia é recalculada a cada conciliação.
create table app_private.project_workdays (
  organization_id uuid not null, person uuid not null, work_date date not null, opened_at timestamptz not null,
  planned jsonb not null, closed_at timestamptz, actual jsonb, next_date date, upcoming jsonb,
  comparison jsonb generated always as (app_private.project_day_comparison(planned,actual)) stored,
  primary key(organization_id,person,work_date),
  foreign key(organization_id,person) references public.organization_members(organization_id,user_id) on delete cascade,
  check(num_nonnulls(closed_at,actual,next_date,upcoming) in (0,4))
);
create table app_private.project_day_messages (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, person uuid not null, work_date date not null,
  slot text not null check(slot in ('open','close','daily','middle','last')),
  due timestamptz not null, expires_at timestamptz not null, access_stamp jsonb not null,
  job_id uuid unique references app_private.slack_delivery_jobs on delete set null,
  reserved jsonb, unique(organization_id,person,work_date,slot),
  foreign key(organization_id,person,work_date) references app_private.project_workdays on delete cascade
);
create index project_day_pending on app_private.project_day_messages(due) where job_id is null;
create table app_private.project_silences (
  contact_id uuid primary key references app_private.project_contacts on delete cascade,
  organization_id uuid not null, item_id uuid not null, comment_id uuid not null, delivered_at timestamptz not null,
  recorded_at timestamptz not null, replied_at timestamptz,
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade,
  check(recorded_at>=delivered_at+interval '24 hours')
);
alter table app_private.project_workdays enable row level security;
alter table app_private.project_day_messages enable row level security;
alter table app_private.project_silences enable row level security;
revoke all on app_private.project_workdays,app_private.project_day_messages,app_private.project_silences
  from public,anon,authenticated,service_role;
grant select,insert on app_private.project_workdays,app_private.project_day_messages,app_private.project_silences to service_role;
grant update(closed_at,actual,next_date,upcoming) on app_private.project_workdays to service_role;
grant update(job_id,reserved) on app_private.project_day_messages to service_role;
grant update(replied_at) on app_private.project_silences to service_role;

-- O relato do painel obedece à mesma delimitação por pessoa, tarefa, versão e pergunta.
alter table app_private.project_contacts add column progress_comment uuid unique;
create function app_private.skip_team_progress() returns trigger
language plpgsql security invoker set search_path='' as $$
declare report app_private.work_comments; selected uuid;
begin
  if new.action not in ('progress','deliver') or exists(select from app_private.project_slack_progress_events e
    where e.organization_id=new.organization_id and e.job_id=new.request_id) then return new; end if;
  select * into strict report from app_private.work_comments where organization_id=new.organization_id
    and item_id=new.item_id and id=new.comment_id;
  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||new.organization_id::text,0));
  select c.id into selected from app_private.project_contacts c
    join app_private.eligible_project_contacts e on e.id=c.id
    left join app_private.slack_delivery_jobs j on j.id=c.job_id
    where c.organization_id=new.organization_id and c.item_id=new.item_id and e.assignee_id=new.actor_id
      and c.item_version=new.item_version and c.board_version=new.board_version and c.state in ('agendado','fila')
      and j.send_started_at is null and j.delivered_ts is null and c.progress_comment is null
      and (c.scheduled_at at time zone e.time_zone)::date=(report.created_at at time zone e.time_zone)::date
      and (c.scheduled_at>=report.created_at or c.state='fila')
      and lower(c.question)~'(andamento|progresso|como (está|esta|vai|anda)|avanço|status)'
      and lower(c.question)!~'(link|evidência|arquivo|aprova|revisão)'
      and (lower(c.question)!~'(bloqueio|impedimento|obstáculo)' or lower(report.body)~'(sem (bloqueio|impedimento|obstáculo)|bloquead|impedimento)')
      and (lower(c.question)!~'(próximo|proximo) passo' or lower(report.body)~'(agora|vou |próximo passo)')
      and not exists(select from app_private.project_slack_progress_events s where s.skipped_contact=c.id)
    order by c.scheduled_at,c.id limit 1 for update of c;
  update app_private.project_contacts set progress_comment=report.id,state=case when state='fila' then 'dispensado' else state end
    where id=selected;
  return new;
end $$;
create trigger skip_team_progress after insert on app_private.project_team_events
  for each row execute function app_private.skip_team_progress();

-- A série conserva o horário seguinte. A ocorrência já respondida não cria trabalho de entrega.
do $migration$
declare
  definition text:=pg_get_functiondef('app_private.schedule_projects()'::regprocedure);
  anchor constant text:=$before$if exists(select from app_private.project_slack_progress_events e
       where e.organization_id=c.organization_id and e.skipped_contact=c.id)$before$;
begin
  if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em schedule_projects'; end if;
  execute replace(definition,anchor,$after$if (c.progress_comment is not null or exists(select from app_private.project_slack_progress_events e
       where e.organization_id=c.organization_id and e.skipped_contact=c.id))$after$);
end $migration$;
create function app_private.check_team_progress() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.scheduled_at<>old.scheduled_at then new.progress_comment:=null; end if;
  if new.state='fila' and new.progress_comment is not null then new.state:='dispensado'; end if;
  return new;
end $$;
create trigger check_team_progress before update of state,scheduled_at on app_private.project_contacts
  for each row execute function app_private.check_team_progress();

-- O silêncio é uma ocorrência operacional. Não altera a fase, o prazo ou o resultado de um acordo.
create function app_private.record_project_silences(tick timestamptz) returns integer
language plpgsql security invoker set search_path='' as $$
declare
  event record; note uuid; total integer:=0;
  agent constant uuid:='00000000-0000-4000-8000-000000000008';
begin
  for event in select c.id,c.organization_id,c.item_id,j.updated_at as sent from app_private.project_contacts c
    join app_private.eligible_project_contacts e on e.id=c.id
    join app_private.slack_delivery_jobs j on j.organization_id=c.organization_id and j.id=c.job_id
      and j.team_id=e.slack_team_id and j.question->>'userId'=e.slack_user_id
    where c.escalate and c.state='fila' and c.last_ts is null and j.status='concluido' and j.delivered_ts is not null
      and j.updated_at<=tick-interval '24 hours' and j.question->>'kind'='projeto' and j.reply->>'channel' like 'D%'
      and not exists(select from app_private.project_silences l where l.contact_id=c.id)
      and app_private.project_allowed(c.organization_id,array['panel','read','write','contact','integration'])
      and not exists(select from app_private.project_team_events x join app_private.work_comments m on m.id=x.comment_id
        and m.organization_id=x.organization_id and m.item_id=x.item_id where x.organization_id=c.organization_id
        and x.item_id=c.item_id and x.actor_id=e.assignee_id and m.created_at>=j.updated_at and m.deleted_at is null)
    order by j.updated_at,c.id limit 50 for update of c skip locked
  loop
    insert into app_private.work_comments(organization_id,item_id,author_id,body) values(event.organization_id,event.item_id,agent,
      'Contato entregue há 24 horas sem resposta registrada. Isso não indica atraso. Referência '||event.id) returning id into note;
    insert into app_private.project_silences(contact_id,organization_id,item_id,comment_id,delivered_at,recorded_at)
      values(event.id,event.organization_id,event.item_id,note,event.sent,tick);
    insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
      values(event.organization_id,event.item_id,note,1,agent,'create');
    total:=total+1;
  end loop;
  return total;
end $$;

create function app_private.complete_project_silence() returns trigger
language plpgsql security invoker set search_path='' as $$
declare event app_private.project_silences; revision int;
begin
  update app_private.project_silences set replied_at=clock_timestamp()
    where contact_id=new.id and replied_at is null returning * into event;
  if not found then return new; end if;
  update app_private.work_comments set body=body||' Resposta recebida depois do registro.',version=version+1,edited_at=event.replied_at
    where organization_id=event.organization_id and item_id=event.item_id and id=event.comment_id and deleted_at is null
    returning version into revision;
  if found then
    insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
      values(event.organization_id,event.item_id,event.comment_id,revision,'00000000-0000-4000-8000-000000000008','edit');
  end if;
  return new;
end $$;
create trigger complete_project_silence after update of last_ts on app_private.project_contacts
  for each row when (old.last_ts is null and new.last_ts is not null) execute function app_private.complete_project_silence();

create view app_private.project_day_people with (security_invoker=true) as
  select m.organization_id,m.user_id as person,w.settings as work,b.settings as briefing,p.time_zone,
    p.max_person_per_day,p.max_company_per_day,l.slack_user_id,l.slack_team_id,
    jsonb_build_array(w.version,p.id,l.challenge_id,a.installed_at,pilot.revision) as access_stamp,
    b.version as briefing_version
  from public.organization_members m
    join app_private.project_pilots pilot on pilot.organization_id=m.organization_id
    join app_private.project_preferences w on w.organization_id=m.organization_id and w.kind='workday'
    left join app_private.project_preferences b on b.organization_id=m.organization_id and b.subject=m.user_id
      and m.role='cliente' and b.kind='briefing'
    join lateral (select * from app_private.routine_contact_policies where organization_id=m.organization_id
      order by revision desc limit 1) p on p.enabled
    join app_private.slack_identity_links l on l.organization_id=m.organization_id and l.user_id=m.user_id
    join app_private.slack_installations a on a.organization_id=l.organization_id and a.team_id=l.slack_team_id and a.revoked_at is null
  where m.role in ('cliente','admin') and not exists(select from public.organization_members x where x.user_id=m.user_id and x.role='superadmin')
    and pilot.granted @> array['panel','read','write','contact','integration'] and cardinality(pilot.blocked)=0
    and string_to_array(a.scope,',') @> array['users:read','im:write','chat:write','im:history']
    and exists(select from public.organization_sectors s where s.organization_id=m.organization_id and s.id=any(p.sector_ids) and s.active
      and (exists(select from public.organization_people u join public.organization_sector_memberships r
        on r.organization_id=u.organization_id and r.person_id=u.id
        where u.organization_id=m.organization_id and u.auth_user_id=m.user_id and u.status='ativo' and r.sector_id=s.id)
        or exists(select from app_private.organization_sector_slack_leaders h where h.organization_id=m.organization_id
          and h.sector_id=s.id and h.slack_team_id=l.slack_team_id and h.slack_user_id=l.slack_user_id)));
revoke all on app_private.project_day_people from public,anon,authenticated;
grant select on app_private.project_day_people to service_role;

-- Somente campos operacionais. Um acordo ou vínculo invisível nunca fornece o título ou prazo.
create function app_private.project_day_tasks(tenant uuid,viewer uuid,day_key date,zone text,portfolio boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
  with visible as materialized (
    select i.id,i.pipeline_id,i.assignee_id,i.title,i.version,i.priority,i.deadline,i.schedule->>'dueTime' as hour,
      coalesce((s->>'completed')::boolean,false) as done,
      app_private.editing_key(s->>'title') in ('revisao','em revisao','em pausa','pausada','pausado') as waiting
    from app_private.work_items i join app_private.work_pipelines p on p.organization_id=i.organization_id and p.id=i.pipeline_id
    join lateral jsonb_array_elements(p.stages) s on s->>'id'=i.stage_id::text
    where i.organization_id=tenant and not i.archived and i.kind='task' and app_private.work_role(tenant,viewer,p.id) is not null
  ), links as (
    select distinct on (l.item_id,l.target_id) l.item_id,l.target_id,l.linked
    from app_private.work_task_links l join visible i on i.id=l.item_id join visible t on t.id=l.target_id and not t.done
    where l.organization_id=tenant order by l.item_id,l.target_id,l.version desc
  ), checklist as (
    select i.*,
      (select t.title from links l join visible t on t.id=l.target_id where l.item_id=i.id and l.linked
        order by t.deadline,t.id limit 1) as dependency,
      (select min(case when pg_input_is_valid(a.fields->>'deadline','date') then (a.fields->>'deadline')::date end) from app_private.initiative_links l
        join app_private.initiatives a on a.organization_id=tenant and a.id=l.project_id
        join app_private.initiative_members m on m.organization_id=tenant and m.project_id=a.id and m.user_id=viewer
        where l.organization_id=tenant and l.item_id=i.id and a.fields->>'status' in ('planejada','em_andamento')) as commitment,
      exists(select from app_private.work_events e where e.organization_id=tenant and e.item_id=i.id
        and e.completed and (e.recorded_at at time zone zone)::date=day_key) as delivered,
      (exists(select from app_private.project_team_events t join app_private.work_comments c on c.organization_id=tenant
        and c.item_id=t.item_id and c.id=t.comment_id where t.organization_id=tenant and t.item_id=i.id
        and t.actor_id=i.assignee_id and c.deleted_at is null and (c.created_at at time zone zone)::date>=day_key)
      or exists(select from app_private.work_events e where e.organization_id=tenant and e.item_id=i.id
        and e.previous_stage is not null and e.current_stage<>e.previous_stage and (e.recorded_at at time zone zone)::date>=day_key)
      or exists(select from app_private.project_contacts c join app_private.slack_delivery_jobs j on j.id=c.job_id
        where c.organization_id=tenant and c.item_id=i.id and c.item_version=i.version
          and (c.scheduled_at at time zone zone)::date>=day_key and (j.delivered_ts is not null
            or (c.state='fila' and j.status in ('recebido','processando','incerto'))))) as informed
    from visible i where portfolio or i.assignee_id=viewer
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'pipelineId',pipeline_id,'title',title,'version',version,
    'deadline',deadline,'dueTime',hour,'priority',priority,'dependency',dependency,'commitment',commitment,
    'done',done,'delivered',done and delivered,'informed',informed,
    'gap',not done and not waiting and not informed and dependency is null and coalesce(deadline<=day_key,false)
      and coalesce(commitment<=day_key,true)
      and not exists(select from app_private.project_contact_schedules series where series.organization_id=tenant
        and series.item_id=checklist.id and series.active and day_key=any(series.exceptions)))
    order by case priority when 'Urgente' then 1 when 'Alta' then 2 when 'Baixa' then 4 else 3 end,
      least(deadline,commitment),hour,id) filter(where not done or delivered),'[]'::jsonb)
    from checklist
$$;

create function app_private.project_day_content(msg app_private.project_day_messages,zone text)
returns jsonb language sql stable security invoker set search_path='' as $$
  with current_rows as materialized (
    select v,ordinal from jsonb_array_elements(app_private.project_day_tasks(msg.organization_id,msg.person,msg.work_date,zone,
      msg.slot not in ('open','close'))) with ordinality as r(v,ordinal)
  ), selected as (
    select v,row_number() over (order by ordinal) as pos from current_rows
      where case msg.slot when 'close' then (v->>'gap')::boolean and exists(
        select from app_private.project_workdays w,jsonb_array_elements(w.actual) x
        where (w.organization_id,w.person,w.work_date)=(msg.organization_id,msg.person,msg.work_date)
          and (x->>'gap')::boolean and x->>'id'=v->>'id' and x->>'version'=v->>'version')
        else not (v->>'done')::boolean end
  )
  select jsonb_build_object('slot',msg.slot,'day',msg.work_date,'total',count(*),
    'done',(select count(*) from current_rows where (v->>'delivered')::boolean),
    'items',coalesce(jsonb_agg(v order by pos) filter(where pos<=case when msg.slot in ('middle','last') then 2 else 8 end),'[]'))
    from selected
$$;

create function app_private.run_project_workday(tick timestamptz)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  p app_private.project_day_people; m app_private.project_day_messages; yesterday app_private.project_workdays;
  current_day date; following date; opening timestamptz; closing timestamptz; until_time timestamptz;
  day_rows jsonb; active_rows jsonb; job uuid; total integer:=0; silences integer;
begin
  silences:=app_private.record_project_silences(tick);
  for p in select * from app_private.project_day_people order by organization_id,person loop
    if not pg_try_advisory_xact_lock(hashtextextended('project-day:'||p.organization_id::text||p.person::text,0)) then continue; end if;
    current_day:=(tick at time zone p.time_zone)::date;
    opening:=(current_day+(p.work->>'start')::time) at time zone p.time_zone;
    closing:=(current_day+(p.work->>'end')::time) at time zone p.time_zone;
    -- Retomar um fechamento perdido sem enviar uma abertura antiga.
    for yesterday in select * from app_private.project_workdays where organization_id=p.organization_id and person=p.person
        and work_date<current_day and (closed_at is null or (next_date>=current_day and
          (next_date>current_day or tick<opening))) order by work_date desc limit 7 for update
    loop
      select min(yesterday.work_date+n) into following from generate_series(1,7) n
        where p.work->'days' @> to_jsonb(extract(isodow from yesterday.work_date+n)::int);
      day_rows:=app_private.project_day_tasks(p.organization_id,p.person,following,p.time_zone,false);
      update app_private.project_workdays set actual=coalesce(actual,
        app_private.project_day_tasks(p.organization_id,p.person,yesterday.work_date,p.time_zone,false)),
        closed_at=coalesce(closed_at,tick),next_date=following,upcoming=day_rows
        where organization_id=p.organization_id and person=p.person and work_date=yesterday.work_date
          and (closed_at is null or upcoming is distinct from day_rows or next_date<>following);
    end loop;
    if tick<opening or not ((p.work->'days') @> to_jsonb(extract(isodow from current_day)::int)) then continue; end if;
    day_rows:=app_private.project_day_tasks(p.organization_id,p.person,current_day,p.time_zone,false);
    select coalesce(jsonb_agg(v),'[]') into active_rows from jsonb_array_elements(day_rows) v where not (v->>'done')::boolean;
    insert into app_private.project_workdays(organization_id,person,work_date,opened_at,planned)
      values(p.organization_id,p.person,current_day,tick,active_rows) on conflict do nothing;
    select min(current_day+n) into following from generate_series(1,7) n
      where p.work->'days' @> to_jsonb(extract(isodow from current_day+n)::int);
    until_time:=(following+(p.work->>'end')::time) at time zone p.time_zone;
    if tick>=closing then
      update app_private.project_workdays set closed_at=coalesce(closed_at,tick),actual=coalesce(actual,day_rows),
        next_date=following,upcoming=app_private.project_day_tasks(p.organization_id,p.person,following,p.time_zone,false)
        where organization_id=p.organization_id and person=p.person and work_date=current_day;
    end if;
    insert into app_private.project_day_messages(organization_id,person,work_date,slot,due,expires_at,access_stamp)
      select p.organization_id,p.person,current_day,k,due_at,expires,
        p.access_stamp||jsonb_build_array(case when k not in ('open','close') then p.briefing_version end)
      from (values
        ('open',opening,closing,active_rows<>'[]'),
        ('close',closing,until_time,day_rows @> '[{"gap":true}]'::jsonb),
        ('daily',(current_day+(p.briefing->>'at')::time) at time zone p.time_zone,until_time,p.briefing->>'format'='daily'),
        ('middle',opening+(closing-opening)/2,case when closing-opening>interval '2 hours'
          then closing-interval '1 hour' else closing end,p.briefing->>'format'='short'),
        ('last',closing-interval '1 hour',closing,p.briefing->>'format'='short' and closing-opening>interval '2 hours')
      ) slots(k,due_at,expires,enabled)
      where enabled and tick>=due_at and tick<expires
      on conflict do nothing;
  end loop;

  for m in select d.* from app_private.project_day_messages d join app_private.project_day_people r
    on r.organization_id=d.organization_id and r.person=d.person
      and d.access_stamp=r.access_stamp||jsonb_build_array(case when d.slot not in ('open','close') then r.briefing_version end)
    where d.job_id is null and tick>=d.due and tick<d.expires_at
    order by d.due,d.id limit 50 for update of d skip locked
  loop
    select * into p from app_private.project_day_people where organization_id=m.organization_id and person=m.person;
    if not found then continue; end if;
    insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,available_at)
      values('expediente/'||m.id,m.organization_id,p.slack_team_id,jsonb_build_object('kind','expediente',
        'teamId',p.slack_team_id,'userId',p.slack_user_id,'channel','pendente','ts','0.0','cycleId',m.id),
        greatest(m.due,app_private.project_next_window(m.organization_id,m.person,tick)))
      on conflict(event_id) do nothing returning id into job;
    if job is not null then
      update app_private.project_day_messages set job_id=job where id=m.id;
      total:=total+1;
    end if;
  end loop;
  return jsonb_build_object('queued',total,'silences',silences);
end $$;

create function app_private.project_day_context(job uuid,lease uuid,reserve boolean,tick timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  j app_private.slack_delivery_jobs; m app_private.project_day_messages; p app_private.project_day_people;
  today date; available timestamptz; payload jsonb; cancel constant jsonb:='{"disposition":"cancelar"}';
begin
  select * into j from app_private.slack_delivery_jobs where id=job and question->>'kind'='expediente'
    and lease_id=lease and status='processando' and lease_until>clock_timestamp() for update;
  if not found then raise sqlstate 'PT409'; end if;
  if not app_private.project_allowed(j.organization_id,array['panel','read','write','contact','integration']) then return cancel; end if;
  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||j.organization_id::text,0));
  select * into m from app_private.project_day_messages where organization_id=j.organization_id and job_id=j.id
    and id::text=j.question->>'cycleId' and due<=tick and expires_at>tick;
  if not found then return cancel; end if;
  select * into p from app_private.project_day_people where organization_id=m.organization_id and person=m.person
    and slack_team_id=j.team_id and slack_user_id=j.question->>'userId'
    and m.access_stamp=access_stamp||jsonb_build_array(case when m.slot not in ('open','close') then briefing_version end);
  if not found then return cancel; end if;
  payload:=app_private.project_day_content(m,p.time_zone);
  if (payload->>'total')::int=0 and (m.slot in ('open','close') or (payload->>'done')::int=0) then return cancel; end if;
  today:=(tick at time zone p.time_zone)::date;
  available:=app_private.project_next_window(m.organization_id,m.person,tick);
  if available is null or available>=m.expires_at then return cancel; end if;
  if available>tick then return jsonb_build_object('disposition','adiar','availableAt',available); end if;
  if not exists(select from app_private.routine_contact_reservations where job_id=j.id and local_date=today)
    and exists(select from app_private.routine_contact_reservations where organization_id=j.organization_id and local_date=today
      having count(*)>=p.max_company_per_day or count(*) filter(where team_id=j.team_id and user_id=p.slack_user_id)>=p.max_person_per_day)
    then return jsonb_build_object('disposition','adiar','availableAt',tick+interval '30 minutes'); end if;
  if reserve then
    -- A DM foi reconfirmada pelo consumidor. Uma tentativa anterior pode ter preparado outro recorte.
    if j.send_started_at is not null then return cancel; end if;
    update app_private.slack_delivery_jobs set reply=null where id=j.id and reply is not null;
    update app_private.project_day_messages set reserved=payload where id=m.id;
    insert into app_private.routine_contact_reservations(job_id,organization_id,local_date,team_id,user_id)
      values(j.id,j.organization_id,today,j.team_id,p.slack_user_id) on conflict do nothing;
  end if;
  return jsonb_build_object('disposition','enviar','summary',payload);
end $$;

create function app_private.guard_project_day() returns trigger
language plpgsql security invoker set search_path='' as $$
declare ctx jsonb;
begin
  if old.status='falhou' and new.attempts=0 then
    if old.attempts>=5 then raise sqlstate 'PT409'; end if;
    new.attempts:=old.attempts;
  end if;
  if old.send_started_at is null and new.send_started_at is not null then
    ctx:=app_private.project_day_context(old.id,old.lease_id,false,clock_timestamp());
    if ctx->>'disposition'<>'enviar' or not exists(select from app_private.project_day_messages
      where job_id=old.id and reserved=ctx->'summary') then raise sqlstate 'PT403'; end if;
  end if;
  return new;
end $$;
create trigger guard_project_day before update of attempts,send_started_at on app_private.slack_delivery_jobs
  for each row when(old.question->>'kind'='expediente') execute function app_private.guard_project_day();

create function app_private.project_workday(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if p_input->>'action'='history' then
    if not exists(select from public.organization_members where user_id=p_actor and role='superadmin')
      or not exists(select from public.organization_members where organization_id=p_org and role='cliente')
      then raise sqlstate 'PT403'; end if;
    return (select coalesce(jsonb_agg(e order by e."recordedAt" desc),'[]') from (
      select contact_id as id,delivered_at as "deliveredAt",recorded_at as "recordedAt",replied_at as "repliedAt"
        from app_private.project_silences where organization_id=p_org order by recorded_at desc,contact_id limit 100
    ) e);
  end if;
  if p_org is not null or p_actor is not null then raise sqlstate 'PT403'; end if;
  if p_input->>'action'='tick' then return app_private.run_project_workday(clock_timestamp()); end if;
  if p_input->>'action' in ('check','reserve') then
    return app_private.project_day_context((p_input->>'id')::uuid,(p_input->>'lease')::uuid,p_input->>'action'='reserve',clock_timestamp());
  end if;
  raise sqlstate 'PT400';
end $$;

revoke all on function app_private.skip_team_progress(),
  app_private.check_team_progress(),
  app_private.record_project_silences(timestamptz),
  app_private.complete_project_silence(),
  app_private.project_day_tasks(uuid,uuid,date,text,boolean),
  app_private.project_day_content(app_private.project_day_messages,text),
  app_private.run_project_workday(timestamptz),
  app_private.project_day_context(uuid,uuid,boolean,timestamptz),
  app_private.guard_project_day(),
  app_private.project_workday(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.skip_team_progress(),
  app_private.check_team_progress(),
  app_private.record_project_silences(timestamptz),
  app_private.complete_project_silence(),
  app_private.project_day_tasks(uuid,uuid,date,text,boolean),
  app_private.project_day_content(app_private.project_day_messages,text),
  app_private.run_project_workday(timestamptz),
  app_private.project_day_context(uuid,uuid,boolean,timestamptz),
  app_private.guard_project_day(),
  app_private.project_workday(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
