begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; cmd jsonb; result jsonb; cid uuid; chosen jsonb;
  lease uuid; incoming uuid; prompt jsonb; team_input jsonb; msg jsonb; input jsonb;
  preview jsonb; receipt jsonb; candidate jsonb; ticket uuid; foreign_ticket uuid; note uuid; changed jsonb;
  instant timestamptz; stamp text; root text; series_id uuid; rule jsonb;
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
  cmd:=jsonb_build_object('action','create','title','Abertura 1','description','','kind','task','taskType','operational','offerId',null,
    'stageId',start_id,'pipelineId',pipeline,'assigneeId',boss,'deadline',current_date);

  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Abertura 2"}'))->0->>'id')::uuid;
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  team_input:=jsonb_build_object('team',team,'channel','CTEST','pipeline',pipeline,'action','allow','orders',false);
  perform app_private.project_slack_channel(org,boss,team_input);
  prompt:=jsonb_build_object('kind','ambient','channel','CTEST','teamId',team,'userId','UBOSS',
    'text','Terminei a primeira parte da Abertura 1. Agora vou escrever o restante.',
    'ts',extract(epoch from clock_timestamp())::text);
  if app_private.enqueue_slack_delivery('readonly',team,prompt) is not null then raise exception 'Leitura sem autorização'; end if;
  perform app_private.project_slack_channel(org,boss,team_input||'{"progress":true}');
  if app_private.enqueue_slack_delivery('before',team,prompt) is not null then raise exception 'Relato retroativo'; end if;
  instant:=clock_timestamp(); stamp:=extract(epoch from instant)::text;
  prompt:=prompt||jsonb_build_object('ts',stamp,'threadTs',stamp);
  rule:='{"days":[0,1,2,3,4,5,6],"times":["00:00","23:59"]}';
  insert into app_private.project_contact_schedules(organization_id,item_id,item_version,routine,exceptions)
    values(org,a,1,rule,'{}') returning id into series_id;
  insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at,schedule_id)
    values(org,a,1,1,boss,false,'Como está o andamento da tarefa?',instant,series_id) returning id into cid;
  insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at)
    values(org,b,1,1,boss,false,'Como está o andamento da tarefa?',instant+interval '1 day');
  job:=app_private.enqueue_slack_delivery('direct-progress',team,prompt);
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  input:=jsonb_build_object('action','read','statement',prompt->>'text','job',job,'lease',lease);
  result:=app_private.project_slack_progress(org,null,input);
  if result->>'state' is distinct from 'match' or jsonb_array_length(result->'items')<>2 then raise exception 'Atribuições ausentes'; end if;
  chosen:=jsonb_build_object('id',a,'version',1,'boardVersion',1);
  input:=input||jsonb_build_object('action','save','items',jsonb_build_array(chosen));
  begin
    perform app_private.project_slack_progress(org,leader,input);
    raise exception 'Outra identidade publicou';
  exception when sqlstate 'PT403' then null; end;
  if app_private.project_slack_progress(org,boss,input)->>'state' is distinct from 'recorded'
    or app_private.project_slack_progress(org,boss,input)->>'state' is distinct from 'recorded' then raise exception 'Andamento ausente'; end if;
  if not exists(select from app_private.project_slack_progress_events e join app_private.work_comments c on c.id=e.comment_id
    where e.actor_id=boss and e.reported_at=instant and e.message_ts=stamp and e.channel_id='CTEST'
      and c.author_id=boss and e.item_id=a and e.skipped_contact=cid and c.body='Andamento · '||(prompt->>'text'))
    then raise exception 'Origem ou dispensa não conferem'; end if;
  select comment_id into strict note from app_private.project_slack_progress_events where job_id=job;
  begin
    perform app_private.work_conversation(org,boss,a,jsonb_build_object('action','delete','id',note,'version',1));
    raise exception 'Apagou o avanço pelo comentário';
  exception when sqlstate 'PT409' then null; end;
  begin
    update app_private.project_slack_progress_events set item_id=b where job_id=job;
    raise exception 'Vínculo substituído sem protocolo';
  exception when sqlstate 'PT409' then null; end;
  preview:=jsonb_build_object('operation','preview','channel','panel','actionId',job);
  result:=app_private.project_correction(org,boss,preview);
  assert result#>>'{source,title}'='Abertura 1' and result#>>'{targets,0,title}'='Abertura 2';
  candidate:=preview||jsonb_build_object('operation','move','itemId',a,'version',1,'targetId',b,'targetVersion',1);
  begin
    perform app_private.project_correction(org,boss,candidate);
    raise exception 'Correção sem reporte';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform app_private.project_correction(org,person,preview);
    raise exception 'Outra pessoa propôs o ajuste';
  exception when sqlstate 'PT403' then null; end;
  input:=jsonb_build_object('operation','report','channel','panel','actionId',job,'itemId',a,'version',1,
    'requestId',gen_random_uuid(),'reason','A entrega pertence à abertura 2.');
  receipt:=app_private.project_quality(org,boss,input);
  ticket:=(receipt#>>'{cases,0,protocol}')::uuid;
  candidate:=candidate||jsonb_build_object('protocol',ticket);
  begin
    perform app_private.project_correction(org,boss,candidate||jsonb_build_object('protocol',gen_random_uuid()));
    raise exception 'Protocolo inválido';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_correction(org,boss,candidate||jsonb_build_object('actionId',gen_random_uuid()));
    raise exception 'Outro evento';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_correction(org,boss,candidate||'{"version":2}');
    raise exception 'Versão da ação divergente';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform app_private.project_correction(org,boss,candidate||'{"targetVersion":2}');
    raise exception 'Versão do destino divergente';
  exception when sqlstate 'PT409' then null; end;
  begin
    update app_private.work_items set version=2,priority='Alta' where organization_id=org and id=a;
    changed:=app_private.project_correction(org,boss,preview);
    assert changed->>'state'='changed' and changed#>>'{source,version}'='2';
    begin
      perform app_private.project_correction(org,boss,candidate);
      raise exception 'Decisão posterior desfeita';
    exception when sqlstate 'PT409' then null; end;
    assert exists(select from app_private.work_items where id=a and priority='Alta' and version=2);
    raise sqlstate 'PT001';
  exception when sqlstate 'PT001' then null; end;
  begin
    perform app_private.project_correction(org,boss,candidate);
    raise sqlstate 'PT002';
  exception when sqlstate 'PT002' then null; end;
  assert (select count(*)=1 from app_private.project_quality_cases where organization_id=org);
  assert not exists(select from app_private.project_quality_corrections where organization_id=org);
  assert exists(select from app_private.project_slack_progress_events where job_id=job and item_id=a and skipped_contact=cid);
  result:=app_private.project_correction(org,boss,candidate);
  assert result->>'state'='corrected' and result#>>'{target,title}'='Abertura 2';
  assert app_private.project_correction(org,boss,candidate)=result;
  assert app_private.project_correction(org,boss,preview)=result;
  receipt:=app_private.project_quality(org,boss,input);
  assert receipt#>>'{cases,0,protocol}'=ticket::text and receipt#>>'{cases,0,correction,id}'=b::text;
  result:=app_private.project_support(org,admin_id,jsonb_build_object('action','read','protocol',ticket));
  assert result->>'state'='open' and result#>>'{correction,target}'='Abertura 2';
  assert exists(select from app_private.project_slack_progress_events s join app_private.work_comments c
    on s.organization_id=c.organization_id and s.item_id=c.item_id and s.comment_id=c.id
    where s.job_id=job and s.item_id=b and c.body='Andamento · '||(prompt->>'text') and s.skipped_contact is null);
  assert (select count(*)=1 from app_private.work_comments where item_id=b);
  assert exists(select from app_private.work_comments where id=note and deleted_at is not null);
  assert exists(select from app_private.work_comments where item_id=a and body like 'Andamento transferido%');
  perform app_private.project_team(org,boss,chosen||jsonb_build_object('action','progress',
    'requestId',gen_random_uuid(),'text','Novo avanço manual'));
  assert exists(select from app_private.work_comments where item_id=a and body like '%Novo avanço manual');
end $$;
rollback;
