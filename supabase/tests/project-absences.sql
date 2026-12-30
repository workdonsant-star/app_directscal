begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  editor uuid:=gen_random_uuid(); backup uuid:=gen_random_uuid();
  normal uuid; urgent uuid; other uuid; extra uuid; changed uuid; ticket uuid; extension_id uuid;
  stamp text; q jsonb; receipt jsonb; answer jsonb; task jsonb; input jsonb; job uuid; lease uuid;
  first_day date:=current_date+10; due date; last_day date:=current_date+14;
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
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Vídeo',
    'participants',jsonb_build_object(person,'member',leader,'leader',editor,'member',backup,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));


  perform app_private.project_slack_channel(org,boss,jsonb_build_object(
    'team',team,'channel','CTEST','pipeline',pipeline,'action','allow','progress',true));
  task:=jsonb_build_object('action','create','kind','task','taskType','operational','description','','title','Edição',
    'offerId',null,'pipelineId',pipeline,'stageId',start_id,'assigneeId',person,'priority','Normal','deadline',first_day);
  normal:=(app_private.write_editing_items(org,boss,jsonb_build_array(task))->0->>'id')::uuid;
  -- Uma só entrega no primeiro intervalo. Não há disputa na fila.
  for n in 1..6 loop
    if n=3 then
      first_day:=current_date+20; last_day:=first_day;
      urgent:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
        'priority','Alta','title','Aurora','deadline',first_day)))->0->>'id')::uuid;
      for k in 1..2 loop
        perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
          'stageId',finish_id,'assigneeId',editor,'title','Edição anterior','deadline',current_date-1)));
      end loop;
      perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
        'stageId',finish_id,'assigneeId',backup,'title','Edição finalizada','deadline',current_date-1)));
    elsif n>=5 then
      first_day:=current_date+30+(n-5)*10; last_day:=first_day;
      other:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
        'priority','Urgente','title','Atlas','deadline',first_day)))->0->>'id')::uuid;
    end if;
    stamp:=extract(epoch from clock_timestamp())::text;
    q:=jsonb_build_object('kind','ambient','channel','CTEST','teamId',team,'userId','UCOPY','ts',stamp,'threadTs',stamp,
      'text','Ausência '||first_day||' '||last_day);
    if n in (2,4) then q:=(q-'threadTs')||'{"kind":"direct","channel":"DTEST"}'; end if;
    lease:=gen_random_uuid();
    insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
      values('ausencia/'||n,org,team,q,'processando',lease,clock_timestamp()+interval '1 minute') returning id into job;
    input:=jsonb_build_object('job',job,'lease',lease);
    assert app_private.project_absence(org,null,input||jsonb_build_object('lease',gen_random_uuid()))->>'state'='ignored';
    receipt:=app_private.project_absence(org,null,input);
    assert receipt->>'state'='recorded',receipt::text;
    assert app_private.project_absence(org,null,input)->>'state'='ignored';
    if n<=2 then
      assert (select count(*)=1 from app_private.project_absences where organization_id=org);
      assert (select count(*)=1 from app_private.project_absence_impacts where organization_id=org);
      select deadline into due from app_private.work_items where id=normal and version=2;
      assert due>last_day and extract(isodow from due)<=5;
    elsif n=3 then
      select id into strict extension_id from app_private.project_decision_state where item_id=urgent and holder=leader
        and action='deadline' and state='open';
      answer:=jsonb_build_object('channel','panel','action','respond','id',extension_id,'version',1,'revision',1,
        'requestId',gen_random_uuid(),'answer','decline','reason','O teste começa na data combinada.');
      perform app_private.project_decisions(org,leader,answer);
      perform app_private.project_decisions(org,leader,answer);
      select id into strict ticket from app_private.project_decision_state where item_id=urgent and action='substitute'
        and recipient=leader and state='open' and proposed='Eli' and evidence->>'matching'='2';
      assert (select assignee_id=person and version=1 and deadline=first_day from app_private.work_items where id=urgent);
      answer:=answer||jsonb_build_object('id',ticket,'requestId',gen_random_uuid(),'answer','approve','reason','Confirmo a indicação.');
      begin
        perform app_private.project_decisions(org,boss,answer); raise exception 'Só o head pode aprovar';
      exception when sqlstate 'PT403' then null; end;
      extra:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
        'title','Outra entrega','assigneeId',editor,'deadline',first_day)))->0->>'id')::uuid;
      assert (select state='changed' from app_private.project_decision_state where id=ticket);
      begin
        perform app_private.project_decisions(org,leader,answer); raise exception 'Mudou a fila do substituto';
      exception when sqlstate 'PT409' then null; end;
    elsif n=4 then
      select id into strict changed from app_private.project_decision_state where item_id=urgent and action='substitute'
        and recipient=leader and state='open' and proposed='Bia';
      assert ticket<>changed;
      answer:=answer||jsonb_build_object('id',changed,'requestId',gen_random_uuid());
      perform app_private.project_decisions(org,leader,answer);
      perform app_private.project_decisions(org,leader,answer);
      assert (select assignee_id=backup and version=2 and deadline=first_day from app_private.work_items where id=urgent);
      assert (select count(*)=1 from app_private.work_events where item_id=urgent and version=2);
    else
      select id into strict ticket from app_private.project_decision_state where item_id=other and holder=leader
        and action='deadline' and state='open';
      if n=6 then
        perform app_private.project_decisions(org,leader,answer||jsonb_build_object('id',ticket,'requestId',gen_random_uuid(),'answer','decline'));
        select id into strict changed from app_private.project_decision_state where item_id=other and action='substitute' and state='open';
        perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
          'action','update','version',1,'title','Nova versão','id',other,'deadline',first_day,'priority','Urgente')));
        assert (select state='changed' from app_private.project_decision_state where id=changed);
        begin
          perform app_private.project_decisions(org,leader,answer||jsonb_build_object('id',changed,'requestId',gen_random_uuid()));
          raise exception 'Mudou a tarefa';
        exception when sqlstate 'PT409' then null; end;
        assert (select assignee_id=person from app_private.work_items where id=other);
        continue;
      end if;
      perform app_private.project_decisions(org,leader,answer||jsonb_build_object('id',ticket,'requestId',gen_random_uuid()));
      assert (select assignee_id=person and version=2 and deadline>last_day from app_private.work_items where id=other);
      assert not exists(select from app_private.project_decisions where item_id=other and action='substitute');
    end if;
  end loop;
  assert (select count(*)=4 from app_private.project_absences where organization_id=org);
end $$;
rollback;
