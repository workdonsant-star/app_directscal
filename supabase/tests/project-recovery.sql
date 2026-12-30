begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; job uuid; cmd jsonb; result jsonb; history jsonb; proposal jsonb; response jsonb;
  org2 uuid:=gen_random_uuid(); another uuid; fresh uuid; state jsonb;
  req uuid:=gen_random_uuid(); policy uuid:=gen_random_uuid(); failure jsonb:='{"status":"failed","reason":"provider_unavailable"}';
  original_ref uuid; lease uuid; incoming uuid; prompt jsonb; team_input jsonb; msg jsonb;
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
  insert into public.organizations(id,name) values(org2,'Segunda empresa');
  insert into app_private.slack_installations(team_id,organization_id,bot_token,scope)
    values('TOTHER',org2,'fixture','users:read,im:write,chat:write,im:history');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  state:=app_private.project_recovery(org,boss,'{}');
  assert state->>'ai'='normal' and state->>'slack'='normal';
  begin
    perform app_private.project_recovery(org2,boss,'{}');
    raise exception 'Consultou outra empresa';
  exception when sqlstate 'PT403' then null; end;
  insert into app_private.project_intents(organization_id,actor_id,request_id,policy_version,catalog_revision,digest,outcome,started_at,finished_at)
    values(org,boss,req,1,policy,repeat('1',64),failure,now()-interval '2 hours',now()-interval '2 hours');
  state:=app_private.project_recovery(org,boss,'{}');
  assert state->>'ai'='unavailable' and state#>>'{requests,0,reason}'='uninterpreted';
  assert app_private.project_recovery(org,person,'{}')->'requests'='[]';
  begin
    perform app_private.project_recovery(org,boss,jsonb_build_object('requestId',req));
    raise exception 'Reexecutou uma interpretação falha';
  exception when sqlstate 'PT403' then null; end;
  perform app_private.project_pilot(org,boss,'{"mode":"owner","revision":1,"flags":["integration"]}');
  assert app_private.project_recovery(org,boss,'{}')->>'ai'='paused';
  perform app_private.project_pilot(org,boss,'{"mode":"owner","revision":2,"flags":[]}');
  insert into app_private.project_intents(organization_id,actor_id,request_id,policy_version,catalog_revision,digest,outcome,finished_at)
    values(org,boss,gen_random_uuid(),3,policy,repeat('2',64),'{"status":"answered","reason":"ok"}',now());
  assert app_private.project_recovery(org,boss,'{}')->>'ai'='normal';
  prompt:=jsonb_build_object('teamId',team,'userId','UBOSS','kind','direct','text','Andamento da oferta',
    'channel','DTEST','ts','1400.007');
  job:=app_private.enqueue_slack_delivery('auth-failed',team,prompt);
  incoming:=app_private.enqueue_slack_delivery('pending',team,prompt);
  another:=app_private.enqueue_slack_delivery('independent','TOTHER',prompt||'{"teamId":"TOTHER"}');
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  perform app_private.transition_slack_delivery(job,lease,'falhar','{"code":"invalid_auth","retryable":false}');
  assert app_private.project_recovery(org,boss,'{}')->>'slack'='disconnected';
  assert app_private.claim_slack_delivery(incoming) is null;
  assert exists(select from app_private.slack_delivery_jobs where id=incoming and attempts=0);
  assert app_private.claim_slack_delivery(another) is not null;
  update app_private.slack_installations set revoked_at=null,installed_at=clock_timestamp() where team_id=team;
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  assert lease is not null;
  update app_private.slack_installations set installed_at=clock_timestamp()+interval '1 second' where team_id=team;
  perform app_private.transition_slack_delivery(incoming,lease,'falhar','{"code":"invalid_auth","retryable":false}');
  assert app_private.project_recovery(org,boss,'{}')->>'slack'='normal';

  cmd:=jsonb_build_object('action','create','title','Aurora','description','','kind','offer','pipelineId',pipeline,'stageId',start_id);
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  fresh:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object(
    'kind','task','taskType','operational','title','Peça','offerId',a,'assigneeId',person)))->0->>'id')::uuid;
  req:=gen_random_uuid();
  insert into app_private.project_intents(organization_id,actor_id,request_id,policy_version,catalog_revision,digest,outcome,finished_at)
    values(org,boss,req,3,policy,repeat('3',64),jsonb_build_object('offerId',a,'status','prepared'),now());
  insert into app_private.project_orders(organization_id,actor_id,request_id,channel,pipeline_id,offer_id,policy_version,board_version,offer_version)
    values(org,boss,req,'panel',pipeline,a,3,1,1);
  insert into app_private.project_batch_positions(organization_id,request_id,actor_id,ordinal,pipeline_id,offer_id,
      board_version,offer_version,batch,first_ad,bodies,hooks,draft,automatic,receipts)
    values(org,req,boss,1,pipeline,a,1,1,1,1,1,1,'{}',true,jsonb_build_array(jsonb_build_object('id',fresh,'version',1))),
          (org,req,boss,2,pipeline,a,1,1,2,2,1,1,'{}',true,null);
  assert app_private.project_recovery(org,boss,'{}')#>>'{requests,0,reason}'='ready';
  update app_private.project_batch_positions set draft=jsonb_build_object('deadline',current_date-2) where request_id=req and ordinal=2;
  assert app_private.project_resume_reason(org,req)='expired';
  begin
    update app_private.project_batch_positions set writing=true where request_id=req and ordinal=2;
    raise exception 'Retomada com prazo vencido';
  exception when sqlstate 'PT409' then null; end;
  update app_private.project_batch_positions set draft='{}' where request_id=req and ordinal=2;
  insert into app_private.project_quality_cases(organization_id,request_id,reporter,agent,channel,action_id,item_id,item_version,snapshot,reason)
    values(org,gen_random_uuid(),boss,'projetos','panel',gen_random_uuid(),fresh,1,'{}','Rever a primeira peça');
  assert app_private.project_resume_reason(org,req)='reported';
  begin
    perform app_private.project_recovery(org,boss,jsonb_build_object('requestId',req));
    raise exception 'Continuou após reporte';
  exception when sqlstate 'PT409' then null; end;
  update app_private.work_items set version=version+1,priority='Alta' where id=fresh;
  assert app_private.project_resume_reason(org,req)='changed';
  assert exists(select from app_private.work_items where id=fresh and priority='Alta' and version=2);
  perform app_private.project_pilot(org,boss,'{"mode":"owner","revision":3,"flags":["write"]}');
  assert app_private.project_resume_reason(org,req)='policy';
end $$;
rollback;
