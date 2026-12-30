begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid; copy_board uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  editor uuid:=gen_random_uuid(); backup uuid:=gen_random_uuid();
  task jsonb; item uuid; extra uuid; ready uuid; blocked uuid; offer uuid; assigned uuid; row_data jsonb; feed jsonb;
  stamp text; q jsonb; receipt jsonb; input jsonb; job uuid; lease uuid; response jsonb; ref text; facts jsonb;
begin
  insert into public.organizations(id,name) values(org,'Notificações');
  insert into next_auth.users(id,name) values(boss,'Dono'),(leader,'Líder'),(person,'Cris Copy'),(admin_id,'Operação');
  insert into public.organization_members(organization_id,user_id,role) values
    (org,boss,'cliente'),(org,leader,'admin'),(org,person,'admin'),(org,admin_id,'superadmin');
  insert into app_private.slack_installations(team_id,organization_id,bot_token,scope)
    values(team,org,'fixture','users:read,im:write,chat:write,im:history');
  insert into public.organization_sectors(id,organization_id,name) values(sector,org,'Criação'),(other_sector,org,'Direção');
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,person,repeat('9',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,person,team,'UCOPY',challenge);
  insert into app_private.routine_contact_policies(id,organization_id,revision,enabled,sector_ids,weekdays,start_hour,end_hour,
    time_zone,max_company_per_day,max_person_per_day,reason,created_by,enabled_at,write_payload)
    values(gen_random_uuid(),org,1,true,array[sector,other_sector],array[1,2,3,4,5],9,18,'America/Sao_Paulo',5,2,'Teste',admin_id,now(),'{}');
  insert into app_private.organization_sector_slack_leaders(organization_id,sector_id,slack_team_id,slack_user_id)
    values(org,other_sector,team,'UBOSS');
  challenge:=gen_random_uuid();
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,boss,repeat('5',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,boss,team,'UBOSS',challenge);
  insert into next_auth.users(id,name) values(editor,'Eli'),(backup,'Bia');
  insert into public.organization_members(organization_id,user_id,role) values(org,editor,'admin'),(org,backup,'admin');
  challenge:=gen_random_uuid();
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,leader,repeat('6',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,leader,team,'ULEAD',challenge);
  insert into app_private.organization_sector_slack_leaders(organization_id,sector_id,slack_team_id,slack_user_id)
    values(org,sector,team,'ULEAD');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Vídeo',
    'participants',jsonb_build_object(person,'member',leader,'leader',editor,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));


  perform app_private.project_slack_channel(org,boss,jsonb_build_object(
    'team',team,'channel','CTEST','pipeline',pipeline,'action','allow','progress',true));
  task:=jsonb_build_object('action','create','title','Aurora','description','','kind','offer','pipelineId',pipeline,'stageId',start_id);
  copy_board:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(backup,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'))));
  offer:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object('pipelineId',copy_board)))->0->>'id')::uuid;
  assert app_private.work_role(org,leader,copy_board) is null;
  task:=task||jsonb_build_object('kind','task','taskType','operational','title','Edição','offerId',offer,
    'priority','Normal','assigneeId',person,'deadline',current_date+10);
  item:=(app_private.write_editing_items(org,boss,jsonb_build_array(task))->0->>'id')::uuid;
  assert (app_private.project_activity(org,leader,'{}')->>'hasEvents')::boolean is false;
  insert into app_private.project_distribution_events(organization_id,request_id,actor_id,pipeline_id,offer_id,command,result,recorded_at)
    select org,gen_random_uuid(),boss,pipeline,offer,'{"private":"texto reservado"}',jsonb_build_object(
      'itemId',item,'version',n+1,'state','selected','candidates','nome privado'), '2026-12-29 02:59Z'::timestamptz+n*interval '1 minute'
      from generate_series(0,20) n;
  insert into app_private.project_distribution_events(organization_id,request_id,actor_id,pipeline_id,offer_id,command,result)
    values(org,gen_random_uuid(),boss,copy_board,offer,'{}',jsonb_build_object('itemId',offer,'version',1,'state','needs_leader'));
  feed:=app_private.project_activity(org,leader,'{}');
  input:=jsonb_build_object('operation','report','requestId',gen_random_uuid(),'channel','panel',
    'itemId',item,'actionId',feed#>>'{entries,0,actionId}','version',21,'reason','Revisar a referência da entrega');
  receipt:=app_private.project_quality(org,leader,input);
  q:=jsonb_build_object('protocol',receipt#>>'{cases,0,protocol}');
  begin
    perform app_private.project_support(org,boss,'{"action":"list"}');
    raise exception 'Cliente no suporte';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_support(gen_random_uuid(),admin_id,q||'{"action":"read"}');
    raise exception 'Protocolo de outra empresa';
  exception when sqlstate 'PT403' then null; end;
  feed:=app_private.project_support(null,admin_id,'{"action":"list","agent":"projetos","reviewer":"unassigned"}');
  assert feed->>'total'='1' and feed::text !~ 'referência|reservado';
  assert app_private.project_support(org,admin_id,'{"action":"list","agent":"rotinas"}')->>'total'='0';
  insert into app_private.project_quality_corrections(organization_id,protocol,action_id,actor,source_id,source_version,
    target_id,target_version,source_title,target_title) values(org,(q->>'protocol')::uuid,(input->>'actionId')::uuid,
    leader,item,21,gen_random_uuid(),3,'Abertura 1','Abertura 2');
  response:=app_private.project_support(org,admin_id,q||'{"action":"read"}');
  assert response->>'state'='open' and response#>>'{correction,target}'='Abertura 2';
  assert not has_table_privilege('service_role','app_private.project_quality_corrections','update');
  row_data:=q||jsonb_build_object('action','claim','previous',null,'note','Assumi para investigar','id',gen_random_uuid());
  response:=app_private.project_support(org,admin_id,row_data);
  assert response->>'state'='review' and response->>'mine'='true';
  assert app_private.project_support(org,admin_id,row_data)=response;
  assert app_private.project_support(org,admin_id,jsonb_build_object('action','list','reviewer',admin_id))->>'total'='1';
  begin
    perform app_private.project_support(org,admin_id,row_data||jsonb_build_object('id',gen_random_uuid()));
    raise exception 'Assumiu novamente';
  exception when sqlstate 'PT409' then null; end;
  row_data:=q||jsonb_build_object('action','note','previous',response->'lastEvent','note','Análise reservada','id',gen_random_uuid());
  response:=app_private.project_support(org,admin_id,row_data);
  row_data:=q||jsonb_build_object('action','close','previous',response->'lastEvent','note','Parecer privado','id',gen_random_uuid());
  begin
    perform app_private.project_support(org,admin_id,row_data);
    raise exception 'Encerrou sem evidência nem devolutiva';
  exception when sqlstate 'PT400' then null; end;
  response:=app_private.project_support(org,admin_id,row_data||jsonb_build_object(
    'evidence','Conferência da versão 21','response','Resposta pública'));
  assert response->>'state'='closed' and jsonb_array_length(response->'history')=3;
  receipt:=app_private.project_quality(org,leader,q||'{"operation":"read","channel":"panel"}');
  assert receipt#>>'{cases,0,response}'='Resposta pública' and receipt::text !~ 'privado|reservada|Conferência|Assumi';
  assert not exists(select from app_private.project_guidance_events where organization_id=org);
  assert not has_table_privilege('service_role','app_private.project_quality_reviews','update');
end $$;
rollback;
