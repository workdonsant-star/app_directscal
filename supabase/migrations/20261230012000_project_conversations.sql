-- A conversa é uma projeção descartável. Mantém referências e versões, sem o texto privado do pedido.
alter table app_private.project_intents add column conversation_saved boolean not null default false;
create table app_private.project_turns (
  organization_id uuid not null,
  actor_id uuid not null,
  agent text not null default 'projetos' check(agent='projetos'),
  thread_id uuid not null, request_id uuid not null,
  offer_id uuid not null, batch_id uuid,
  kind text not null check(kind in ('answered','simulated','prepared','refresh','open')),
  versions jsonb not null check(jsonb_typeof(versions)='array'),
  read_at timestamptz not null,
  stored_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,request_id),
  foreign key(organization_id,actor_id) references public.organization_members(organization_id,user_id) on delete cascade,
  foreign key(organization_id,offer_id) references app_private.work_items on delete cascade,
  foreign key(organization_id,batch_id) references app_private.work_items on delete cascade
);
create index project_turns_topic on app_private.project_turns(organization_id,actor_id,thread_id,stored_at desc);
create index project_turns_expiry on app_private.project_turns(stored_at);
alter table app_private.project_turns enable row level security;
revoke all on app_private.project_turns from public,anon,authenticated,service_role;
grant select,insert,delete on app_private.project_turns to service_role;

create function app_private.expire_project_turns()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  delete from app_private.project_turns t using (
    select organization_id,request_id from app_private.project_turns
      where stored_at<=statement_timestamp()-interval '30 days' order by stored_at limit 1000
  ) expired where (t.organization_id,t.request_id)=(expired.organization_id,expired.request_id);
  return new;
end $$;
create trigger expire_project_turns after insert or update on app_private.project_worker_runs
  for each row when(new.worker='schedule') execute function app_private.expire_project_turns();
revoke all on function app_private.expire_project_turns() from public,anon,authenticated;
grant execute on function app_private.expire_project_turns() to service_role;

create function app_private.project_conversation(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  thread uuid:=(p_input->>'threadId')::uuid;
  request uuid:=(p_input->>'requestId')::uuid;
  target uuid:=(p_input->>'offerId')::uuid;
  selected uuid:=(p_input->>'batchId')::uuid;
  operation text:=p_input->>'kind';
  prior app_private.project_turns;
  repeated app_private.project_turns;
  topic jsonb;
  topics jsonb;
  cutoff timestamptz:=statement_timestamp()-interval '30 days';
begin
  if action is null or action not in ('list','read','append','forget') then raise sqlstate 'PT400'; end if;
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||'/'||p_actor::text,853));
  delete from app_private.project_turns where organization_id=p_org and actor_id=p_actor and stored_at<=cutoff;
  if action='forget' then
    delete from app_private.project_turns where organization_id=p_org and actor_id=p_actor and thread_id=thread;
    return jsonb_build_object('removed',true);
  end if;
  if not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  with recent as (
    select distinct on(t.thread_id) t.* from app_private.project_turns t
      where t.organization_id=p_org and t.actor_id=p_actor and t.agent='projetos'
        and (thread is null or t.thread_id=thread)
      order by t.thread_id,t.stored_at desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('threadId',t.thread_id,'offerId',o.id,'title',o.title,
    'batch',b.batch,'batchId',b.id,'at',t.stored_at,'kind',t.kind) order by t.stored_at desc),'[]')
    into topics from recent t join app_private.work_items o on o.organization_id=p_org and o.id=t.offer_id
    left join app_private.work_items b on b.organization_id=p_org and b.id=t.batch_id
    where not o.archived and o.kind='offer' and app_private.work_role(p_org,p_actor,o.pipeline_id) is not null
      and (t.batch_id is null or (not b.archived and b.offer_id=o.id and b.task_type='creative_batch'
        and app_private.work_role(p_org,p_actor,b.pipeline_id) is not null));
  if action='list' then return jsonb_build_object('topics',topics); end if;
  if thread is not null and jsonb_array_length(topics)=0 then raise sqlstate 'PT403'; end if;
  if action='append' then
    if target is null or request is null or not exists(select from app_private.work_items i where i.organization_id=p_org
      and i.id=target and i.kind='offer' and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null)
      then raise sqlstate 'PT403'; end if;
    if selected is not null and not exists(select from app_private.work_items i where i.organization_id=p_org
      and i.id=selected and i.task_type='creative_batch' and not i.archived and i.offer_id=target
      and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null) then raise sqlstate 'PT403'; end if;
    if thread is null then
      select v into topic from jsonb_array_elements(topics) v where (v->>'offerId')::uuid=target
        and (v->>'batchId')::uuid is not distinct from selected limit 1;
      thread:=coalesce((topic->>'threadId')::uuid,gen_random_uuid());
    else
      topic:=topics->0;
      if (topic->>'offerId')::uuid<>target or (topic->>'batchId')::uuid is distinct from selected
        then raise sqlstate 'PT409'; end if;
    end if;
    select * into repeated from app_private.project_turns where organization_id=p_org and request_id=request;
    if found then
      if repeated.actor_id<>p_actor then raise sqlstate 'PT403'; end if;
      if repeated.thread_id<>thread or repeated.kind<>operation then raise sqlstate 'PT409'; end if;
    else
      if operation in ('answered','simulated','prepared') then
        update app_private.project_intents set conversation_saved=true where organization_id=p_org and request_id=request
          and actor_id=p_actor and not conversation_saved and outcome->>'status'=operation
          and (outcome->>'offerId')::uuid=target;
        if not found then raise sqlstate 'PT409'; end if;
      elsif exists(select from app_private.project_intents where organization_id=p_org and request_id=request)
        or exists(select from app_private.project_executions where organization_id=p_org and request_id=request)
        then raise sqlstate 'PT409'; end if;
      if exists(select from app_private.project_turns t where t.organization_id=p_org and t.actor_id=p_actor
        and t.thread_id=thread and t.read_at>(p_input->>'readAt')::timestamptz) then raise sqlstate 'PT409'; end if;
      insert into app_private.project_turns(organization_id,actor_id,thread_id,request_id,offer_id,batch_id,kind,versions,read_at)
        values(p_org,p_actor,thread,request,target,selected,operation,p_input->'versions',(p_input->>'readAt')::timestamptz);
    end if;
  end if;
  select * into prior from app_private.project_turns t where t.organization_id=p_org and t.actor_id=p_actor
    and t.thread_id=thread and (action='read' or (t.request_id<>request and
      (repeated.stored_at is null or t.stored_at<repeated.stored_at))) order by t.stored_at desc limit 1;
  return jsonb_build_object('threadId',thread,'previous',prior.versions,'history',(select coalesce(jsonb_agg(
    jsonb_build_object('requestId',r.request_id,'kind',r.kind,'at',r.stored_at) order by r.stored_at),'[]')
    from (select * from app_private.project_turns where organization_id=p_org and actor_id=p_actor
      and thread_id=thread order by stored_at desc limit 50) r));
end $$;
revoke all on function app_private.project_conversation(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_conversation(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
