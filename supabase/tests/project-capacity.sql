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
    'participants',jsonb_build_object(person,'member',leader,'leader',editor,'member',backup,'member'),'stages',jsonb_build_array(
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
  extra:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'title','Narração','assigneeId',editor)))->0->>'id')::uuid;
  blocked:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'title','Aguardando','assigneeId',null,'deadline',current_date+2)))->0->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(jsonb_build_object('action','link','pipelineId',pipeline,
    'id',blocked,'version',1,'targetId',extra)));
  ready:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'title','Abertura livre','assigneeId',null)))->0->>'id')::uuid;
  assert app_private.capacity_offer(org,person,pipeline) is null;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'action','update','id',item,'version',1,'stageId',finish_id)));
  perform app_private.open_capacity_case(org,person,pipeline,'free','outra-checagem');
  feed:=app_private.project_decisions(org,leader,'{"action":"list"}')->'capacity';
  assert jsonb_array_length(feed)=1 and feed#>>'{0,offer,itemId}'=ready::text and feed#>>'{0,offer,matching}'='1',feed::text;
  assert (select count(*)=1 from app_private.project_notice_delivery where kind='capacity' and recipient=leader);
  assert (select assignee_id is null from app_private.work_items where id=ready);
  assert app_private.capacity_feed(org,boss)='[]' and app_private.capacity_feed(org,person)='[]' and app_private.capacity_feed(org,editor)='[]';
  response:=jsonb_build_object('action','capacity','id',feed#>>'{0,id}','requestId',gen_random_uuid(),
    'resolution','assign','channel','panel','reference',feed#>>'{0,reference}');
  begin
    perform app_private.project_decisions(org,boss,response); raise exception 'Decisão exclusiva do líder';
  exception when sqlstate 'PT403' then null; end;
  assigned:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||'{"title":"Mudou a fila"}'))->0->>'id')::uuid;
  assert app_private.capacity_feed(org,leader)='[]';
  begin
    perform app_private.project_decisions(org,leader,response); raise exception 'Pessoa ocupada';
  exception when sqlstate 'PT409' then null; end;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'action','update','id',assigned,'version',1,'title','Mudou a fila','stageId',finish_id)));
  feed:=app_private.capacity_feed(org,leader);
  response:=response||jsonb_build_object('id',feed#>>'{0,id}','requestId',gen_random_uuid(),'reference',feed#>>'{0,reference}');
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'action','update','id',ready,'version',1,'assigneeId',null,'title','Mudou a abertura')));
  begin
    perform app_private.project_decisions(org,leader,response); raise exception 'Aprovação com versão alterada';
  exception when sqlstate 'PT409' then null; end;
  response:=response||jsonb_build_object('reference',app_private.capacity_feed(org,leader)#>>'{0,reference}');
  receipt:=app_private.project_decisions(org,leader,response);
  assert receipt->>'state'='answered' and receipt=app_private.project_decisions(org,leader,response);
  assert (select assignee_id=person and version=3 and offer_id=offer from app_private.work_items where id=ready);
  assert app_private.work_role(org,leader,copy_board) is null;
  assert (select count(*)=1 from app_private.work_events where item_id=ready and actor_id=leader);
  assert (select count(*)=1 from app_private.project_guidance_applications where item_id=ready and actor_id=leader);
  assert (select assignee_id is null from app_private.work_items where id=blocked);
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||'{"title":"Prazo simultâneo"}'));
  perform app_private.write_editing_items(org,boss,jsonb_build_array(jsonb_build_object('action','link','pipelineId',pipeline,
    'id',ready,'version',3,'targetId',extra)));
  for n in 1..2 loop
    stamp:=extract(epoch from clock_timestamp())::text;
    q:=jsonb_build_object('kind','ambient','channel','CTEST','teamId',team,'userId','UCOPY','ts',stamp,'threadTs',stamp,
      'text','Relato de sobrecarga');
    if n=2 then q:=(q-'threadTs')||'{"kind":"direct","channel":"DTEST"}'; end if;
    lease:=gen_random_uuid();
    insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
      values('carga/'||n,org,team,q,'processando',lease,clock_timestamp()+interval '1 minute') returning id into job;
    input:=jsonb_build_object('job',job,'lease',lease);
    assert app_private.project_capacity(org,null,input)->>'state'='recorded';
    assert app_private.project_capacity(org,null,input)->>'state'='ignored';
  end loop;
  feed:=app_private.project_decisions(org,leader,'{"action":"list"}')->'capacity';
  assert jsonb_array_length(feed)=1 and feed#>>'{0,category}'='overload',feed::text;
  facts:=feed#>'{0,facts}';
  assert facts @> '{"total":2,"concurrent":2,"blocked":1,"sample":2,"onTime":2,"completed":2}',facts::text;
  assert (facts->>'end')::date-(facts->>'start')::date=13;
  assert app_private.capacity_feed(org,boss)='[]' and app_private.capacity_feed(org,backup)='[]';
  assert not exists(select from app_private.project_notices where kind='capacity' and (channel<>'slack' or recipient<>leader));
  assert not exists(select from app_private.work_comments where organization_id=org and body ilike '%sobrecarga%');
  assert app_private.project_team(org,person,'{"action":"read"}')::text not ilike '%overload%';
  response:=response||jsonb_build_object('id',feed#>>'{0,id}','requestId',gen_random_uuid());
  begin
    perform app_private.project_decisions(org,leader,response); raise exception 'Redistribuição indevida';
  exception when sqlstate 'PT400' then null; end;
  perform app_private.project_decisions(org,leader,(response-'reference')||'{"resolution":"reviewed"}');
  assert app_private.capacity_feed(org,leader)='[]';
  assert (select assignee_id=person and version=4 from app_private.work_items where id=ready);
  perform app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Outra equipe',
    'participants',jsonb_build_object(person,'member',editor,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',gen_random_uuid(),'title','Entrada'))));
  lease:=gen_random_uuid();
  q:=q||jsonb_build_object('ts',extract(epoch from clock_timestamp())::text);
  insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
    values('carga/ambigua',org,team,q,'processando',lease,clock_timestamp()+interval '1 minute') returning id into job;
  assert app_private.project_capacity(org,null,jsonb_build_object('job',job,'lease',lease))->>'state'='ignored';
  assert app_private.capacity_feed(org,leader)='[]' and app_private.capacity_feed(org,editor)='[]';
end $$;
rollback;
