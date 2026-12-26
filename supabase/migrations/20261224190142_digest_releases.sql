-- Simulação privada do dono. Nenhuma permissão de painel é concedida ao destinatário.
create table app_private.digest_readers (
  organization_id uuid not null,
  owner_id uuid not null,
  recipient_id uuid not null,
  enabled boolean not null default true,
  primary key (organization_id,owner_id,recipient_id),
  foreign key (organization_id,owner_id) references public.organization_members(organization_id,user_id) on delete cascade,
  foreign key (organization_id,recipient_id) references public.organization_members(organization_id,user_id) on delete cascade
);
create table app_private.digest_releases (
  organization_id uuid not null,
  owner_id uuid not null,
  recipient_id uuid not null,
  period text not null,
  zone text not null check (zone in ('America/Sao_Paulo','UTC')),
  created_at timestamptz not null default clock_timestamp(),
  status text not null check (status in ('Na fila','Entregue','Lido')),
  records jsonb not null check (jsonb_typeof(records)='array'),
  primary key (organization_id,owner_id,recipient_id,period,zone),
  foreign key (organization_id,owner_id,recipient_id)
    references app_private.digest_readers on delete cascade
);
alter table app_private.digest_readers enable row level security;
alter table app_private.digest_releases enable row level security;
revoke all on app_private.digest_readers,app_private.digest_releases from public,anon,authenticated,service_role;
grant select,insert on app_private.digest_readers,app_private.digest_releases to service_role;
grant update(enabled) on app_private.digest_readers to service_role;
grant update(status) on app_private.digest_releases to service_role;

create function app_private.digest_release(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  target uuid := (p_input->>'recipient')::uuid;
  op text := p_input->>'action';
  tz text := p_input->>'zone';
  bucket text := p_input->>'period';
  first_day date;
  next_day date;
  since_at timestamptz;
  until_at timestamptz;
  allowed boolean;
  snapshot app_private.digest_releases;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found then raise sqlstate 'PT403'; end if;
  perform from public.organization_members where organization_id=p_org and user_id=target and role in ('admin','cliente') for share;
  if not found or exists(select from public.organization_members where user_id in (target,p_actor) and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if op='access' then
    return jsonb_build_object('enabled',not exists(select from app_private.digest_readers
      where organization_id=p_org and owner_id=p_actor and recipient_id=target and not enabled));
  end if;
  if tz not in ('America/Sao_Paulo','UTC') or bucket !~ '^20[0-9]{2}-[0-9]{2}(-[0-9]{2})?$'
    or op not in ('preview','queue','deliver','open','revoke','restore','ask') then raise sqlstate 'PT400'; end if;
  first_day := (case when length(bucket)=7 then bucket||'-01' else bucket end)::date;
  next_day := case when length(bucket)=7 then (first_day + interval '1 month')::date else first_day+1 end;
  since_at := first_day::timestamp at time zone tz;
  until_at := next_day::timestamp at time zone tz;
  if since_at > clock_timestamp() then raise sqlstate 'PT400'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text||p_actor::text||target::text,88));
  if op in ('restore','revoke','queue') then
    insert into app_private.digest_readers values(p_org,p_actor,target,op<>'revoke')
      on conflict (organization_id,owner_id,recipient_id) do update set enabled=excluded.enabled where op<>'queue';
  end if;
  select enabled into allowed from app_private.digest_readers
    where organization_id=p_org and owner_id=p_actor and recipient_id=target;
  if allowed is false then
    if op not in ('revoke','preview') then raise sqlstate 'PT403'; end if;
    return jsonb_build_object('enabled',false);
  end if;

  select * into snapshot from app_private.digest_releases where organization_id=p_org and owner_id=p_actor
    and recipient_id=target and period=bucket and zone=tz;
  if not found then
    if op not in ('preview','restore','queue') then raise sqlstate 'PT409'; end if;
    if op='queue' and until_at>clock_timestamp() then raise sqlstate 'PT409'; end if;
    with evidence as (
      select distinct on (e.item_id) e.item_id::text as id, e.recorded_at as at, 'Produção' as source,
        'Concluída' as status, e.snapshot->>'title' as title
      from app_private.work_events e where e.organization_id=p_org and e.snapshot->>'kind'='task'
        and e.completed and e.previous_stage is distinct from e.current_stage
        and e.recorded_at>=since_at and e.recorded_at<until_at
      order by e.item_id,e.recorded_at,e.version
    ), combined as (
      select * from evidence
      union all
      select r.id::text,r.confirmed_at,'Rotina',r.status,f.title
      from app_private.manual_action_point_reports r join app_private.manual_action_point_followups f
        on f.organization_id=r.organization_id and f.id=r.followup_id
      where r.organization_id=p_org and r.confirmed_at>=since_at and r.confirmed_at<until_at
      union all
      select c.id::text,m.created_at,'Projeto',c.decision,i.title
      from app_private.project_contacts c join app_private.work_items i on i.organization_id=c.organization_id and i.id=c.item_id
      join app_private.work_comments m on m.organization_id=c.organization_id and m.item_id=c.item_id
        and m.author_id='00000000-0000-4000-8000-000000000008' and m.id=c.comment_id
      where c.organization_id=p_org and c.state in ('registrado','supervisão por bloqueio')
        and m.created_at>=since_at and m.created_at<until_at
    )
    select coalesce(jsonb_agg(to_jsonb(r) order by r.at,r.id),'[]') into snapshot.records from combined r;
    if op='queue' then
      insert into app_private.digest_releases(organization_id,owner_id,recipient_id,period,zone,status,records)
        values(p_org,p_actor,target,bucket,tz,'Na fila',snapshot.records) returning * into snapshot;
    end if;
  elsif op='ask' and snapshot.status<>'Lido' or op='open' and snapshot.status='Na fila' then
    raise sqlstate 'PT409';
  elsif op='deliver' and snapshot.status='Na fila' or op='open' and snapshot.status='Entregue' then
    update app_private.digest_releases set status=case when op='deliver' then 'Entregue' else 'Lido' end
      where organization_id=p_org and owner_id=p_actor and recipient_id=target and period=bucket and zone=tz
      returning * into snapshot;
  end if;
  return jsonb_build_object('enabled',true,'closed',until_at<=clock_timestamp(),'created',snapshot.created_at,
    'status',snapshot.status,'records',snapshot.records);
end $$;
revoke all on function app_private.digest_release(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.digest_release(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
