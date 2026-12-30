begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  leader uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); sector uuid:=gen_random_uuid(); other_sector uuid:=gen_random_uuid();
  challenge uuid:=gen_random_uuid(); team text:='TNOTICE01'; pipeline uuid;
  start_id uuid:=gen_random_uuid(); review_id uuid:=gen_random_uuid(); finish_id uuid:=gen_random_uuid();
  a uuid; b uuid; job uuid; cmd jsonb; result jsonb; cid uuid; chosen jsonb;
  lease uuid; incoming uuid; prompt jsonb; team_input jsonb; msg jsonb; input jsonb;
  doc uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid(); second_org uuid:=gen_random_uuid();
  second_doc uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); input_text text:='Como exporto a prévia?';
  page jsonb:='{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Exporte a prévia em MP4."}]}]}';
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

  reset role;
  insert into public.organizations(id,name) values(second_org,'Outro estúdio');
  insert into public.management_assets(id,organization_id,type,title,description,owner_label,status)
    values(doc,org,'sop','Exportação','Salvar uma prévia','Operações','rascunho'),
      (second_doc,second_org,'sop','Outro manual','Outra empresa','Operações','rascunho');
  insert into public.management_asset_versions(id,organization_id,asset_id,version_number,content_format,content,review_status)
    values(draft,org,doc,'1','json',page,'rascunho'),(other,second_org,second_doc,'1','json',page,'rascunho');
  perform app_private.publish_management_asset_version(admin_id,other,
    '[{"heading_path":"Outra equipe","content":"Exporte a prévia em formato restrito.","token_count":8}]',clock_timestamp());
  set local role service_role;
  team_input:=jsonb_build_object('team',team,'channel','CTEST','pipeline',pipeline,'action','allow','progress',true);
  perform app_private.project_slack_channel(org,boss,team_input);
  team_input:=team_input||jsonb_build_object('versionId',draft);
  begin
    perform app_private.project_process(org,boss,team_input); raise exception 'Rascunho liberado';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_process(org,boss,team_input||jsonb_build_object('versionId',other)); raise exception 'Outra empresa';
  exception when sqlstate 'PT403' then null; end;
  reset role;
  perform app_private.publish_management_asset_version(admin_id,draft,
    '[{"heading_path":"Vídeo","content":"Exporte a prévia em MP4.","token_count":5}]',clock_timestamp());
  set local role service_role;
  begin
    perform app_private.project_process(org,person,team_input); raise exception 'Sem alçada';
  exception when sqlstate 'PT403' then null; end;
  for n in 1..8 loop
    if n=6 then
      reset role;
      insert into public.management_asset_scopes(organization_id,asset_id,scope_type,role) values(org,doc,'papel','cliente');
      set local role service_role;
      perform app_private.project_process(org,boss,team_input||'{"channel":"direct"}');
    end if;
    if n=8 then
      reset role;
      delete from public.management_asset_scopes where organization_id=org and asset_id=doc;
      set local role service_role;
    end if;
    if n=2 then perform app_private.project_process(org,boss,team_input); end if;
    stamp:=extract(epoch from clock_timestamp())::text;
    prompt:=jsonb_build_object('kind','ambient','channel','CTEST','teamId',team,'userId','UBOSS','ts',stamp,'threadTs',stamp,
      'text','Terminei a primeira parte da Aurora. '||input_text);
    if n in (3,7) then prompt:=prompt||'{"kind":"direct","channel":"DTEST"}'; end if;
    if n=4 then prompt:=prompt||'{"userId":"UCOPY"}'; end if;
    if n=5 then prompt:=prompt||'{"text":"Como cadastro reembolso?"}'; end if;
    lease:=gen_random_uuid();
    insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
      values('pergunta/'||n,org,team,prompt,'processando',lease,clock_timestamp()+interval '1 minute') returning id into job;
    if n in (2,6) then
      insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
        values('consulta/'||n,org,team,prompt||jsonb_build_object('kind','mention','ts',extract(epoch from clock_timestamp())::text),
          'processando',lease,clock_timestamp()+interval '1 minute') returning id into incoming;
      input:=jsonb_build_object('job',incoming,'lease',lease,'action','filter','versions',jsonb_build_array(other,draft));
      result:=app_private.project_process(org,null,input);
      assert result=app_private.project_process(org,null,input);
      assert result=jsonb_build_object('protected',true,'versions',case when n=2 then jsonb_build_array(draft) else '[]'::jsonb end),result::text;
    end if;
    input:=jsonb_build_object('job',job,'lease',lease,'action','answer','question',case when n=5 then prompt->>'text' else input_text end);
    result:=app_private.project_process(org,null,input);
    assert result=app_private.project_process(org,null,input);
    if n in (1,3,5,6) then assert result->>'state'='missing',result::text;
    elsif n=4 then assert result->>'state'='ignored';
    else
      assert result#>>'{source,versionId}'=draft::text and result#>>'{source,content}'='Exporte a prévia em MP4.',result::text;
      assert result::text not like '%Aurora%';
      insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status,lease_id,lease_until)
        values('repetida/'||n,org,team,prompt,'processando',lease,clock_timestamp()+interval '1 minute') returning id into incoming;
      assert app_private.project_process(org,null,input||jsonb_build_object('job',incoming))->>'state'='ignored';
      perform app_private.transition_slack_delivery(job,lease,'preparar','{"text":"Exporte a prévia em MP4."}');
      if n in (2,7) then
        perform app_private.transition_slack_delivery(job,lease,'enviar','{}');
      else
        reset role;
        update public.management_assets set archived_at=clock_timestamp(),status='arquivado' where id=doc;
        set local role service_role;
        begin
          perform app_private.transition_slack_delivery(job,lease,'enviar','{}'); raise exception 'Orientação retirada';
        exception when sqlstate 'PT403' then null; end;
      end if;
    end if;
  end loop;
  assert (select count(*)=9 from app_private.project_process_answers where organization_id=org);
end $$;
rollback;
