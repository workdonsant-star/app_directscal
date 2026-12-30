begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; offer uuid; video uuid; file_id uuid; old_id uuid;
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
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write","contact","integration"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member',leader,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',start_id,'title','Entrada'),jsonb_build_object('id',review_id,'title','Revisão'),
      jsonb_build_object('id',finish_id,'title','Aprovada','completed',true))));
  video:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Vídeo',
    'participants',jsonb_build_object(leader,'leader'),'stages',jsonb_build_array(
      jsonb_build_object('id',gen_random_uuid(),'title','Edição'),jsonb_build_object('id',gen_random_uuid(),'title','Concluída','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Aurora','description','','kind','offer','pipelineId',pipeline,'stageId',start_id);
  offer:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  cmd:=cmd||jsonb_build_object('kind','task','taskType','vsl','offerId',offer,'title','Roteiro','assigneeId',person);
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Outra"}'))->0->>'id')::uuid;
  begin
    update app_private.work_pipelines set stages=jsonb_set(stages,'{0,completed}','true') where id=pipeline;
    raise exception 'Etapa concluída com peças em aberto';
  exception when sqlstate 'PT409' then null; end;
  move:=jsonb_build_object('action','send','id',a,'version',1,'pipelineId',pipeline,'destination',video);
  -- A revisão na esteira é uma escolha operacional, sem anexo ou decisão obrigatória.
  perform app_private.write_editing_items(org,person,jsonb_build_array(cmd||jsonb_build_object(
    'action','update','id',b,'version',1,'stageId',review_id)));
  assert (select count(*)=1 from app_private.project_notices where item_id=b and recipient=leader
    and channel='bell' and kind='review' and cancelled_at is null);
  assert not exists(select from app_private.project_copy_reviews where item_id=b);
  perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object(
    'action','update','id',b,'version',2,'stageId',finish_id)));
  assert exists(select from app_private.work_transfers where source_id=b);
  assert not exists(select from app_private.project_notices where item_id=b and kind='review' and cancelled_at is null);
  declare
    parent uuid; piece uuid;
  begin
    parent:=(app_private.write_work_items(org,boss,jsonb_build_array(cmd||'{"taskType":"creative_batch"}'))->0->>'id')::uuid;
    piece:=(app_private.write_work_items(org,boss,jsonb_build_array(cmd||jsonb_build_object(
      'taskType','creative','parentId',parent,'assigneeId',boss)))->0->>'id')::uuid;
    assert app_private.read_editing_workspace(org,person,array[pipeline],true)
      #>array['creativeOverrides',piece::text]='["owner"]'::jsonb;
    assert not (app_private.read_editing_workspace(org,boss,array[video],true)->'creativeOverrides' ? piece::text);
    assert not (app_private.read_editing_workspace(org,boss,null,false) ? 'creativeOverrides');
    perform set_config('request.headers','{}',true);
    assert not (app_private.read_editing_workspace(org,boss,null,true) ? 'creativeOverrides');
    perform set_config('request.headers','',true);
    perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object(
      'action','update','taskType','creative_batch','id',parent,'version',1,'stageId',finish_id)));
    assert (select count(*)=2 from app_private.work_transfers where source_id in (parent,piece));
    assert not exists(select from app_private.project_notices where item_id in (parent,piece) and kind='review');
  end;
  input:=jsonb_build_object('action','review','id',a,'requestId',gen_random_uuid(),'version',1,'boardVersion',1);
  begin
    perform app_private.project_team(org,person,input||'{"action":"deliver","text":"https://example.invalid/roteiro"}');
    raise exception 'URL não conferida';
  exception when sqlstate 'PT422' then assert sqlerrm='copy_material'; end;
  foreach file_id in array array[gen_random_uuid(),(app_private.work_files(org,boss,a,attachment)->0->>'id')::uuid,
      (app_private.work_files(org,person,b,attachment)->0->>'id')::uuid] loop
    begin
      perform app_private.project_copy_review(org,person,input||jsonb_build_object('attachmentId',file_id));
      raise exception 'Material inacessível, de outro autor ou de outra tarefa';
    exception when sqlstate 'PT422' then assert sqlerrm='copy_material'; end;
  end loop;
  for n in 1..4 loop
    select * into strict item from app_private.work_items where id=a;
    file_id:=(app_private.work_files(org,person,a,attachment)->0->>'id')::uuid;
    input:=input||jsonb_build_object('requestId',gen_random_uuid(),'version',item.version,'attachmentId',file_id);
    result:=app_private.project_copy_review(org,person,input);
    assert result=app_private.project_copy_review(org,person,input);
    assert (select count(*)=1 from app_private.project_decision_state where organization_id=org and state='open'
      and recipient=leader and action='copy' and (evidence->>'round')::integer=n);
    assert (select stage_id=review_id and app_private.copy_approval(i) is null from app_private.work_items i where id=a);
    if old_id is not null then
      assert exists(select from app_private.project_decision_state where id=old_id and state='changed');
      begin
        perform app_private.project_decisions(org,leader,answer);
        raise exception 'Respondida versão substituída';
      exception when sqlstate 'PT409' then null; end;
      old_id:=null;
    end if;
    answer:=jsonb_build_object('action','respond','id',result->>'reviewId','version',item.version+1,'revision',1,
      'channel','panel','answer','approve','reason','Critérios conferidos','requestId',gen_random_uuid());
    begin
      perform app_private.project_decisions(org,person,answer);
      raise exception 'Autor aprovou a própria peça';
    exception when sqlstate 'PT403' then null; end;
    begin
      perform app_private.work_files(org,person,a,jsonb_build_object('action','remove','id',file_id));
      raise exception 'Anexo em revisão removido';
    exception when foreign_key_violation then null; end;
    if n=1 then
      begin
        perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object(
          'action','update','id',a,'version',item.version+1,'stageId',finish_id)));
        raise exception 'Entrega formal pendente enviada sem aprovação';
      exception when sqlstate 'PT422' then assert sqlerrm='copy_review'; end;
      perform app_private.project_decisions(org,leader,answer||'{"answer":"adjust","reason":"Falta a chamada final"}');
      assert (select stage_id=start_id from app_private.work_items where id=a);
      assert exists(select from app_private.work_comments where item_id=a and body like '%Critério pendente · Falta a chamada final');
      -- Mesmo com uma entrega anterior, mover o cartão não abre uma nova rodada.
      select * into strict item from app_private.work_items where id=a;
      perform app_private.write_editing_items(org,person,jsonb_build_array(cmd||jsonb_build_object(
        'action','update','id',a,'version',item.version,'stageId',review_id)));
      assert (select stage_id=review_id from app_private.work_items where id=a);
      assert (select count(*)=1 from app_private.project_copy_reviews where item_id=a);
    elsif n=2 then
      old_id:=(result->>'reviewId')::uuid;
    else
      perform app_private.project_decisions(org,leader,answer);
      assert (select app_private.copy_approval(i)=(result->>'reviewId')::uuid from app_private.work_items i where id=a);
      begin
        update app_private.work_items set description='Outra',stage_id=finish_id,version=version+1 where id=a;
        raise exception 'Alterou conteúdo na passagem';
      exception when sqlstate 'PT422' then assert sqlerrm='copy_review'; end;
      if n=3 then
        perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object(
          'action','update','version',item.version+1,'id',a,'stageId',review_id,'title','Novo roteiro')));
        assert (select app_private.copy_approval(i) is null from app_private.work_items i where id=a);
      else
        assert (select delivery='date' from app_private.project_copy_reviews where decision_id=(result->>'reviewId')::uuid);
        begin
          perform app_private.write_editing_items(org,boss,jsonb_build_array(move||jsonb_build_object('version',item.version+1)));
          raise exception 'Envio sem prazo e editor';
        exception when sqlstate 'PT422' then assert sqlerrm='handoff'; end;
        assert not exists(select from app_private.work_transfers where source_id=a);
        assert not exists(select 1
          from app_private.work_transfers w join app_private.work_attachments f on f.item_id=w.video_id
            where w.source_id=a);
      end if;
    end if;
  end loop;
end $$;
rollback;
