begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; job uuid; cmd jsonb; result jsonb; history jsonb; proposal jsonb; response jsonb;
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
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Peça A','description','','kind','task','taskType','operational','offerId',null,
    'stageId',start_id,'pipelineId',pipeline,'assigneeId',person,'deadline',current_date+12);

  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  proposal:=jsonb_build_object('channel','panel','action','propose','itemId',a,'version',1,'boardVersion',1,
    'requestId',gen_random_uuid(),'priority','Alta','reason','Reserva de estúdio.');
  original_ref:=(app_private.project_decisions(org,person,proposal)->>'id')::uuid;

  perform app_private.schedule_project_notices();
  select job_id into strict job from app_private.project_notice_delivery where recipient=boss and kind='decision';
  reset role;
  -- Simula o recibo exato do aviso em uma DM já confirmada.
  update app_private.slack_delivery_jobs set status='concluido',delivered_ts='1400.001',
    reply='{"channel":"DTEST","text":"Aviso"}' where id=job;
  set local role service_role;
  prompt:=jsonb_build_object('teamId',team,'userId','UBOSS','kind','direct','text','Aprovar — Data confirmada.',
    'channel','DTEST','ts','1400.007','threadTs','1400.001');
  response:=jsonb_build_object('action','respond','id',original_ref,'version',1,'revision',1,
    'answer','approve','channel','slack','reason','Data confirmada.');
  for msg in select * from (values (prompt||'{"channel":"DOTHER"}'::jsonb),
    (prompt||'{"threadTs":"1300.002"}'),(prompt||'{"userId":"UCOPY"}'),(prompt-'threadTs')) as q(message) loop
    incoming:=app_private.enqueue_slack_delivery(gen_random_uuid()::text,team,msg);
    lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
    begin
      perform app_private.project_decisions(org,boss,response||jsonb_build_object('requestId',incoming,'leaseId',lease));
      raise exception 'Autorização sem correspondência de conversa e usuário';
    exception when sqlstate 'PT403' then null; end;
    perform app_private.transition_slack_delivery(incoming,lease,'ignorar');
  end loop;
  incoming:=app_private.enqueue_slack_delivery('answer-1',team,prompt);
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  result:=app_private.project_order(org,null,jsonb_build_object('action','slack','requestId',incoming,'leaseId',lease));
  if result#>>'{decision,id}' is distinct from original_ref::text or result->>'actorId' is distinct from boss::text
    then raise exception 'Vínculo incorreto'; end if;
  response:=response||jsonb_build_object('requestId',incoming,'leaseId',lease);
  perform app_private.project_decisions(org,boss,response);
  perform app_private.project_decisions(org,boss,response);
  perform app_private.transition_slack_delivery(incoming,lease,'preparar','{"text":"Registrada"}');
  perform app_private.transition_slack_delivery(incoming,lease,'enviar');
  perform app_private.transition_slack_delivery(incoming,lease,'concluir','{"ts":"1400.1234"}');
  if app_private.enqueue_slack_delivery('answer-1',team,prompt)<>incoming or app_private.claim_slack_delivery(incoming) is not null
    then raise exception 'Reentrega duplicada'; end if;
  history:=app_private.project_decisions(org,boss,'{"action":"list"}');
  if history#>>'{entries,0,outcome,channel}' is distinct from 'slack'
    or (select count(*) from app_private.work_comments where item_id=a)<>1
    or not exists(select from app_private.project_decision_alerts where decision_id=original_ref and state='cancelled')
    then raise exception 'Decisão sem efeito único'; end if;
  begin
    perform app_private.project_decisions(org,boss,response||jsonb_build_object('requestId',gen_random_uuid(),
      'channel','panel','answer','decline'));
    raise exception 'Uma segunda decisão foi aceita';
  exception when sqlstate 'PT409' then null; end;
  team_input:=jsonb_build_object('team',team,'channel','CTEST','pipeline',pipeline,'action','allow','orders',false);
  begin
    perform app_private.project_slack_channel(org,leader,team_input);
    raise exception 'Outro papel liberou acesso ao canal';
  exception when sqlstate 'PT403' then null; end;
  prompt:=prompt||'{"kind":"mention","channel":"CTEST","text":"<@BOT> Quando sai a leva 12 da Aurora?"}';
  incoming:=app_private.enqueue_slack_delivery('denied-1',team,prompt);
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  if app_private.order_sender(org,incoming,lease) is not null then raise exception 'Canal não autorizado'; end if;
  perform app_private.project_slack_channel(org,boss,team_input);
  if app_private.order_sender(org,incoming,lease) is not null then raise exception 'Recebimento anterior à autorização'; end if;
  incoming:=app_private.enqueue_slack_delivery('query-1',team,prompt||'{"ts":"1400.009"}');
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  result:=app_private.project_order(org,null,jsonb_build_object('action','slack','requestId',incoming,'leaseId',lease));
  if result->'pipelines' is distinct from jsonb_build_array(pipeline) or app_private.slack_project_scope(incoming,boss,true) is not null
    then raise exception 'Canal de leitura com escopo divergente'; end if;
  perform app_private.transition_slack_delivery(incoming,lease,'preparar','{"text":"Resposta"}');
  perform app_private.project_slack_channel(org,boss,team_input||'{"action":"revoke"}');
  begin
    perform app_private.transition_slack_delivery(incoming,lease,'enviar');
    raise exception 'Envio preparado após revogação';
  exception when sqlstate 'PT403' then null; end;
end $$;
select 'OK' as project_slack;
rollback;
