set local lock_timeout = '5s';

-- O prazo permanece em deadline. As horas são locais, sem conversão de fuso.
alter table app_private.work_items add column schedule jsonb;
alter table app_private.work_items add constraint work_schedule_valid check (
  schedule is null or (
    jsonb_typeof(schedule)='object'
    and schedule ?& array['startOn','startTime','dueTime']
    and schedule - array['startOn','startTime','dueTime'] = '{}'::jsonb
    and ((schedule->>'startOn') is null) = ((schedule->>'startTime') is null)
    and (deadline is null) = ((schedule->>'dueTime') is null)
    and coalesce(schedule->>'startTime','09:00') ~ '^([01][0-9]|2[0-3]):(00|30)$'
    and coalesce(schedule->>'dueTime','18:00') ~ '^([01][0-9]|2[0-3]):(00|30)$'
    and (schedule->>'startOn' is null or (
      schedule->>'startOn' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and (deadline is null or (schedule->>'startOn')::date + (schedule->>'startTime')::time
        < deadline + (schedule->>'dueTime')::time)
    ))
  )
) not valid;
alter table app_private.work_items validate constraint work_schedule_valid;

-- Estende o escritor existente antes da criação de eventos e do envio para Vídeo.
-- Interrompe a migração se a versão instalada não tiver os pontos de integração esperados.
do $migration$
declare
  manual text := pg_get_functiondef('app_private.transfer_work(uuid,uuid,jsonb)'::regprocedure);
  writer text := pg_get_functiondef('app_private.write_work_items(uuid,uuid,jsonb)'::regprocedure);
  transfer text := pg_get_functiondef('app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid)'::regprocedure);
  create_video text := $part$'action','create','pipelineId',dest,'stageId',video_stage,$part$;
  assign_deadline text := $part$item.deadline:=(cmd->>'deadline')::date;$part$;
  send_deadline text := $part$'deadline',coalesce(src.deadline,base.deadline),$part$;
begin
  if strpos(manual,create_video)=0 or strpos(writer,assign_deadline)=0 or strpos(writer,'deadline=item.deadline,')=0
    or strpos(transfer,send_deadline)=0 then raise exception 'Versão de esteiras incompatível'; end if;
  writer:=replace(writer,assign_deadline,assign_deadline || $part$
      if cmd ? 'schedule' then
        item.schedule:=nullif(cmd->'schedule','null'::jsonb);
      elsif item.deadline is distinct from old_item.deadline and item.schedule is not null then
        if item.deadline is not null and item.deadline <= (item.schedule->>'startOn')::date
          and (item.deadline < (item.schedule->>'startOn')::date or item.schedule->>'startTime'>='18:00')
          then raise sqlstate 'PT409'; end if;
        item.schedule:=item.schedule || jsonb_build_object('dueTime',case when item.deadline is not null then '18:00' end);
      end if;$part$);
  execute replace(writer,'deadline=item.deadline,','deadline=item.deadline,schedule=item.schedule,');
  execute replace(manual,create_video,create_video || $part$'schedule',source.schedule,$part$);
  execute replace(transfer,send_deadline,$part$
   'deadline',case when src.deadline is not null or src.schedule->>'startOn' is not null then src.deadline else base.deadline end,
   'schedule',case when src.deadline is not null or src.schedule->>'startOn' is not null then src.schedule else base.schedule end,$part$);
end $migration$;

-- Clientes estritos anteriores não conhecem schedule, nem nos snapshots.
alter function app_private.read_work_items(uuid,uuid,uuid,uuid) rename to read_work_with_status;
create function app_private.read_work_items(p_org uuid,p_actor uuid,p_pipeline uuid,p_item uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers text:=nullif(current_setting('request.headers',true),'');
  data jsonb:=app_private.read_work_with_status(p_org,p_actor,p_pipeline,p_item);
begin
  if headers is null or headers::jsonb->>'x-symbach-dates'='1' then return data; end if;
  return (select coalesce(jsonb_agg(jsonb_set(entry-'schedule','{events}',coalesce((
    select jsonb_agg(event #- '{snapshot,schedule}' order by pos)
    from jsonb_array_elements(entry->'events') with ordinality e(event,pos)
  ),'[]')) order by n),'[]') from jsonb_array_elements(data) with ordinality a(entry,n));
end $$;
revoke all on function app_private.read_work_items(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.read_work_items(uuid,uuid,uuid,uuid) to service_role;
-- A versão intermediária aceita os filtros da v2, mas desconhece a ordenação por início.
alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_workspace_with_status;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers text:=nullif(current_setting('request.headers',true),'');
  data jsonb:=app_private.read_workspace_with_status(p_org,p_actor,p_ids,p_items);
  board jsonb;
  prefs jsonb;
  i int;
begin
  if headers is null or headers::jsonb->>'x-symbach-dates'='1' or not app_private.work_format_v2() then return data; end if;
  for i in 0..jsonb_array_length(data->'pipelines')-1 loop
    board:=data->'pipelines'->i;
    prefs:=board->'preferences';
    if prefs->>'sort'='startOn' then prefs:=prefs-'sort'; end if;
    if prefs ? 'tabs' then
      prefs:=jsonb_set(prefs,'{tabs}',(select jsonb_agg(case when tab#>>'{filters,sort}'='startOn'
        then tab #- '{filters,sort}' else tab end order by n)
        from jsonb_array_elements(prefs->'tabs') with ordinality a(tab,n)));
    end if;
    data:=jsonb_set(data,array['pipelines',i::text,'preferences'],prefs);
  end loop;
  return data;
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) to service_role;
notify pgrst,'reload schema';
