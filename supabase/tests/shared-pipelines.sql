begin;
do $$
declare
  org uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid();
  owner_id uuid:=gen_random_uuid(); leader_id uuid:=gen_random_uuid(); member_id uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid(); global_id uuid:=gen_random_uuid();
  first_id uuid; second_id uuid; foreign_id uuid; u uuid;
  config jsonb:=jsonb_build_object('action','create','title','Copy','stages',jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'title','Entrada'),jsonb_build_object('id',gen_random_uuid(),'title','Revisão')),
    'participants',jsonb_build_object(leader_id,'leader',member_id,'member'));
  view_data jsonb;
begin
  if has_function_privilege('authenticated','app_private.read_work_pipelines(uuid,uuid,uuid[])','EXECUTE')
    or has_function_privilege('anon','app_private.write_work_pipeline(uuid,uuid,jsonb)','EXECUTE')
    then raise exception 'RPC exposta'; end if;
  insert into public.organizations(id,name) values(org,'Teste A'),(other_org,'Teste B');
  foreach u in array array[owner_id,leader_id,member_id,outsider,global_id] loop
    insert into next_auth.users(id,name,email) values(u,'Teste',u::text||'@example.invalid');
  end loop;
  insert into public.organization_members(organization_id,user_id,role) values
    (org,owner_id,'cliente'),(org,leader_id,'admin'),(org,member_id,'admin'),
    (other_org,outsider,'cliente'),(org,global_id,'superadmin');
  set local role service_role;
  first_id:=app_private.write_work_pipeline(org,owner_id,config);
  second_id:=app_private.write_work_pipeline(org,owner_id,config||'{"participants":{}}');
  foreign_id:=app_private.write_work_pipeline(other_org,outsider,config||'{"participants":{}}');
  if app_private.work_role(org,owner_id,first_id) is distinct from 'owner'
    or app_private.work_role(org,leader_id,first_id) is distinct from 'leader'
    or app_private.work_role(org,member_id,first_id) is distinct from 'member'
    then raise exception 'Papel incorreto'; end if;
  foreach u in array array[global_id,outsider] loop
    begin
      perform app_private.read_work_pipelines(org,u);
      raise exception 'Leitura indevida';
    exception when sqlstate 'PT403' then null; end;
  end loop;
  begin
    perform app_private.write_work_pipeline(org,leader_id,config);
    raise exception 'Gestão indevida';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform app_private.write_work_pipeline(org,owner_id,config||jsonb_build_object('participants',jsonb_build_object(outsider,'member')));
    raise exception 'Associação externa';
  exception when sqlstate 'PT403' then null; end;
  foreach u in array array[foreign_id,second_id] loop
    begin
      perform app_private.read_work_pipelines(org,member_id,array[first_id,u]);
      raise exception 'Lote indevido';
    exception when sqlstate 'PT403' then null; end;
  end loop;
  perform app_private.write_work_pipeline(org,member_id,jsonb_build_object('action','preferences','id',first_id,'preferences','{"favorite":"list"}'::jsonb));
  view_data:=app_private.read_work_pipelines(org,member_id);
  if jsonb_array_length(view_data->'pipelines')<>1
    or view_data#>'{pipelines,0,stages}' is distinct from config->'stages'
    or view_data#>>'{pipelines,0,preferences,favorite}' is distinct from 'list'
    or app_private.read_work_pipelines(org,leader_id)#>'{pipelines,0,preferences}' is distinct from '{}'::jsonb
    then raise exception 'Escopo de preferências ou ordem incorreta'; end if;
  config:=config||jsonb_build_object('action','update','version',1,'id',first_id,'participants',jsonb_build_object(leader_id,'leader'));
  perform app_private.write_work_pipeline(org,owner_id,config);
  begin
    perform app_private.write_work_pipeline(org,owner_id,config);
    raise exception 'Versão obsoleta aceita';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform app_private.read_work_pipelines(org,member_id,array[first_id]);
    raise exception 'Remoção ignorada';
  exception when sqlstate 'PT403' then null; end;
  reset role;
  delete from public.organization_members where user_id=leader_id;
  insert into public.organization_members(organization_id,user_id,role) values(org,leader_id,'admin');
  if app_private.work_role(org,leader_id,first_id) is not null then raise exception 'Acesso antigo recuperado'; end if;
end $$;
select 'OK' as shared_pipelines;
rollback;
