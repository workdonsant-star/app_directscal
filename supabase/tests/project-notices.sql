begin;
-- Sem rede. Só o relógio de negócio é fixado, o lease continua no relógio do servidor.
do $clock$
begin
  execute replace(pg_get_functiondef('app_private.project_notice_dispatch(jsonb)'::regprocedure),
    'day:=(tick at time zone', 'tick:=timestamptz ''2027-01-04T14:00Z''; day:=(tick at time zone');
end $clock$;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; lease uuid; before_change jsonb; cmd jsonb; result jsonb; notion jsonb; note uuid; latest uuid;
begin
  insert into public.organizations(id,name) values(org,'Notificações');
  insert into next_auth.users(id,name) values(boss,'Dono'),(leader,'Líder'),(person,'Cris Copy'),(admin_id,'Operação');
  insert into public.organization_members(organization_id,user_id,role) values
    (org,boss,'cliente'),(org,leader,'admin'),(org,person,'admin'),(org,admin_id,'superadmin');
  insert into app_private.slack_installations(team_id,organization_id,bot_token,scope)
    values(team,org,'fixture','users:read,im:write,chat:write,im:history');
  insert into public.organization_sectors(id,organization_id,name) values(sector,org,'Criação');
  insert into app_private.organization_sector_slack_leaders(organization_id,sector_id,slack_team_id,slack_user_id)
    values(org,sector,team,'UCOPY');
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,person,repeat('9',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,person,team,'UCOPY',challenge);
  insert into app_private.routine_contact_policies(id,organization_id,revision,enabled,sector_ids,weekdays,start_hour,end_hour,
    time_zone,max_company_per_day,max_person_per_day,reason,created_by,enabled_at,write_payload)
    values(gen_random_uuid(),org,1,true,array[sector],array[1,2,3,4,5],9,18,'America/Sao_Paulo',5,2,'Teste',admin_id,now(),'{}');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member',leader,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Peça A','description','','kind','task','taskType','operational','offerId',null,
    'stageId',start_id,'pipelineId',pipeline,'assigneeId',person,'deadline',current_date+12);
  begin
    perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd));
    raise exception using errcode='PT422';
  exception when sqlstate 'PT422' then null; end;
  if exists(select from app_private.project_notices where organization_id=org) then raise exception 'Aviso sem commit'; end if;
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  if (select count(*) from app_private.project_notices where item_id=a and recipient=person)<>4 then raise exception 'Destino da atribuição'; end if;
  update app_private.project_notices set available_at=statement_timestamp() where item_id=a and kind='assigned';
  if app_private.schedule_project_notices()<>1 or app_private.schedule_project_notices()<>0 then raise exception 'Duplicação no agendamento'; end if;
  select job_id into job from app_private.project_notices where item_id=a and kind='assigned' and channel='slack';
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  notion:=jsonb_build_object('action','reserve','id',job,'lease',lease);
  perform app_private.project_preferences(org,person,'{"action":"quiet","version":0,"settings":{"start":"10:00","end":"12:00"}}');
  if app_private.project_notice_dispatch(notion)->>'disposition' is distinct from 'adiar'
    or exists(select from app_private.routine_contact_reservations where job_id=job) then raise exception 'Silêncio ignorado'; end if;
  perform app_private.project_preferences(org,person,'{"action":"quiet","version":1,"settings":null}');
  if app_private.project_notice_dispatch(notion)->>'disposition' is distinct from 'enviar' then raise exception 'Aviso sem destino'; end if;
  perform app_private.transition_slack_delivery(job,lease,'preparar','{"channel":"DTEST","text":"Aviso"}');
  perform app_private.transition_slack_delivery(job,lease,'enviar');
  perform app_private.transition_slack_delivery(job,lease,'incerto','{"code":"envio_sem_confirmacao"}');
  if not exists(select from app_private.project_notice_transport where job_id=job and state='uncertain')
    then raise exception 'Incerteza perdida'; end if;
  if app_private.claim_slack_delivery(job) is not null then raise exception 'Envio incerto repetido'; end if;
  result:=app_private.project_notice_dispatch('{"action":"inspect"}');
  if (result->>'id')::uuid is distinct from job then raise exception 'Conciliação sem origem'; end if;
  perform app_private.project_notice_dispatch(result||'{"action":"confirm","ts":"1000.123"}');
  if not exists(select from app_private.slack_delivery_jobs where id=job and delivered_ts='1000.123' and status='concluido')
    then raise exception 'Sem recibo reconciliado'; end if;

  if not exists(select from app_private.project_notice_transport where job_id=job and state='sent')
    then raise exception 'Entrega sem estado'; end if;
  result:=app_private.work_collaboration(org,boss,a,'{"action":"create","body":"@Cris Copy, consegue conferir? @Dono"}');
  note:=(result->'comments'->0->>'id')::uuid;
  perform app_private.work_collaboration(org,person,a,jsonb_build_object('action','create','body','@Dono, sim','parentId',note));
  if (select count(*) from app_private.project_notices where item_id=a and kind in ('mention','reply'))<>2
    or exists(select from app_private.project_notices where recipient=actor_id) then raise exception 'Menção, resposta ou ação própria'; end if;
  result:=app_private.project_bell(org,person,'{"action":"list"}');
  if (result->>'unread')::int<>2 or result#>>'{groups,0,sources,0,commentId}'<>note::text
    then raise exception 'Contagem ou origem incorreta'; end if;
  latest:=(result#>>'{groups,0,id}')::uuid;
  perform app_private.work_collaboration(org,boss,a,jsonb_build_object('action','create','body','@Cris Copy, novamente','parentId',note));
  result:=app_private.project_bell(org,person,jsonb_build_object('action','seen','id',latest));
  if (result->>'unread')::int<>2 or jsonb_array_length(result#>'{groups,0,sources}')<>2
    then raise exception 'A leitura alcançou uma resposta posterior'; end if;
  latest:=(result#>>'{groups,0,id}')::uuid;
  for j in 1..2 loop
    result:=app_private.project_bell(org,person,jsonb_build_object('action','seen','id',latest));
    if (result->>'unread')::int<>1 then raise exception 'Leitura repetida'; end if;
  end loop;
  begin
    perform app_private.project_bell(org,boss,jsonb_build_object('action','seen','id',latest));
    raise exception 'Leitura por outra conta';
  exception when sqlstate 'PT409' then null; end;
  perform app_private.project_team(org,person,jsonb_build_object('action','progress','id',a,'version',1,'boardVersion',1,
    'requestId',gen_random_uuid(),'text','Texto em produção'));
  if exists(select from app_private.project_notices where item_id=a and kind='reminder' and cancelled_at is null)
    then raise exception 'Cobrança após andamento'; end if;
  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('title','Peça B','deadline',current_date+10,'assigneeId',boss)))->0->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(jsonb_build_object('action','link','pipelineId',pipeline,
    'id',b,'targetId',a,'version',1)));
  if not exists(select from app_private.project_notices where item_id=a and kind='blocked' and channel='turn' and recipient=person)
    or not exists(select from app_private.project_notices where item_id=b and kind='risk' and channel='bell' and recipient=leader)
    then raise exception 'Sem bloqueio ou risco'; end if;
  perform app_private.project_team(org,person,jsonb_build_object('action','deliver','id',a,'version',1,'boardVersion',1,
    'requestId',gen_random_uuid(),'text','https://example.org/entrega'));
  if (select count(*) from app_private.project_notices where item_id=a and recipient=leader and kind='review'
    and comment_id is not null and cancelled_at is null)<>2 then raise exception 'Sem revisão com evidência'; end if;
  select id into strict latest from app_private.project_notices where item_id=a and recipient=leader and kind='review'
    and channel='bell' and cancelled_at is null;
  perform app_private.project_bell(org,leader,jsonb_build_object('action','seen','id',latest));
  if not exists(select from app_private.project_notices where item_id=a and channel='turn' and kind='review'
    and cancelled_at is null and read_at is null) then raise exception 'Leitura resolveu revisão'; end if;
  perform app_private.write_editing_items(org,leader,jsonb_build_array(cmd||jsonb_build_object('action','update','id',a,'version',2,'stageId',finish_id)));
  if not exists(select from app_private.project_notices where item_id=a and kind='approved' and recipient=person)
    or not exists(select from app_private.project_notices where item_id=b and kind='released' and recipient=boss)
    or exists(select from app_private.project_notices where item_id=a and kind in ('reminder','review','blocked') and cancelled_at is null)
    then raise exception 'Aprovação ou liberação não propagada'; end if;

  begin
    perform app_private.project_bell(org,leader,jsonb_build_object('action','seen','id',latest));
    raise exception 'Aviso resolvido ainda ativo';
  exception when sqlstate 'PT409' then null; end;
  before_change:=cmd||jsonb_build_object('action','update','id',b,'version',2);
  perform app_private.write_editing_items(org,boss,jsonb_build_array(before_change));
  if not exists(select from app_private.project_notices where item_id=b and kind='reassigned' and recipient=person)
    then raise exception 'Troca de executor omitida'; end if;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(before_change||jsonb_build_object('version',3,'deadline',current_date+20)));
  if exists(select from app_private.project_notices where item_id=b and kind='reminder' and item_version<>4 and cancelled_at is null)
    then raise exception 'Lembrete de prazo anterior'; end if;
  update app_private.project_notices set available_at=statement_timestamp() where item_id=b and kind='reassigned';
  perform app_private.schedule_project_notices();
  select job_id into job from app_private.project_notices where item_id=b and kind='reassigned' and channel='slack';
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  perform app_private.transition_slack_delivery(job,lease,'preparar','{"channel":"DTEST","text":"Aviso"}');
  for j in 1..21 loop
    perform app_private.work_collaboration(org,boss,b,jsonb_build_object('action','create','body','@Cris Copy, nota '||j));
  end loop;
  result:=app_private.project_bell(org,person,'{"action":"list"}');
  if not (result->>'more')::boolean or jsonb_array_length(result->'groups')<>20 then raise exception 'Primeira página'; end if;
  latest:=(result#>>'{groups,19,id}')::uuid;
  before_change:=app_private.project_bell(org,person,jsonb_build_object('action','list','before',latest));
  if before_change->>'unread'<>result->>'unread' or jsonb_array_length(before_change->'groups')=0 or
    exists(select from jsonb_array_elements(result->'groups') x join jsonb_array_elements(before_change->'groups') y
      on x->>'groupId'=y->>'groupId') then raise exception 'Paginação de avisos'; end if;
  delete from app_private.work_participants where user_id=person and pipeline_id=pipeline;
  if app_private.project_bell(org,person,'{"action":"list"}')->'groups'<>'[]'::jsonb then raise exception 'Origem revogada'; end if;
  begin
    perform app_private.transition_slack_delivery(job,lease,'enviar');
    raise exception 'Envio sem permissão';
  exception when sqlstate 'PT403' then null; end;
  perform app_private.transition_slack_delivery(job,lease,'falhar','{"code":"envio_recusado","retryable":false}');
  update app_private.slack_delivery_jobs set attempts=5 where id=job;
  begin
    perform app_private.retry_slack_delivery(job,org,admin_id,(select updated_at from app_private.slack_delivery_jobs where id=job));
    raise exception 'Limite de tentativas reiniciado';
  exception when sqlstate 'PT409' then null; end;
  perform app_private.project_pilot(org,boss,'{"mode":"owner","revision":1,"flags":["contact"]}');
  if exists(select from app_private.project_notices where organization_id=org and kind='reminder' and cancelled_at is null)
    then raise exception 'Pausa com lembrete ativo'; end if;
end $$;
select 'OK' as project_notices;
rollback;
