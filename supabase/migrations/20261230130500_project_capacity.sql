-- A síntese de carga fica à parte de decisões de tarefa, relatórios pessoais e busca.
create table app_private.project_capacity_cases (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  pipeline_id uuid not null, person uuid not null, recipient uuid not null, category text not null check(category in ('free','overload')),
  origin text not null, created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null,
  resolution text check(resolution in ('assign','dismiss','reviewed','changed')), request_id uuid, resolved_at timestamptz,
  unique(organization_id,person,pipeline_id,origin), unique(organization_id,recipient,request_id),
  foreign key(organization_id,pipeline_id) references app_private.work_pipelines on delete cascade,
  foreign key(organization_id,recipient) references public.organization_members(organization_id,user_id) on delete cascade,
  foreign key(organization_id,person) references public.organization_members(organization_id,user_id) on delete cascade,
  check(recipient<>person and expires_at>created_at)
);
create index project_capacity_head on app_private.project_capacity_cases(organization_id,recipient) where resolution is null;
alter table app_private.project_capacity_cases enable row level security;
revoke all on app_private.project_capacity_cases from public,anon,authenticated,service_role;
grant select,insert,update(resolution,request_id,resolved_at) on app_private.project_capacity_cases to service_role;
alter table app_private.project_notices drop constraint project_notices_kind_check,
  add constraint project_notices_kind_check check(kind in ('assigned','reassigned','deadline','reminder','mention','reply',
    'blocked','released','review','adjust','approved','handoff','risk','recovered','decision','outcome','dependency_deadline','capacity'));

create view app_private.capacity_tasks with (security_invoker=true) as
  select t.organization_id,t.pipeline_id,t.id,t.assignee_id,t.offer_id,t.task_type,t.parent_id,t.title,t.deadline,t.priority,
    t.schedule,t.version,b.version as board_version,s->>'title' as stage,coalesce((s->>'completed')::boolean,false) as done
  from app_private.work_items t join app_private.work_pipelines b on b.organization_id=t.organization_id and b.id=t.pipeline_id
    join lateral jsonb_array_elements(b.stages) s on s->>'id'=t.stage_id::text
    where t.kind='task' and not t.archived;
revoke all on app_private.capacity_tasks from public,anon,authenticated;
grant select on app_private.capacity_tasks to service_role;

create function app_private.capacity_blocked(tenant uuid,target uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select from (select distinct on(target_id) target_id,linked from app_private.work_task_links
      where organization_id=tenant and item_id=target order by target_id,version desc) e
      left join app_private.capacity_tasks t on t.organization_id=tenant and t.id=e.target_id
      where e.linked and not coalesce(t.done,false))
    or exists(select from app_private.work_transfers where organization_id=tenant and video_id=target and returned)
$$;

create function app_private.capacity_offer(tenant uuid,subject uuid,board uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with experience as (
    select t.offer_id,t.task_type,count(*) as total from app_private.capacity_tasks t
      where t.organization_id=tenant and t.pipeline_id=board and t.assignee_id=subject and t.done
      group by t.offer_id,t.task_type
  ), available as (
    select not exists(select from app_private.capacity_tasks q where q.organization_id=tenant and q.assignee_id=subject and not q.done)
      and coalesce((select (e.command->>'until')::timestamptz<=statement_timestamp() from app_private.project_distribution_events e
        where e.organization_id=tenant and e.pipeline_id=board and e.command->>'action'='availability'
          and e.command->>'personId'=subject::text order by e.recorded_at desc limit 1),true) as eligible
  )
  select jsonb_build_object('itemId',i.id,'version',i.version,'boardVersion',i.board_version,'title',i.title,
    'deadline',i.deadline,'matching',e.total,'revision',rules.revision)
    from app_private.capacity_tasks i join experience e on e.offer_id=i.offer_id and e.task_type=i.task_type
    join public.organization_members m on m.organization_id=tenant and m.user_id=subject
    cross join lateral (
      select coalesce(jsonb_agg(g.event_id order by g.event_id),'[]') as revision,
        bool_or(g.value->>'type'='exclude' and g.value->>'personId'=subject::text) as excluded,
        bool_or(g.value->>'type'='prefer' and g.value->>'personId'=subject::text) as preferred
        from app_private.project_guidance_current g where g.organization_id=tenant and g.pipeline_id=board
          and (g.offer_id is null or g.offer_id=i.offer_id) and (g.task_type is null or g.task_type=i.task_type)
          and (g.batch_id is null or g.batch_id=i.parent_id)
    ) rules
    where i.organization_id=tenant and i.pipeline_id=board and i.assignee_id is null and not i.done
      and (select eligible from available) and not coalesce(rules.excluded,false)
      and app_private.work_role(tenant,subject,board)='member' and not app_private.capacity_blocked(tenant,i.id)
      and exists(select from app_private.work_items o where o.id=i.offer_id and o.organization_id=tenant and not o.archived)
      and i.task_type<>'creative_batch' and lower(btrim(i.stage)) not in ('revisão','em revisão','pausado','pausada','em pausa')
      and i.deadline+coalesce((i.schedule->>'dueTime')::time,time '23:59:59')>statement_timestamp() at time zone 'America/Sao_Paulo'
      and not exists(select from app_private.project_absences a where a.organization_id=tenant and a.person=subject
        and a.starts_on<=i.deadline and a.ends_on>=(statement_timestamp() at time zone 'America/Sao_Paulo')::date)
      and not exists(select from app_private.project_capacity_cases c where c.organization_id=tenant and c.person=subject
        and c.category='overload' and c.expires_at>statement_timestamp() and c.resolution is null)
    order by i.deadline,coalesce(rules.preferred,false) desc,e.total desc,i.id limit 1
$$;

create function app_private.capacity_summary(tenant uuid,subject uuid,board uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with period as materialized (
    select (statement_timestamp() at time zone 'America/Sao_Paulo')::date as today,clock_timestamp() as observed
  ), pending as (
    select t.*,count(*) over(partition by deadline) as simultaneous from app_private.capacity_tasks t
      where t.organization_id=tenant and t.pipeline_id=board and t.assignee_id=subject and not t.done
  ), deliveries as (
    select distinct on(e.item_id) e.item_id,e.recorded_at,
      ((e.snapshot->>'deadline')::date+coalesce((e.snapshot->'schedule'->>'dueTime')::time,time '23:59:59.999999'))
        at time zone 'America/Sao_Paulo' as due
      from app_private.work_events e join app_private.capacity_tasks t on t.organization_id=e.organization_id and t.id=e.item_id
      left join app_private.work_events before_event on before_event.organization_id=e.organization_id
        and before_event.item_id=e.item_id and before_event.version=e.version-1
      where e.organization_id=tenant and t.pipeline_id=board and e.snapshot->>'assignee_id'=subject::text
        and e.completed and not coalesce(before_event.completed,false)
        and e.recorded_at>=((select today-13 from period)::timestamp at time zone 'America/Sao_Paulo')
        and e.recorded_at<=(select observed from period)
      order by e.item_id,e.version desc
  )
  select jsonb_build_object('start',today-13,'end',today,'total',(select count(*) from pending),
    'today',(select count(*) from pending where deadline=today),'late',(select count(*) from pending where deadline<today),
    'concurrent',(select count(*) from pending where deadline is not null and simultaneous>1),
    'blocked',(select count(*) from pending where app_private.capacity_blocked(tenant,id)),
    'completed',(select count(*) from deliveries),'sample',(select count(due) from deliveries),
    'onTime',(select count(*) from deliveries where recorded_at<=due)) from period
$$;

create function app_private.open_capacity_case(tenant uuid,subject uuid,board uuid,topic text,source_key text)
returns void language plpgsql security invoker set search_path='' as $$
declare head uuid; notice uuid; origin_item uuid; v int; suggestion jsonb;
begin
  if not app_private.project_allowed(tenant,array['panel','read','write']) or
    app_private.work_role(tenant,subject,board) is distinct from 'member' then return; end if;
  select p.user_id into head from app_private.work_participants p
    where p.organization_id=tenant and p.pipeline_id=board and p.role='leader' and p.user_id<>subject
      and app_private.work_role(tenant,p.user_id,board)='leader' order by p.user_id limit 1;
  if not found then return; end if;
  if topic='free' then
    suggestion:=app_private.capacity_offer(tenant,subject,board);
    if suggestion is null then return; end if;
    origin_item:=(suggestion->>'itemId')::uuid;
    v:=(suggestion->>'version')::int;
  else
    select t.id,t.version into origin_item,v from app_private.capacity_tasks t
      where t.organization_id=tenant and t.pipeline_id=board and t.assignee_id=subject
      order by t.done,t.deadline,t.id limit 1;
  end if;
  if exists(select from app_private.project_capacity_cases c where c.organization_id=tenant and c.person=subject
    and (topic='free' or (c.pipeline_id=board and c.recipient=head)) and c.category=topic and c.resolution is null and c.expires_at>clock_timestamp())
    then return; end if;
  insert into app_private.project_capacity_cases(organization_id,pipeline_id,person,recipient,category,origin,expires_at)
    values(tenant,board,subject,head,topic,source_key,clock_timestamp()+interval '24 hours')
    on conflict do nothing returning id into notice;
  if not found then return; end if;
  if origin_item is not null and app_private.project_allowed(tenant,array['integration','contact']) then
    insert into app_private.project_notices(organization_id,event_key,recipient,actor_id,item_id,item_version,channel,kind,group_key)
      values(tenant,'capacidade/'||notice,head,subject,origin_item,v,'slack','capacity','capacidade/'||notice);
  end if;
end $$;

create function app_private.track_capacity() returns trigger
language plpgsql security invoker set search_path='' as $$
declare subject uuid:=(new.snapshot->>'assignee_id')::uuid; board uuid;
begin
  if subject is null or new.snapshot->>'kind'<>'task' or (new.snapshot->>'archived')::boolean then return new; end if;
  if not new.completed then
    update app_private.project_capacity_cases set resolution='changed',resolved_at=clock_timestamp()
      where organization_id=new.organization_id and person=subject and category='free' and resolution is null;
  elsif new.version>1 and exists(select from app_private.work_events e where e.organization_id=new.organization_id
      and e.item_id=new.item_id and e.version=new.version-1 and not e.completed) then
    select pipeline_id into board from app_private.work_items where organization_id=new.organization_id and id=new.item_id;
    perform app_private.open_capacity_case(new.organization_id,subject,board,'free','conclusao/'||new.item_id||'/'||new.version);
  end if;
  return new;
end $$;
create trigger track_capacity after insert on app_private.work_events for each row execute function app_private.track_capacity();

create function app_private.capacity_feed(tenant uuid,viewer uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with entries as materialized (
    select c.*,coalesce(nullif(u.name,''),'Participante') as person_name,p.title as board_name,
      case when category='free' then app_private.capacity_offer(tenant,c.person,c.pipeline_id) end as offer
    from app_private.project_capacity_cases c join app_private.work_pipelines p on p.id=c.pipeline_id and p.organization_id=c.organization_id
    join next_auth.users u on u.id=c.person where c.organization_id=tenant and c.recipient=viewer and c.resolution is null
      and c.expires_at>statement_timestamp() and app_private.work_role(tenant,viewer,c.pipeline_id)='leader'
      and app_private.work_role(tenant,c.person,c.pipeline_id)='member'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'person',person_name,'pipeline',board_name,'category',category,'at',created_at)||
    case when category='free' then jsonb_build_object('offer',offer-'revision',
      'reference',md5(jsonb_build_array(id,person_name,offer)::text))
      else jsonb_build_object('facts',app_private.capacity_summary(tenant,person,pipeline_id)) end
    order by created_at desc),'[]') from entries where category='overload' or offer is not null
$$;

create function app_private.project_capacity(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  j app_private.slack_delivery_jobs; subject uuid; board uuid; topic text; selection uuid[];
  changed app_private.work_items;
  c app_private.project_capacity_cases; action_name text:=p_input->>'resolution';
  request uuid:=(p_input->>'requestId')::uuid; offer jsonb; person_name text; result jsonb;
  ignored constant jsonb:='{"state":"ignored"}';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  if not app_private.project_allowed(p_org,array['panel','read','write']) then raise sqlstate 'PT403'; end if;
  if p_actor is null then
    select * into j from app_private.slack_delivery_jobs where organization_id=p_org and id=(p_input->>'job')::uuid for update;
    if not found or j.lease_id is distinct from (p_input->>'lease')::uuid or j.project_actor is not null
      or j.question->>'kind' not in ('ambient','direct','mention','thread_reply') then return ignored; end if;
    topic:=case j.question->>'text' when 'Relato de sobrecarga' then 'overload' when 'Fila livre' then 'free' end;
    subject:=app_private.order_sender(p_org,j.id,j.lease_id);
    if topic is null or subject is null or not app_private.project_process_access(j,subject,null) then return ignored; end if;
    update app_private.slack_delivery_jobs set project_actor=subject where id=j.id;
    if j.question->>'kind'<>'direct' then
      selection:=array(select g.pipeline_id from app_private.project_slack_channels g where g.organization_id=p_org
        and g.team_id=j.team_id and g.channel_id=j.question->>'channel' and g.allow_progress
        and g.authorized_at<=to_timestamp((j.question->>'ts')::double precision)
        and g.pipeline_id=any(app_private.slack_project_scope(j.id,subject,false)));
    end if;
    selection:=array(select p.pipeline_id from app_private.work_participants p
      where p.organization_id=p_org and p.user_id=subject and p.role='member'
        and (selection is null or p.pipeline_id=any(selection))
        and app_private.work_role(p_org,subject,p.pipeline_id)='member'
        and (topic='overload' or exists(select from app_private.capacity_tasks t where t.organization_id=p_org and t.pipeline_id=p.pipeline_id
          and t.assignee_id=subject and t.done))
      order by p.pipeline_id);
    if cardinality(selection)<>1 then return ignored; end if;
    board:=selection[1];

    perform app_private.open_capacity_case(p_org,subject,board,topic,topic||'/'||(j.received_at at time zone 'America/Sao_Paulo')::date);

    return '{"state":"recorded"}';
  end if;
  if p_input->>'action' is distinct from 'capacity' or p_input->>'channel' is distinct from 'panel' or request is null
    or action_name is null or action_name not in ('assign','dismiss','reviewed') then raise sqlstate 'PT400'; end if;
  select * into c from app_private.project_capacity_cases where organization_id=p_org and id=(p_input->>'id')::uuid
    and recipient=p_actor for update;
  if not found or app_private.work_role(p_org,p_actor,c.pipeline_id) is distinct from 'leader'
    or app_private.work_role(p_org,c.person,c.pipeline_id) is distinct from 'member' then raise sqlstate 'PT403'; end if;
  result:=jsonb_build_object('id',c.id,'state','answered');
  if c.request_id=request and c.resolution=action_name then return result; end if;
  if c.resolution is not null or c.expires_at<=clock_timestamp() or exists(
    select from app_private.project_capacity_cases x where x.organization_id=p_org and x.recipient=p_actor and x.request_id=request
  ) then raise sqlstate 'PT409'; end if;
  if (action_name='reviewed')<>(c.category='overload') then raise sqlstate 'PT400'; end if;
  if c.category='free' then
    offer:=app_private.capacity_offer(p_org,c.person,c.pipeline_id);
    select coalesce(nullif(name,''),'Participante') into person_name from next_auth.users where id=c.person;
    if offer is null or p_input->>'reference' is distinct from md5(jsonb_build_array(c.id,person_name,offer)::text)
      then raise sqlstate 'PT409'; end if;
  end if;
  update app_private.project_capacity_cases set resolution=action_name,resolved_at=clock_timestamp(),request_id=request where id=c.id;
  if action_name='assign' then
    -- O líder de Vídeo pode definir o responsável sem editar ou abrir a oferta de Copywriting.
    update app_private.work_items set assignee_id=c.person,version=version+1 where organization_id=p_org and pipeline_id=c.pipeline_id
      and id=(offer->>'itemId')::uuid and version=(offer->>'version')::int and assignee_id is null and not archived
      returning * into changed;
    if not found then raise sqlstate 'PT409'; end if;
    insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
      select p_org,changed.id,changed.version,p_actor,changed.stage_id,changed.stage_id,t.stage,false,to_jsonb(changed)-'organization_id'
        from app_private.capacity_tasks t where t.organization_id=p_org and t.id=changed.id and not t.done
          and t.board_version=(offer->>'boardVersion')::int;
    if not found then raise sqlstate 'PT409'; end if;
    insert into app_private.project_guidance_applications(organization_id,item_id,item_version,actor_id,assignee_id,applied_events)
      values(p_org,changed.id,changed.version,p_actor,c.person,array(select jsonb_array_elements_text(offer->'revision')::uuid));
  end if;
  update app_private.project_notices set cancelled_at=clock_timestamp() where organization_id=p_org and event_key='capacidade/'||c.id;
  return result;
end $$;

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
    or (n.kind='capacity' and exists(select from app_private.project_capacity_cases c
      where c.organization_id=n.organization_id and c.recipient=n.recipient and c.pipeline_id=p.id
        and n.event_key='capacidade/'||c.id and c.resolution is null and c.expires_at>statement_timestamp()
        and app_private.work_role(c.organization_id,c.recipient,p.id)='leader'
        and app_private.work_role(c.organization_id,c.person,p.id)='member'
        and (c.category='overload' or app_private.capacity_offer(c.organization_id,c.person,p.id) is not null)))
    or (n.kind not in ('decision','capacity') and i.assignee_id=n.recipient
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
    ($old$  if op='list' then$old$,$new$  if op='capacity' then return app_private.project_capacity(p_org,p_actor,p_input); end if;
  if op='list' then$new$),
    ($old$'canWrite',can_write,'entries'$old$,$new$'canWrite',can_write,'capacity',app_private.capacity_feed(p_org,p_actor),'entries'$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

revoke all on function app_private.capacity_blocked(uuid,uuid),
  app_private.capacity_offer(uuid,uuid,uuid),
  app_private.capacity_summary(uuid,uuid,uuid),
  app_private.open_capacity_case(uuid,uuid,uuid,text,text),
  app_private.track_capacity(),
  app_private.capacity_feed(uuid,uuid),
  app_private.project_capacity(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.capacity_blocked(uuid,uuid),
  app_private.capacity_offer(uuid,uuid,uuid),
  app_private.capacity_summary(uuid,uuid,uuid),
  app_private.open_capacity_case(uuid,uuid,uuid,text,text),
  app_private.track_capacity(),
  app_private.capacity_feed(uuid,uuid),
  app_private.project_capacity(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
