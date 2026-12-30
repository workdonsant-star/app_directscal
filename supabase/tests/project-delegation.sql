begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; cmd jsonb; result jsonb; history jsonb; proposal jsonb; response jsonb;
  config jsonb; mandate uuid; original_ref uuid; grant_request jsonb;
begin
  insert into public.organizations(id,name) values(org,'Notificações');
  insert into next_auth.users(id,name) values(boss,'Dono'),(leader,'Líder'),(person,'Cris Copy'),(admin_id,'Operação');
  insert into public.organization_members(organization_id,user_id,role) values
    (org,boss,'cliente'),(org,leader,'admin'),(org,person,'admin'),(org,admin_id,'superadmin');
  insert into app_private.slack_installations(team_id,organization_id,bot_token,scope)
    values(team,org,'fixture','users:read,im:write,chat:write,im:history');
  insert into public.organization_sectors(id,organization_id,name) values(sector,org,'Criação'),(other_sector,org,'Direção');
  insert into app_private.organization_sector_slack_leaders(organization_id,sector_id,slack_team_id,slack_user_id)
    values(org,sector,team,'UCOPY');
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,leader,repeat('9',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,leader,team,'UCOPY',challenge);
  insert into app_private.routine_contact_policies(id,organization_id,revision,enabled,sector_ids,weekdays,start_hour,end_hour,
    time_zone,max_company_per_day,max_person_per_day,reason,created_by,enabled_at,write_payload)
    values(gen_random_uuid(),org,1,true,array[sector,other_sector],array[1,2,3,4,5],9,18,'America/Sao_Paulo',5,2,'Teste',admin_id,now(),'{}');
  insert into app_private.organization_sector_slack_leaders(organization_id,sector_id,slack_team_id,slack_user_id)
    values(org,other_sector,team,'UBOSS');
  challenge:=gen_random_uuid();
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,boss,repeat('5',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,boss,team,'UBOSS',challenge);
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Peça A','description','','kind','task','taskType','operational','offerId',null,
    'stageId',start_id,'pipelineId',pipeline,'assigneeId',person,'deadline',current_date+12);

  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Peça B"}'))->0->>'id')::uuid;
  proposal:=jsonb_build_object('channel','panel','action','propose','itemId',a,'version',1,'boardVersion',1,
    'requestId',gen_random_uuid(),'priority','Alta','reason','Reserva de estúdio.');
  original_ref:=(app_private.project_decisions(org,person,proposal)->>'id')::uuid;
  perform app_private.project_preferences(org,boss,'{"action":"quiet","version":0,"settings":{"start":"18:00","end":"08:00"}}');
  perform app_private.schedule_project_notices();
  select job_id into strict job from app_private.project_notice_delivery where kind='decision' and recipient=boss;
  if job is null or app_private.project_decisions(org,leader,'{"action":"list"}')->'entries'<>'[]' then
    raise exception 'Silêncio alterou autoridade'; end if;
  grant_request:=jsonb_build_object('action','grant','version',0,'director',leader,'startsAt',null,
    'endsAt',(now()+interval '15 days') at time zone 'America/Sao_Paulo');
  begin
    perform app_private.project_delegation(org,leader,grant_request);
    raise exception 'Não titular criou delegação';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_delegation(org,boss,grant_request||jsonb_build_object('director',admin_id));
    raise exception 'Operação recebeu delegação';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_delegation(org,boss,grant_request||jsonb_build_object('endsAt',now()-interval '1 day'));
    raise exception 'Período vencido';
  exception when sqlstate 'PT400' then null; end;
  config:=app_private.project_delegation(org,boss,grant_request);
  mandate:=(config#>>'{latest,id}')::uuid;
  if config#>>'{latest,state}'<>'active' or exists(select from app_private.project_notice_delivery where job_id=job)
    then raise exception 'Aviso antigo ativo'; end if;
  begin
    perform app_private.project_delegation(org,boss,grant_request||'{"version":1}');
    raise exception 'Delegações sobrepostas';
  exception when sqlstate 'PT409' then null; end;
  result:=app_private.project_decisions(org,person,proposal||jsonb_build_object('itemId',b,'requestId',gen_random_uuid()));
  perform app_private.schedule_project_notices();
  if app_private.schedule_project_notices()<>0 or (select count(distinct job_id) from app_private.project_notice_delivery
    where recipient=leader and kind='decision')<>2 then raise exception 'Roteamento do Slack'; end if;
  history:=app_private.project_decisions(org,leader,'{"action":"list"}');
  if jsonb_array_length(history->'entries')<>2 or history#>>'{entries,0,canOpen}'<>'false'
    or history#>>'{entries,0,delegation,holder}'<>'Dono' or history#>>'{entries,0,revision}'<>'2'
    or app_private.work_role(org,leader,pipeline) is not null then raise exception 'Fila ou permissão'; end if;
  response:=jsonb_build_object('action','respond','id',original_ref,'version',1,'revision',2,'requestId',gen_random_uuid(),
    'answer','approve','channel','panel','reason','A gravação começa amanhã.');
  begin
    perform app_private.project_decisions(org,boss,response||'{"revision":1}');
    raise exception 'Titular respondeu durante vigência';
  exception when sqlstate 'PT403' then null; end;
  perform app_private.project_decisions(org,leader,response);
  config:=app_private.project_delegation(org,boss,jsonb_build_object('action','revoke','id',mandate,'version',1));
  history:=app_private.project_decisions(org,boss,'{"action":"list"}');
  if config#>>'{latest,state}'<>'revoked' or history#>>'{entries,0,revision}'<>'3'
    or history#>>'{entries,1,outcome,author}'<>'Líder' or history#>>'{entries,1,delegation,id}'<>mandate::text
    or not exists(select from app_private.project_decisions where id=original_ref and holder=boss
      and decided_by=leader and delegation_id=mandate and revision=2)
    or not exists(select from app_private.work_items where id=a and priority='Alta' and version=2)
    or (select count(*) from app_private.project_notice_delivery where kind='decision')<>1
    or not exists(select from app_private.project_notice_delivery where item_id=b and recipient=boss and kind='decision')
    then raise exception 'Retorno ou histórico divergente'; end if;
  response:=response||jsonb_build_object('id',result->>'id','requestId',gen_random_uuid());
  begin
    perform app_private.project_decisions(org,leader,response);
    raise exception 'Delegado respondeu depois da revogação';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_decisions(org,boss,response||'{"revision":1}');
    raise exception 'Tela anterior à delegação';
  exception when sqlstate 'PT409' then null; end;
  config:=app_private.project_delegation(org,boss,grant_request||jsonb_build_object('version',1,
    'startsAt',(now()+interval '1 hour') at time zone 'America/Sao_Paulo'));
  if config#>>'{latest,state}'<>'scheduled' or app_private.project_decisions(org,leader,'{"action":"list"}')->'entries'<>'[]'
    then raise exception 'Início antecipado'; end if;
  reset role;
  update app_private.project_delegations set starts_at=now()-interval '1 hour' where organization_id=org and seq=2;
  set local role service_role;
  perform app_private.schedule_project_notices();
  if not exists(select from app_private.project_notice_delivery where item_id=b and recipient=leader and job_id is not null)
    then raise exception 'Não ativou'; end if;
  reset role;
  update app_private.project_delegations set ends_at=now()-interval '1 minute' where organization_id=org and seq=2;
  set local role service_role;
  begin
    perform app_private.project_decisions(org,leader,response||'{"revision":4}');
    raise exception 'Resposta após o fim';
  exception when sqlstate 'PT403' then null; end;
  perform app_private.schedule_project_notices();
  if not exists(select from app_private.project_notice_delivery where item_id=b and recipient=boss and job_id is not null)
    then raise exception 'Não devolveu'; end if;
  perform app_private.project_decisions(org,boss,response||'{"revision":5}');
end $$;
select 'OK' as project_delegation;
rollback;
