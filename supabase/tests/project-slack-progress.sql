begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; cmd jsonb; result jsonb; cid uuid; chosen jsonb;
  lease uuid; incoming uuid; prompt jsonb; team_input jsonb; msg jsonb; input jsonb;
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
  cmd:=jsonb_build_object('action','create','title','Peça A','description','','kind','task','taskType','operational','offerId',null,
    'stageId',start_id,'pipelineId',pipeline,'assigneeId',boss,'deadline',current_date);

  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Peça B"}'))->0->>'id')::uuid;
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  team_input:=jsonb_build_object('team',team,'channel','CTEST','pipeline',pipeline,'action','allow','orders',false);
  perform app_private.project_slack_channel(org,boss,team_input);
  prompt:=jsonb_build_object('kind','ambient','channel','CTEST','teamId',team,'userId','UBOSS',
    'text','Terminei a primeira parte da Peça A. Agora vou escrever o restante.',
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
  if exists(select from app_private.project_notices where organization_id=org and item_id=a and kind='reminder' and cancelled_at is null)
    or not exists(select from app_private.project_notices where organization_id=org and item_id=b and kind='reminder' and cancelled_at is null)
    then raise exception 'Dispensa de lembrete divergente'; end if;
  -- O agendador pode não ter sido executado no instante exato do primeiro horário.
  update app_private.project_contact_schedules set routine=jsonb_build_object('days',rule->'days','times',
    jsonb_build_array(to_char(instant at time zone 'America/Sao_Paulo','HH24:MI:SS.US'))) where id=series_id;
  perform app_private.schedule_projects();
  if not exists(select from app_private.project_contacts where id=cid and state='dispensado' and job_id is null)
    or not exists(select from app_private.project_contacts where schedule_id=series_id and id<>cid and state='agendado')
    or not exists(select from app_private.project_contacts where item_id=b and state='agendado') then raise exception 'Série alterada'; end if;
  incoming:=app_private.enqueue_slack_delivery('another-event',team,prompt);
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  if app_private.project_slack_progress(org,boss,input||jsonb_build_object('job',incoming,'lease',lease))->>'state'<>'ignored'
    then raise exception 'Novo evento para a mesma mensagem'; end if;
  root:=extract(epoch from clock_timestamp())::text;
  prompt:=prompt||jsonb_build_object('text','Finalizei a primeira parte da Aurora.', 'ts',root,'threadTs',root);
  job:=app_private.enqueue_slack_delivery('ambiguous',team,prompt);
  lease:=(app_private.claim_slack_delivery(job)->>'lease_id')::uuid;
  input:=jsonb_build_object('action','save','job',job,'lease',lease,'statement',prompt->>'text','items',
    jsonb_build_array(chosen,chosen||jsonb_build_object('id',b)));
  if app_private.project_slack_progress(org,boss,input)->>'state'<>'ask'
    or (select count(*) from app_private.work_comments where item_id in(a,b))<>1 then raise exception 'Escolha automática'; end if;
  perform app_private.transition_slack_delivery(job,lease,'preparar','{"text":"Qual tarefa?"}');
  perform app_private.transition_slack_delivery(job,lease,'enviar');
  perform app_private.transition_slack_delivery(job,lease,'concluir',jsonb_build_object('ts',extract(epoch from clock_timestamp())::text));
  msg:=prompt||jsonb_build_object('kind','thread_reply','text','Peça B','ts',extract(epoch from clock_timestamp())::text);
  incoming:=app_private.enqueue_slack_delivery('third-person',team,msg||'{"userId":"UCOPY"}');
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  input:=jsonb_build_object('action','read','job',incoming,'lease',lease);
  if app_private.project_slack_progress(org,null,input)->>'state'<>'ignored' then raise exception 'Outro autor decidiu'; end if;
  incoming:=app_private.enqueue_slack_delivery('author',team,msg);
  lease:=(app_private.claim_slack_delivery(incoming)->>'lease_id')::uuid;
  input:=jsonb_build_object('action','read','job',incoming,'lease',lease);
  result:=app_private.project_slack_progress(org,null,input);
  if result->>'pending' is distinct from job::text then raise exception 'Thread perdida'; end if;
  perform app_private.project_slack_progress(org,boss,input||jsonb_build_object('action','save','pending',job,
    'items',jsonb_build_array(chosen||jsonb_build_object('id',b))));
  if not exists(select from app_private.work_comments where item_id=b and body='Andamento · '||(prompt->>'text'))
    or (select count(*) from app_private.work_comments where item_id in(a,b))<>2
    or exists(select from app_private.work_items where id in(a,b) and (version<>1 or stage_id<>start_id or assignee_id<>boss))
    then raise exception 'Relato duplicado ou etapa alterada'; end if;
end $$;
select 'OK' as project_slack_progress;
rollback;
