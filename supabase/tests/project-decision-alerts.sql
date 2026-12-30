begin;
-- Relógio de negócio isolado. O lease continua no tempo real.
do $clock$
declare proc regprocedure;
begin
  foreach proc in array array['app_private.project_alert_receipt()'::regprocedure,
    'app_private.project_decision_alert(uuid,uuid,jsonb)'::regprocedure] loop
    execute replace(pg_get_functiondef(proc),'tick timestamptz:=clock_timestamp()',
      'tick timestamptz:=current_setting(''test.alert_clock'')::timestamptz');
  end loop;
  execute replace(pg_get_functiondef('app_private.project_notice_dispatch(jsonb)'::regprocedure),
    'day:=(tick at time zone', 'tick:=current_setting(''test.alert_clock'')::timestamptz; day:=(tick at time zone');
end $clock$;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; cmd jsonb; result jsonb; proposal jsonb; response jsonb;
  cmd_claim jsonb; receipt jsonb; lease uuid; ref uuid; binding uuid:=gen_random_uuid();
  check_at text; scenario text; code text;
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
    values(gen_random_uuid(),org,1,true,array[sector,other_sector],array[1,2,3,4,5],9,18,'America/Sao_Paulo',20,5,'Teste',admin_id,now(),'{}');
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


  cmd_claim:=jsonb_build_object('action','claim','membership',(select id from public.organization_members
    where organization_id=org and user_id=boss),'binding',binding,'authorizedAt','2026-01-01T00:00Z','until','2028-01-01T00:00Z');
  perform app_private.project_preferences(org,boss,'{"action":"workday","version":0,"settings":{"start":"09:00","end":"18:00","days":[1,2,3,4,5]}}');
  if app_private.project_business_time(org,'2027-01-08T20:30Z',120) is distinct from timestamptz '2027-01-11T13:30Z'
    then raise exception 'Sexta para segunda'; end if;
  perform app_private.project_preferences(org,boss,'{"action":"quiet","version":0,"settings":{"start":"18:00","end":"11:00"}}');
  foreach scenario in array array['common','critical','resolved','delegated'] loop
    perform set_config('test.alert_clock',case when scenario='common' then '2027-01-08T20:30Z' else '2027-01-09T00:00Z' end,true);
    a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('title',scenario)))->0->>'id')::uuid;
    if scenario<>'common' then
      b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('title','Dependente '||scenario,
        'deadline','2027-01-08','assigneeId',boss)))->0->>'id')::uuid;
      perform app_private.write_editing_items(org,boss,jsonb_build_array(jsonb_build_object('action','link','pipelineId',pipeline,
        'id',b,'targetId',a,'version',1)));
    end if;
    proposal:=jsonb_build_object('channel','panel','action','propose','itemId',a,'version',1,'boardVersion',1,
      'requestId',gen_random_uuid(),'priority','Urgente','reason','Reserva de estúdio.');
    ref:=(app_private.project_decisions(org,person,proposal)->>'id')::uuid;
    if not exists(select from app_private.project_decisions d where id=ref and
      d.expires_at>=app_private.project_business_time(org,d.created_at-interval '1 second',120)+interval '24 hours')
      then raise exception 'Validade não protege as horas úteis'; end if;
    perform app_private.schedule_project_notices();
    select job_id into strict job from app_private.project_notice_delivery where item_id=a and kind='decision' and recipient=boss;
    lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
    result:=app_private.project_notice_dispatch(jsonb_build_object('action','reserve','id',job,'lease',lease));
    code:=right(ref::text,12);
    if result->>'disposition' is distinct from 'enviar' or result->>'reference' is distinct from code
      then raise exception 'DM da decisão bloqueada %',scenario; end if;
    perform app_private.transition_slack_delivery(job,lease,'preparar','{"channel":"DTEST","text":"Aviso"}');
    perform app_private.transition_slack_delivery(job,lease,'enviar');
    if scenario='common' then
      perform app_private.transition_slack_delivery(job,lease,'incerto','{"code":"envio_sem_confirmacao"}');
      if exists(select from app_private.project_decision_alerts where decision_id=ref)
        then raise exception 'Relógio antes da confirmação'; end if;
      select updated_at::text into check_at from app_private.slack_delivery_jobs where id=job;
      perform app_private.project_notice_dispatch(jsonb_build_object('action','confirm','id',job,'channel','DTEST',
        'updatedAt',check_at,'ts','1200.0001'));
    else
      perform app_private.transition_slack_delivery(job,lease,'concluir','{"ts":"1200.1234"}');
    end if;
    update app_private.project_notices set read_at=clock_timestamp() where item_id=a and channel='bell';
    if scenario='common' then
      if not exists(select from app_private.project_decision_alerts where decision_id=ref and due_at='2027-01-11T13:30Z'
        and affected is null) then raise exception 'Prioridade sem risco interrompeu silêncio'; end if;
      perform set_config('test.alert_clock','2027-01-11T13:30Z',true);
      if app_private.project_decision_alert(org,boss,cmd_claim) is not null then raise exception 'Ignorou o silêncio'; end if;
      perform set_config('test.alert_clock','2027-01-11T14:00Z',true);
    else
      if not exists(select from app_private.project_decision_alerts where decision_id=ref and reason='owner_only_dependency_before_opening' and affected=b and due_at='2027-01-09T00:15Z')
        then raise exception 'Prazo de alerta crítico'; end if;
      perform set_config('test.alert_clock','2027-01-09T00:10Z',true);
      if scenario='critical' then
        perform app_private.project_preferences(org,boss,'{"action":"quiet","version":1,"settings":{"start":"18:00","end":"08:00"}}');
      end if;
      if scenario='resolved' then
        response:=jsonb_build_object('action','respond','id',ref,'version',1,'revision',1,'requestId',gen_random_uuid(),
          'answer','decline','channel','panel','reason','Manter a ordem.');
        perform app_private.project_decisions(org,boss,response);
      elsif scenario='delegated' then
        perform app_private.project_delegation(org,boss,jsonb_build_object('action','grant','version',0,'director',leader,
          'startsAt',null,'endsAt',(now()+interval '15 days') at time zone 'America/Sao_Paulo'));
      end if;
      perform set_config('test.alert_clock','2027-01-09T00:14:59.999Z',true);
      if app_private.project_decision_alert(org,boss,cmd_claim) is not null then raise exception 'Alerta antecipado'; end if;
      perform set_config('test.alert_clock','2027-01-09T00:15Z',true);
    end if;
    if app_private.project_decision_alert(org,boss,cmd_claim||jsonb_build_object('membership',gen_random_uuid())) is not null
      or app_private.project_decision_alert(org,boss,cmd_claim||'{"until":"2026-12-31T20:00Z"}') is not null
      then raise exception 'Vínculo inválido'; end if;
    receipt:=app_private.project_decision_alert(org,boss,cmd_claim);
    if scenario in ('resolved','delegated') then
      if receipt is not null or not exists(select from app_private.project_decision_alerts where decision_id=ref and state='cancelled')
        then raise exception 'Não cancelou %',scenario; end if;
      continue;
    end if;
    if receipt->>'reference' is distinct from code or app_private.project_decision_alert(org,boss,cmd_claim) is not null
      then raise exception 'Reserva única %',scenario; end if;
    if scenario='common' then
      perform app_private.project_decision_alert(org,boss,cmd_claim||receipt||'{"action":"finish","state":"retry"}');
      if app_private.project_decision_alert(org,boss,cmd_claim) is not null then raise exception 'Reenvio antecipado'; end if;
      perform set_config('test.alert_clock','2027-01-11T14:05Z',true);
      receipt:=app_private.project_decision_alert(org,boss,cmd_claim);
      if receipt->>'reference' is distinct from code then raise exception 'Reenvio sem correlação'; end if;
    end if;
    perform app_private.project_decision_alert(org,boss,cmd_claim||receipt||
      jsonb_build_object('action','finish','state','accepted','receipt',repeat('a',64)));
    if app_private.project_decision_alert(org,boss,cmd_claim) is not null then raise exception 'Repetiu envio'; end if;
  end loop;
end $$;
select 'OK' as project_decision_alerts;
rollback;
