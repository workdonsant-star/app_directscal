begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); stage uuid:=gen_random_uuid();
  board uuid; offer uuid; mother uuid; child uuid; sibling uuid; note uuid; target uuid;
  cmd jsonb; batch jsonb;
begin
  insert into public.organizations(id,name) values(org,'Teste de exclusão');
  insert into next_auth.users(id,name) values(boss,'Teste');
  insert into public.organization_members(organization_id,user_id,role) values(org,boss,'cliente');
  set local role service_role;
  board:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants','{}'::jsonb,'stages',jsonb_build_array(jsonb_build_object('id',stage,'title','Entrada'))));
  cmd:=jsonb_build_object('action','create','title','Aurora','description','','kind','offer','pipelineId',board,'stageId',stage);
  offer:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  cmd:=cmd||jsonb_build_object('kind','task','taskType','operational','offerId',offer,'title','Página');
  mother:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  child:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('parentId',mother,'title','Texto')))->0->>'id')::uuid;
  sibling:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Extra"}'))->0->>'id')::uuid;
  foreach target in array array[offer,mother,child] loop
    perform app_private.work_conversation(org,boss,target,'{"action":"create","body":"[Decisão] Revisar"}');
    select id into strict note from app_private.work_comments where organization_id=org and item_id=target;
    perform app_private.work_conversation(org,boss,target,jsonb_build_object('action','create','parentId',note,'body','Resposta'));
  end loop;
  cmd:=jsonb_build_object('action','delete','pipelineId',board,'version',1);
  batch:=jsonb_build_array(cmd||jsonb_build_object('id',sibling,'confirmDecisions',true),cmd||jsonb_build_object('id',mother));
  begin
    perform app_private.write_editing_items(org,boss,batch);
    raise exception 'Exclusão sem aviso';
  exception when sqlstate 'PT409' then null; end;
  if (select count(*) from app_private.work_items where organization_id=org)<>4 then raise exception 'Lote parcial'; end if;
  perform app_private.write_editing_items(org,boss,jsonb_set(batch,'{1,confirmDecisions}','true'));
  if (select count(*) from app_private.work_items where organization_id=org)<>1
    or exists(select from app_private.work_comments where organization_id=org and item_id<>offer)
    or (select count(*) from app_private.work_comments where organization_id=org and item_id=offer)<>2
    then raise exception 'Árvore ou decisão da oferta incorreta'; end if;
end $$;
rollback;
