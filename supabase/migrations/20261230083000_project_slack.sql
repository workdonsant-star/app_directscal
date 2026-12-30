-- Autorizações positivas por workspace, canal e esteira. DM não é um canal compartilhado.
create table app_private.project_slack_channels (
  organization_id uuid not null, team_id text not null, channel_id text not null check(channel_id~'^[CG][A-Z0-9]+$'),
  pipeline_id uuid not null, grantor uuid not null, allow_orders boolean not null default false,
  authorized_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,team_id,channel_id,pipeline_id),
  foreign key(organization_id,pipeline_id) references app_private.work_pipelines on delete cascade,
  foreign key(grantor) references public.organization_members(id) on delete cascade
);
alter table app_private.project_slack_channels enable row level security;
revoke all on app_private.project_slack_channels from public,anon,authenticated,service_role;
grant select,insert,update,delete on app_private.project_slack_channels to service_role;

create function app_private.project_slack_channel(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid;
  target uuid:=(p_input->>'pipeline')::uuid;
  team text:=p_input->>'team';
  room text:=p_input->>'channel';
  op text:=p_input->>'action';
begin
  select id into owner_id from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if room is null or room!~'^[CG][A-Z0-9]+$' or team is null or target is null or
    op is null or op not in ('allow','revoke') then raise sqlstate 'PT400'; end if;
  if op='revoke' then
    delete from app_private.project_slack_channels where organization_id=p_org and team_id=team
      and channel_id=room and pipeline_id=target;
    return 'false'::jsonb;
  end if;
  if not app_private.project_allowed(p_org,array['panel','read','contact','integration'])
    or not exists(select from app_private.slack_installations s where s.team_id=team and s.organization_id=p_org and s.revoked_at is null)
    or app_private.work_role(p_org,p_actor,target) is distinct from 'owner' then raise sqlstate 'PT403'; end if;
  insert into app_private.project_slack_channels(organization_id,team_id,channel_id,pipeline_id,grantor,allow_orders)
    values(p_org,team,room,target,owner_id,p_input->'orders' is not distinct from 'true'::jsonb)
    on conflict(organization_id,team_id,channel_id,pipeline_id) do update set grantor=excluded.grantor,
      allow_orders=excluded.allow_orders,authorized_at=clock_timestamp();
  return 'true'::jsonb;
end $$;

-- Autorizar um canal não libera eventos anteriores, nem quando chegam na mesma transação.
alter table app_private.slack_delivery_jobs alter column received_at set default clock_timestamp(),
  add column project_actor uuid, add column project_scope uuid[];
grant update(project_actor,project_scope) on app_private.slack_delivery_jobs to service_role;

create function app_private.slack_project_scope(p_job uuid,p_actor uuid,p_orders boolean) returns uuid[]
language sql stable security invoker set search_path='' as $$
  select array_agg(c.pipeline_id order by c.pipeline_id)
    from app_private.slack_delivery_jobs j
    join app_private.project_slack_channels c on c.organization_id=j.organization_id and c.team_id=j.team_id
      and c.channel_id=j.question->>'channel' and c.authorized_at<=j.received_at
    join public.organization_members m on m.id=c.grantor and m.organization_id=c.organization_id and m.role='cliente'
    where j.id=p_job and (not p_orders or c.allow_orders)
      and app_private.work_role(j.organization_id,p_actor,c.pipeline_id) is not null
      and not exists(select from public.organization_members z where z.user_id=m.user_id and z.role='superadmin')
$$;

-- Uma resposta só pode atingir a revisão da DM confirmada para esta mesma conta.
create function app_private.slack_project_decision(p_job uuid,p_actor uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('id',d.id,'revision',split_part(n.event_key,'/',3)::int,'version',d.item_version)
    from app_private.slack_delivery_jobs incoming
    join app_private.slack_delivery_jobs original on original.organization_id=incoming.organization_id
      and original.team_id=incoming.team_id and original.status='concluido' and original.question->>'kind'='aviso'
      and original.delivered_ts=incoming.question->>'threadTs' and original.reply->>'channel'=incoming.question->>'channel'
      and original.question->>'userId'=incoming.question->>'userId'
    join app_private.project_notices n on n.organization_id=original.organization_id and n.job_id=original.id
      and n.kind='decision' and n.channel='slack' and n.recipient=p_actor
    join app_private.project_decisions d on d.organization_id=n.organization_id and d.item_id=n.item_id
      and n.event_key like 'decisao/'||d.id||'/%'
    where incoming.id=p_job and incoming.question->>'kind'='direct'
      and incoming.question->>'channel' ~ '^D[A-Z0-9]+$'
$$;

create or replace function app_private.order_sender(p_org uuid,p_job uuid,p_lease uuid) returns uuid
language sql security invoker set search_path='' as $$
  select l.user_id from app_private.slack_delivery_jobs j
    join app_private.slack_installations s on s.organization_id=j.organization_id and s.team_id=j.team_id and s.revoked_at is null
    join app_private.slack_identity_links l on l.organization_id=j.organization_id and l.slack_team_id=j.team_id
      and l.slack_user_id=j.question->>'userId'
    join public.organization_members m on m.user_id=l.user_id and m.organization_id=j.organization_id
    where j.organization_id=p_org and j.id=p_job and j.lease_id=p_lease and j.lease_until>clock_timestamp()
      and j.status='processando' and j.question->>'teamId'=j.team_id
      and (j.project_actor is null or j.project_actor=l.user_id)
      and ((j.question->>'kind'='direct' and j.question->>'channel' ~ '^D[A-Za-z0-9]+$')
        or (j.question->>'kind'='mention' and j.question->>'threadTs' is not null
          and app_private.slack_project_scope(j.id,l.user_id,false) is not null))
      and m.role in ('cliente','admin') and not exists(select from public.organization_members
        where user_id=l.user_id and role='superadmin')
$$;

create function app_private.project_slack_input(p_org uuid,p_job uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j app_private.slack_delivery_jobs;
begin
  update app_private.slack_delivery_jobs set project_actor=p_actor,
    project_scope=app_private.slack_project_scope(p_job,p_actor,false)
    where organization_id=p_org and id=p_job returning * into strict j;
  return jsonb_build_object('actorId',p_actor,'message',j.question->>'text','pipelines',j.project_scope,
    'decision',app_private.slack_project_decision(p_job,p_actor));
end $$;

create function app_private.check_project_slack() returns trigger
language plpgsql security invoker set search_path='' as $$
declare j app_private.slack_delivery_jobs; permitted uuid[];
begin
  if tg_table_name='slack_delivery_jobs' then
    if old.project_actor is null then return new; end if;
    if app_private.order_sender(old.organization_id,old.id,old.lease_id) is distinct from old.project_actor
      or not app_private.project_allowed(old.organization_id,array['panel','read','integration','contact'])
      or (old.project_scope is not null and not coalesce(app_private.slack_project_scope(old.id,old.project_actor,false) @> old.project_scope,false))
      or exists(select from app_private.project_intents intent
        where intent.organization_id=old.organization_id and intent.request_id=old.id and intent.conversation_saved
          and not exists(select from app_private.project_turns active where active.organization_id=old.organization_id
            and active.request_id=old.id and active.actor_id=old.project_actor))
      or exists(select from app_private.project_turns t
        join app_private.work_items i on i.organization_id=t.organization_id and i.id=t.offer_id
        where t.organization_id=old.organization_id and t.request_id=old.id and
          (i.archived or app_private.work_role(t.organization_id,t.actor_id,i.pipeline_id) is null
             or exists(select from jsonb_array_elements(t.versions) v
               left join app_private.work_items w on w.organization_id=t.organization_id and w.id=(v->>'id')::uuid
               where w.id is null or w.archived or w.version<>(v->>'version')::int or app_private.work_role(t.organization_id,t.actor_id,w.pipeline_id) is null)))
      then raise sqlstate 'PT403'; end if;
    return new;
  end if;
  select * into j from app_private.slack_delivery_jobs where organization_id=new.organization_id and id=new.request_id;
  if not found then return new; end if;
  if j.project_actor is distinct from new.actor_id or app_private.order_sender(j.organization_id,j.id,j.lease_id) is distinct from new.actor_id
    then raise sqlstate 'PT403'; end if;
  if j.question->>'kind'='mention' then
    permitted:=app_private.slack_project_scope(j.id,new.actor_id,true);
    if not coalesce(new.pipeline_id=any(permitted),false) or not exists(select from app_private.work_items
      where organization_id=j.organization_id and id=new.offer_id and pipeline_id=any(permitted)) then raise sqlstate 'PT403'; end if;
  end if;
  return new;
end $$;

create trigger check_project_slack_reply before update of send_started_at on app_private.slack_delivery_jobs
  for each row when (old.send_started_at is null and new.send_started_at is not null) execute function app_private.check_project_slack();
create trigger check_project_slack_order before insert on app_private.project_orders
  for each row when (new.channel='slack') execute function app_private.check_project_slack();
create trigger check_project_slack_batch before update of writing on app_private.project_batch_positions
  for each row when (new.automatic and new.writing) execute function app_private.check_project_slack();
revoke all on function app_private.project_slack_channel(uuid,uuid,jsonb),app_private.slack_project_scope(uuid,uuid,boolean),
  app_private.slack_project_decision(uuid,uuid),app_private.project_slack_input(uuid,uuid,uuid),
  app_private.check_project_slack() from public,anon,authenticated;
grant execute on function app_private.project_slack_channel(uuid,uuid,jsonb),app_private.slack_project_scope(uuid,uuid,boolean),
  app_private.slack_project_decision(uuid,uuid),app_private.project_slack_input(uuid,uuid,uuid),
  app_private.check_project_slack() to service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_order(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$return (select jsonb_build_object('actorId',sender,'message',j.question->>'text') from app_private.slack_delivery_jobs j
        where j.organization_id=p_org and j.id=request);$old$,$new$return app_private.project_slack_input(p_org,request,sender);$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_order'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_decisions(uuid,uuid,jsonb)'::regprocedure);
  anchor text; replacement text;
begin
  for anchor,replacement in values
    ($old$if op<>'respond' or author is distinct from p_actor or not app_private.project_allowed$old$,$new$if op<>'respond' or author is distinct from p_actor or
      app_private.slack_project_decision(request,p_actor) is distinct from jsonb_build_object(
        'id',ref,'revision',(p_input->>'revision')::int,'version',(p_input->>'version')::int)
      or not app_private.project_allowed$new$)
  loop
    if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Referência divergente em project_decisions'; end if;
    definition:=replace(definition,anchor,replacement);
  end loop;
  execute definition;
end $migration$;
