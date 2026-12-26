set local lock_timeout='5s';
-- O nome da função mudou em work_card_order. Manter o despachante público e seus controles.
do $$
begin
  if to_regprocedure('app_private.write_items_before_position(uuid,uuid,jsonb)') is null
    then raise exception 'Aplique work_card_order antes de work_mother_offers'; end if;
end $$;
create or replace function app_private.write_items_before_position(p_org uuid,p_actor uuid,p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cmd jsonb:=p_commands->0;
  brief jsonb:=cmd->'brief';
  origin uuid:=(brief->>'sourceId')::uuid;
  draft jsonb:=cmd->'offerDraft';
  created jsonb:='[]';
  result jsonb;
  portfolios uuid[];
  portfolio uuid;
  first_stage uuid;
  stages jsonb;
  responsible uuid:=(cmd->>'assigneeId')::uuid;
begin
  if brief is null and draft is null then return app_private.write_items_before_briefs(p_org,p_actor,p_commands); end if;
  if jsonb_array_length(p_commands)<>1 or cmd->>'action' is distinct from 'create'
    or cmd->>'kind' is distinct from 'task' or cmd->>'parentId' is not null then raise sqlstate 'PT400'; end if;
  if brief is null then
    if cmd->>'taskType' is distinct from 'mother' or cmd ? 'children' then raise sqlstate 'PT400'; end if;
  elsif cmd->>'taskType' is distinct from 'creative_batch'
    or jsonb_array_length(cmd->'children') is distinct from (brief->>'bodies')::int*(brief->>'hooks')::int
    then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor for share;
  if origin is not null then
    perform from app_private.work_items where organization_id=p_org and id=origin for share;
    if not app_private.visible_creative(p_org,p_actor,origin) then raise sqlstate 'PT403'; end if;
  end if;
  if draft is not null then
    if draft->>'kind'<>'offer' or draft->>'action'<>'create' or draft->>'pipelineId'<>cmd->>'pipelineId'
      or cmd->>'offerId' is not null then raise sqlstate 'PT400'; end if;
    if exists(select from app_private.work_items i where i.organization_id=p_org and i.kind='offer'
      and not i.archived and lower(regexp_replace(i.title,'\s+',' ','g'))=lower(draft->>'title')
      and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null) then raise sqlstate 'PT409'; end if;
    -- A oferta é o próprio registro do portfólio. Não copiar a tarefa de produção.
    select array_agg(id) into portfolios from app_private.work_pipelines
      where organization_id=p_org and app_private.editing_key(title)='ofertas'
      and app_private.work_role(p_org,p_actor,id) is not null;
    if cardinality(portfolios)>1 then raise sqlstate 'PT409'; end if;
    portfolio:=portfolios[1];
    if portfolio is null then
      if app_private.work_role(p_org,p_actor,(cmd->>'pipelineId')::uuid) is distinct from 'owner'
        then raise sqlstate 'PT403'; end if;
      select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'title',label,'completed',label='Escalada') order by n)
        into stages from unnest(array['Não iniciada','Em produção','Backlog','Em teste','Escalada','Pausada'])
        with ordinality a(label,n);
      portfolio:=app_private.configure_work_pipeline(p_org,p_actor,jsonb_build_object(
        'action','create','title','Ofertas','stages',stages,'participants','{}'::jsonb));
    end if;
    select p.stages into stages from app_private.work_pipelines p
      where p.organization_id=p_org and p.id=portfolio for share;
    select (s->>'id')::uuid into first_stage from jsonb_array_elements(stages) with ordinality a(s,n)
      where not coalesce((s->>'completed')::boolean,false) order by n limit 1;
    if first_stage is null then raise sqlstate 'PT409'; end if;
    draft:=draft||jsonb_build_object('pipelineId',portfolio,'stageId',first_stage,
      'assigneeId',case when app_private.work_role(p_org,responsible,portfolio) is not null then responsible end);
    created:=app_private.write_items_before_briefs(p_org,p_actor,jsonb_build_array(draft));
    if brief is null then
      cmd:=(cmd-'offerDraft')||jsonb_build_object('offerId',created->0->'id');
      return app_private.write_items_before_briefs(p_org,p_actor,jsonb_build_array(cmd))||created;
    end if;
    cmd:=(cmd-'offerDraft')||jsonb_build_object('offerId',created->0->'id','children',(
      select jsonb_agg(c||jsonb_build_object('offerId',created->0->'id') order by n)
      from jsonb_array_elements(cmd->'children') with ordinality a(c,n)));
  end if;
  result:=app_private.write_items_before_briefs(p_org,p_actor,jsonb_build_array(cmd-'brief'));
  insert into app_private.work_creative_briefs values(p_org,(result->0->>'id')::uuid,
    (brief->>'bodies')::int,(brief->>'hooks')::int,origin is not null,origin);
  return result||created;
end $$;
