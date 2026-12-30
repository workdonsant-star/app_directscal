begin;
do $$
declare
  jobs uuid[]:='{}'; n int; tick timestamptz; stale uuid:=gen_random_uuid();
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
  insert into public.organization_members(organization_id,user_id,role) values(org2,person,'cliente');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  assert not has_table_privilege('authenticated','app_private.project_incidents','select');
  assert not has_table_privilege('service_role','app_private.project_incidents','update');
  assert not has_function_privilege('anon','app_private.project_monitor(uuid,uuid,jsonb)','execute');
  begin
    perform app_private.project_monitor(org,boss,'{}');
    raise exception 'Dono leu auditoria';
  exception when sqlstate 'PT403' then null; end;
  prompt:=jsonb_build_object('teamId',team,'kind','direct','text','Consulta reservada');
  for n in 1..5 loop
    jobs:=array_append(jobs,app_private.enqueue_slack_delivery('slot-'||n,team,prompt));
  end loop;
  assert app_private.enqueue_slack_delivery('slot-1',team,prompt)=jobs[1];
  for n in 1..4 loop
    assert app_private.claim_slack_delivery(jobs[n]) is not null;
  end loop;
  assert app_private.claim_slack_delivery(jobs[5]) is null;
  state:=app_private.project_monitor(org,admin_id,'{}');
  assert state @> '{"inFlight":4,"queued":5,"replays":1,"attempts":4,"revision":0}';
  assert state::text not like '%reservada%' and state->>'oldestSeconds' is not null;
  another:=app_private.enqueue_slack_delivery('independent','TOTHER',prompt||'{"teamId":"TOTHER"}');
  assert app_private.claim_slack_delivery(null)->>'id'=another::text;

  job:=jobs[1];
  update app_private.slack_delivery_jobs set lease_until=clock_timestamp()-interval '1 second' where id=job;
  assert app_private.project_monitor(org,admin_id,'{}')->>'stuck'='1';
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  perform app_private.transition_slack_delivery(job,lease,'falhar','{"code":"envio_recusado","retryable":false}');
  select updated_at into tick from app_private.slack_delivery_jobs where id=job;
  perform app_private.retry_slack_delivery(job,org,admin_id,tick);
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  perform app_private.transition_slack_delivery(job,lease,'preparar','{"text":"Resposta"}');
  perform app_private.transition_slack_delivery(job,lease,'enviar');
  perform app_private.transition_slack_delivery(job,lease,'concluir','{"ts":"900.001"}');
  assert app_private.claim_slack_delivery(job) is null;
  assert (select attempts=3 and delivered_ts='900.001' from app_private.slack_delivery_jobs where id=job);
  job:=jobs[2];
  select lease_id into lease from app_private.slack_delivery_jobs where id=job;
  perform app_private.transition_slack_delivery(job,lease,'preparar','{"text":"Resposta"}');
  perform app_private.transition_slack_delivery(job,lease,'enviar');
  update app_private.slack_delivery_jobs set lease_until=clock_timestamp()-interval '1 second' where id=job;
  assert app_private.claim_slack_delivery(job) is null;
  job:=jobs[3];
  for n in 1..5 loop
    select lease_id into lease from app_private.slack_delivery_jobs where id=job;
    perform app_private.transition_slack_delivery(job,lease,'falhar','{"code":"rate_limited","retryable":true}');
    update app_private.slack_delivery_jobs set available_at=now() where id=job returning updated_at into tick;
    perform app_private.claim_slack_delivery(job);
  end loop;
  begin
    perform app_private.retry_slack_delivery(job,org,admin_id,tick);
    raise exception 'Tentativas reiniciadas';
  exception when sqlstate 'PT409' then null; end;
  job:=jobs[4];
  select lease_id into lease from app_private.slack_delivery_jobs where id=job;
  perform app_private.transition_slack_delivery(job,lease,'preparar','{"text":"Resposta"}');
  perform app_private.project_pilot(org,boss,'{"mode":"owner","revision":1,"flags":["contact"]}');
  state:=app_private.project_monitor(org,admin_id,'{"event":"duplicate","revision":0}');
  assert state @> '{"revision":1,"duplicates":1,"failures":1,"uncertain":1,"queued":2}';
  assert app_private.project_recovery(org,boss,'{}')->>'ai'='interrupted';
  assert not app_private.project_allowed(org,array['read']);
  assert app_private.claim_slack_delivery(jobs[5]) is null;
  assert app_private.project_monitor(org2,admin_id,'{}') @> '{"revision":0,"replays":0,"inFlight":1}';
  begin
    perform app_private.transition_slack_delivery(job,lease,'enviar');
    raise exception 'Enviou após interrupção';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":3,"flags":["panel","read"]}');
    raise exception 'Religou com incidente';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform app_private.project_monitor(org,admin_id,'{"event":"release","revision":1}');
    raise exception 'Ignorou reserva ativa';
  exception when sqlstate 'PT409' then null; end;
  perform app_private.transition_slack_delivery(job,lease,'ignorar');
  cmd:=jsonb_build_object('action','create','title','Aurora','description','','kind','offer','pipelineId',pipeline,'stageId',start_id);
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  insert into app_private.project_turns(organization_id,actor_id,thread_id,request_id,offer_id,kind,versions,read_at,stored_at)
    values(org,boss,req,stale,a,'answered','[]',now(),now()-interval '31 days'),
          (org,boss,req,req,a,'answered','[]',now(),now());
  perform app_private.project_worker_seen('schedule');
  assert not exists(select from app_private.project_turns where request_id=stale);
  assert exists(select from app_private.project_turns where request_id=req);
  assert exists(select from app_private.work_items where id=a);
  assert exists(select from app_private.slack_delivery_jobs where id=jobs[1] and delivered_ts='900.001');
  begin
    perform app_private.project_monitor(org,admin_id,'{"event":"release","revision":0}');
    raise exception 'Versão antiga';
  exception when sqlstate 'PT409' then null; end;
  state:=app_private.project_monitor(org,admin_id,'{"event":"release","revision":1}');
  assert state @> '{"revision":2,"event":"release"}';
  assert app_private.project_pilot(org,admin_id,'{"mode":"admin"}') @> '{"granted":[],"blocked":["contact"]}';
  assert app_private.claim_slack_delivery(jobs[5]) is not null;
  assert app_private.claim_slack_delivery(jobs[2]) is null;
end $$;
rollback;
