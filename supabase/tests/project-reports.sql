begin;
-- Segunda-feira e primeiro dia do mês em São Paulo.
do $$
begin
  execute replace(pg_get_functiondef('app_private.schedule_project_reports()'::regprocedure),
    'moment timestamptz:=statement_timestamp()', 'moment timestamptz:=timestamptz ''2027-02-01T03:05Z''');
end $$;
do $$
declare
  org uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  admin_id uuid:=gen_random_uuid(); pipeline uuid; production uuid:=gen_random_uuid(); adjustment uuid:=gen_random_uuid();
  finished uuid:=gen_random_uuid(); a uuid; b uuid; cmd jsonb; result jsonb; requested jsonb;
begin
  insert into public.organizations(id,name) values(org,'Empresa A'),(other,'Empresa B');
  insert into next_auth.users(id,name) values(boss,'Dono'),(person,'Copy'),(admin_id,'Operação');
  insert into public.organization_members(organization_id,user_id,role) values
    (org,boss,'cliente'),(org,person,'admin'),(other,person,'cliente'),(org,admin_id,'superadmin');
  set local role service_role;
  perform app_private.project_pilot(org,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read"]}');
  perform app_private.project_pilot(other,admin_id,'{"mode":"admin","revision":0,"flags":["panel","read"]}');
  pipeline:=app_private.write_work_pipeline(org,boss,jsonb_build_object('action','create','title','Copywriting',
    'participants',jsonb_build_object(person,'member'),'stages',jsonb_build_array(
      jsonb_build_object('id',production,'title','Produção'),jsonb_build_object('id',adjustment,'title','Ajustes'),
      jsonb_build_object('id',finished,'title','Concluída','completed',true))));
  cmd:=jsonb_build_object('action','create','title','Peça A','description','Trecho restrito','kind','task','taskType','operational',
    'offerId',null,'stageId',production,'pipelineId',pipeline,'assigneeId',person,'deadline','2027-01-31');
  a:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd))->0->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('action','update','id',a,'version',1,'stageId',adjustment)));
  perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('action','update','id',a,'version',2,'stageId',finished)));
  b:=(app_private.write_editing_items(org,boss,jsonb_build_array(cmd||'{"title":"Peça B"}'))->0->>'id')::uuid;
  perform app_private.write_editing_items(org,boss,jsonb_build_array(cmd||jsonb_build_object('action','update','id',b,'version',1,'stageId',finished)));
  reset role;
  update app_private.work_events set recorded_at=case
    when item_id=b then timestamptz '2027-02-01T03:00Z'
    when version=3 then timestamptz '2027-02-01T02:59Z' else timestamptz '2027-01-29T18:00Z' end
    where organization_id=org;
  set local role service_role;
  if app_private.schedule_project_reports()<>6 then raise exception 'Esperava três vínculos e duas frequências'; end if;
  if app_private.schedule_project_reports()<>0 then raise exception 'Gerou relatórios repetidos'; end if;
  result:=app_private.project_reports(org,person,'{}');
  if jsonb_array_length(result->'periods')<>2 or result#>>'{periods,0,start}'<>'2027-01-25'
    or result#>>'{periods,1,start}'<>'2027-01-01' or result#>>'{periods,0,end}'<>'2027-01-31'
    or jsonb_array_length(result->'tasks')<>1 or result#>>'{tasks,0,id}'<>a::text
    or result#>>'{tasks,0,adjustments}'<>'1' or result#>>'{tasks,0,reworked}'<>'true'
    or (result#>>'{tasks,0,dueAt}')::timestamptz<(result#>>'{tasks,0,deliveredAt}')::timestamptz
    or result::text like '%Trecho restrito%' then raise exception 'Recorte semanal inválido'; end if;
  requested:=jsonb_build_object('id',result#>>'{periods,1,id}');
  if jsonb_array_length(app_private.project_reports(org,person,requested)->'tasks')<>1
    then raise exception 'Apuração mensal incompleta'; end if;
  if app_private.project_reports(other,person,'{}')->'tasks'<>'[]'::jsonb then raise exception 'Dados cruzados'; end if;
  begin
    perform app_private.project_reports(other,person,requested);
    raise exception 'Link de outra empresa';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.project_reports(org,boss,requested);
    raise exception 'Dono leu relatório de terceiro';
  exception when sqlstate 'PT403' then null; end;
  delete from app_private.work_participants where user_id=person and pipeline_id=pipeline;
  if app_private.project_reports(org,person,requested)->'tasks'<>'[]'::jsonb then raise exception 'Métricas após revogação'; end if;
end $$;
select 'OK' as project_reports;
rollback;
