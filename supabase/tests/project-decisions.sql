begin;
do $$
declare
  org uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  lead_id uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); pipeline uuid; stage uuid:=gen_random_uuid();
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
    'stages',jsonb_build_array(jsonb_build_object('id',stage,'title','Produção'))));
  task:=jsonb_build_object('action','create','title','Texto para revisar','description','','kind','task','taskType','operational',
    'offerId',null,'stageId',stage,'pipelineId',pipeline,'assigneeId',person,'priority','Normal','deadline','2027-01-31');
  item:=(app_private.write_editing_items(org,boss,jsonb_build_array(task))->0->>'id')::uuid;
  proposal:=jsonb_build_object('channel','panel','action','propose','itemId',item,'version',1,'boardVersion',1,
    'requestId',gen_random_uuid(),'priority','Alta','reason','A próxima etapa depende da revisão.');
  receipt:=app_private.project_decisions(org,person,proposal);
  if app_private.project_decisions(org,person,proposal)<>receipt then raise exception 'Proposta duplicada'; end if;
  if app_private.project_decisions(org,boss,'{"action":"list"}')->'entries'<>'[]'::jsonb then raise exception 'Fila de outra pessoa'; end if;
  history:=app_private.project_decisions(org,lead_id,'{"action":"list"}');
  if history#>>'{entries,0,holder}'<>'Líder' or history#>>'{entries,0,original}'<>'Normal' or
     history#>>'{entries,0,state}'<>'open' or history#>>'{entries,0,evidence,stage}'<>'Produção' then raise exception 'Proposta incompleta'; end if;
  response:=jsonb_build_object('channel','panel','action','respond','id',receipt->>'id','version',1,'revision',1,
    'requestId',gen_random_uuid(),'answer','decline','reason','Manter a fila combinada.');
  begin
    perform app_private.project_decisions(org,person,response);
    raise exception 'Própria decisão';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_decisions(org,lead_id,response||'{"channel":"slack"}');
    raise exception 'Sem confirmação do Slack';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_decisions(org,lead_id,response||'{"revision":2}');
    raise exception 'Outra revisão';
  exception when sqlstate 'PT409' then null; end;
  perform app_private.project_decisions(org,lead_id,response);
  perform app_private.project_decisions(org,lead_id,response);
  history:=app_private.project_decisions(org,person,'{"action":"list"}');
  if history#>>'{entries,0,outcome,author}'<>'Líder' or history#>>'{entries,0,outcome,answer}'<>'decline'
    or not exists(select from app_private.work_items where id=item and priority='Normal' and version=1)
    or (select count(*) from app_private.project_notices where recipient=person and kind='outcome' and channel='bell')<>1
    or (select count(*) from app_private.work_comments where item_id=item)<>1 then raise exception 'Recusa inconsistente'; end if;
  proposal:=proposal||jsonb_build_object('requestId',gen_random_uuid());
  pending:=(app_private.project_decisions(org,person,proposal)->>'id')::uuid;
  reset role;
  update app_private.project_decisions set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where id=pending;
  set local role service_role;
  response:=response||jsonb_build_object('id',pending,'requestId',gen_random_uuid(),'answer','approve');
  begin
    perform app_private.project_decisions(org,lead_id,response);
    raise exception 'Aprovação expirada';
  exception when sqlstate 'PT409' then null; end;
  pending:=(app_private.project_decisions(org,person,proposal||jsonb_build_object('requestId',gen_random_uuid()))->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(task||jsonb_build_object('action','update','id',item,'version',1,'deadline','2027-02-01')));
  begin
    perform app_private.project_decisions(org,lead_id,response||jsonb_build_object('id',pending));
    raise exception 'Tarefa mudou';
  exception when sqlstate 'PT409' then null; end;
  pending:=(app_private.project_decisions(org,person,proposal||jsonb_build_object('requestId',gen_random_uuid(),'version',2))->>'id')::uuid;
  delete from app_private.work_participants where user_id=lead_id and pipeline_id=pipeline;
  begin
    perform app_private.project_decisions(org,lead_id,response||jsonb_build_object('id',pending,'version',2));
    raise exception 'Sem vínculo';
  exception when sqlstate 'PT403' then null; end;
  if app_private.project_decisions(org,lead_id,'{"action":"list"}')->'entries'<>'[]'::jsonb then raise exception 'Fila após revogação'; end if;
end $$;
select 'OK' as project_decisions;
rollback;
