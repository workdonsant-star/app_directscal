begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  editor uuid:=gen_random_uuid(); backup uuid:=gen_random_uuid();
  a uuid; b uuid; aux uuid; task jsonb; second_board uuid;
  job uuid; lease uuid; mid uuid; root uuid; stamp text; proposal jsonb; input jsonb; result jsonb; ref uuid;
  msg jsonb; first_user text; reference text; response jsonb; cfg jsonb; v int; stamp_at timestamp; outcome uuid;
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
  insert into next_auth.users(id,name) values(editor,'Eli'),(backup,'Bia');
  insert into public.organization_members(organization_id,user_id,role) values(org,editor,'admin'),(org,backup,'admin');
  challenge:=gen_random_uuid();
  insert into app_private.slack_identity_challenges(id,organization_id,user_id,code_hash) values(challenge,org,editor,repeat('6',64));
  insert into app_private.slack_identity_links(organization_id,user_id,slack_team_id,slack_user_id,challenge_id)
    values(org,editor,team,'UVIDEO',challenge);
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member',leader,'leader',editor,'member',backup,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));



  second_board:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Vídeo',
    'participants',jsonb_build_object(person,'member',editor,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Edição'),jsonb_build_object('id',finish_id,'title','Entregue','completed',true))));
  proposal:=jsonb_build_object('team',team,'channel','CLEAD','pipeline',pipeline,'action','allow','leadership',true);
  task:=jsonb_build_object('action','create','kind','task','taskType','operational','description','','title','Outra entrega',
    'offerId',null,'pipelineId',pipeline,'stageId',start_id,'assigneeId',person,'priority','Normal','deadline',current_date+30);
  aux:=(app_private.write_editing_items(org,boss,jsonb_build_array(task))->0->>'id')::uuid;
  for n in 1..4 loop
    stamp_at:=current_date+10+n+time '09:00';
    a:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object('title','Aurora '||n)))->0->>'id')::uuid;
    b:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
      'pipelineId',second_board,'title','Atlas '||n,'deadline',current_date+29)))->0->>'id')::uuid;
    for k in 0..4 loop
      first_user:=case when k in (1,4) then 'UVIDEO' else 'UCOPY' end;
      reference:=case when k=4 then b::text else a::text end;
      stamp:=extract(epoch from clock_timestamp())::text;
      msg:=jsonb_build_object('kind','direct','channel','D'||first_user,'teamId',team,'userId',first_user,
        'ts',stamp,'text','Priorize '||reference||' no estúdio. Motivo pessoal confidencial');
      lease:=gen_random_uuid();
      insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
        values('ordem/'||n||'/'||k,org,team,msg,'processando',lease,clock_timestamp()+interval '1 minute') returning id into job;
      input:=jsonb_build_object('job',job,'lease',lease,'action','order','reference',reference,'slot',stamp_at,'resource','studio');
      result:=app_private.project_mediation(org,null,input);
      assert app_private.project_mediation(org,null,input)->>'state'='ignored';
      if k=0 and n=1 then
        assert result->>'state'='unconfigured',result::text;
        perform app_private.project_slack_channel(org,boss,proposal);
        perform app_private.project_slack_channel(org,boss,proposal||jsonb_build_object('pipeline',second_board));
      elsif k=1 then assert result->>'state'='ignored',result::text;
      else assert result->>'state'='handled',result::text; end if;
      perform app_private.transition_slack_delivery(job,lease,'ignorar');
    end loop;
    select id,root_job into strict mid,root from app_private.project_mediations where organization_id=org and slot=stamp_at;
    assert (select priority='Normal' from app_private.work_items where id=a);
    assert (select count(*)=1 from app_private.slack_delivery_jobs where event_id='mediacao/'||mid||'/abertura');
    result:=app_private.claim_slack_delivery(root);
    input:=jsonb_build_object('job',root,'lease',result->>'lease_id','action','render');
    result:=app_private.project_mediation(org,null,input);
    assert result->>'state'='topic' and result->>'suggestion'='B' and result::text !~ 'Aurora|Atlas|confidencial',result::text;
    lease:=(input->>'lease')::uuid;
    perform app_private.transition_slack_delivery(root,lease,'preparar','{"text":"A ou B?"}');
    if n=4 then
      perform app_private.project_slack_channel(org,boss,proposal||'{"action":"revoke"}');
      begin
        perform app_private.transition_slack_delivery(root,lease,'enviar','{}'); raise exception 'Destino revogado';
      exception when sqlstate 'PT403' then null; end;
      exit;
    end if;
    perform app_private.transition_slack_delivery(root,lease,'enviar','{}');
    perform app_private.transition_slack_delivery(root,lease,'concluir',jsonb_build_object('ts',n||'.1234'));
    if n=1 then
      perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
        'action','update','id',aux,'version',1,'title','Continua em andamento')));
      assert (select version=2 from app_private.work_items where id=aux);
    end if;
    if n=3 then
      update app_private.slack_delivery_jobs set updated_at=clock_timestamp()-interval '8 days' where id=root;
      perform app_private.review_mediations();
      perform app_private.review_mediations();
    else
      for k in 0..2 loop
        first_user:=case k when 0 then 'UBOSS' when 1 then 'UCOPY' else 'UVIDEO' end;
        stamp:=extract(epoch from clock_timestamp())::text;
        msg:=jsonb_build_object('kind','thread_reply','channel','CLEAD','teamId',team,'userId',first_user,'ts',stamp,
          'threadTs',n||'.1234','text',case when k=2 and n=2 then 'B' else 'A' end);
        lease:=gen_random_uuid();
        insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
          values('voto/'||n||'/'||k,org,team,msg,'processando',lease,clock_timestamp()+interval '1 minute') returning id into job;
        input:=jsonb_build_object('job',job,'lease',lease,'action','vote','vote',msg->>'text');
        result:=app_private.project_mediation(org,null,input);
        assert result->>'state'=case when k=0 then 'ignored' else 'handled' end,result::text;
        if k<2 or n=2 then assert (select priority='Normal' from app_private.work_items where id=a); end if;
      perform app_private.transition_slack_delivery(job,lease,'ignorar');
      end loop;
    end if;
    if n=1 then
      assert (select priority='Urgente' and version=2 from app_private.work_items where id=a);
      assert not exists(select from app_private.project_decisions where item_id=a);
    else
      select id,revision into strict ref,v from app_private.project_decision_state where item_id=a and action='mediation'
        and state='open' and recipient=boss;
      assert (select count(*)=1 from app_private.project_notices where item_id=a and recipient=boss and kind='decision'
        and channel='slack' and cancelled_at is null);
      response:=jsonb_build_object('channel','panel','action','respond','id',ref,'version',1,'revision',v,
        'requestId',gen_random_uuid(),'answer','approve','choice','B','reason','O prazo da segunda entrega é anterior.');
      if n=2 then
        cfg:=app_private.project_delegation(org,boss,jsonb_build_object('action','grant','version',0,'director',backup,
          'startsAt',null,'endsAt',(now()+interval '15 days') at time zone 'America/Sao_Paulo'));
        assert (select recipient=backup and revision=2 from app_private.project_decision_state where id=ref);
        perform app_private.project_delegation(org,boss,jsonb_build_object('action','revoke','id',cfg#>>'{latest,id}','version',1));
        begin
          perform app_private.project_decisions(org,backup,response||'{"revision":2}'); raise exception 'Delegação revogada';
        exception when sqlstate 'PT403' then null; end;
        response:=response||'{"revision":3}';
      end if;
      perform app_private.project_decisions(org,boss,response);
      perform app_private.project_decisions(org,boss,response);
      assert (select priority='Urgente' and version=2 from app_private.work_items where id=b);
    end if;
    select outcome_job into strict outcome from app_private.project_mediations where id=mid;
    result:=app_private.claim_slack_delivery(outcome);
    assert result#>>'{question,threadTs}'=n||'.1234';
    result:=app_private.project_mediation(org,null,jsonb_build_object('job',outcome,'lease',result->>'lease_id','action','render'));
    assert result->>'state'='result' and result::text !~ 'confidencial|prazo|entrega',result::text;
  end loop;
end $$;
rollback;
