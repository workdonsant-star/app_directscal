create table app_private.project_preferences (
  organization_id uuid not null references public.organizations on delete cascade,
  kind text not null check(kind in ('workday','quiet','briefing')),
  subject uuid not null,
  version integer not null check(version>0),
  settings jsonb not null,
  primary key(organization_id,kind,subject),
  check(kind<>'workday' or subject=organization_id)
);
alter table app_private.project_preferences enable row level security;
revoke all on app_private.project_preferences from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_preferences to service_role;

create function app_private.project_preferences(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  owner boolean;
  action text:=p_input->>'action';
  target uuid;
  value jsonb:=p_input->'settings';
  start_at text:=value->>'start';
  end_at text:=value->>'end';
  hour_pattern text:='^([01][0-9]|2[0-3]):[0-5][0-9]$';
  expected integer:=(p_input->>'version')::integer;
begin
  select role='cliente' into owner from public.organization_members where organization_id=p_org
    and user_id=p_actor and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,array['panel','read']) then raise sqlstate 'PT403'; end if;
  if action is null or action not in ('read','workday','quiet','briefing') then raise sqlstate 'PT400'; end if;
  if action<>'read' then
    if not owner and action<>'quiet' then raise sqlstate 'PT403'; end if;
    if expected is null or expected<0 or value is null then raise sqlstate 'PT400'; end if;
    target:=case when action='workday' then p_org else p_actor end;
    if action='briefing' then
      if value->>'format' is null or value->>'format' not in ('daily','short')
        or (case when value->>'format'='daily' then
          not coalesce(value->>'at'~hour_pattern,false) or value-array['format','at']<>'{}'
          else value-'format'<>'{}' end) then raise sqlstate 'PT400'; end if;
    elsif action='workday' or value<>'null' then
      if not coalesce(start_at~hour_pattern and end_at~hour_pattern and start_at<>end_at,false)
        then raise sqlstate 'PT400'; end if;
      if action='workday' then
        if start_at>end_at or value-array['start','end','days']<>'{}'
          or jsonb_typeof(value->'days') is distinct from 'array'
          or jsonb_array_length(value->'days') not between 1 and 7
          or not (value->'days' <@ '[1,2,3,4,5,6,7]'::jsonb)
          or (select count(distinct n) from jsonb_array_elements(value->'days') n)<>jsonb_array_length(value->'days')
          then raise sqlstate 'PT400'; end if;
      elsif value-array['start','end']<>'{}' then raise sqlstate 'PT400'; end if;
    end if;
    perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||p_org::text,0));
    if expected<>coalesce((select version from app_private.project_preferences where
      organization_id=p_org and kind=action and subject=target),0) then raise sqlstate 'PT409'; end if;
    insert into app_private.project_preferences values(p_org,action,target,expected+1,value)
      on conflict(organization_id,kind,subject) do update set version=excluded.version,settings=excluded.settings;
  end if;
  return jsonb_build_object('owner',owner,
    'timeZone',coalesce((select time_zone from app_private.routine_contact_policies
      where organization_id=p_org order by revision desc limit 1),'America/Sao_Paulo'),
    'preferences',coalesce((select jsonb_object_agg(kind,jsonb_build_object('version',version,'settings',settings))
      from app_private.project_preferences where organization_id=p_org and
        ((kind='workday' and subject=p_org) or (subject=p_actor and (kind='quiet' or (kind='briefing' and owner))))),'{}'));
end $$;

-- Apenas avisos proativos de Projetos. A próxima janela combina os três limites locais.
create function app_private.project_next_window(p_org uuid,p_person uuid,p_at timestamptz)
returns timestamptz language plpgsql stable security invoker set search_path='' as $$
declare
  policy app_private.routine_contact_policies;
  work jsonb;
  quiet jsonb;
  moment timestamp;
  candidate timestamp;
  day date;
  finish timestamp;
  silence time;
  resume time;
begin
  select * into policy from app_private.routine_contact_policies
    where organization_id=p_org order by revision desc limit 1;
  if not found or not policy.enabled or p_person is null then return null; end if;
  select settings into work from app_private.project_preferences
    where organization_id=p_org and kind='workday' and subject=p_org;
  select settings into quiet from app_private.project_preferences
    where organization_id=p_org and kind='quiet' and subject=p_person;
  silence:=(quiet->>'start')::time;
  resume:=(quiet->>'end')::time;
  moment:=p_at at time zone policy.time_zone;
  for n in 0..7 loop
    day:=moment::date+n;
    if extract(isodow from day)::int<>all(policy.weekdays)
      or (work is not null and not ((work->'days') @> to_jsonb(extract(isodow from day)::int))) then continue; end if;
    candidate:=greatest(moment,day+make_time(policy.start_hour,0,0),day+(work->>'start')::time);
    finish:=least(day+make_time(policy.end_hour,0,0),day+(work->>'end')::time);
    if silence>resume and candidate::time>=silence then continue; end if;
    if candidate::time<resume and (silence>resume or candidate::time>=silence) then candidate:=day+resume; end if;
    if candidate<finish then return candidate at time zone policy.time_zone; end if;
  end loop;
  return null;
end $$;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_contact_context(uuid,uuid,boolean)'::regprocedure);
  anchor text:=$old$if extract(isodow from local_now)::int<>all(e.weekdays)$old$;
  replacement text:=$new$declare
   available timestamptz;
   observed timestamptz:=local_now at time zone e.time_zone;
 begin
   select app_private.project_next_window(j.organization_id,i.assignee_id,observed) into available
     from app_private.work_items i where i.organization_id=j.organization_id and i.id=e.item_id;
   if available is null or available>observed then
     return jsonb_build_object('disposition','adiar','availableAt',
       clock_timestamp()+coalesce(available-observed,interval '1 day'));
   end if;
 end;
 if extract(isodow from local_now)::int<>all(e.weekdays)$new$;
begin
  if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'Janela de Projetos divergente'; end if;
  execute replace(definition,anchor,replacement);
end $migration$;

revoke all on function app_private.project_preferences(uuid,uuid,jsonb),app_private.project_next_window(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function app_private.project_preferences(uuid,uuid,jsonb),app_private.project_next_window(uuid,uuid,timestamptz) to service_role;
notify pgrst,'reload schema';
