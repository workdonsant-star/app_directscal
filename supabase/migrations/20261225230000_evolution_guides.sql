-- Somente metadados dos diagnósticos do próprio dono. A simulação não participa da leitura.
create function app_private.evolution_guides(p_org uuid,p_actor uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if not exists(select from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente')
    or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    then raise sqlstate 'PT403'; end if;

  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',i.id,'proposal',i.proposal,'recordedAt',d.recorded_at,
    'status',case
      when a.archived_at is not null or a.status='arquivado' then 'Arquivado'
      when v.id is not null then 'Publicado'
      when a.status='rascunho' then 'Rascunho'
      when a.status in ('em_revisao','pronto_para_publicar') then 'Em revisão'
      else 'Pendente' end,
    'publication',case when v.id is not null then jsonb_build_object(
      'asset',a.id,'type',a.type,'title',a.title,'version',v.version_number,
      'versionId',v.id,'publishedAt',v.published_at) end
    ) order by d.recorded_at desc,i.id)
    from app_private.process_diagnoses d
    join app_private.process_interventions i on i.diagnosis_id=d.id and i.organization_id=d.organization_id
    left join app_private.editorial_generation g on g.organization_id=i.organization_id and g.recommendation_id=i.id
    left join public.management_assets a on a.organization_id=g.organization_id and a.id=g.asset_id
    left join public.management_asset_versions v on v.organization_id=a.organization_id and v.asset_id=a.id
      and v.id=a.current_published_version_id and v.published_at is not null and v.review_status='publicado'
      and a.status='publicado' and a.archived_at is null and a.type in ('sop','playbook','governanca','raci')
    where d.organization_id=p_org and d.user_id=p_actor),'[]'::jsonb);
end $$;
revoke all on function app_private.evolution_guides(uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.evolution_guides(uuid,uuid) to service_role;
