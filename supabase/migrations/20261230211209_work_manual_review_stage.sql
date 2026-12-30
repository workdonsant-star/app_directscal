set local lock_timeout='5s';

-- Mover para revisão não é uma entrega. Preserve as regras de conclusão
-- da instalação, inclusive quando a revisão opcional ainda não foi aplicada.
do $migration$
declare
  definition text := pg_get_functiondef('app_private.guard_copy_stage()'::regprocedure);
  material_gate text := $gate$  elsif new.task_type<>'creative_batch' and app_private.editing_key(stage->>'title') in ('revisao','em revisao')
    and (tg_op='INSERT' or new.stage_id is distinct from old.stage_id)
    and not exists(select from app_private.project_decisions d join app_private.project_copy_reviews r on r.decision_id=d.id
      where d.organization_id=new.organization_id and d.item_id=new.id and d.item_version=new.version
        and d.requester=new.assignee_id and d.action='copy' and d.answer is null)
    then raise sqlstate 'PT422' using message='copy_material';$gate$;
begin
  if strpos(definition, material_gate) = 0 then
    raise exception 'Regra de entrada em revisão incompatível';
  end if;
  execute replace(definition, material_gate, '');
end $migration$;
