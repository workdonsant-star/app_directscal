create table app_private.process_workspaces (
  organization_id uuid not null,
  user_id uuid not null,
  revision integer not null default 0,
  maps jsonb not null default '[]',
  primary key(organization_id,user_id),
  foreign key(organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
create table app_private.process_diagnoses (
  organization_id uuid not null,
  user_id uuid not null,
  process_id text not null,
  version integer not null,
  id uuid unique not null default gen_random_uuid(),
  recorded_at timestamptz not null default clock_timestamp(),
  evidence jsonb not null,
  snapshot jsonb not null,
  primary key(organization_id,user_id,process_id,version),
  foreign key(organization_id,user_id) references app_private.process_workspaces on delete cascade
);
create table app_private.process_interventions (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references app_private.process_diagnoses(id) on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  proposal text not null,
  reference text not null,
  unique (diagnosis_id,proposal),
  unique (organization_id,id)
);
alter table app_private.process_interventions enable row level security;
revoke all on app_private.process_interventions from public,anon,authenticated,service_role;
grant select,insert on app_private.process_interventions to service_role;
alter table app_private.process_workspaces enable row level security;
alter table app_private.process_diagnoses enable row level security;
revoke all on app_private.process_workspaces,app_private.process_diagnoses from public,anon,authenticated,service_role;
grant select,insert,update on app_private.process_workspaces to service_role;
grant select,insert on app_private.process_diagnoses to service_role;
create function app_private.process_workspace(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  operation text:=p_input->>'action';
  workspace app_private.process_workspaces;
  selected_map jsonb;
  meeting jsonb;
  next_version integer;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if operation='source' then
    select jsonb_build_object('content',trim(content)) into meeting from app_private.meet_transcripts
      where organization_id=p_org and user_id=p_actor and source=p_input->>'source';
    if meeting is null then raise sqlstate 'PT403'; end if;
    return meeting;
  end if;
  if operation in ('save','diagnose','release') then
    insert into app_private.process_workspaces(organization_id,user_id) values(p_org,p_actor) on conflict do nothing;
    select * into workspace from app_private.process_workspaces where organization_id=p_org and user_id=p_actor for update;
    if workspace.revision is distinct from (p_input->>'revision')::int then raise sqlstate 'PT409'; end if;
    if operation='release' then
      insert into app_private.process_interventions(diagnosis_id,organization_id,proposal,reference)
        select id,p_org,p_input->>'proposal',p_input->>'reference' from app_private.process_diagnoses
        where id=(p_input->>'diagnosisId')::uuid and organization_id=p_org and user_id=p_actor;
      if not found then raise sqlstate 'PT403'; end if;
    elsif operation='save' then
      if exists(select from jsonb_array_elements(p_input->'maps') m where m ? 'meeting' and not exists(
        select from app_private.meet_transcripts t where t.organization_id=p_org and t.user_id=p_actor
          and t.source=m->>'meeting' and btrim(t.content,E' \t\n\r')=m->>'transcript'
      )) then raise sqlstate 'PT403'; end if;
      if exists(
        select from jsonb_array_elements(workspace.maps) previous
        join jsonb_array_elements(p_input->'maps') revised on previous->>'id'=revised->>'id'
        where previous->'meeting' is distinct from revised->'meeting'
           or previous->'transcript' is distinct from revised->'transcript'
           or exists(
             select from jsonb_array_elements(previous->'stages') original
             join jsonb_array_elements(revised->'stages') edited on original->>'id'=edited->>'id'
             where original->'excerpt' is distinct from edited->'excerpt'
           )
      ) then raise sqlstate 'PT409'; end if;
      workspace.maps:=p_input->'maps';
    else
      select m into selected_map from jsonb_array_elements(workspace.maps) m where m->>'id'=p_input->>'processId';
      if selected_map is null then raise sqlstate 'PT409'; end if;
      select coalesce(max(version),0)+1 into next_version from app_private.process_diagnoses
        where organization_id=p_org and user_id=p_actor and process_id=p_input->>'processId';
      insert into app_private.process_diagnoses(organization_id,user_id,process_id,version,evidence,snapshot)
        values(p_org,p_actor,p_input->>'processId',next_version,p_input->'evidence',selected_map);
    end if;
    update app_private.process_workspaces set maps=workspace.maps,revision=revision+1
      where organization_id=p_org and user_id=p_actor;
  elsif operation is distinct from 'list' then raise sqlstate 'PT400'; end if;
  select * into workspace from app_private.process_workspaces where organization_id=p_org and user_id=p_actor;
  return jsonb_build_object('revision',coalesce(workspace.revision,0),'maps',coalesce(workspace.maps,'[]'),
    'interventions',coalesce((select jsonb_agg(jsonb_build_object('diagnosisId',d.id,'proposal',i.proposal,'reference',i.reference))
      from app_private.process_interventions i join app_private.process_diagnoses d on d.id=i.diagnosis_id
      where d.organization_id=p_org and d.user_id=p_actor),'[]'),
    'meetings',coalesce((select jsonb_agg(to_jsonb(m)) from (
      select source,title,started_at as "startedAt" from app_private.meet_transcripts
      where organization_id=p_org and user_id=p_actor order by started_at desc limit 100) m),'[]'),
    'diagnoses',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'version',d.version,'recordedAt',d.recorded_at,
      'snapshot',d.snapshot,'evidence',d.evidence) order by d.recorded_at desc)
      from app_private.process_diagnoses d where d.organization_id=p_org and d.user_id=p_actor),'[]'));
end $$;
revoke all on function app_private.process_workspace(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.process_workspace(uuid,uuid,jsonb) to service_role;
