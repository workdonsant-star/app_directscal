alter table app_private.meet_transcripts
  add column participants text[] not null default '{}';

create function app_private.memory_search(p_org uuid, p_actor uuid, p_query text, p_page integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  term text;
  results jsonb;
begin
  if not exists(select from public.organization_members where organization_id=p_org
      and user_id=p_actor and role='cliente')
    or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;
  if p_page is null or p_page not between 1 and 10000 or p_query is null or length(p_query)>120
    then raise sqlstate 'PT400'; end if;
  term := lower(regexp_replace(normalize(trim(p_query),NFD), U&'[\0300-\036f]', '', 'g'));
  select coalesce(jsonb_agg(to_jsonb(t) order by t.started_at desc,t.source),'[]') into results from (
    select source,title,started_at,minutes,content,notes,participants
    from app_private.meet_transcripts
    where organization_id=p_org and user_id=p_actor
      and (term='' or strpos(lower(regexp_replace(normalize(concat_ws(chr(10),
        title, array_to_string(participants,chr(10)), content, notes->>'summary',
        array_to_string(array(select jsonb_array_elements_text(notes->'decisions')),chr(10))
      ),NFD), U&'[\0300-\036f]', '', 'g')),term)>0)
    order by started_at desc, source limit 21 offset ((p_page-1)*20)
  ) t;
  return results;
end $$;
revoke all on function app_private.memory_search(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function app_private.memory_search(uuid,uuid,text,integer) to service_role;
notify pgrst,'reload schema';
