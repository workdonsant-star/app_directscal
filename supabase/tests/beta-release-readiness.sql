-- OMDx com pg_cron. Somente metadados. Presença e privilégios não comprovam a versão do corpo.
with routines(name) as (
  values ('get_user_session_version(uuid)'),
         ('project_pilot(uuid,uuid,jsonb)'),
         ('project_readiness(uuid,uuid)'),
         ('project_execution(uuid,uuid,uuid,jsonb)'),
         ('project_work(uuid,uuid,jsonb)'),
         ('project_intent(uuid,uuid,uuid,jsonb)'),
         ('project_guidance(uuid,uuid,jsonb)'),
         ('project_conversation(uuid,uuid,jsonb)'),
         ('project_monitor(uuid,uuid,jsonb)'),
         ('project_recovery(uuid,uuid,jsonb)'),
         ('project_correction(uuid,uuid,jsonb)'),
         ('project_support(uuid,uuid,jsonb)'),
         ('project_quality(uuid,uuid,jsonb)'),
         ('project_activity(uuid,uuid,jsonb)'),
         ('project_handoff(uuid,uuid,jsonb)'),
         ('project_capacity(uuid,uuid,jsonb)'),
         ('project_mediation(uuid,uuid,jsonb)'),
         ('project_absence(uuid,uuid,jsonb)'),
         ('project_process(uuid,uuid,jsonb)'),
         ('project_deadlines(uuid,uuid,jsonb)'),
         ('project_workday(uuid,uuid,jsonb)'),
         ('project_copy_review(uuid,uuid,jsonb)'),
         ('project_slack_progress(uuid,uuid,jsonb)'),
         ('project_slack_channel(uuid,uuid,jsonb)'),
         ('project_decision_alert(uuid,uuid,jsonb)'),
         ('project_delegation(uuid,uuid,jsonb)'),
         ('project_decisions(uuid,uuid,jsonb)'),
         ('project_reports(uuid,uuid,jsonb)'),
         ('project_bell(uuid,uuid,jsonb)'),
         ('schedule_project_notices()'),
         ('schedule_project_reports()'),
         ('project_notice_dispatch(jsonb)'),
         ('project_team(uuid,uuid,jsonb)'),
         ('project_preferences(uuid,uuid,jsonb)'),
         ('project_next_window(uuid,uuid,timestamptz)'),
         ('project_today(uuid,uuid,jsonb)'),
         ('project_order(uuid,uuid,jsonb)'),
         ('project_batches(uuid,uuid,jsonb)'),
         ('project_distribution(uuid,uuid,jsonb)'),
         ('expire_project_turns()'),
         ('apply_project_assignment(uuid,uuid,jsonb)'),
         ('reserve_project_execution_id()'),
         ('record_project_response()'),
         ('recheck_project_response()'),
         ('project_worker_seen(text)'),
         ('project_allowed(uuid,text[])'),
         ('get_user_access_snapshot(uuid)'),
         ('configure_work_pipeline(uuid,uuid,jsonb)'),
         ('editing_key(text)'),
         ('project_contact_context(uuid,uuid,boolean)'),
         ('project_reply(uuid,uuid,boolean)'),
         ('valid_project_review(text)'),
         ('project_settings(uuid,uuid,jsonb)'),
         ('save_agent_provider_connection(uuid,text,text,jsonb,boolean)'),
         ('schedule_projects()'),
         ('visible_creative(uuid,uuid,uuid)'),
         ('work_role(uuid,uuid,uuid)'),
         ('write_items_before_briefs(uuid,uuid,jsonb)'),
         ('write_items_before_position(uuid,uuid,jsonb)'),
         ('initiative_projects(uuid,uuid,jsonb)'),
         ('agent_profiles(uuid,uuid,jsonb)'),
         ('next_project_slot(jsonb,timestamptz,date[])'),
         ('save_acquisition_campaign(uuid,boolean,jsonb)'),
         ('reserve_manual_followup(uuid,uuid,uuid,uuid,timestamptz,uuid,text,text)'),
         ('evolution_guides(uuid,uuid)'),
         ('meet_sync_guard(uuid,uuid,timestamptz,text,jsonb)'),
         ('admin_ai_catalog(uuid,jsonb)'),
         ('change_agent_connection(uuid,text,jsonb,text,jsonb,boolean,boolean)')
), functions as (
  select name, to_regprocedure('app_private.' || name) as id from routines
), relations(name) as (
  values ('public.organization_module_access'), ('public.account_profiles'),
         ('app_private.client_onboarding_completions'), ('app_private.initiatives'),
         ('app_private.initiative_members'), ('app_private.initiative_links'),
         ('app_private.initiative_tasks'), ('app_private.initiative_events'),
         ('app_private.company_agent_profiles'), ('app_private.project_contact_schedules'),
         ('app_private.ai_catalog'), ('app_private.project_pilots'), ('app_private.project_worker_runs'),
         ('app_private.project_executions'), ('app_private.project_intents'),
         ('app_private.project_guidance_events'), ('app_private.project_guidance_applications'),
         ('app_private.project_turns'),
         ('app_private.project_distribution_events'),
         ('app_private.project_batch_positions'),
         ('app_private.project_orders'),
         ('app_private.project_today_visits'),
         ('app_private.project_preferences'),
         ('app_private.project_team_events'),
         ('app_private.project_notices'),
         ('app_private.project_reports'),
         ('app_private.project_decisions'),
         ('app_private.project_delegations'),
         ('app_private.project_decision_alerts'),
         ('app_private.project_slack_channels'),
         ('app_private.project_slack_progress_events'),
         ('app_private.project_copy_reviews'),
         ('app_private.project_day_messages'),
         ('app_private.project_silences'),
         ('app_private.project_workdays'),
         ('app_private.project_deadlines'),
         ('app_private.project_process_sources'),
         ('app_private.project_process_answers'),
         ('app_private.project_absences'),
         ('app_private.project_absence_impacts'),
         ('app_private.project_mediations'),
         ('app_private.project_mediation_inputs'),
         ('app_private.project_capacity_cases'),
         ('app_private.project_handoffs'),
         ('app_private.project_quality_cases'),
         ('app_private.project_quality_deliveries'),
         ('app_private.project_quality_reviews'),
         ('app_private.project_quality_corrections'),
         ('app_private.project_incidents')
), dependencies(name,columns_needed,privileges) as (
  values
    ('app_private.meet_connections','organization_id user_id connected_at ai_notes failed last_success','SELECT UPDATE'),
    ('app_private.meet_transcripts','organization_id user_id source title started_at minutes content participants notes','SELECT INSERT'),
    ('public.organization_members','user_id role organization_id','SELECT UPDATE'),
    ('public.management_assets','id organization_id status archived_at current_published_version_id','SELECT UPDATE'),
    ('public.acquisition_campaigns','id module_id name source status token public_path updated_at','SELECT UPDATE INSERT'),
    ('public.acquisition_campaign_fields','campaign_id id label type required order_index','SELECT INSERT'),
    ('app_private.work_items','organization_id id pipeline_id kind title version assignee_id deadline archived','SELECT UPDATE'),
    ('app_private.work_pipelines','organization_id id stages version','SELECT UPDATE'),
    ('app_private.work_creative_briefs','organization_id item_id bodies hooks modeled source_id','SELECT INSERT'),
    ('app_private.project_contacts','id organization_id item_id item_version board_version authorized_by target escalate question scheduled_at job_id state','SELECT INSERT UPDATE'),
    ('app_private.agent_provider_connections','provider model sealed_key selected updated_by updated_at','SELECT INSERT UPDATE DELETE'),
    ('app_private.admin_company_action_points','id organization_id updated_at asset_id asset_version_id slack_team_id slack_user_id title action','SELECT UPDATE'),
    ('app_private.manual_action_point_followups','id action_point_id organization_id asset_version_id slack_team_id slack_user_id title action question status scheduled_slot started_by created_at','SELECT INSERT'),
    ('app_private.routine_contact_reservations','job_id organization_id local_date team_id user_id','SELECT INSERT'),
    ('app_private.slack_delivery_jobs','id event_id organization_id team_id question lease_id status lease_until','SELECT UPDATE INSERT')
), project_keys(relation, keys, predicate) as (
  values ('app_private.project_contacts','organization_id,item_id,item_version','(schedule_id IS NULL)'),
         ('app_private.project_contacts','organization_id,schedule_id,scheduled_at','(schedule_id IS NOT NULL)'),
         ('app_private.project_contact_schedules','organization_id,item_id,item_version','active')
), checks as (
  select name,
    case when to_regclass(name) is null then 'ausente'
         when exists (select from unnest(string_to_array(columns_needed,' ')) col
                      where not exists (select from pg_attribute where attrelid=to_regclass(name)
                                        and attname=col and not attisdropped)) then 'revisar colunas'
         when exists (select from unnest(string_to_array(privileges,' ')) privilege
                      where not has_table_privilege('service_role',to_regclass(name),privilege))
           then 'revisar privilégios do servidor'
         else 'colunas e privilégios conferidos' end as result
  from dependencies
  union all
  select name,
    case when id is null then 'ausente'
         when not has_function_privilege('service_role',id,'EXECUTE') then 'sem EXECUTE do servidor'
         when has_function_privilege('anon',id,'EXECUTE')
           or has_function_privilege('authenticated',id,'EXECUTE') then 'revisar EXECUTE'
         else 'assinatura e EXECUTE conferidos' end as result
  from functions
  union all
  select name,
    case when c.oid is null then 'ausente'
         when not c.relrowsecurity then 'sem RLS'
         when not has_table_privilege('service_role',c.oid,'SELECT') then 'sem SELECT do servidor'
         else 'RLS e SELECT do servidor conferidos' end
  from relations left join pg_class c on c.oid=to_regclass(name)
  union all
  select 'next_auth.users.email normalizado',
    case when exists (
      select from pg_index i
      where i.indrelid=to_regclass('next_auth.users')
        and i.indisunique and i.indisvalid and i.indisready and i.indnkeyatts=1
        and pg_get_expr(i.indexprs,i.indrelid)='lower(btrim(email))'
        and (i.indpred is null or pg_get_expr(i.indpred,i.indrelid)='(email IS NOT NULL)')
    ) then 'presente' else 'revisar unicidade normalizada' end
  union all
  select 'project_contacts.schedule_id',
    case when exists (select from pg_attribute where attrelid=to_regclass('app_private.project_contacts')
                        and attname='schedule_id' and not attisdropped) then
           case when exists (
             select from project_keys k where not exists (
               select from pg_index i where i.indrelid=to_regclass(k.relation)
                 and i.indisunique and i.indisvalid and i.indisready
                 and pg_get_expr(i.indpred,i.indrelid)=k.predicate
                 and array(select pg_get_indexdef(i.indexrelid,n,false)
                           from generate_series(1,i.indnkeyatts) n)=string_to_array(k.keys,',')
             )
           ) then 'revisar unicidade de contatos'
           when not exists (
             select from pg_constraint c where c.conrelid=to_regclass('app_private.project_contacts')
               and c.confrelid=to_regclass('app_private.project_contact_schedules')
               and c.contype='f' and c.convalidated and c.confdeltype='c'
               and array(select attname::text from unnest(c.conkey) with ordinality as k(num,pos)
                         join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.num order by k.pos)
                 =array['organization_id','schedule_id']
               and array(select attname::text from unnest(c.confkey) with ordinality as k(num,pos)
                         join pg_attribute a on a.attrelid=c.confrelid and a.attnum=k.num order by k.pos)
                 =array['organization_id','id']
           ) then 'revisar vínculo da série' else 'presente' end
         when exists (select from pg_constraint where conrelid=to_regclass('app_private.project_contacts')
                        and conname='project_contacts_organization_id_item_id_item_version_key'
                        and contype='u' and convalidated
                        and pg_get_constraintdef(oid)='UNIQUE (organization_id, item_id, item_version)')
           then 'chave anterior presente' else 'revisar pré-requisito' end
  union all
  select 'directscal-manual-action-points', count(*) filter (where active)::text || ' job(s) ativo(s)'
  from cron.job where jobname='directscal-manual-action-points'
)
select name,result from checks order by name;
