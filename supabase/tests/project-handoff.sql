begin;
create function pg_temp.reject_last_handoff() returns trigger language plpgsql as $$
begin
  if new.source_id::text=current_setting('test.last_piece',true) then raise sqlstate 'PT422' using message='video'; end if;
  return new;
end $$;
create trigger reject_last_handoff after insert on app_private.work_transfers
  for each row execute function pg_temp.reject_last_handoff();
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  editor uuid:=gen_random_uuid(); alternate uuid:=gen_random_uuid(); landing uuid:=gen_random_uuid();
  a uuid; b uuid; other uuid; pair uuid; ticket uuid; corrected uuid; story uuid; parent uuid; piece uuid; seq int;
  first_editor uuid; batch_mode boolean; candidate jsonb; job jsonb; change jsonb; verify jsonb; chosen uuid; offer uuid; video uuid; file_id uuid; old_id uuid;
  cmd jsonb; result jsonb; input jsonb; answer jsonb; item app_private.work_items; move jsonb;
  attachment jsonb:='{"action":"upload","filename":"roteiro.txt","mediaType":"text/plain","bytes":"YWJj"}';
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
  insert into next_auth.users(id,name) values(editor,'Marina'),(alternate,'Leo');
  insert into public.organization_members(organization_id,user_id,role) values(org,editor,'admin'),(org,alternate,'admin');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member',leader,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  video:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Vídeo',
    'participants',jsonb_build_object(editor,'member',alternate,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',landing,'title','Edição'),jsonb_build_object('id',gen_random_uuid(),'title','Concluída','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Aurora','description','','kind','offer','pipelineId',pipeline,'stageId',start_id);
  offer:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  cmd:=cmd||jsonb_build_object('kind','task','taskType','vsl','offerId',offer,'title','Roteiro','assigneeId',person);

  cmd:=cmd||jsonb_build_object('description','Contexto de lançamento','deadline',current_date+7);
  a:=(app_private.write_work_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  assert app_private.work_role(org,editor,pipeline) is null and app_private.work_role(org,leader,video) is null;
  for n in 1..2 loop
    select * into strict item from app_private.work_items where id=a;
    file_id:=(app_private.work_files(org,person,a,attachment||jsonb_build_object('filename','texto-'||n||'.txt'))->0->>'id')::uuid;
    input:=jsonb_build_object('action','review','id',a,'requestId',gen_random_uuid(),'version',item.version,'boardVersion',1,'attachmentId',file_id);
    ticket:=(app_private.project_copy_review(org,person,input)->>'reviewId')::uuid;
    answer:=jsonb_build_object('action','respond','id',ticket,'version',item.version+1,'revision',1,
      'channel','panel','answer','approve','reason','Critérios conferidos','requestId',gen_random_uuid());
    result:=app_private.project_decisions(org,leader,answer);
    assert result=app_private.project_decisions(org,leader,answer);
    if n=1 then
      assert (select delivery='editor' from app_private.project_copy_reviews where decision_id=ticket);
      assert not exists(select from app_private.work_transfers where source_id=a);
      foreach chosen in array array[editor,alternate] loop
        foreach seq in array array[1,2] loop
          job:=cmd||jsonb_build_object('title','Editada','pipelineId',video,'stageId',landing,'assigneeId',chosen,
            'taskType',case when seq=1 then 'vsl' else 'creative' end);
          other:=(app_private.write_work_items(org,boss,jsonb_build_array(job))->0->>'id')::uuid;
          perform app_private.write_work_items(org,boss,jsonb_build_array(job||jsonb_build_object('id',other,'action','update','version',1,
            'stageId',(select stages->1->>'id' from app_private.work_pipelines where id=video))));
        end loop;
      end loop;
      input:=jsonb_build_object('action','retryEdit','id',ticket,'requestId',gen_random_uuid(),'channel','panel');
      begin
        perform app_private.project_decisions(org,person,input); raise exception 'Reenvio pelo executor';
      exception when sqlstate 'PT403' then null; end;
      perform app_private.project_decisions(org,leader,input);
      perform app_private.project_decisions(org,leader,input);
    end if;
    assert (select delivery='sent' from app_private.project_copy_reviews where decision_id=ticket),
      (select delivery from app_private.project_copy_reviews where decision_id=ticket);
    select video_id,assignee_id into strict pair,chosen from app_private.work_transfers t join app_private.work_items v on v.id=t.video_id
      where t.source_id=a and not t.returned and v.deadline=current_date+7 and v.description='Contexto de lançamento';
    assert (select count(*)=n from app_private.work_attachments f where f.item_id=pair and f.author_id=person);
    assert (select count(*)=n from app_private.project_notices where item_id=pair and channel='bell' and kind in ('assigned','reassigned','handoff'));
    assert (select count(*)=n from app_private.project_notices where item_id=a and channel='bell' and kind in ('approved','handoff','outcome'));
    assert app_private.project_team(org,chosen,'{"action":"read"}')::text like '%texto-'||n||'.txt%';
    begin
      perform app_private.read_work_items(org,chosen,pipeline,a); raise exception 'Editor leu a origem';
    exception when sqlstate 'PT403' then null; end;
    select * into strict item from app_private.work_items where id=pair;
    input:=jsonb_build_object('action',case n when 1 then 'returnEdit' else 'finishEdit' end,
      'requestId',gen_random_uuid(),'id',pair,'version',item.version,'boardVersion',1,'text','Confira a chamada final');
    begin
      perform app_private.project_handoff(org,person,input); raise exception 'Ação de terceiro';
    exception when sqlstate 'PT403' then null; end;
    result:=app_private.project_handoff(org,chosen,input);
    assert result=app_private.project_handoff(org,chosen,input);
    if n=1 then
      story:=pair;
      first_editor:=chosen;
      assert (select returned from app_private.work_transfers where video_id=pair);
      assert (select assignee_id=person and app_private.copy_approval(i) is null from app_private.work_items i where id=a);
      assert exists(select from app_private.work_comments where item_id=a and body like 'Devolução%Confira a chamada final');
      perform app_private.write_work_items(org,boss,jsonb_build_array(job||jsonb_build_object(
        'title','Outra demanda','deadline',current_date+2,'assigneeId',chosen)));
    else
      assert story=pair and chosen<>first_editor;
      assert (select jsonb_array_length(history)=3 and history->1->>'actorId'=first_editor::text from app_private.work_transfers where video_id=pair);
      assert (select delivery='completed' from app_private.project_copy_reviews where decision_id=ticket);
      assert (select done from app_private.capacity_tasks where id=pair);
      assert (select ad_status is null from app_private.work_items where id=pair);
      assert (select count(*)=1 from app_private.work_comments where item_id=a and body like 'Edição concluída%');
    end if;
  end loop;

  foreach batch_mode in array array[true,false] loop
    if not batch_mode then insert into app_private.work_editing_modes values(org,pipeline,'individual'); end if;
    parent:=(app_private.write_work_items(org,boss,jsonb_build_array(cmd||'{"taskType":"creative_batch","title":"Leva"}'))->0->>'id')::uuid;
    job:=cmd||jsonb_build_object('parentId',parent,'taskType','creative');
    a:=(app_private.write_work_items(org,boss,jsonb_build_array(job))->0->>'id')::uuid;
    b:=(app_private.write_work_items(org,boss,jsonb_build_array(job||'{"title":"Segunda abertura"}'))->0->>'id')::uuid;
    if batch_mode then perform set_config('test.last_piece',greatest(a,b)::text,true); end if;
    foreach piece in array array[a,b] loop
      file_id:=(app_private.work_files(org,person,piece,attachment)->0->>'id')::uuid;
      input:=jsonb_build_object('action','review','id',piece,'requestId',gen_random_uuid(),'version',1,'boardVersion',1,'attachmentId',file_id);
      ticket:=(app_private.project_copy_review(org,person,input)->>'reviewId')::uuid;
      perform app_private.project_decisions(org,leader,answer||jsonb_build_object('id',ticket,'version',2,'requestId',gen_random_uuid()));
      if piece=a then
        assert (select count(*)=case when batch_mode then 0 else 1 end from app_private.work_transfers where source_id=a);
      end if;
    end loop;
    if batch_mode then
      assert not exists(select from app_private.work_transfers where source_id in (parent,a,b));
      assert not exists(select from app_private.project_handoffs where source_id in (a,b));
      assert not exists(select from app_private.capacity_tasks where id in (parent,a,b) and done);
      assert (select delivery='setup' from app_private.project_copy_reviews where decision_id=ticket);
      perform set_config('test.last_piece','',true);
      perform app_private.project_decisions(org,leader,jsonb_build_object('action','retryEdit','id',ticket,
        'channel','panel','requestId',gen_random_uuid()));
    end if;
    assert (select count(*)=2 and bool_and((v.parent_id is not null)=batch_mode) from app_private.work_transfers w
      join app_private.work_items v on v.id=w.video_id where w.source_id in (a,b));
    assert (select count(*)=case when batch_mode then 1 else 0 end from app_private.work_transfers where source_id=parent);
  end loop;
end $$;
rollback;
