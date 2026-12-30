begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); collaborator uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; cmd jsonb; result jsonb; cid uuid; chosen jsonb;
  lease uuid; incoming uuid; prompt jsonb; team_input jsonb; msg jsonb; input jsonb;
  friday constant date:='2027-01-08';
  morning constant timestamptz:='2027-01-08 09:00-03';
  evening constant timestamptz:='2027-01-08 18:00-03';
  monday constant timestamptz:='2027-01-11 09:00-03';
  silence uuid; waiting uuid; second_job uuid; confirmed uuid; delivered uuid;
  plan jsonb; reply jsonb; status jsonb; at_time timestamptz;
begin
  insert into public.organizations(id,name) values(org,'Notificações');
  insert into next_auth.users(id,name) values(boss,'Dono'),(leader,'Líder'),(collaborator,'Cris Copy'),(admin_id,'Operação');
  insert into public.organization_members(organization_id,user_id,role) values
    (org,boss,'cliente'),(org,leader,'admin'),(org,collaborator,'admin'),(org,admin_id,'superadmin');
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
    'participants',jsonb_build_object(collaborator,'member',leader,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Peça A','description','','kind','task','taskType','operational','offerId',null,
    'stageId',start_id,'pipelineId',pipeline,'assigneeId',leader,'deadline',date '2027-01-08');

  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Peça B"}'))->0->>'id')::uuid;
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;

  perform app_private.project_preferences(org,boss,'{"action":"workday","version":0,"settings":{"days":[1,2,3,4,5],"start":"09:00","end":"18:00"}}');
  perform app_private.project_preferences(org,boss,'{"action":"briefing","version":0,"settings":{"format":"daily","at":"17:00"}}');
  perform app_private.project_preferences(org,leader,'{"action":"quiet","version":0,"settings":{"start":"18:00","end":"10:00"}}');
  assert app_private.run_project_workday(morning-interval '1 minute')->>'queued'='0';
  assert app_private.run_project_workday(morning)->>'queued'='1';
  assert app_private.run_project_workday(morning)->>'queued'='0';
  select planned into strict plan from app_private.project_workdays where person=leader and work_date=friday;
  assert jsonb_array_length(plan)=2;
  select job_id into strict job from app_private.project_day_messages where person=leader and slot='open';
  lease:=gen_random_uuid();
  update app_private.slack_delivery_jobs set status='processando',lease_id=lease,lease_until=clock_timestamp()+interval '2 min' where id=job;
  reply:=app_private.project_day_context(job,lease,false,morning);
  assert reply->>'disposition'='adiar' and (reply->>'availableAt')::timestamptz=morning+interval '1 hour';
  reply:=app_private.project_day_context(job,lease,true,morning+interval '1 hour');
  assert reply#>>'{summary,total}'='2' and reply#>>'{summary,slot}'='open';
  assert not exists(select from app_private.project_day_messages where slot='daily');

  -- Uma atualização de A não responde à pergunta de B.
  at_time:=evening-interval '2 hours 1 minute';
  reset role;
  create function pg_temp.progress_clock() returns trigger language plpgsql as $clock$
  begin
    new.created_at:='2027-01-08 15:59-03';
    return new;
  end $clock$;
  create trigger progress_clock before insert on app_private.work_comments for each row execute function pg_temp.progress_clock();
  set local role service_role;
  insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at)
    values(org,a,1,1,boss,true,'Qual o andamento?',at_time+interval '1 minute'),
      (org,b,1,1,boss,true,'Qual o andamento?',at_time+interval '1 minute');
  perform app_private.project_team(org,leader,jsonb_build_object('action','progress','text','Revisei o título','id',a,
    'version',1,'boardVersion',1,'requestId',gen_random_uuid()));
  assert exists(select from app_private.project_contacts where item_id=a and progress_comment is not null);
  assert exists(select from app_private.project_contacts where item_id=b and progress_comment is null);
  reset role;
  drop trigger progress_clock on app_private.work_comments;
  set local role service_role;
  begin
    reset role;
    execute replace(pg_get_functiondef('app_private.schedule_projects()'::regprocedure),'tick timestamptz:=clock_timestamp()',
      $time$tick timestamptz:=timestamptz '2027-01-08 16:00-03'$time$);
    set local role service_role;
    assert app_private.schedule_projects()=1;
    assert app_private.schedule_projects()=0;
    assert exists(select from app_private.project_contacts where item_id=a and state='dispensado' and job_id is null);
    assert exists(select from app_private.project_contacts where item_id=b and state='fila' and job_id is not null);
    raise sqlstate 'PT999';
  exception when sqlstate 'PT999' then null; end;
  assert app_private.project_day_comparison('[{"id":"A"},{"id":"B"},{"id":"C"}]',
    '[{"id":"A","delivered":true},{"id":"B","delivered":false},{"id":"D","delivered":false}]')
    ='{"planned":3,"completed":1,"pending":1,"unavailable":1,"added":1}'::jsonb;
  assert app_private.run_project_workday(evening-interval '1 hour')->>'queued'='1';
  assert app_private.run_project_workday(evening)->>'queued'='1';
  assert app_private.run_project_workday(evening)->>'queued'='0';
  assert (select count(*)=1 from app_private.project_day_messages where slot='daily' and person=boss);
  select job_id into strict job from app_private.project_day_messages where person=leader and slot='close';
  lease:=gen_random_uuid();
  update app_private.slack_delivery_jobs set status='processando',lease_id=lease,lease_until=clock_timestamp()+interval '2 min' where id=job;
  assert app_private.project_day_context(job,lease,false,evening)->>'disposition'='adiar';
  reply:=app_private.project_day_context(job,lease,false,monday+interval '1 hour');
  assert reply#>>'{summary,total}'='1' and (reply#>>'{summary,items,0,id}')::uuid=b;
  assert (select planned=plan and comparison->>'pending'='2' and next_date=monday::date and jsonb_array_length(upcoming)=2
    from app_private.project_workdays where person=leader and work_date=friday);
  perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('action','update',
    'id',b,'version',1,'title','Peça B','stageId',finish_id)));
  perform app_private.run_project_workday(evening+interval '5 hours');
  assert (select planned=plan and jsonb_array_length(upcoming)=1 and actual @> '[{"gap":true}]'::jsonb
    from app_private.project_workdays where person=leader and work_date=friday);
  assert app_private.project_day_context(job,lease,true,monday+interval '1 hour')->>'disposition'='cancelar';
  assert not exists(select from app_private.routine_contact_reservations where job_id=job);
  perform app_private.project_preferences(org,boss,'{"action":"briefing","version":1,"settings":{"format":"short"}}');
  perform app_private.run_project_workday(monday+interval '5 hours');
  perform app_private.run_project_workday(monday+interval '8 hours');
  assert (select count(*)=2 from app_private.project_day_messages where slot in ('middle','last') and person=boss);
  -- Entrega confirmada sem resposta, falha sem recibo e uma única ocorrência.
  delivered:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Com recibo"}'))->0->>'id')::uuid;
  waiting:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Falha"}'))->0->>'id')::uuid;
  prompt:=jsonb_build_object('kind','projeto','teamId',team,'userId','UCOPY','channel','pendente','ts','0.0');
  insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,updated_at,delivered_ts,reply)
    values('ok',org,team,prompt,'concluido',morning,'1700000000.001','{"channel":"DTEST"}') returning id into confirmed;
  insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,updated_at)
    values('err',org,team,prompt,'falhou',morning) returning id into second_job;
  insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at,state,job_id)
    values(org,delivered,1,1,boss,true,'Qual o andamento?',morning,'fila',confirmed),
      (org,waiting,1,1,boss,true,'Qual o andamento?',morning,'fila',second_job);
  assert app_private.record_project_silences(morning+interval '23 hours 59 minutes')=0;
  assert app_private.record_project_silences(morning+interval '24 hours')=1;
  assert app_private.record_project_silences(morning+interval '25 hours')=0;
  select contact_id into strict silence from app_private.project_silences where organization_id=org and item_id=delivered;
  begin
    perform app_private.project_workday(org,boss,'{"action":"history"}'); raise exception 'Supervisão interna exposta';
  exception when sqlstate 'PT403' then null; end;
  assert jsonb_array_length(app_private.project_workday(org,admin_id,'{"action":"history"}'))=1;
  prompt:=jsonb_build_object('kind','direct','teamId',team,'userId','UCOPY','channel','DTEST','ts','1700200000.001',
    'threadTs','1700000000.001','text','ANDAMENTO Concluí a primeira parte');
  lease:=gen_random_uuid();
  insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
    values('reply',org,team,prompt,'processando',lease,clock_timestamp()+interval '1 minute') returning id into incoming;
  assert app_private.project_reply(incoming,lease,true) like '%CONFIRMO%';
  assert app_private.project_reply(incoming,lease,true) like '%CONFIRMO%';
  assert (select replied_at is not null from app_private.project_silences where contact_id=silence);
  assert (select count(*)=1 and max(version)=2 from app_private.work_comments where item_id=delivered);
  assert (select count(*)=0 from app_private.work_comments where item_id=waiting);
end $$;
rollback;
