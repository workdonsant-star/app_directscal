-- Cada destino é gravado na mesma transação da fonte. A fila de transporte agrupa as peças depois do commit.
create table app_private.project_notices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, event_key text not null, recipient uuid not null, actor_id uuid,
  item_id uuid not null, item_version integer not null, comment_id uuid,
  channel text not null check(channel in ('bell','slack','turn','today')),
  kind text not null check(kind in ('assigned','reassigned','deadline','reminder','mention','reply','blocked',
    'released','review','adjust','approved','handoff','risk','recovered')),
  group_key text not null, created_at timestamptz not null default clock_timestamp(),
  available_at timestamptz not null default clock_timestamp(), cancelled_at timestamptz, read_at timestamptz,
  job_id uuid references app_private.slack_delivery_jobs on delete cascade,
  inspected_at timestamptz, inspections integer not null default 0,
  unique(organization_id,event_key,recipient,channel),
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade,
  foreign key(organization_id,recipient) references public.organization_members(organization_id,user_id) on delete cascade,
  check(recipient is distinct from actor_id),
  check(read_at is null or channel='bell'), check(job_id is null or channel='slack')
);
create index project_notices_person on app_private.project_notices(organization_id,recipient,channel,created_at desc);
create index project_notices_item on app_private.project_notices(organization_id,item_id,kind) where cancelled_at is null;
create index project_notices_job on app_private.project_notices(job_id) where job_id is not null;
create index project_notices_queue on app_private.project_notices(available_at,id)
  where channel='slack' and job_id is null and cancelled_at is null;
alter table app_private.project_notices enable row level security;
revoke all on app_private.project_notices from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_notices to service_role;

create function app_private.project_emit(t app_private.work_items, actor uuid, person uuid, kind text,
  event text, bundle text default null, note uuid default null, moment timestamptz default clock_timestamp())
returns void language plpgsql security invoker set search_path='' as $$
declare channels text[];
begin
  if person is null or person=actor or t.archived or t.kind<>'task'
    or app_private.work_role(t.organization_id,person,t.pipeline_id) is null then return; end if;
  channels:=case
    when kind in ('assigned','reassigned') then array['bell','slack']
    when kind='reminder' then array['today','slack']
    when kind in ('review','blocked') then array['turn','bell']
    when kind in ('risk','recovered') then array['today','bell']
    else array['bell'] end;
  insert into app_private.project_notices(organization_id,event_key,recipient,actor_id,item_id,item_version,
    comment_id,channel,kind,group_key,available_at)
    select t.organization_id,event,person,actor,t.id,t.version,note,c,kind,coalesce(bundle,event),moment
    from unnest(channels) c where c<>'slack' or app_private.project_allowed(t.organization_id,array['read','write','contact','integration'])
    on conflict(organization_id,event_key,recipient,channel) do nothing;
end $$;

-- A liderança da própria esteira recebe o pedido. Na ausência dela, encaminhe aos donos com acesso.
create function app_private.project_heads(t app_private.work_items)
returns setof uuid language sql stable security invoker set search_path='' as $$
  with candidates as (
    select user_id,app_private.work_role(t.organization_id,user_id,t.pipeline_id) as role
      from public.organization_members where organization_id=t.organization_id and user_id is distinct from t.assignee_id
  )
  select user_id from candidates where role='leader' or
    (role='owner' and not exists(select from candidates where role='leader'))
$$;

create function app_private.project_item_notices() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  t app_private.work_items; prev app_private.work_events; changed boolean; rescheduled boolean;
  active boolean; reviewing boolean; bundle text; event text; head uuid; due timestamptz;
  related app_private.work_items; edge record;
begin
  if new.snapshot->>'kind'<>'task' or not app_private.project_allowed(new.organization_id,array['panel','read']) then return new; end if;
  select * into t from app_private.work_items where organization_id=new.organization_id and id=new.item_id;
  select * into prev from app_private.work_events where organization_id=t.organization_id and item_id=t.id and version=new.version-1;
  event:='item/'||t.id||'/'||t.version;
  reviewing:=lower(btrim(new.stage_title)) in ('em revisão','revisão');
  active:=not new.completed and not t.archived and not reviewing and lower(btrim(new.stage_title)) not in ('pausada','pausado','em pausa');
  changed:=(prev.snapshot->>'assignee_id')::uuid is distinct from t.assignee_id;
  rescheduled:=(prev.snapshot->>'deadline')::date is distinct from t.deadline
    or prev.snapshot->'schedule'->>'dueTime' is distinct from t.schedule->>'dueTime';
  if new.version=1 then
    select 'pedido/'||r.request_id into bundle from app_private.project_batch_positions r
      where r.organization_id=t.organization_id and r.pipeline_id=t.pipeline_id and r.offer_id=t.offer_id
        and r.batch=t.batch and r.writing;
    if bundle is null and t.batch is not null then bundle:='leva/'||coalesce(t.parent_id,t.id); end if;
  end if;
  if changed or rescheduled or not active or new.current_stage is distinct from new.previous_stage then
    update app_private.project_notices n set cancelled_at=clock_timestamp()
      where n.organization_id=t.organization_id and n.item_id=t.id and n.cancelled_at is null and
        (t.archived or (n.kind='reminder' and (changed or rescheduled or not active))
          or (n.kind in ('assigned','reassigned') and (changed or not active))
          or (n.kind='deadline' and (changed or rescheduled or not active))
          or (n.kind='review' and (not reviewing or changed))
          or (n.kind in ('blocked','risk') and (new.completed or changed)));
  end if;
  if active and changed then
    perform app_private.project_emit(t,new.actor_id,t.assignee_id,
      case when prev.snapshot->>'assignee_id' is null then 'assigned' else 'reassigned' end,event||'/assign',bundle);
  elsif active and rescheduled and prev.version is not null then
    perform app_private.project_emit(t,new.actor_id,t.assignee_id,'deadline',event||'/deadline');
    for head in select app_private.project_heads(t) loop
      perform app_private.project_emit(t,new.actor_id,head,'deadline',event||'/deadline');
    end loop;
  end if;
  if active and t.deadline is not null and (changed or rescheduled or prev.completed or prev.snapshot->>'archived'='true'
    or lower(btrim(prev.stage_title)) in ('em revisão','revisão','pausada','pausado','em pausa')) then
    due:=(t.deadline + coalesce((t.schedule->>'dueTime')::time,time '23:59')) at time zone coalesce(
      (select time_zone from app_private.routine_contact_policies where organization_id=t.organization_id
        order by revision desc limit 1),'America/Sao_Paulo');
    perform app_private.project_emit(t,null,t.assignee_id,'reminder',event||'/due',bundle||'/due/'||due::text,null,
      greatest(clock_timestamp(),due-interval '24 hours'));
  end if;
  if t.archived then return new; end if;
  if reviewing and (new.current_stage is distinct from new.previous_stage or changed) then
    for head in select app_private.project_heads(t) loop
      perform app_private.project_emit(t,new.actor_id,head,'review',event||'/review');
    end loop;
  elsif new.completed and not coalesce(prev.completed,false) and lower(btrim(new.stage_title)) in ('aprovada','aprovado','aceita','aceito') then
    perform app_private.project_emit(t,new.actor_id,t.assignee_id,'approved',event||'/approved');
  elsif lower(btrim(new.stage_title)) in ('ajuste','ajustes','devolvida') and new.current_stage is distinct from new.previous_stage then
    perform app_private.project_emit(t,new.actor_id,t.assignee_id,'adjust',event||'/adjust');
  end if;
  if rescheduled and active then
    for edge in select distinct on (l.target_id) l.target_id,l.linked from app_private.work_task_links l
      where l.organization_id=t.organization_id and l.item_id=t.id order by l.target_id,l.version desc loop
      if not edge.linked then continue; end if;
      select i.* into related from app_private.work_items i join app_private.work_events e
        on e.organization_id=i.organization_id and e.item_id=i.id and e.version=i.version
        where i.organization_id=t.organization_id and i.id=edge.target_id and not i.archived and not e.completed;
      if not found then continue; end if;
      for head in select app_private.project_heads(t) loop
        if related.deadline>=t.deadline then
          perform app_private.project_emit(t,new.actor_id,head,'risk',event||'/risk/'||related.id,'risco/'||t.id||'/'||related.id);
        else
          update app_private.project_notices n set cancelled_at=clock_timestamp()
            where n.organization_id=t.organization_id and n.item_id=t.id and n.recipient=head and n.kind='risk'
              and n.group_key='risco/'||t.id||'/'||related.id and n.cancelled_at is null;
          if found then perform app_private.project_emit(t,new.actor_id,head,'recovered',event||'/recovery/'||related.id); end if;
        end if;
      end loop;
    end loop;
  end if;
  if not (changed or rescheduled or new.completed is distinct from prev.completed) then return new; end if;
  -- Mudou a dependência. O aviso da liderança só revela o trabalho da própria esteira.
  for edge in select distinct on (l.item_id) l.item_id,l.linked from app_private.work_task_links l
    where l.organization_id=t.organization_id and l.target_id=t.id order by l.item_id,l.version desc loop
    if not edge.linked then continue; end if;
    select * into related from app_private.work_items where organization_id=t.organization_id and id=edge.item_id and not archived;
    if not found then continue; end if;
    if new.completed then
      perform app_private.project_emit(related,new.actor_id,related.assignee_id,'released',event||'/release/'||related.id);
    elsif changed or prev.completed then
      perform app_private.project_emit(t,new.actor_id,t.assignee_id,'blocked',event||'/block/'||related.id,'bloqueio/'||related.id||'/'||t.id);
    end if;
    if new.completed or rescheduled then
      for head in select app_private.project_heads(related) loop
        update app_private.project_notices n set cancelled_at=clock_timestamp()
          where n.organization_id=t.organization_id and n.item_id=related.id and n.recipient=head and n.kind='risk'
            and n.group_key='risco/'||related.id||'/'||t.id and n.cancelled_at is null;
        if found and (new.completed or t.deadline is null or t.deadline<related.deadline) then
          perform app_private.project_emit(related,new.actor_id,head,'recovered',event||'/recovery/'||related.id);
        end if;
        if not new.completed and t.deadline>=related.deadline then
          perform app_private.project_emit(related,new.actor_id,head,'risk',event||'/risk/'||related.id,'risco/'||related.id||'/'||t.id);
        end if;
      end loop;
    end if;
  end loop;
  return new;
end $$;
create trigger project_item_notices after insert on app_private.work_events
  for each row execute function app_private.project_item_notices();

create function app_private.project_relation_notices() returns trigger
language plpgsql security invoker set search_path='' as $$
declare t app_private.work_items; other app_private.work_items; actor uuid; event text; head uuid; total int;
begin
  if not app_private.project_allowed(new.organization_id,array['panel','read']) then return new; end if;
  if tg_table_name='work_transfers' then
    select * into t from app_private.work_items where organization_id=new.organization_id and id=new.source_id;
    select * into other from app_private.work_items where organization_id=new.organization_id and id=new.video_id;
    total:=jsonb_array_length(new.history);
    actor:=(new.history->-1->>'actorId')::uuid;
    event:='passagem/'||t.id||'/'||total;
    perform app_private.project_emit(t,actor,t.assignee_id,case when new.returned then 'adjust' else 'handoff' end,event);
    if not new.returned and tg_op='UPDATE' then
      perform app_private.project_emit(other,actor,other.assignee_id,'handoff',event||'/destino');
    end if;
    return new;
  end if;
  select * into t from app_private.work_items where organization_id=new.organization_id and id=new.item_id;
  select * into other from app_private.work_items where organization_id=new.organization_id and id=new.target_id;
  select actor_id into actor from app_private.work_events where organization_id=new.organization_id
    and item_id=t.id and version=new.version;
  event:='dependencia/'||t.id||'/'||t.version;
  if not new.linked then
    update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=t.organization_id
      and group_key in ('risco/'||t.id||'/'||other.id,'bloqueio/'||t.id||'/'||other.id) and cancelled_at is null;
    perform app_private.project_emit(t,actor,t.assignee_id,'released',event);
  elsif exists(select from app_private.work_events e where e.organization_id=t.organization_id
    and e.item_id=other.id and e.version=other.version and not e.completed) then
    perform app_private.project_emit(other,actor,other.assignee_id,'blocked',event,'bloqueio/'||t.id||'/'||other.id);
    if other.deadline>=t.deadline then
      for head in select app_private.project_heads(t) loop
        perform app_private.project_emit(t,actor,head,'risk',event||'/risk','risco/'||t.id||'/'||other.id);
      end loop;
    end if;
  end if;
  return new;
end $$;
create trigger project_link_notices after insert on app_private.work_task_links
  for each row execute function app_private.project_relation_notices();
create trigger project_transfer_notices after insert or update of returned on app_private.work_transfers
  for each row execute function app_private.project_relation_notices();

create function app_private.project_comment_notices() returns trigger
language plpgsql security invoker set search_path='' as $$
declare t app_private.work_items; c app_private.work_comments; person uuid; reply_to uuid; event text;
  update_kind text; bundle text; candidate record;
begin
  if not app_private.project_allowed(new.organization_id,array['panel','read']) then return new; end if;
  select * into t from app_private.work_items where organization_id=new.organization_id and id=new.item_id;
  if t.kind<>'task' or t.archived then return new; end if;
  select * into c from app_private.work_comments where organization_id=new.organization_id and item_id=t.id and id=new.comment_id;
  if new.action in ('edit','delete') then
    update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=t.organization_id
      and item_id=t.id and comment_id=c.id and cancelled_at is null;
  end if;
  if c.deleted_at is not null then return new; end if;
  event:='comentario/'||c.id||'/'||c.version;
  bundle:='topico/'||coalesce(c.parent_id,c.id);
  if c.parent_id is not null and new.action='reply' then
    select author_id into reply_to from app_private.work_comments
      where organization_id=t.organization_id and item_id=t.id and id=c.parent_id and deleted_at is null;
    perform app_private.project_emit(t,c.author_id,reply_to,'reply',event,bundle,c.id);
  end if;
  if strpos(c.body,'@')>0 then
    -- Nomes ambíguos não resolvem uma identidade. Nenhum nome entra como expressão regular.
    for candidate in select u.name,(array_agg(u.id))[1] as person from public.organization_members m
      join next_auth.users u on u.id=m.user_id where m.organization_id=t.organization_id
        and nullif(btrim(u.name),'') is not null and app_private.work_role(t.organization_id,u.id,t.pipeline_id) is not null
      group by u.name having count(*)=1 order by length(u.name) desc loop
      if exists(select from unnest(string_to_array(c.body,'@'||candidate.name)) with ordinality p(s,n)
        where n>1 and (s='' or left(s,1)~'[[:space:].,!?]')) then
        perform app_private.project_emit(t,c.author_id,candidate.person,'mention',event,bundle,c.id);
        c.body:=replace(c.body,'@'||candidate.name,' ');
      end if;
    end loop;
  end if;
  select action into update_kind from app_private.project_team_events where organization_id=t.organization_id
    and item_id=t.id and comment_id=c.id and actor_id=t.assignee_id;
  if c.author_id='00000000-0000-4000-8000-000000000008' then
    select decision into update_kind from app_private.project_contacts where organization_id=t.organization_id and item_id=t.id
      and right(c.body,36)=id::text and state='confirmar';
  end if;
  if update_kind in ('progress','deliver','andamento','revisao') then
    update app_private.project_notices set cancelled_at=clock_timestamp()
      where organization_id=t.organization_id and item_id=t.id and kind='reminder' and cancelled_at is null;
  end if;
  if update_kind in ('deliver','revisao','bloqueio') then
    for person in select app_private.project_heads(t) loop
      if update_kind<>'bloqueio' then
        update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=t.organization_id
          and item_id=t.id and kind='review' and recipient=person and cancelled_at is null;
      end if;
      perform app_private.project_emit(t,t.assignee_id,person,case when update_kind='bloqueio' then 'blocked' else 'review' end,
        event||'/pedido',null,c.id);
    end loop;
  end if;
  return new;
end $$;
create trigger project_comment_notices after insert on app_private.work_comment_events
  for each row execute function app_private.project_comment_notices();

create function app_private.project_pause_notices() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if not new.granted @> array['panel','read','write','contact','integration'] or
    new.blocked && array['panel','read','write','contact','integration'] then
    update app_private.project_notices set cancelled_at=clock_timestamp()
      where organization_id=new.organization_id and cancelled_at is null and (channel='slack' or kind='reminder');
  end if;
  return new;
end $$;
create trigger project_pause_notices after update on app_private.project_pilots
  for each row execute function app_private.project_pause_notices();

create view app_private.project_notice_delivery with (security_invoker=true) as
select n.id,n.organization_id,n.recipient,n.item_id,n.kind,n.group_key,n.job_id,n.available_at,
  a.team_id,l.slack_user_id,policy.time_zone,policy.max_company_per_day,policy.max_person_per_day
from app_private.project_notices n
join app_private.work_items i on i.organization_id=n.organization_id and i.id=n.item_id
join app_private.work_pipelines p on p.organization_id=n.organization_id and p.id=i.pipeline_id
join app_private.slack_identity_links l on l.organization_id=n.organization_id and l.user_id=n.recipient
join app_private.slack_installations a on a.organization_id=n.organization_id and a.team_id=l.slack_team_id and a.revoked_at is null
join lateral (select * from app_private.routine_contact_policies where organization_id=n.organization_id order by revision desc limit 1) policy on policy.enabled
where n.channel='slack' and n.cancelled_at is null and not i.archived and i.assignee_id=n.recipient
  and app_private.work_role(n.organization_id,n.recipient,p.id) is not null
  and exists(select from jsonb_array_elements(p.stages) s where s->>'id'=i.stage_id::text
    and not coalesce((s->>'completed')::boolean,false)
    and lower(btrim(s->>'title')) not in ('revisão','em revisão','pausada','pausado','em pausa'))
  and string_to_array(a.scope,',')@>array['users:read','im:write','chat:write','im:history']
  and exists(select from public.organization_sectors s
    where s.organization_id=n.organization_id and s.id=any(policy.sector_ids) and s.active and (
      exists(select from public.organization_people person join public.organization_sector_memberships m
        on m.person_id=person.id and m.organization_id=person.organization_id
        where person.organization_id=n.organization_id and person.auth_user_id=n.recipient and person.status='ativo' and m.sector_id=s.id)
      or exists(select from app_private.organization_sector_slack_leaders z where z.organization_id=n.organization_id
        and z.sector_id=s.id and z.slack_team_id=l.slack_team_id and z.slack_user_id=l.slack_user_id)));
revoke all on app_private.project_notice_delivery from public,anon,authenticated;
grant select on app_private.project_notice_delivery to service_role;

-- Ler um aviso nunca altera o transporte. Um job ignorado não tem recibo.
create view app_private.project_notice_transport with (security_invoker=true) as
select n.id,n.organization_id,n.recipient,n.job_id,j.delivered_ts,j.attempts,coalesce(j.available_at,n.available_at) as next_at,
  case when j.delivered_ts is not null then 'sent'
       when j.status='incerto' then 'uncertain'
       when n.cancelled_at is not null or j.status='concluido' then 'cancelled'
       when j.status='falhou' then 'failed'
       when n.available_at<=statement_timestamp() and
         app_private.project_next_window(n.organization_id,n.recipient,statement_timestamp()) is distinct from statement_timestamp()
         then 'silenced'
       else 'scheduled' end as state
from app_private.project_notices n left join app_private.slack_delivery_jobs j on j.organization_id=n.organization_id and j.id=n.job_id
where n.channel='slack';
revoke all on app_private.project_notice_transport from public,anon,authenticated;
grant select on app_private.project_notice_transport to service_role;

create function app_private.schedule_project_notices() returns integer
language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  n app_private.project_notices; e app_private.project_notice_delivery; job uuid; total integer:=0; event text;
begin
  for n in select * from app_private.project_notices where channel='slack' and cancelled_at is null
    and job_id is null and available_at<=statement_timestamp() order by available_at,id limit 25 for update skip locked loop
    select * into e from app_private.project_notice_delivery where id=n.id;
    if not found or not app_private.project_allowed(n.organization_id,array['panel','read','write','contact','integration']) then
      update app_private.project_notices set cancelled_at=clock_timestamp() where id=n.id;
      continue;
    end if;
    -- Mesmo pedido, canal e pessoa compartilham transporte. O grupo pode atravessar commits de levas.
    event:='aviso/'||n.organization_id||'/'||n.recipient||'/'||n.group_key;
    insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question)
      values(event,n.organization_id,e.team_id,jsonb_build_object('kind','aviso','teamId',e.team_id,
        'userId',e.slack_user_id,'channel','pendente','ts','0.0','cycleId',n.id))
      on conflict(event_id) do nothing returning id into job;
    if found then total:=total+1;
    else select id into job from app_private.slack_delivery_jobs where event_id=event and organization_id=n.organization_id
      and team_id=e.team_id and question->>'userId'=e.slack_user_id and question->>'kind'='aviso';
    end if;
    update app_private.project_notices set job_id=job,cancelled_at=case when job is null then clock_timestamp() end where id=n.id;
  end loop;
  return total;
end $$;

create function app_private.project_notice_dispatch(p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  j app_private.slack_delivery_jobs; e app_private.project_notice_delivery;
  tick timestamptz:=clock_timestamp(); day date; available timestamptz;
  action text:=p_input->>'action'; cancelled jsonb:='{"disposition":"cancelar"}';
begin
  if action='inspect' then
    select q.* into j from app_private.slack_delivery_jobs q where q.status='incerto'
      and q.question->>'kind'='aviso' and q.delivered_ts is null and q.reply->>'channel' like 'D%'
      and exists(select from app_private.project_notices n where n.job_id=q.id and n.inspections<5
        and (n.inspected_at is null or n.inspected_at<tick-interval '15 minutes'))
      order by q.updated_at limit 1 for update skip locked;
    if not found then return null; end if;
    update app_private.project_notices set inspections=inspections+1,inspected_at=tick where job_id=j.id;
    if not app_private.project_allowed(j.organization_id,array['panel','read','write','contact','integration']) or
      not exists(select from app_private.project_notice_delivery d where d.job_id=j.id and d.organization_id=j.organization_id
        and d.team_id=j.team_id and d.slack_user_id=j.question->>'userId') then return null; end if;
    return jsonb_build_object('id',j.id,'team',j.team_id,'org',j.organization_id,'user',j.question->>'userId',
      'channel',j.reply->>'channel','updatedAt',j.updated_at);
  end if;
  select * into j from app_private.slack_delivery_jobs where id=(p_input->>'id')::uuid and question->>'kind'='aviso' for update;
  if not found then raise sqlstate 'PT409'; end if;
  if action='confirm' then
    if j.status<>'incerto' or j.delivered_ts is not null or j.updated_at is distinct from (p_input->>'updatedAt')::timestamptz
      or j.reply->>'channel' is distinct from p_input->>'channel' or coalesce(p_input->>'ts','')!~'^[0-9]+[.][0-9]+$'
      then raise sqlstate 'PT409'; end if;
    update app_private.slack_delivery_jobs set status='concluido',delivered_ts=p_input->>'ts',updated_at=tick,
      retryable=false,error_code=null where id=j.id;
    return 'true'::jsonb;
  end if;
  if action not in ('check','reserve') or j.status<>'processando' or j.lease_id is distinct from (p_input->>'lease')::uuid
    or j.lease_until<=tick then raise sqlstate 'PT409'; end if;
  if not app_private.project_allowed(j.organization_id,array['panel','read','write','contact','integration']) then return cancelled; end if;
  perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||j.organization_id::text,0));
  select * into e from app_private.project_notice_delivery where job_id=j.id and organization_id=j.organization_id
    and team_id=j.team_id and slack_user_id=j.question->>'userId' order by id limit 1;
  if not found then return cancelled; end if;
  day:=(tick at time zone e.time_zone)::date;
  available:=app_private.project_next_window(j.organization_id,e.recipient,tick);
  if available is null or available>tick then
    return jsonb_build_object('disposition','adiar','availableAt',coalesce(available,tick+interval '1 day'));
  end if;
  if not exists(select from app_private.routine_contact_reservations where job_id=j.id and local_date=day)
    and exists(select from app_private.routine_contact_reservations where organization_id=j.organization_id and local_date=day
      having count(*)>=e.max_company_per_day or count(*) filter(where team_id=j.team_id and user_id=e.slack_user_id)>=e.max_person_per_day)
    then return jsonb_build_object('disposition','adiar','availableAt',tick+interval '30 minutes'); end if;
  if action='reserve' then
    insert into app_private.routine_contact_reservations(job_id,organization_id,local_date,team_id,user_id)
      values(j.id,j.organization_id,day,j.team_id,e.slack_user_id) on conflict do nothing;
  end if;
  return jsonb_build_object('disposition','enviar','kind',e.kind);
end $$;

create function app_private.project_notice_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.question->>'kind' is distinct from 'aviso' then return new; end if;
  if old.status='falhou' and new.attempts=0 then
    if old.attempts>=5 then raise sqlstate 'PT409'; end if;
    new.attempts:=old.attempts;
  end if;
  if new.send_started_at is not null and old.send_started_at is null then
    if app_private.project_notice_dispatch(jsonb_build_object('action','check','id',old.id,'lease',old.lease_id))->>'disposition'
      is distinct from 'enviar' then raise sqlstate 'PT403'; end if;
  end if;
  return new;
end $$;
create trigger project_notice_guard before update of attempts,send_started_at on app_private.slack_delivery_jobs
  for each row execute function app_private.project_notice_guard();

revoke all on function app_private.project_emit(app_private.work_items,uuid,uuid,text,text,text,uuid,timestamptz),
  app_private.project_heads(app_private.work_items),app_private.project_item_notices(),app_private.project_comment_notices(),
  app_private.project_relation_notices(),app_private.project_pause_notices(),app_private.project_notice_guard(),
  app_private.schedule_project_notices(),app_private.project_notice_dispatch(jsonb) from public,anon,authenticated;
grant execute on function app_private.project_emit(app_private.work_items,uuid,uuid,text,text,text,uuid,timestamptz),
  app_private.project_heads(app_private.work_items),app_private.schedule_project_notices(),app_private.project_notice_dispatch(jsonb) to service_role;
notify pgrst,'reload schema';
