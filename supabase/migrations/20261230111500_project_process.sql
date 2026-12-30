-- Uma versão liberada para o painel não pode ser citada automaticamente em todos os canais.
create table app_private.project_process_sources (
  organization_id uuid not null, team_id text not null, room text not null check(room='direct' or room~'^[CG][A-Z0-9]+$'),
  pipeline_id uuid not null, version_id uuid not null references public.management_asset_versions(id) on delete cascade,
  grantor uuid not null references public.organization_members(id) on delete cascade, granted_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,team_id,room,pipeline_id,version_id),
  foreign key(organization_id,pipeline_id) references app_private.work_pipelines on delete cascade
);
create table app_private.project_process_answers (
  organization_id uuid not null, team_id text not null, channel_id text not null, message_ts text not null,
  job_id uuid not null unique references app_private.slack_delivery_jobs(id) on delete cascade,
  actor_id uuid not null, binding uuid not null, installed_at timestamptz not null,
  chunk_id uuid, version_id uuid, consultation uuid[], recorded_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,team_id,channel_id,message_ts),
  check((chunk_id is null)=(version_id is null)),
  foreign key(organization_id,actor_id) references public.organization_members(organization_id,user_id) on delete cascade
);
alter table app_private.project_process_sources enable row level security;
alter table app_private.project_process_answers enable row level security;
revoke all on app_private.project_process_sources,app_private.project_process_answers from public,anon,authenticated,service_role;
grant select,insert,delete on app_private.project_process_sources to service_role;
grant select,insert on app_private.project_process_answers to service_role;

-- O canal não comprova a identidade de todos que o leem. Escopos individuais só valem na DM.
create function app_private.project_process_audience(tenant uuid,asset uuid,actor uuid,direct boolean)
returns boolean language plpgsql stable security invoker set search_path='' as $$
begin
  if not exists(select from public.management_asset_scopes s where s.organization_id=tenant
    and s.asset_id=asset and s.scope_type<>'organizacao') then return true; end if;
  return direct and exists(select from public.management_asset_scopes s
    join public.organization_members m on m.organization_id=s.organization_id and m.user_id=actor
    where s.organization_id=tenant and s.asset_id=asset and (
      (s.scope_type='papel' and s.role=m.role::text)
      or exists(select from public.organization_people p where p.organization_id=tenant and p.auth_user_id=actor
        and p.status='ativo' and ((s.scope_type='pessoa' and s.person_id=p.id) or
          (s.scope_type='setor' and exists(select from public.organization_sector_memberships r
             join public.organization_sectors b on b.organization_id=r.organization_id and b.id=r.sector_id and b.active
             where r.organization_id=tenant and r.person_id=p.id and r.sector_id=s.sector_id))))));
end $$;
revoke all on function app_private.project_process_audience(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function app_private.project_process_audience(uuid,uuid,uuid,boolean) to service_role;

create function app_private.project_process_access(j app_private.slack_delivery_jobs,person uuid,source_version uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  room_name text:=case when j.question->>'kind'='direct' then 'direct' else j.question->>'channel' end;
  reported timestamptz:=least(j.received_at,to_timestamp((j.question->>'ts')::double precision));
begin
  if person is null or app_private.order_sender(j.organization_id,j.id,j.lease_id) is distinct from person
    or not app_private.project_allowed(j.organization_id,array['panel','read','contact','integration']) then return false; end if;
  if room_name<>'direct' and not exists(select from app_private.project_slack_channels c where c.organization_id=j.organization_id
    and c.team_id=j.team_id and c.channel_id=room_name and c.authorized_at<=reported and c.allow_progress
    and c.pipeline_id=any(app_private.slack_project_scope(j.id,person,false))) then return false; end if;
  if source_version is null then return true; end if;
  return exists(
    select from app_private.project_process_sources g
      join public.organization_members m on m.id=g.grantor and m.organization_id=g.organization_id and m.role='cliente'
      join public.management_asset_versions v on v.organization_id=g.organization_id and v.id=g.version_id
      join public.management_assets a on a.organization_id=g.organization_id and a.id=v.asset_id
    where g.organization_id=j.organization_id and g.team_id=j.team_id and g.room=room_name and g.version_id=source_version
      and g.granted_at<=reported and a.status='publicado' and a.archived_at is null and a.current_published_version_id=v.id
      and v.published_at is not null and v.index_status='pronto'
      and app_private.project_process_audience(g.organization_id,a.id,person,room_name='direct')
      and app_private.work_role(g.organization_id,person,g.pipeline_id) is not null
      and (room_name='direct' or exists(select from app_private.project_slack_channels c
        where c.organization_id=g.organization_id and c.team_id=g.team_id and c.channel_id=g.room
          and c.pipeline_id=g.pipeline_id and c.allow_progress and c.authorized_at<=reported
          and c.pipeline_id=any(app_private.slack_project_scope(j.id,person,false)))));
end $$;

create function app_private.project_process(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  op text:=p_input->>'action'; team text:=p_input->>'team'; room_name text:=p_input->>'channel';
  version_ref uuid:=(p_input->>'versionId')::uuid; pipeline uuid:=(p_input->>'pipeline')::uuid;
  owner_id uuid; actor uuid; link_id uuid; installation timestamptz; j app_private.slack_delivery_jobs;
  text_query text:=btrim(p_input->>'question'); chunk uuid; saved app_private.project_process_answers;
  allowed uuid[];
  ignored constant jsonb:='{"state":"ignored"}'; stamp text;
begin
  if op in ('allow','revoke') then
    select id into owner_id from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
    if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin') then raise sqlstate 'PT403'; end if;
    if team is null or room_name is null or pipeline is null or version_ref is null or
       (room_name<>'direct' and room_name!~'^[CG][A-Z0-9]+$') then raise sqlstate 'PT400'; end if;
    if op='revoke' then
      delete from app_private.project_process_sources g where g.organization_id=p_org and g.team_id=team and g.room=room_name
        and g.pipeline_id=pipeline and g.version_id=version_ref;
      return 'false'::jsonb;
    end if;
    if not app_private.project_allowed(p_org,array['panel','read','contact','integration'])
      or app_private.work_role(p_org,p_actor,pipeline) is distinct from 'owner'
      or not exists(select from app_private.slack_installations s where s.organization_id=p_org and s.team_id=team and s.revoked_at is null)
      or (room_name<>'direct' and not exists(select from app_private.project_slack_channels c where c.organization_id=p_org
        and c.team_id=team and c.channel_id=room_name and c.pipeline_id=pipeline and c.allow_progress))
      or not exists(select from public.management_assets a join public.management_asset_versions v on a.current_published_version_id=v.id
        and a.id=v.asset_id and a.organization_id=v.organization_id where a.organization_id=p_org and v.id=version_ref
        and a.status='publicado' and a.archived_at is null and v.published_at is not null and v.index_status='pronto'
        and (room_name='direct' or app_private.project_process_audience(p_org,a.id,p_actor,false)))
      then raise sqlstate 'PT403'; end if;
    insert into app_private.project_process_sources(organization_id,team_id,room,pipeline_id,version_id,grantor)
      values(p_org,team,room_name,pipeline,version_ref,owner_id) on conflict do nothing;
    return 'true'::jsonb;
  end if;

  if p_actor is not null or op is null or op not in ('answer','filter') or
    (op='answer' and coalesce(length(text_query),0) not between 3 and 1900) then raise sqlstate 'PT400'; end if;
  select * into j from app_private.slack_delivery_jobs where id=(p_input->>'job')::uuid and organization_id=p_org for update;
  if not found or j.status<>'processando' or j.lease_id is distinct from (p_input->>'lease')::uuid or j.lease_until<=clock_timestamp()
    or j.question->>'kind' not in ('ambient','mention','direct','thread_reply') or (op='answer' and strpos(j.question->>'text',text_query)=0)
    then raise sqlstate 'PT403'; end if;
  if op='filter' then
    if jsonb_typeof(p_input->'versions') is distinct from 'array' or jsonb_array_length(p_input->'versions')>8
      then raise sqlstate 'PT400'; end if;
    select coalesce(array_agg(distinct v.id),'{}'::uuid[]) into allowed from public.management_asset_versions v
      join public.management_assets a on a.organization_id=v.organization_id and a.id=v.asset_id
      where a.organization_id=p_org and a.status='publicado' and a.archived_at is null and a.current_published_version_id=v.id
        and v.published_at is not null and v.index_status='pronto' and p_input->'versions' ? v.id::text;
  end if;
  if not exists(select from app_private.project_pilots where organization_id=p_org) then
    if op='filter' then
      return jsonb_build_object('protected',false,'versions',array(select v.id from public.management_asset_versions v
        where v.organization_id=p_org and v.id=any(allowed) and app_private.project_process_audience(p_org,v.asset_id,null,false)));
    end if;
    return '{"state":"legacy"}';
  end if;
  stamp:=j.question->>'ts';
  if stamp!~'^[0-9]{1,10}\.[0-9]{1,6}$' or to_timestamp(stamp::double precision)>clock_timestamp()+interval '1 minute'
    then return ignored; end if;
  actor:=app_private.order_sender(p_org,j.id,j.lease_id);
  if not app_private.project_process_access(j,actor,null) then return ignored; end if;
  select l.challenge_id,s.installed_at into strict link_id,installation from app_private.slack_identity_links l
    join app_private.slack_installations s on s.organization_id=l.organization_id and s.team_id=l.slack_team_id
    where l.organization_id=p_org and l.slack_team_id=j.team_id and l.user_id=actor and l.slack_user_id=j.question->>'userId';
  perform pg_advisory_xact_lock(hashtextextended(j.team_id||'/'||(j.question->>'channel')||'/'||stamp,953));
  select * into saved from app_private.project_process_answers e where e.organization_id=p_org and e.team_id=j.team_id
    and e.channel_id=j.question->>'channel' and e.message_ts=stamp;
  if found then
    if saved.job_id<>j.id or saved.actor_id<>actor or saved.binding<>link_id or saved.installed_at<>installation then return ignored; end if;
    if op='filter' then
      if saved.consultation is null then return ignored; end if;
      return jsonb_build_object('protected',true,'versions',array(select v from unnest(saved.consultation) v
        where v=any(allowed) and app_private.project_process_access(j,actor,v)));
    end if;
    if saved.consultation is not null then return ignored; end if;
    chunk:=saved.chunk_id; version_ref:=saved.version_id;
  elsif op='filter' then
    allowed:=array(select v from unnest(allowed) v where app_private.project_process_access(j,actor,v));
    insert into app_private.project_process_answers(organization_id,team_id,channel_id,message_ts,job_id,actor_id,binding,
        installed_at,consultation)
      values(p_org,j.team_id,j.question->>'channel',stamp,j.id,actor,link_id,installation,allowed);
    return jsonb_build_object('protected',true,'versions',allowed);
  else
    -- O texto do progresso não entra na busca. Nenhum trecho sai do banco sem as duas autorizações.
    select hit.chunk_id,hit.version_id into chunk,version_ref
      from public.search_management_asset_chunks_for_organization(text_query,p_org,30) hit
      where hit.text_rank>0 and app_private.project_process_access(j,actor,hit.version_id)
        and to_tsvector('public.pt_unaccent'::regconfig,hit.heading_path||' '||hit.content)
          @@ plainto_tsquery('public.pt_unaccent'::regconfig,regexp_replace(text_query,
            '^(como (eu |posso |devo |faço para )?|qual (é )?o (procedimento|processo|passo a passo) para )','','i'))
      order by hit.score desc,hit.chunk_id limit 1;
    insert into app_private.project_process_answers(organization_id,team_id,channel_id,message_ts,job_id,actor_id,binding,
        installed_at,chunk_id,version_id)
      values(p_org,j.team_id,j.question->>'channel',stamp,j.id,actor,link_id,installation,chunk,version_ref);
  end if;
  if chunk is null then return '{"state":"missing"}'; end if;
  if not app_private.project_process_access(j,actor,version_ref) then return ignored; end if;
  return coalesce((select jsonb_build_object('state','source','source',jsonb_build_object(
      'assetId',a.id,'versionId',v.id,'chunkId',c.id,'title',a.title,'content',c.content,'assetType',a.type,
      'versionNumber',v.version_number,'headingPath',c.heading_path,'publishedAt',v.published_at))
    from public.management_asset_chunks c join public.management_asset_versions v on v.id=c.version_id and v.organization_id=c.organization_id
      join public.management_assets a on a.id=c.asset_id and a.organization_id=c.organization_id and v.asset_id=a.id
    where c.organization_id=p_org and c.version_id=version_ref and c.id=chunk),ignored);
end $$;

create function app_private.guard_project_process() returns trigger
language plpgsql security invoker set search_path='' as $$
declare answer app_private.project_process_answers;
begin
  select * into answer from app_private.project_process_answers where job_id=old.id;
  if not found then
    if old.reply->'process'='true'::jsonb then raise sqlstate 'PT403'; end if;
    return new;
  end if;
  if not app_private.project_process_access(old,answer.actor_id,answer.version_id)
    or exists(select from unnest(answer.consultation) v where not app_private.project_process_access(old,answer.actor_id,v))
    or not exists(select from app_private.slack_identity_links l join app_private.slack_installations s
      on s.organization_id=l.organization_id and s.team_id=l.slack_team_id
      where l.organization_id=old.organization_id and l.slack_team_id=old.team_id and l.user_id=answer.actor_id
        and l.challenge_id=answer.binding and s.installed_at=answer.installed_at)
    or (answer.chunk_id is not null and not exists(select from public.management_asset_chunks c
      where c.organization_id=old.organization_id and c.id=answer.chunk_id and c.version_id=answer.version_id))
    then raise sqlstate 'PT403'; end if;
  return new;
end $$;
create trigger guard_project_process before update of send_started_at on app_private.slack_delivery_jobs
  for each row when(old.send_started_at is null and new.send_started_at is not null) execute function app_private.guard_project_process();
revoke all on function app_private.project_process_access(app_private.slack_delivery_jobs,uuid,uuid),
  app_private.project_process(uuid,uuid,jsonb),app_private.guard_project_process() from public,anon,authenticated;
grant execute on function app_private.project_process_access(app_private.slack_delivery_jobs,uuid,uuid),
  app_private.project_process(uuid,uuid,jsonb),app_private.guard_project_process() to service_role;
notify pgrst,'reload schema';
