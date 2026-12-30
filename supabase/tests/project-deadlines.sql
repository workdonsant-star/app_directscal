begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  lead_id uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); pipeline uuid; stage uuid:=gen_random_uuid();
  private_board uuid; hidden_item uuid; hidden_stage uuid:=gen_random_uuid();
  done_id uuid:=gen_random_uuid(); blocker uuid; atlas uuid; child uuid; link jsonb; held jsonb;
  item uuid; task jsonb; proposal jsonb; receipt jsonb; response jsonb; history jsonb; pending uuid;
begin
  insert into public.organizations(id,name) values(org,'Empresa A');
  insert into next_auth.users(id,name) values(boss,'Dono'),(lead_id,'Líder'),(person,'Redação'),(admin_id,'Operação');
  insert into public.organization_members(organization_id,user_id,role) values
    (org,boss,'cliente'),(org,person,'admin'),(org,lead_id,'admin'),(org,admin_id,'superadmin');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read","write"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member',lead_id,'leader'),
    'stages',jsonb_build_array(jsonb_build_object('id',stage,'title','Produção'),jsonb_build_object('id',done_id,'title','Finalizada','completed',true))));
  task:=jsonb_build_object('action','create','title','Aurora','description','','kind','task','taskType','operational',
    'offerId',null,'stageId',stage,'pipelineId',pipeline,'assigneeId',person,'priority','Normal','deadline','2031-02-03');
  item:=(app_private.write_editing_items(org,boss,jsonb_build_array(task))->0->>'id')::uuid;

  child:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'title','Vídeo','assigneeId',lead_id,'deadline','2031-02-10')))->0->>'id')::uuid;
  link:=jsonb_build_object('action','link','pipelineId',pipeline,'id',child,'version',1,'targetId',item);
  perform app_private.write_editing_items(org,boss,jsonb_build_array(link));
  insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at)
    values(org,item,1,1,boss,true,'Como está o texto?',now()+interval '1 hour');
  proposal:=jsonb_build_object('action','simulate','itemId',item,'version',1,'boardVersion',1,
    'forecast','2031-02-04','reason','Preciso conferir o produto antes de escrever.');
  begin
    perform app_private.project_deadlines(org,lead_id,proposal);
    raise exception 'Só o executor pode propor';
  exception when sqlstate 'PT403' then null; end;
  receipt:=app_private.project_deadlines(org,person,proposal);
  assert receipt->>'route'='apply' and receipt#>>'{effects,0,kind}'='dependent';
  assert not exists(select from app_private.project_deadlines);
  assert (select version=1 and deadline='2031-02-03' from app_private.work_items where id=item);
  proposal:=proposal||jsonb_build_object('action','submit','reference',receipt->>'reference','requestId',gen_random_uuid());
  begin
    perform app_private.project_deadlines(org,person,proposal||'{"forecast":"2031-02-05"}'); raise exception 'Simulação trocada';
  exception when sqlstate 'PT409' then null; end;
  receipt:=app_private.project_deadlines(org,person,proposal);
  assert receipt=app_private.project_deadlines(org,person,proposal);
  assert (select version=2 and deadline='2031-02-04' and priority='Normal' from app_private.work_items where id=item);
  assert (select state='reavaliar' from app_private.project_contacts where item_id=item);
  assert (select count(*)=1 from app_private.work_comments where item_id=item and body not like '%produto%');
  assert exists(select from app_private.project_notices where recipient=person and kind='deadline' and item_id=item);
  assert exists(select from app_private.project_notices where recipient=lead_id and item_id=child and kind='dependency_deadline');

  -- Atlas altera a ordem de vencimento. Uma recusa mantém os dois prazos.
  atlas:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||'{"title":"Atlas","deadline":"2031-02-06"}'))->0->>'id')::uuid;
  proposal:=proposal-'requestId'-'reference'||'{"action":"simulate","version":2,"forecast":"2031-02-07"}';
  receipt:=app_private.project_deadlines(org,person,proposal);
  assert receipt->>'route'='decide' and receipt->>'previous'='2031-02-04' and receipt->>'original'='2031-02-03';
  assert receipt->'effects' @> '[{"title":"Atlas","kind":"queue","risk":true}]';
  proposal:=proposal||jsonb_build_object('action','submit','reference',receipt->>'reference','requestId',gen_random_uuid());
  receipt:=app_private.project_deadlines(org,person,proposal);
  assert receipt=app_private.project_deadlines(org,person,proposal);
  history:=app_private.project_decisions(org,lead_id,'{"action":"list"}');
  assert history#>>'{entries,0,action}'='deadline' and history#>>'{entries,0,state}'='open';
  assert history#>'{entries,0,evidence,effects}' @> '[{"title":"Atlas","person":"Redação"}]';
  response:=jsonb_build_object('channel','panel','action','respond','id',receipt->>'decisionId','version',2,'revision',1,
    'requestId',gen_random_uuid(),'answer','decline','reason','Manter a fila combinada.');
  perform app_private.project_decisions(org,lead_id,response);
  assert (select deadline='2031-02-04' and version=2 from app_private.work_items where id=item);
  assert (select deadline='2031-02-06' and version=1 from app_private.work_items where id=atlas);
  assert exists(select from app_private.project_notices where recipient=person and item_id=item and kind='outcome');

  -- Uma mudança na tarefa concorrente invalida uma aprovação atrasada.
  pending:=(app_private.project_deadlines(org,person,proposal||jsonb_build_object('requestId',gen_random_uuid()))->>'decisionId')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'action','update','id',atlas,'version',1,'title','Atlas','deadline','2031-02-05')));
  assert (select state='changed' from app_private.project_decision_state where id=pending);
  begin
    perform app_private.project_decisions(org,lead_id,response||jsonb_build_object('requestId',gen_random_uuid(),'id',pending,'answer','approve'));
    raise exception 'Impacto mudou';
  exception when sqlstate 'PT409' then null; end;
  receipt:=app_private.project_deadlines(org,person,proposal-'requestId'||'{"action":"simulate"}');
  pending:=(app_private.project_deadlines(org,person,proposal||jsonb_build_object(
    'requestId',gen_random_uuid(),'reference',receipt->>'reference'))->>'decisionId')::uuid;
  response:=response||jsonb_build_object('requestId',gen_random_uuid(),'id',pending,'answer','approve');
  perform app_private.project_decisions(org,lead_id,response);
  perform app_private.project_decisions(org,lead_id,response);
  assert (select version=3 and deadline='2031-02-07' from app_private.work_items where id=item);

  assert exists(select from jsonb_array_elements(app_private.project_team(org,person,'{"action":"read"}')->'tasks') x
    where x->>'id'=item::text and x->'negotiation' @> '{"outcome":"approve","original":"2031-02-03","forecast":"2031-02-07"}');
  assert not exists(select from jsonb_array_elements(app_private.project_team(org,lead_id,'{"action":"read"}')->'tasks') x
    where x->'negotiation'<>'null'::jsonb);
  -- A narração não está pronta. A conclusão cancela a pergunta e libera a simulação seguinte.
  blocker:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'title','Narração','deadline','2031-02-09','assigneeId',lead_id)))->0->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(link||jsonb_build_object('id',item,'version',3,'targetId',blocker)));
  proposal:=proposal-'requestId'-'reference'||'{"action":"simulate","version":4,"forecast":"2031-02-08"}';
  held:=app_private.project_deadlines(org,person,proposal);
  assert held->>'route'='hold' and held->'effects' @> '[{"kind":"blocker","title":"Narração","person":"Líder","risk":true}]';
  perform app_private.project_deadlines(org,person,proposal||jsonb_build_object(
    'action','submit','requestId',gen_random_uuid(),'reference',held->>'reference'));
  insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at)
    values(org,item,4,1,boss,true,'Ainda há impedimento?',now()+interval '1 hour');
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object('action','update','id',blocker,
    'version',1,'stageId',done_id,'title','Narração','deadline','2031-02-09','assigneeId',lead_id)));
  assert (select state='dispensado' from app_private.project_contacts where item_id=item and item_version=4);
  assert not exists(select from app_private.project_notices where item_id=blocker and kind='blocked' and cancelled_at is null);
  assert app_private.project_deadlines(org,person,proposal)->>'route'='apply';
  assert (select count(*)=5 from app_private.project_deadlines where organization_id=org);
  -- A decisão compete à autoridade comum. A outra equipe continua privada.
  private_board:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Estúdio',
    'participants','{}'::jsonb,'stages',jsonb_build_array(jsonb_build_object('id',hidden_stage,'title','Edição'))));
  hidden_item:=(app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object(
    'title','Prévia sigilosa','pipelineId',private_board,'stageId',hidden_stage,'assigneeId',boss,'deadline','2031-02-08')))->0->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(link||jsonb_build_object(
    'pipelineId',private_board,'id',hidden_item,'version',1,'targetId',item)));
  receipt:=app_private.project_deadlines(org,person,proposal);
  assert receipt->>'route'='decide' and receipt::text not like '%sigilosa%';
  pending:=(app_private.project_deadlines(org,person,proposal||jsonb_build_object('action','submit','requestId',gen_random_uuid(),
    'reference',receipt->>'reference'))->>'decisionId')::uuid;
  assert (select holder=boss from app_private.project_decisions where id=pending);
  assert app_private.project_decisions(org,boss,'{"action":"list"}')::text like '%sigilosa%';
  assert app_private.project_decisions(org,person,'{"action":"list"}')::text not like '%sigilosa%';
  assert app_private.project_decisions(org,lead_id,'{"action":"list"}')::text not like '%sigilosa%';
  begin
    perform app_private.project_decisions(org,lead_id,response||jsonb_build_object('version',4,'requestId',gen_random_uuid(),'id',pending));
    raise exception 'Líder sem alçada em Estúdio';
  exception when sqlstate 'PT403' then null; end;
end $$;
rollback;
