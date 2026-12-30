import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { withMaterial, withPilotGuard, withReviewGuard } from "../../supabase/tests/migration-state.mjs";

const migrations = [
  "20261224210511_work_mother_offers",
  "20261225150000_initiative_projects",
  "20261225155538_company_agent_profiles",
  "20261225160647_project_contact_schedules",
  "20261225190000_atomic_campaign_editing",
  "20261225205500_manual_followup_reservation",
  "20261225220000_ai_catalog",
  "20261225230000_evolution_guides",
  "20261226013500_meet_sync_guard",
  "20261228005500_project_reply_accent",
  "20261229221000_project_pilot",
  "20261229224500_project_readiness",
  "20261229230500_project_review_link",
  "20261229233500_project_executions",
  "20261230001000_project_work",
  "20261230003000_project_intents",
  "20261230005500_project_guidance",
  "20261230012000_project_conversations",
  "20261230015000_project_distribution",
  "20261230022500_project_batches",
  "20261230025000_project_orders",
  "20261230031000_project_plan",
  "20261230033500_project_today",
  "20261230040500_project_preferences",
  "20261230043500_project_team",
  "20261230051000_project_notifications",
  "20261230054500_project_bell",
  "20261230061500_project_reports",
  "20261230064500_project_decisions",
  "20261230072000_project_delegation",
  "20261230075500_project_decision_alerts",
  "20261230083000_project_slack",
  "20261230091000_project_slack_progress",
  "20261230094500_project_copy_review",
  "20261230101500_project_workday",
  "20261230104000_project_deadlines",
  "20261230111500_project_process",
  "20261230115000_project_absences",
  "20261230122500_project_mediations",
  "20261230130500_project_capacity",
  "20261230134500_project_handoff",
  "20261230142500_project_activity",
  "20261230151000_project_quality",
  "20261230154500_project_support",
  "20261230162500_project_correction",
  "20261230162501_project_recovery",
  "20261230162502_project_monitor",
  "20261230170000_work_optional_review",
  "20261230211209_work_manual_review_stage",
];

export async function checkRelease(db, sql, org, otherOrg, owner, admin, item) {
  const pending = readdirSync("supabase/migrations")
    .filter(file => file.endsWith(".sql") && file.slice(0, 14) > "20261224210209")
    .map(file => file.slice(0, -4)).sort();
  assert.deepEqual(pending, migrations, "Revise a fila de migrações antes da liberação");
  for (const name of [
    "20261101165000_agent_provider_connections",
    "20261104203000_admin_company_action_points",
    "20261104211000_manual_action_point_followups",
    "20261104212000_manual_action_point_report_confirmation",
    "20261104213000_manual_action_point_confirmation_grant",
    "20261104214500_manual_action_point_repeat_tests",
    "20261105145200_scheduled_manual_action_points",
    "20261105145908_scheduled_manual_action_point_system_actor",
  ]) await db.exec(sql(name));

  // pg_cron não é instalado no PGlite. A consulta de metadados vê um catálogo vazio.
  await db.exec(`create schema cron;
    create table cron.job(jobname text,active boolean);
    insert into app_private.agent_provider_connections(provider,model,selected) values('anthropic','fixture',true);`);
  const read = async (query, args = []) => (await db.query(query,args)).rows;
  const connectedAt = "2026-12-20T12:00:00Z";
  await db.query(`insert into app_private.meet_connections(organization_id,user_id,credential,connected_at,failed)
    values ($1,$2,'fixture',$3,true)`, [org,owner,connectedAt]);
  await db.query(`insert into app_private.meet_transcripts(organization_id,user_id,source,title,started_at,minutes,content)
    values ($1,$2,'anterior','Anterior',$3,10,'Exemplo anterior')`, [org,owner,connectedAt]);
  const settings = async (input) => (await read(
    "select app_private.project_settings($1,$2,$3) as result",[org,owner,JSON.stringify(input)],
  ))[0].result;
  const legacyList = async () => {
    const {tasks, contacts} = await settings({action:"list"});
    return {
      tasks: tasks.map(task => task.id).sort(),
      contacts: contacts.map(({id,title,scheduledAt,state}) => ({id,title,scheduledAt,state})),
    };
  };
  await db.exec("set role service_role");
  const task = (await settings({action:"list"})).tasks.find(row => row.id === item);
  const command = {
    action:"schedule", itemId:item, version:task.version, boardVersion:task.boardVersion, target:null,
    escalate:false, question:"Teste anterior", scheduledAt:"2099-12-28T13:00:00Z",
  };
  await settings(command);
  const legacy = await legacyList();
  assert.equal(legacy.contacts.length,1);
  assert.equal(legacy.contacts[0].state,"agendado");
  await db.exec("reset role");
  const state = () => read(`select
    (select jsonb_agg(to_jsonb(i) order by id) from app_private.work_items i) items,
    (select jsonb_agg(to_jsonb(c) - 'schedule_id' - 'progress_comment') from app_private.project_contacts c) contacts,
    (select jsonb_agg(to_jsonb(p) - 'revision') from app_private.agent_provider_connections p) providers,
    (select jsonb_agg(to_jsonb(a)) from public.acquisition_campaigns a) campaigns,
    (select jsonb_agg(to_jsonb(f) order by order_index) from public.acquisition_campaign_fields f) fields,
    (select jsonb_agg(to_jsonb(m)) from app_private.meet_connections m) connections,
    (select jsonb_agg(to_jsonb(t) order by source) from app_private.meet_transcripts t) transcripts,
    (select count(*) from app_private.slack_delivery_jobs) jobs`);
  const before = await state();
  const audit = readFileSync("supabase/tests/beta-release-readiness.sql","utf8");
  const emailIndex = "next_auth.users.email normalizado";
  const inspectEmail = async () => (await read(audit)).find(row => row.name === emailIndex)?.result;
  assert.equal(await inspectEmail(),"revisar unicidade normalizada");
  const indexSql = sql("20260517000700_unique_normalized_next_auth_user_email");
  await db.exec("begin");
  await db.exec("insert into next_auth.users(email) values ('Teste@example.invalid'),(' teste@example.invalid ')");
  await db.exec(indexSql);
  assert.equal(await inspectEmail(),"revisar unicidade normalizada");
  await db.exec("rollback");
  await db.exec(indexSql);
  assert.equal(await inspectEmail(),"presente");
  await db.exec("begin");
  await db.exec("insert into next_auth.users(email) values ('Teste@example.invalid')");
  await assert.rejects(db.exec("insert into next_auth.users(email) values (' teste@example.invalid ')"),{code:"23505"});
  await db.exec("rollback");
  console.log("✓ Índice de e-mail normalizado distinguido da unicidade literal e da criação omitida por duplicatas");
  const oldChecks = await read(audit);
  assert.equal(oldChecks.filter(row => row.result === "colunas e privilégios conferidos").length,15);
  assert.equal(oldChecks.filter(row => row.result === "assinatura e EXECUTE conferidos").length,11);
  assert.ok(oldChecks.some(row => row.name === "project_contacts.schedule_id" && row.result === "chave anterior presente"));
  const body = () => read("select pg_get_functiondef('app_private.write_items_before_position(uuid,uuid,jsonb)'::regprocedure) as definition");
  const original = await body();
  const projectReply = () => read(`select pg_get_functiondef(oid) as definition, proacl::text as grants,
    prosecdef as definer, proconfig as config from pg_proc
    where oid='app_private.project_reply(uuid,uuid,boolean)'::regprocedure`);
  const [previousReply] = await projectReply();

  await db.exec("begin");
  for (const name of migrations) await db.exec(sql(name));
  assert.notDeepEqual(await body(),original);
  const [updatedReply] = await projectReply();
  assert.equal(previousReply.definition.split("^revisão ").length, 3);
  assert.deepEqual(updatedReply, { ...previousReply,
    definition: withMaterial(withReviewGuard(withPilotGuard("project_reply(uuid,uuid,boolean)",
      previousReply.definition.replaceAll("^revisão ", "^revis[ãÃ]o ")))) });
  assert.deepEqual(await state(),before);
  await db.exec("rollback");
  assert.deepEqual(await body(),original);
  assert.deepEqual(await projectReply(), [previousReply]);
  assert.deepEqual(await read(audit),oldChecks);
  assert.deepEqual(await state(),before);
  console.log("✓ Reversão transacional das " + migrations.length + " migrações antes do commit");

  for (const name of migrations) {
    await db.exec("begin;\n" + sql(name) + "\ncommit;");
    await db.exec("set role service_role");
    if (name.endsWith("_project_pilot")) {
      await assert.rejects(legacyList(),{code:"PT403"});
      await db.query("select app_private.project_pilot($1,$2,$3)",[org,admin,
        JSON.stringify({mode:"admin",flags:["panel","read","write","contact","integration"],revision:0})]);
    }
    assert.deepEqual(await legacyList(),legacy,name);
    await db.exec("reset role");
  }
  const checks = await read(audit);
  assert.deepEqual(await projectReply(), [updatedReply]);
  assert.deepEqual(checks.map(row => row.name),oldChecks.map(row => row.name));
  for (const {name,result} of checks) {
    if (["directscal-manual-action-points","public.account_profiles","public.organization_module_access",
      "app_private.client_onboarding_completions","get_user_session_version(uuid)","get_user_access_snapshot(uuid)"].includes(name)) continue;
    assert.ok(["colunas e privilégios conferidos","assinatura e EXECUTE conferidos","RLS e SELECT do servidor conferidos","presente"].includes(result),name + " · " + result);
  }
  assert.deepEqual(await state(),before);
  assert.deepEqual(await read("select schedule_id,progress_comment from app_private.project_contacts"),
    [{schedule_id:null,progress_comment:null}]);
  assert.deepEqual(await read("select count(*)::int total from app_private.project_contact_schedules"),[{total:0}]);
  console.log("✓ " + migrations.length + " commits em ordem, privilégios, RLS, dados preservados e contato sem recorrência");

  await db.exec("set role service_role");
  const guard = (company, time, action, payload = null) =>
    read("select app_private.meet_sync_guard($1,$2,$3,$4,$5) as ok", [company,owner,time,action,payload]);
  const meeting = {source:"nova",title:"Exemplo",started_at:connectedAt,minutes:10,content:"Teste",participants:[]};
  await assert.rejects(guard(otherOrg,connectedAt,"check"),{code:"PT403"});
  await assert.rejects(guard(org,"2026-12-19T12:00:00Z","finish"),{code:"PT403"});
  await assert.rejects(guard(org,connectedAt,"save",{...meeting,notes:{text:"Sem consentimento"}}),{code:"PT403"});
  assert.deepEqual(await state(),before);
  await db.exec("begin");
  assert.deepEqual(await guard(org,connectedAt,"save",meeting),[{ok:true}]);
  await guard(org,connectedAt,"save",{...meeting,content:"Duplicata"});
  await guard(org,connectedAt,"finish");
  assert.deepEqual(await read("select source,content from app_private.meet_transcripts order by source"),[
    {source:"anterior",content:"Exemplo anterior"},{source:"nova",content:"Teste"},
  ]);
  assert.deepEqual(await read("select failed,last_success is not null as synced from app_private.meet_connections"),
    [{failed:false,synced:true}]);
  await db.exec("rollback");
  assert.deepEqual(await state(),before);
  console.log("✓ Meet preservado, conexão antiga e notas sem autorização recusadas, importação sem duplicata");
  await assert.rejects(settings(command),{code:"PT409"});
  await db.exec("begin");
  const cancelled = await settings({action:"cancel",id:legacy.contacts[0].id});
  assert.equal(cancelled.contacts[0].state,"cancelado");
  await db.exec("rollback");
  assert.deepEqual(await legacyList(),legacy);
  const projects = (id) => read(`select app_private.initiative_projects($1,$2,'{"action":"read"}')->'projects' as projects`,[id,owner]);
  assert.deepEqual(await projects(org),[{projects:[]}]);
  await assert.rejects(projects(otherOrg),{code:"PT403"});
  assert.deepEqual(await read("select app_private.agent_profiles($1,$2,'{}')->'revision' as revision",[org,owner]),[{revision:0}]);
  assert.deepEqual(await read("select app_private.admin_ai_catalog($1,null)->'engines' as engines",[admin]),[{engines:[]}]);
  await assert.rejects(read("select app_private.admin_ai_catalog($1,null)",[owner]),{code:"PT403"});
  await assert.rejects(read("select app_private.save_acquisition_campaign($1,true,'{}')",[owner]),{code:"PT403"});
  await assert.rejects(read("select app_private.reserve_manual_followup(gen_random_uuid(),$1,$2,gen_random_uuid(),now(),null,null,'Teste')",[org,admin]),{code:"PT404"});
  await assert.rejects(db.exec(`insert into app_private.project_contacts
    (organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at)
    select organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at
    from app_private.project_contacts`),{code:"23505"});
  assert.deepEqual(await state(),before);
  console.log("✓ Acesso por papel e empresa, duplicata recusada e fila preservada");
}
