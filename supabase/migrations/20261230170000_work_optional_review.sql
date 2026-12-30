set local lock_timeout='5s';

-- A permissão de entregar pelo Gestor não é uma solicitação de aprovação.
-- Só a entrega explícita de material inicia o fluxo versionado da peça.
create function app_private.copy_submitted(t app_private.work_items) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists(select from app_private.project_copy_reviews r
    where r.organization_id=t.organization_id and r.item_id=t.id)
$$;
revoke all on function app_private.copy_submitted(app_private.work_items) from public,anon,authenticated;
grant execute on function app_private.copy_submitted(app_private.work_items) to service_role;

-- As peças de uma leva são verificadas individualmente na mesma transação.
-- Mantém a seleção do anexo aprovado nos dois caminhos de transferência.
do $migration$
declare
  routine regprocedure;
  definition text;
begin
  foreach routine in array array[
    'app_private.guard_copy_stage()'::regprocedure,
    'app_private.guard_copy_transfer()'::regprocedure,
    'app_private.transfer_work(uuid,uuid,jsonb)'::regprocedure,
    'app_private.create_work_edit(uuid,uuid,uuid,uuid,uuid)'::regprocedure
  ] loop
    definition:=pg_get_functiondef(routine);
    if strpos(definition,'app_private.copy_review_required(')=0 then
      raise exception 'Definição incompatível em %',routine;
    end if;
    execute replace(definition,'app_private.copy_review_required(','app_private.copy_submitted(');
  end loop;
end $migration$;

-- A prévia da herança precisa distinguir exceções até quando o valor coincide com o da mãe.
alter function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) rename to read_before_creative_overrides;
create function app_private.read_editing_workspace(p_org uuid,p_actor uuid,p_ids uuid[],p_items boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  headers jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  data jsonb:=app_private.read_before_creative_overrides(p_org,p_actor,p_ids,p_items);
begin
  if not p_items or (headers is not null and headers->>'x-symbach-inheritance' is distinct from '1') then
    return data;
  end if;
  return jsonb_set(data,'{creativeOverrides}',coalesce((
    select jsonb_object_agg(o.item_id,o.fields)
    from jsonb_array_elements(data->'rows') entry
    join app_private.work_creative_overrides o on o.organization_id=p_org and o.item_id=(entry->>'id')::uuid
  ),'{}'::jsonb));
end $$;
revoke all on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) from public,anon,authenticated;
grant execute on function app_private.read_editing_workspace(uuid,uuid,uuid[],boolean) to service_role;
