create table app_private.initiatives (
  organization_id uuid not null references public.organizations on delete cascade,
  id uuid not null default gen_random_uuid(),
  creator uuid not null,
  local_id text,
  fields jsonb not null,
  version int not null default 1,
  primary key(organization_id,id),
  unique(organization_id,creator,local_id)
);
create table app_private.initiative_members (
  organization_id uuid not null, project_id uuid not null, user_id uuid not null,
  primary key(organization_id,project_id,user_id),
  foreign key(organization_id,project_id) references app_private.initiatives on delete cascade,
  foreign key(organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
create table app_private.initiative_links (
  organization_id uuid not null, project_id uuid not null, item_id uuid not null,
  primary key(organization_id,project_id,item_id),
  foreign key(organization_id,project_id) references app_private.initiatives on delete cascade,
  foreign key(organization_id,item_id) references app_private.work_items on delete cascade
);
create table app_private.initiative_tasks (
  organization_id uuid not null, project_id uuid not null, id uuid not null default gen_random_uuid(),
  title text not null, assignee uuid not null, deadline date, criteria jsonb not null check(jsonb_array_length(criteria)>0),
  blocker text, done boolean not null default false, created_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,project_id,id),
  foreign key(organization_id,project_id) references app_private.initiatives on delete cascade,
  check(not done or blocker is null)
);
create table app_private.initiative_events (
  organization_id uuid not null, project_id uuid not null, version int not null,
  actor uuid not null, request_id uuid not null, task_id uuid, command jsonb not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,project_id,version),
  unique(organization_id,actor,request_id),
  foreign key(organization_id,project_id) references app_private.initiatives on delete cascade
);
create index initiative_member_lookup on app_private.initiative_members(organization_id,user_id);
create index initiative_link_lookup on app_private.initiative_links(organization_id,item_id);
alter table app_private.initiatives enable row level security;
alter table app_private.initiative_members enable row level security;
alter table app_private.initiative_links enable row level security;
alter table app_private.initiative_tasks enable row level security;
alter table app_private.initiative_events enable row level security;
revoke all on app_private.initiatives,app_private.initiative_members,app_private.initiative_links,
  app_private.initiative_tasks,app_private.initiative_events from public,anon,authenticated,service_role;
grant select,insert,update on app_private.initiatives,app_private.initiative_tasks to service_role;
grant select,insert,delete on app_private.initiative_members,app_private.initiative_links to service_role;
grant select,insert on app_private.initiative_events to service_role;

create function app_private.initiative_projects(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text := p_input->>'action';
  target uuid := (p_input->>'id')::uuid;
  task uuid := (p_input->>'taskId')::uuid;
  participant uuid := (p_input->>'participant')::uuid;
  item uuid := (p_input->>'item')::uuid;
  request_id_value uuid := (p_input->>'requestId')::uuid;
  project app_private.initiatives;
  old_event app_private.initiative_events;
  result jsonb;
  is_owner boolean;
begin
  select role='cliente' into is_owner from public.organization_members
    where organization_id=p_org and user_id=p_actor and role in ('cliente','admin') for share;
  if is_owner is null or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if op <> 'read' then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text, 2512));
    select * into old_event from app_private.initiative_events
      where organization_id=p_org and actor=p_actor and request_id=request_id_value;
    if found then
      if old_event.command<>p_input then raise sqlstate 'PT409'; end if;
      target := old_event.project_id;
      op := 'read';
    end if;
  end if;
  if op='import' then
    if p_input->'confirmed' is distinct from 'true'::jsonb or nullif(p_input->>'localId','') is null
      then raise sqlstate 'PT400'; end if;
    select * into project from app_private.initiatives
      where organization_id=p_org and creator=p_actor and local_id=p_input->>'localId';
    if found then
      if not exists(select from app_private.initiative_events where organization_id=p_org and project_id=project.id
          and version=1 and command->'fields'=p_input->'fields') then raise sqlstate 'PT409'; end if;
      target := project.id;
      op := 'read';
    end if;
  end if;
  if op in ('create','import') then
    insert into app_private.initiatives(organization_id,creator,local_id,fields)
      values(p_org,p_actor,p_input->>'localId',p_input->'fields') returning * into project;
    target := project.id;
    insert into app_private.initiative_members values(p_org,target,p_actor);
  elsif target is not null then
    if not exists(select from app_private.initiative_members where organization_id=p_org and project_id=target and user_id=p_actor)
      then raise sqlstate 'PT403'; end if;
    select * into project from app_private.initiatives where organization_id=p_org and id=target;
    if op <> 'read' then
      if op in ('access','edit','approve') and project.creator<>p_actor then raise sqlstate 'PT403'; end if;
      if project.version is distinct from (p_input->>'version')::int then raise sqlstate 'PT409'; end if;
      if op='access' then
        if participant=project.creator then raise sqlstate 'PT409'; end if;
        if (p_input->>'enabled')::boolean then
          if not exists(select from public.organization_members m where m.organization_id=p_org and m.user_id=participant
             and m.role in ('admin','cliente') and not exists(select from public.organization_members where user_id=participant and role='superadmin'))
            then raise sqlstate 'PT403'; end if;
          insert into app_private.initiative_members values(p_org,target,participant);
        else
          delete from app_private.initiative_members where organization_id=p_org and project_id=target and user_id=participant;
          if not found then raise sqlstate 'PT409'; end if;
        end if;
      elsif op='edit' then
        project.fields := p_input->'fields';
      elsif op in ('link','unlink') then
        perform from app_private.work_items w where w.organization_id=p_org and w.id=item and w.kind='task'
          and (not w.archived or op='unlink') and app_private.work_role(p_org,p_actor,w.pipeline_id) is not null for share;
        if not found then raise sqlstate 'PT403'; end if;
        if op='link' then
          insert into app_private.initiative_links values(p_org,target,item);
        else
          delete from app_private.initiative_links where organization_id=p_org and project_id=target and item_id=item;
          if not found then raise sqlstate 'PT409'; end if;
        end if;
      elsif op='add' then
        if not exists(select from app_private.initiative_members a
            join public.organization_members m using (organization_id,user_id)
            where a.organization_id=p_org and a.project_id=target and m.role in ('admin','cliente')
              and a.user_id=(p_input->>'assignee')::uuid
              and not exists(select from public.organization_members where user_id=a.user_id and role='superadmin')) then raise sqlstate 'PT403'; end if;
        insert into app_private.initiative_tasks(organization_id,project_id,title,assignee,deadline,criteria)
          values(p_org,target,p_input->>'title',(p_input->>'assignee')::uuid,nullif(p_input->>'deadline','')::date,p_input->'criteria')
          returning id into task;
      elsif op in ('block','resolve','approve') then
        update app_private.initiative_tasks set blocker=case when op='block' then p_input->>'reason' end,done=op='approve'
          where organization_id=p_org and project_id=target and id=task and not done
          and ((op='block' and blocker is null) or (op='resolve' and blocker is not null)
            or (op='approve' and blocker is null and criteria=p_input->'checked' and length(trim(p_input->>'evidence'))>=3));
        if not found then raise sqlstate 'PT409'; end if;
      else raise sqlstate 'PT400';
      end if;
      update app_private.initiatives set version=version+1,fields=project.fields
        where organization_id=p_org and id=target returning * into project;
    end if;
  elsif op<>'read' then raise sqlstate 'PT400';
  end if;
  if op<>'read' then
    insert into app_private.initiative_events(organization_id,project_id,version,actor,request_id,task_id,command)
      values(p_org,target,project.version,p_actor,request_id_value,task,p_input);
  end if;

  select coalesce(jsonb_agg(i.fields || jsonb_build_object(
    'id',i.id,'version',i.version,'manager',i.creator=p_actor,
    'localId',case when i.creator=p_actor then i.local_id end,
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(u.name,'Participante'),
      'included',a.user_id is not null) order by u.name,m.user_id)
      from public.organization_members m join next_auth.users u on u.id=m.user_id
      left join app_private.initiative_members a on (a.organization_id,a.project_id,a.user_id)=(p_org,i.id,m.user_id)
      where m.organization_id=p_org and m.role in ('cliente','admin') and target is not null
        and (a.user_id is not null or i.creator=p_actor)
        and not exists(select from public.organization_members where user_id=m.user_id and role='superadmin')),'[]'),
    'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'assignee',t.assignee,
      'deadline',coalesce(t.deadline::text,''),'criteria',t.criteria,'blocker',t.blocker,'done',t.done)
      order by t.created_at,t.id) from app_private.initiative_tasks t
      where t.organization_id=p_org and t.project_id=i.id),'[]'),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'title',w.title,'pipeline',p.title,
      'pipelineId',p.id,'stage',s->>'title','done',coalesce((s->>'completed')::boolean,false),
      'deadline',coalesce(w.deadline::text,''),'assignee',coalesce(u.name,'A definir'),'linked',l.item_id is not null)
      order by p.title,w.title,w.id)
      from app_private.work_items w join app_private.work_pipelines p on (p.organization_id,p.id)=(p_org,w.pipeline_id)
      join lateral jsonb_array_elements(p.stages) s on s->>'id'=w.stage_id::text
      left join app_private.initiative_links l on (l.organization_id,l.project_id,l.item_id)=(p_org,i.id,w.id)
      left join next_auth.users u on u.id=w.assignee_id
      where w.organization_id=p_org and w.kind='task' and not w.archived and (target is not null or l.item_id is not null)
        and app_private.work_role(p_org,p_actor,p.id) is not null),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('version',e.version,'action',e.command->>'action',
      'author',coalesce(u.name,'Participante'),'at',e.recorded_at,'taskId',e.task_id,
      'note',coalesce(e.command->>'reason',e.command->>'resolution',e.command->>'evidence',''))
      order by e.version desc) from app_private.initiative_events e left join next_auth.users u on u.id=e.actor
      where e.organization_id=p_org and e.project_id=i.id and target is not null
        and (e.command->>'action' not in ('link','unlink') or exists(select from app_private.work_items w
          where w.organization_id=p_org and w.id=(e.command->>'item')::uuid
            and app_private.work_role(p_org,p_actor,w.pipeline_id) is not null))),'[]')
    ) order by i.fields->>'title',i.id),'[]') into result
    from app_private.initiatives i join app_private.initiative_members mine
      on (mine.organization_id,mine.project_id,mine.user_id)=(p_org,i.id,p_actor)
    where i.organization_id=p_org and (target is null or i.id=target);
  return jsonb_build_object('actor',p_actor,'projects',result);
end $$;
revoke all on function app_private.initiative_projects(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.initiative_projects(uuid,uuid,jsonb) to service_role;
