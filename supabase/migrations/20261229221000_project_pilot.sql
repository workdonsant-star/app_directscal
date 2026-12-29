-- A ausência de concessão nunca habilita o Gestor. A operação e o dono
-- versionam camadas diferentes da mesma política, sem sobrescrever a outra.
create table app_private.project_pilots (
  organization_id uuid primary key references public.organizations on delete cascade,
  revision integer not null check (revision > 0),
  granted text[] not null default '{}',
  blocked text[] not null default '{}',
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  check (granted <@ array['panel','read','write','contact','integration']),
  check (blocked <@ array['panel','read','write','contact','integration'])
);
alter table app_private.project_pilots enable row level security;
revoke all on app_private.project_pilots from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_pilots to service_role;

create function app_private.project_pilot(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy app_private.project_pilots;
  admin boolean := p_input->>'mode'='admin';
  flags text[];
begin
  if p_input->>'mode' is null or p_input->>'mode' not in ('admin','owner') then raise sqlstate 'PT400'; end if;
  if admin then
    perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
    if not found then raise sqlstate 'PT403'; end if;
    if not exists (select from public.organization_members where organization_id=p_org and role='cliente')
      then raise sqlstate 'PT404'; end if;
  else
    perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
    if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
      then raise sqlstate 'PT403'; end if;
  end if;
  if p_input ? 'flags' then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,852));
    select * into policy from app_private.project_pilots where organization_id=p_org for update;
    if coalesce(policy.revision,0) is distinct from (p_input->>'revision')::integer then raise sqlstate 'PT409'; end if;
    flags := array(select jsonb_array_elements_text(p_input->'flags'));
    if not admin and policy.revision is null then raise sqlstate 'PT403'; end if;
    insert into app_private.project_pilots(organization_id,revision,granted,blocked,updated_by)
      values(p_org,coalesce(policy.revision,0)+1,case when admin then flags else policy.granted end,
        case when admin then coalesce(policy.blocked,'{}') else flags end,p_actor)
      on conflict(organization_id) do update set revision=excluded.revision,granted=excluded.granted,
        blocked=excluded.blocked,updated_by=p_actor,updated_at=clock_timestamp()
      returning * into policy;
  else
    select * into policy from app_private.project_pilots where organization_id=p_org;
  end if;
  return jsonb_build_object('revision',coalesce(policy.revision,0),'granted',coalesce(policy.granted,'{}'),
    'blocked',coalesce(policy.blocked,'{}'));
end $$;

create function app_private.project_allowed(p_org uuid,needed text[])
returns boolean language plpgsql security invoker set search_path='' as $$
declare permitted boolean;
begin
  select granted @> needed and not blocked && needed into permitted
    from app_private.project_pilots where organization_id=p_org for share;
  return coalesce(permitted,false);
end $$;

-- Preserva versões, relógios, cotas e grants. Cada ponto de inserção precisa
-- existir uma única vez. migration-state.mjs confere os quatro corpos finais.
do $migration$
declare
  entry record;
  source text;
begin
  for entry in select * from (values
    ('project_settings(uuid,uuid,jsonb)', $old$if action in ('schedule','repeat') then$old$,
     $new$if not app_private.project_allowed(p_org,case
    when action='list' then array['panel','read']
    when action in ('stop','cancel') then array['panel','read','write']
    else array['panel','read','write','contact','integration'] end) then raise sqlstate 'PT403'; end if;
  if action in ('schedule','repeat') then$new$),
    ('schedule_projects()', $old$where state='agendado' and scheduled_at<=tick$old$,
     $new$where state='agendado' and scheduled_at<=tick
    and app_private.project_allowed(organization_id,array['read','write','contact','integration'])$new$),
    ('project_contact_context(uuid,uuid,boolean)', $old$select eligible.* into e from app_private.project_contacts c$old$,
     $new$if not app_private.project_allowed(j.organization_id,array['read','write','contact','integration']) then return cancelled; end if;
 select eligible.* into e from app_private.project_contacts c$new$),
    ('project_reply(uuid,uuid,boolean)', $old$if not p_active then return ''; end if;$old$,
     $new$if not app_private.project_allowed(j.organization_id,array['read','write','contact','integration']) then
   return case when p_active then '' else 'paused' end;
 end if;
 if not p_active then return ''; end if;$new$)
  ) as guards(signature,anchor,replacement) loop
    source := pg_get_functiondef(('app_private.'||entry.signature)::regprocedure);
    if cardinality(string_to_array(source,entry.anchor))<>2 then
      raise exception 'Versão incompatível de %', entry.signature;
    end if;
    execute replace(source,entry.anchor,entry.replacement);
  end loop;
end $migration$;

-- A entrega pode ter sido preparada por outro consumidor antes da pausa.
-- Conferir também respostas de uma thread, inclusive as já persistidas.
create function app_private.check_project_send() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (new.question->>'kind'='projeto' or
      (new.question->>'kind'='direct' and new.question ? 'threadTs' and exists (
        select from app_private.project_contacts c join app_private.slack_delivery_jobs sent on sent.id=c.job_id
        where c.organization_id=new.organization_id and sent.organization_id=new.organization_id
          and sent.team_id=new.team_id and sent.delivered_ts=new.question->>'threadTs'
          and sent.reply->>'channel'=new.question->>'channel'
          and sent.question->>'userId'=new.question->>'userId'
      ))) and not app_private.project_allowed(new.organization_id,array['read','write','contact','integration'])
    then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger check_project_send before update of send_started_at on app_private.slack_delivery_jobs
  for each row when (old.send_started_at is null and new.send_started_at is not null)
  execute function app_private.check_project_send();

revoke all on function app_private.project_pilot(uuid,uuid,jsonb),app_private.project_allowed(uuid,text[]),
  app_private.check_project_send() from public,anon,authenticated;
grant execute on function app_private.project_pilot(uuid,uuid,jsonb),app_private.project_allowed(uuid,text[]),
  app_private.check_project_send() to service_role;
notify pgrst,'reload schema';
