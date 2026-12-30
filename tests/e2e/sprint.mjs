import { createHmac, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { auroraDatabase } from "./aurora-database.mjs";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { vector } from "@electric-sql/pglite/vector";
import { encode } from "next-auth/jwt";
import { installAssetFolders } from "../unit/asset-folders-database.ts";
import { installEditorial } from "../unit/editorial-database.ts";
import { installProjectTest } from "../unit/project-database.ts";
import { installDigest } from "../unit/digest-database.ts";
import { installCosts } from "../unit/cost-database.ts";

// Release the Next development server and its compiled routes between suites.
const built = process.argv.includes("--built");
if (built) {
  if (["--rollback","--memory-local","--meta-local","--release"].some(flag => process.argv.includes(flag)))
    throw new Error("O modo compilado exige um cenário do painel sem recursos de desenvolvimento.");
  if (readdirSync(".").some(file => /^\.env($|\.)/.test(file) && file !== ".env.example"))
    throw new Error("Compile e execute a candidata em cópia limpa sem arquivos de ambiente.");
  if (!readFileSync(".next/BUILD_ID","utf8").trim()) throw new Error("Compile a candidata antes do ensaio.");
}
const rollback = process.argv.includes("--rollback");
const releaseCheck = rollback || process.argv.includes("--release");
let refusedLegacyWrites = 0;
const demoEvolution = process.argv.includes("--demo-evolution");
const assistantCheck = process.argv.includes("--assistant");
const accountCheck = assistantCheck || process.argv.includes("--account");
const aurora = process.argv.includes("--aurora");
const deliverySecret = randomUUID();
const slackSigningSecret = randomUUID();
const localMessages = [], groupMessages = [];
let checkSpontaneousProgress, sendAbsence, exchangeOrders, sendLoad;
let progressThread;
const review = aurora || process.argv.includes("--review");
const nativeAurora = process.argv.includes("--native");
if (nativeAurora && (!aurora || !built || !process.argv.includes("--headless")))
  throw new Error("Para PostgreSQL nativo, use --built --aurora --headless --native.");
if (review && process.argv.slice(2).some(flag => !["--review", "--aurora", "--built", "--headless", "--access-fallback", "--native"].includes(flag)))
  throw new Error("A revisão usa somente as sessões descartáveis da jornada.");
const journey = review || process.argv.includes("--journey");
const accessFallback = rollback || journey && process.argv.includes("--access-fallback");
const checkedCompanies = new Set();
let missingSnapshot = false;
const benchmark = process.argv.includes("--performance");
const pipelinesOnly = benchmark || demoEvolution || accountCheck || journey || process.argv.includes("--pipelines");
const filter = process.argv.find(value => value.startsWith("--grep=") || value.startsWith("--grep-invert="));
const acquisitionSuite = process.argv.includes("--acquisition");
const operationsSuite = process.argv.includes("--core-operations");
const groups = operationsSuite && !filter
  ? ["--grep=project-contacts\\.spec\\.ts", "--grep-invert=project-contacts\\.spec\\.ts"]
  : benchmark || releaseCheck || acquisitionSuite || operationsSuite || demoEvolution || accountCheck || journey ? [] : pipelinesOnly
  ? filter ? [] : ["--grep=@biblioteca", "--grep-invert=@biblioteca"]
  : process.argv.includes("--core") ? ["--acquisition", "--core-operations"] : ["--core", "--pipelines"];
if (groups.length) {
  for (const group of groups) {
    const worker = spawn(process.execPath, [...process.execArgv, process.argv[1], group, ...process.argv.slice(2)], { stdio: "inherit" });
    const [code] = await once(worker, "exit");
    if (code !== 0) process.exitCode = 1;
  }
  process.exit(process.exitCode ?? 0);
}

const db = nativeAurora ? await auroraDatabase() : new PGlite({ extensions: { vector, unaccent } });
const root = mkdtempSync(join(tmpdir(),"symbach-check-"));
const app = join(root,"app");
const credentials = randomUUID();
const secret = randomUUID() + randomUUID();
const org = randomUUID();
const secondOrg = randomUUID();
const guideId = randomUUID();
const reports = [randomUUID(),randomUUID()];
const users = ["cliente","admin","superadmin", "cliente", "cliente"].map((role,i) => ({
  role, organizationId: i === 4 ? secondOrg : org, id: randomUUID(), name: ["Ana Teste","Pedro Teste","Equipe Teste","Bia Teste","Caio Teste"][i], email: "p" + i + "@example.invalid",
}));
// O desempate entre os dois donos usa a ordem dos UUIDs na ausência de head.
if (aurora && users[0].id > users[3].id) [users[0].id, users[3].id] = [users[3].id, users[0].id];
if (acquisitionSuite) users.push({ role: "superadmin", organizationId: org, id: randomUUID(),
  name: "Revisão Teste", email: "revisao@example.invalid" });
const specialties = ["", "Lia Copy", "Ivo Vídeo", "Rui Revisão", "Cris Copy", "Beto Copy", "Marina Vídeo", "Leo Vídeo", "Eva Voz"];
const teams = journey ? [org, secondOrg].map((organizationId, index) => {
  const people = [users[index ? 4 : 0]];
  for (let n=1; n<=8; n++) {
    const person = { role:"admin", organizationId, id:randomUUID(),
      name:"Equipe " + (index ? "B " : "A ") + n, email:"equipe"+index+n+"@example.invalid" };
    if (aurora) person.name = specialties[n] + (index ? " B" : " A");
    users.push(person);
    people.push(person);
  }
  return people;
}) : [];
const sql = file => readFileSync("supabase/migrations/" + file + ".sql","utf8");

async function seed() {
  const base = sql("20260517000100_production_base_auth");
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;" +
    base.slice(base.indexOf("create schema"),base.indexOf("create table if not exists public.diagnostic_templates")));
  const acquisition = sql("20260517000400_acquisition_campaign_auth");
  await db.exec(acquisition.slice(0,acquisition.indexOf("create index")));
  await db.exec(`alter table public.organizations add column operational_onboarding_required boolean default false;
    grant select,insert,update on public.acquisition_campaigns,public.acquisition_campaign_fields,public.acquisition_leads,
      public.organizations,public.organization_members,app_private.user_password_credentials,next_auth.users to service_role;
    insert into public.acquisition_campaigns(id,module_id,name,source,token,public_path)
      values('test','module_omdx','Teste Beta','Anúncio fictício','beta-teste','/a/beta-teste');
    insert into public.acquisition_campaign_fields(campaign_id,id,label,type,required,order_index)
      values ('test','nome','Nome','text',true,1),('test','email','E-mail','email',true,2),('test','cnpj','CNPJ','text',true,3);`);
  for (const file of ["20261020152307_isolated_atomic_acquisition","20261223190000_shared_pipelines",
    "20261223191000_work_items","20261223192000_work_comments","20261223193000_work_attachments",
    "20261223194000_work_transfers","20261223195000_method_catalog"]) await db.exec(sql(file));
  await db.query("insert into public.organizations(id,name) values($1,'Empresa Teste'),($2,'Empresa B')",[org,secondOrg]);
  for (const u of users) {
    await db.query("insert into next_auth.users(id,name,email) values($1,$2,$3)",[u.id,u.name,u.email]);
    await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,$3)",[u.organizationId,u.id,u.role]);
  }
  if (!releaseCheck) await db.exec(sql("20261225190000_atomic_campaign_editing"));
  await db.exec(sql("20261223222219_work_overview"));
  await db.exec(sql("20261223223907_work_portfolio"));
  await db.exec(sql("20261223225438_read_work_workspace"));
  await db.exec(sql("20261223231017_work_collaboration"));
  await db.exec(sql("20261223231437_work_squads"));
  await db.exec(sql("20261223232452_work_editing"));
  await db.exec(sql("20261224003856_symbach_ad_status_offer_decisions_shared_fields"));
  await db.exec(sql("20261224131900_work_schedule"));
  await db.exec(sql("20261224133043_work_task_links"));
  await db.exec(sql("20261223223116_company_evolution"));
  await db.exec(sql("20261224190702_evolution_review_guide"));
  await installEditorial(db);
  if (!releaseCheck) await db.exec(sql("20261225230000_evolution_guides"));
  await db.exec(sql("20261224191548_memory_search"));
  const { ids, board } = await installProjectTest(db,org,users[0].id,users[1].id);
  await db.exec(`alter table app_private.asset_adherence_cycles add column organization_id uuid,
    add column routine_id uuid, add column rule_id uuid, add column created_at timestamptz;
    create table app_private.asset_adherence_rules(id uuid primary key,organization_id uuid,revision int,diagnostic_id uuid);
    grant select on app_private.asset_adherence_rules,app_private.asset_adherence_cycles to service_role;`);
  if (aurora) await db.query("update app_private.work_pipelines set title='Acervo' where id=$1",[board]);
  await db.exec(sql("20261224134041_work_lifecycle"));
  await db.exec(sql("20261224135104_pipeline_icons"));
  await db.exec(sql("20261224135837_work_creative_briefs"));
  await db.exec(sql("20261224142448_work_portfolio_creation"));
  await db.exec(sql("20261224150602_work_field_groups"));
  await db.exec(sql("20261224152211_work_card_order"));
  await db.exec(sql("20261224154032_work_stage_controls"));
  await db.exec(sql("20261224155547_work_bulk_actions"));
  await db.exec(sql("20261224161324_work_field_options"));
  await db.exec(sql("20261224174002_work_file_fields"));
  await db.exec(sql("20261224175018_work_ad_views"));
  await db.exec(sql("20261224181239_work_group_visibility"));
  await db.exec(sql("20261224182303_work_appearance"));
  await db.exec(sql("20261224210209_work_creative_inheritance"));
  if (releaseCheck) {
    const { checkRelease } = await import("./release-database.mjs");
    return checkRelease(db, sql, org, secondOrg, users[0].id, users[2].id, ids[0]);
  }
  if (process.argv.includes("--pipelines")) {
    // Apenas o banco descartável conhece este nome reservado para simular falha após gravar os bytes.
    await db.exec(`create function pg_temp.reject_test_attachment() returns trigger language plpgsql as $$
      begin raise exception 'Falha de gravação simulada'; end $$;
      create trigger reject_test_attachment after insert on app_private.work_attachments
        for each row when (new.filename = 'falha-apos-inserir.txt')
        execute function pg_temp.reject_test_attachment();`);
  }
  await db.exec(sql("20261224210511_work_mother_offers"));
  await db.exec(sql("20261225150000_initiative_projects"));
  await db.exec(sql("20261225155538_company_agent_profiles"));
  await db.exec(sql("20261225160647_project_contact_schedules"));
  await db.exec(sql("20261228005500_project_reply_accent"));
  await db.exec(sql("20261229221000_project_pilot"));
  await db.exec(sql("20261229224500_project_readiness"));
  await db.exec(sql("20261229230500_project_review_link"));
  await db.exec(sql("20261229233500_project_executions"));
  await db.exec(sql("20261230001000_project_work"));
  await db.exec(sql("20261101165000_agent_provider_connections"));
  await db.exec(sql("20261225220000_ai_catalog"));
  await db.exec(sql("20261230003000_project_intents"));
  await db.exec(sql("20261230005500_project_guidance"));
  await db.exec(sql("20261230012000_project_conversations"));
  await db.exec(sql("20261230015000_project_distribution"));
  await db.exec(sql("20261230022500_project_batches"));
  await db.exec(sql("20261230025000_project_orders"));
  await db.exec(sql("20261230031000_project_plan"));
  await db.exec(sql("20261230033500_project_today"));
  await db.exec(sql("20261230040500_project_preferences"));
  await db.exec(sql("20261230043500_project_team"));
  await db.exec(sql("20261230051000_project_notifications"));
  await db.exec(sql("20261230054500_project_bell"));
  await db.exec(sql("20261230061500_project_reports"));
  await db.exec(sql("20261230064500_project_decisions"));
  await db.exec(sql("20261230072000_project_delegation"));
  await db.exec(sql("20261230075500_project_decision_alerts"));
  await db.exec(sql("20261230083000_project_slack"));
  await db.exec(sql("20261230091000_project_slack_progress"));
  await db.exec(sql("20261230094500_project_copy_review"));
  await db.exec(sql("20261230101500_project_workday"));
  await db.exec(sql("20261230104000_project_deadlines"));
  await db.exec(`create table public.management_asset_scopes(
    organization_id uuid,asset_id uuid,scope_type text,role text,person_id uuid,sector_id uuid);
    grant select on public.management_asset_scopes to service_role;`);
  await db.exec(sql("20261230111500_project_process"));
  await db.exec(sql("20261230115000_project_absences"));
  await db.exec(sql("20261230122500_project_mediations"));
  await db.exec(sql("20261230130500_project_capacity"));
  await db.exec(sql("20261230134500_project_handoff"));
  await db.exec(sql("20261230142500_project_activity"));
  await db.exec(sql("20261230151000_project_quality"));
  await db.exec(sql("20261230154500_project_support"));
  await db.exec(sql("20261230162500_project_correction"));
  await db.exec(sql("20261230162501_project_recovery"));
  await db.exec(sql("20261230162502_project_monitor"));
  await db.exec(sql("20261230170000_work_optional_review"));
  await db.exec(sql("20261230211209_work_manual_review_stage"));
  await db.query("select app_private.project_pilot($1,$2,$3)",[org,users[2].id,
    JSON.stringify({mode:"admin",revision:0,flags:["panel","read","write","contact","integration"]})]);
  if (accountCheck) {
    const sent = randomUUID();
    await db.query(`insert into app_private.slack_delivery_jobs
      (id,event_id,organization_id,team_id,status,question,reply,delivered_ts,updated_at)
      values($1,'silence-before',$2,'T1','concluido','{"kind":"projeto","userId":"U1"}',
        '{"channel":"DTEST"}','1700000000.100',now()-interval '25 hours')`,[sent,org]);
    await db.query(`insert into app_private.project_contacts
      (organization_id,item_id,item_version,board_version,authorized_by,escalate,question,scheduled_at,state,job_id)
      values($1,$2,1,1,$3,true,'Qual o andamento?',now()-interval '25 hours','fila',$4)`,[org,ids[2],users[0].id,sent]);
    const { rows } = await db.query("select app_private.record_project_silences(now()) as occurrences");
    if (rows[0].occurrences !== 1) throw new Error("Ocorrência de contato ausente");
    await db.query("update app_private.project_contacts set last_ts=1700100000.100 where job_id=$1",[sent]);
  }
  const grants = await db.query(`select
    has_function_privilege('anon','app_private.agent_profiles(uuid,uuid,jsonb)','execute')
    or has_function_privilege('authenticated','app_private.agent_profiles(uuid,uuid,jsonb)','execute')
    or has_table_privilege('anon','app_private.company_agent_profiles','select,insert,update,delete')
    or has_table_privilege('authenticated','app_private.company_agent_profiles','select,insert,update,delete')
    or has_table_privilege('service_role','app_private.company_agent_profiles','delete')
    or not (select relrowsecurity from pg_class where oid='app_private.company_agent_profiles'::regclass)
    as unsafe`);
  if (grants.rows[0].unsafe) throw new Error("Acesso direto ao catálogo de agentes");
  const allowed = await db.query(`select has_function_privilege('anon','app_private.delete_work_tree(uuid,uuid,uuid,uuid,int)','execute')
    or has_function_privilege('authenticated','app_private.delete_work_tree(uuid,uuid,uuid,uuid,int)','execute')
    or has_table_privilege('service_role','app_private.work_items','delete')
    or has_table_privilege('service_role','app_private.work_pipelines','delete') as direct`);
  if (allowed.rows[0].direct) throw new Error("Exclusão direta indevida");
  await installDigest(db,org,users[0].id,ids[1]);
  if (journey) {
    await db.query(`insert into app_private.manual_action_point_followups
      values(gen_random_uuid(),$1,gen_random_uuid(),'Conferência da equipe B','2026-12-21')`,[secondOrg]);
    await db.query(`insert into app_private.manual_action_point_reports
      select gen_random_uuid(),organization_id,id,'parcial','2026-12-23T10:00:00Z','Amostra reservada'
      from app_private.manual_action_point_followups where organization_id=$1`,[secondOrg]);
  }
  await installCosts(db,org,users[0].id,ids[0],true);
  const importMeeting = () => db.query(`insert into app_private.meet_transcripts(organization_id,user_id,source,title,started_at,minutes,content,participants)
    values($1,$2,'meet-a','Entrevista de Vídeo',now(),15,$3,array['Luísa Teste','Bruno Teste']) on conflict (organization_id,user_id,source) do nothing returning source`,[org,users[0].id,
    "Participante: Minha etapa é editar vídeo. Recebo roteiro. Entrego arquivo. Hoje levo 15 minutos. Faço 20 vezes por mês. 2 devoluções por mês."]);
  const firstImport = await importMeeting();
  const repeatedImport = await importMeeting();
  if (firstImport.rows.length !== 1 || repeatedImport.rows.length !== 0)
    throw new Error("A origem da reunião deve ser única por empresa e dono.");
  await installAssetFolders(db);
  if (pipelinesOnly) {
    const search = sql("20261001120000_management_asset_editorial_agent");
    await db.exec(search.slice(0, search.indexOf("-- Estado editorial")) +
      search.slice(search.indexOf("-- Trechos:"), search.indexOf("create index if not exists management_asset_chunks_embedding_idx")) +
      search.slice(search.indexOf("create or replace function public.search_management_asset_chunks_for_organization"),
        search.indexOf("comment on function public.search_management_asset_chunks_for_organization")));
    const publish = sql("20261029210000_direct_management_asset_publishing");
    await db.exec(publish.slice(publish.indexOf("-- A edição do dono")));
    await db.query(`insert into public.customer_documents(id,organization_id,kind,category_key,title,file_name,storage_path,mime_type,byte_size)
      values($2,$1,'asset','cultura','Guia da equipe','guia.pdf','teste/guia.pdf','application/pdf',512),
            (gen_random_uuid(),$1,'asset','cultura','Modelo de pauta','pauta.docx','teste/pauta.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',128)`,[org,guideId]);
    const samples = [[org,"Conferir roteiro"],[org,"Conferir edição"]];
    if (journey) samples.push([secondOrg,"Manual da equipe B"]);
    for (const [company,title] of samples) {
      const id = randomUUID();
      const version = randomUUID();
      const content = aurora && title==="Conferir roteiro" ? "Exporte a prévia em MP4." :
        company===org ? "Ler a proposta original." : "Consultar manual da equipe B.";
      await db.query("insert into public.management_assets(id,organization_id,type,title,category) values($1,$2,'sop',$3,'Comunicação')",[id,company,title]);
      await db.query(`insert into public.management_asset_versions(id,asset_id,organization_id,version_number,content_format,content,summary)
        values($1,$2,$3,'1','json',$4,'Revisar a entrega antes de enviar')`,[version,id,company,
        JSON.stringify({type:"doc",content:[
          ...(assistantCheck ? [
            {type:"heading",attrs:{level:2},content:[{type:"text",text:"Procedimentos"}]},
            {type:"heading",attrs:{level:3},content:[{type:"text",text:"Conferência"}]},
          ] : []),
          {type:"paragraph",content:[{type:"text",text:content}]},
        ]})]);
      await db.query("select app_private.publish_management_asset_version($1,$2,$3)",[users[2].id,version,
        JSON.stringify([{heading_path:assistantCheck ? "Procedimentos › Conferência" : title,content,token_count:5}])]);
    }
  }
  if (accountCheck) {
    const policy = sql("20261020133341_routine_contact_scheduler");
    await db.exec(policy.slice(policy.indexOf("create function app_private.save_routine_contact_policy"),policy.indexOf("create function app_private.get_routine_contact_schedule")));
    await db.exec("grant execute on function app_private.get_routine_contact_policy(uuid,uuid),app_private.save_routine_contact_policy(uuid,uuid,jsonb) to service_role");
    await db.query("insert into public.organization_sectors select gen_random_uuid(),$1,true from generate_series(1,4)",[secondOrg]);
    await db.exec(sql("20261104203000_admin_company_action_points"));
    const schedule = sql("20261105145200_scheduled_manual_action_points");
    await db.exec(schedule.slice(0,schedule.indexOf("alter table app_private.manual_action_point_followups")));
    const profiles = sql("20261009130800_shared_person_profiles");
    await db.exec(`alter table public.organization_people add column if not exists name text,
      add column if not exists avatar_url text, add column if not exists position text;
      grant update(position) on public.organization_people to service_role;
      grant update(name,avatar_url) on public.organization_people to service_role;` +
      profiles.slice(0, profiles.indexOf("insert into public.specialists")));
    for(const u of [users[0],users[4]]) {
      await db.query(`insert into public.acquisition_leads(module_id,campaign_id,user_id,organization_id,name,email,
        company_name,field_values,status) values('module_omdx','test',$1,$2,$3,$4,$5,$6,'account_created')`,
        [u.id,u.organizationId,u.name,u.email,u===users[0]?"Oficina Alfa":"Oficina Beta",
          JSON.stringify({nome_fantasia:u===users[0]?"Oficina Alfa":"Oficina Beta",desafios:"Preservar exemplo"})]);
    }
    await db.query(`insert into public.organization_people(id,organization_id,auth_user_id,status,position)
      values(gen_random_uuid(),$1,$2,'ativo','Gerente')`,[org,users[1].id]);
    await db.exec(base.slice(base.indexOf("create table if not exists public.diagnostic_templates"),base.indexOf("create or replace function app_private.touch_updated_at")) + base.slice(base.indexOf("insert into public.diagnostic_templates")));
    await db.exec(sql("20260517000600_anonymous_omdx_responses"));
    await db.exec(sql("20261019154336_atomic_anonymous_responses"));
    await db.exec(`alter table public.diagnostic_share_links add column sector_id uuid;
      alter table public.diagnostics add column created_by_user_id uuid;
      grant select on public.diagnostic_templates,public.dimensions,public.likert_scale_points,public.questions to service_role;
      grant select,update on public.diagnostics,public.diagnostic_share_links to service_role;
      grant select,insert,update on public.response_sessions,public.likert_answers to service_role;`);
    const deliveries = sql("20260904150800_admin_delivery_publication");
    await db.exec(deliveries.slice(0,deliveries.indexOf("drop trigger")));
    await db.exec("grant select,insert,update on public.admin_deliveries to service_role");
    await db.exec(sql("20261019132443_delivery_revision_snapshots"));
    await db.exec(sql("20261019155929_organization_specialist_assignment"));
    await db.exec(`insert into public.specialists(id,name,email,title,location,created_at)
      values('especialista-teste','Especialista Teste','especialista@example.invalid','Consultoria','Brasil','2026-12-01')`);
    await db.query("select app_private.assign_organization_specialist($1,$2,'especialista-teste',null)",[secondOrg,users[2].id]);
    await db.exec(sql("20260606000100_omdx_question_aggregates_rpc"));
    for (const [company,tag] of [[org,"A"],[secondOrg,"B"]]) {
      const report = reports[company===org?0:1];
      await db.query(`insert into public.diagnostics(id,organization_id,template_id,name,status,activated_at,closed_at,general_score)
        select $1,$2,id,$3,'encerrado',now()-interval '10 days',now(),4 from public.diagnostic_templates`,[report,company,"Diagnóstico final "+tag]);
      for (const group of ["fundador","lideranca","operacao"]) {
        const link=randomUUID();
        await db.query("insert into public.diagnostic_share_links(id,diagnostic_id,group_id,token) values($1,$2,$3,$4)",[link,report,group,randomUUID()]);
        await db.query(`insert into public.response_sessions(diagnostic_id,group_id,share_link_id,status,submitted_at)
          select $1,$2,$3,'concluido',now() from generate_series(1,3)`,[report,group,link]);
      }
      await db.query(`insert into public.likert_answers(response_session_id,question_id,value)
        select s.id,q.id,4 from public.response_sessions s cross join public.questions q where s.diagnostic_id=$1`,[report]);
      for (const expired of [false,true]) {
        const id = randomUUID();
        await db.query(`insert into public.diagnostics(id,organization_id,template_id,name,status,activated_at)
          select $1,$2,id,$3,'ativo',now() from public.diagnostic_templates`,[id,company,"Pesquisa "+tag+(expired?" antiga":"")]);
        for (const group of ["fundador","lideranca","operacao"]) {
          await db.query(`insert into public.diagnostic_share_links(diagnostic_id,group_id,token,expires_at)
            values($1,$2,$3,$4)`,[id,group,"coleta-"+tag+"-"+group+(expired?"-expirada":""),expired?"2020-01-01":null]);
        }
      }
    }
  }
  if (journey) {
    await db.exec(`
      create table if not exists public.account_profiles(user_id uuid primary key,name text,avatar_url text);
      create table if not exists public.organization_module_access(organization_id uuid,module_id text,enabled boolean);
      create table if not exists app_private.client_onboarding_completions(organization_id uuid primary key);
      grant select on public.account_profiles,public.organization_module_access,app_private.client_onboarding_completions to service_role;
      create or replace function app_private.get_user_session_version(p_user_id uuid) returns text language sql as $$select 'initial'::text$$;
    `);
    if (aurora) {
      await db.query("select app_private.project_pilot($1,$2,$3)",[secondOrg,users[2].id,
        JSON.stringify({mode:"admin",revision:0,flags:["panel","read"]})]);
      await db.query("insert into app_private.slack_identity_links values($1,$2,'T1','UAURORA')", [org,teams[0][0].id]);
      await db.query("insert into app_private.slack_identity_links values($1,$2,'T1','UVIDEO')", [org,teams[0][6].id]);
      await db.query("insert into app_private.slack_identity_links values($1,$2,'T1','ULCOPY'),($1,$3,'T1','ULVIDEO')",
        [org,teams[0][1].id,teams[0][2].id]);
      await db.query("insert into app_private.organization_sector_slack_leaders select organization_id,id,'T1','USLACKONLY' from public.organization_sectors where organization_id=$1",[org]);
    } else await db.query("insert into app_private.client_onboarding_completions(organization_id) values ($1),($2)",[org,secondOrg]);
    if (!accessFallback) await db.exec(sql("20261102230000_user_access_snapshot"));
  }
  if (assistantCheck) {
    const { installAssistant } = await import("./assistant-database.mjs");
    await installAssistant(db,sql,org,users[0].id);
  }
  if (aurora) await db.exec(`alter table app_private.work_items add constraint fail_last_piece
    check (ad is null or ad::text is distinct from current_setting('fixture.fail_piece',true))`);
  await db.exec("set role service_role");
}

const tables = new Map(Object.entries({ acquisition_campaigns: "public.acquisition_campaigns",
  acquisition_campaign_fields: "public.acquisition_campaign_fields", users: "next_auth.users",
  user_password_credentials: "app_private.user_password_credentials", acquisition_leads: "public.acquisition_leads",
  organizations: "public.organizations", organization_members: "public.organization_members" }));
const operations = new Set(["get_routine_contact_policy","save_routine_contact_policy","admin_ai_catalog","change_agent_connection","assign_organization_specialist","get_organization_operations","agent_profiles","save_admin_delivery_revision","get_admin_delivery_draft","submit_anonymous_likert_response","initiative_projects","save_management_asset_category","delete_management_asset_category","management_asset_category_document_count","save_asset_navigation_preferences","read_work_cover","read_editing_workspace","configure_work_pipeline","save_work_naming","work_files","work_collaboration",
  "read_work_items","write_editing_items","process_workspace","method_catalog","editorial_generation","management_digest","digest_release","memory_search",
  "work_squads_board","work_portfolio","company_evolution","evolution_guides","evolution_workspace","work_overview","monthly_costs","project_settings","project_pilot","project_readiness","project_worker_seen","project_execution","project_work","project_intent","project_guidance","project_conversation","project_monitor","project_recovery","project_correction","project_support","project_quality","project_activity","project_handoff","project_capacity","project_mediation","project_absence","project_process","project_deadlines","project_workday","project_copy_review","project_slack_progress","project_slack_channel","project_delegation","project_decisions","project_reports","project_bell","project_team","project_preferences","project_today","project_order","project_batches","project_distribution","save_acquisition_campaign","complete_acquisition_account","publish_management_asset_version","save_admin_management_asset","update_customer_management_asset","update_customer_assets_metadata"]);

// A fronteira simulada é o transporte PostgREST. As funções SQL executam no PostgreSQL descartável.
async function respond(req) {
  const url = new URL(req.url,"http://localhost");
  if (aurora && req.headers.authorization === "Bearer fixture") {
    if (url.pathname === "/slack/users.info") return { ok: true, user: { id: ["UVIDEO","ULCOPY","ULVIDEO"].includes(url.searchParams.get("user")) ? url.searchParams.get("user") : "UAURORA", real_name: "Pessoa fictícia" } };
    if (url.pathname === "/slack/chat.postMessage") {
      let raw = "";
      for await (const part of req) raw += part;
      const message = JSON.parse(raw);
      if (message.channel==="CLEAD") {
        groupMessages.push(message);
        return { ok:true, channel:"CLEAD", ts:groupMessages.length===1?"4200.000001":"4201.000001" };
      }
      if (progressThread && message.channel === "CCOPY" && message.thread_ts === progressThread) {
        localMessages.push(message);
        return { ok: true, channel: message.channel, ts: (Date.now()/1000).toFixed(6) };
      }
      if (message.channel === "CCOPY" && message.thread_ts === "1100.001") {
        localMessages.push(message);
        return { ok: true, channel: message.channel, ts: "2100.000001" };
      }
      if (message.channel !== "DAURORA") throw new Error("Canal inesperado no simulador");
      if (message.text.startsWith("Vínculo atual ·")) {
        localMessages.push(message);
        return { ok:true, channel:message.channel, ts:(Date.now()/1000).toFixed(6) };
      }
      if (message.text.startsWith("Protocolo ")) {
        const protocol = message.text.split(" ")[1];
        const deliveries = await db.query("select destination from app_private.project_quality_deliveries where organization_id=$1 and protocol=$2",[org,protocol]);
        if (deliveries.rows.length!==2) throw new Error("Avisos não gravados antes da confirmação");
        localMessages.push(message);
        return { ok:true, channel:message.channel, ts:(Date.now()/1000).toFixed(6) };
      }
      const receipt = await db.query("select app_private.project_order($1,$2,$3) as receipt",
        [org,teams[0][0].id,JSON.stringify({ action: "read", requestId: message.client_msg_id })]);
      const row = receipt.rows[0].receipt;
      if (row?.communication !== "pending" || row.batches.some(batch => !batch.items))
        throw new Error("O envio antecedeu a gravação");
      localMessages.push(message);
      return { ok: true, channel: message.channel, ts: "2000.000001" };
    }
  }
  if (url.pathname.startsWith("/registro/")) return { cnpj: "12345678000195", razao_social: "Empresa Fictícia" };
  if (aurora && url.pathname === "/mock-ai/v1/responses" && req.headers.authorization === "Bearer aurora-local") {
    let raw = "";
    for await (const part of req) raw += part;
    const body = JSON.parse(raw);
    const { message } = JSON.parse(body.input);
    if (body.model !== "aurora-local" || body.store !== false || !message.includes("Aurora"))
      throw new Error("Classificação inesperada");
    const answer = JSON.stringify(message.startsWith("Quando") ? { intent: "question", tool: "read_work", offer: "Aurora" }
      : { intent: "request", tool: "plan_batches", offer: "Aurora" });
    return { status: "completed", model: "aurora-local", output: [{ content: [{ type: "output_text",
      text: JSON.stringify({ status: "answered", answer, confidence: "alta", sources: [] }) }] }] };
  }
  if (accountCheck && req.headers.authorization === "Bearer chave-ficticia-local") {
    if (url.pathname === "/mock-ai/v1/models/modelo-local") return { id:"modelo-local" };
    if (url.pathname === "/mock-ai/v1/responses") {
      let raw = "";
      for await (const part of req) raw += part;
      const body = JSON.parse(raw);
      if (body.model !== "modelo-local" || body.store !== false || !body.input.includes("marcador de teste")) throw new Error("Teste inválido");
      return {status:"completed",output:[{content:[{type:"output_text",text:JSON.stringify({
        status:"answered",answer:"Azul.",sources:["S1"],confidence:"alta"
      })}]}]};
    }
  }
  if (accountCheck && url.pathname === "/slack/users.info" && req.headers.authorization === "Bearer directory-test")
    return { ok: true, user: { id: "UACTIVE", real_name: "Liderança fictícia" } };
  if (url.pathname === "/slack/users.list" && req.headers.authorization === "Bearer directory-test") {
    return { ok: true, members: [
      { id: "UACTIVE", real_name: "Liderança fictícia" },
      { id: "UINACTIVE", real_name: "Pessoa inativa", deleted: true },
    ] };
  }
  if (req.headers.apikey !== credentials) throw new Error("Serviço local inválido");
  const key = url.pathname.split("/").pop();
  const scope = url.searchParams.get("organization_id");
  const company = [org,secondOrg].find(id=>scope==="eq."+id || scope==="in.("+id+")");
  let body = "";
  for await (const chunk of req) body += chunk;
  const args = JSON.parse(body || "{}");
  if (assistantCheck && ["asset_question_audits","asset_answer_feedback","search_management_asset_chunks_for_organization"].includes(key)) {
    const { assistantRequest } = await import("./assistant-database.mjs");
    return assistantRequest(db,key,req.method,url.searchParams,args);
  }
  if (rollback && key === "acquisition_campaigns" && req.method === "POST" &&
      url.searchParams.get("on_conflict")==="id" && args.id==="test") {
    try {
      await db.query(`insert into public.acquisition_campaigns(id,module_id,name,public_path,source,status,token,visits)
        values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do update set name=excluded.name,visits=excluded.visits`,
        [args.id,args.module_id,args.name,args.public_path,args.source,args.status,args.token,args.visits]);
    } catch (error) {
      if (error.code==="25006") refusedLegacyWrites++;
      throw error;
    }
    throw new Error("Gravação antiga indevida");
  }
  if ((accountCheck || rollback || aurora) && key === "agent_provider_connections" && req.method === "GET")
    return (await db.query("select * from app_private.agent_provider_connections")).rows;
  if (accountCheck && [org,secondOrg].includes(args.p_organization_id) && args.p_actor_user_id === users[2].id) {
    if (key === "get_admin_adherence_workspace") {
      const { rows } = await db.query("select id from public.organization_sectors where organization_id=$1 and active order by id",[args.p_organization_id]);
      const sectors = rows.map(({id}, i) => ({id, name:["Operação","Tecnologia","Qualidade","Comercial"][i]}));
      return {companyName:"Oficina",actions:[],questions:[],assets:[],sectors,rules:[],events:[]};
    }
    if (key === "get_admin_routine_cycles") return {rules:[],cycles:[],facts:[],proposals:[],reviews:[],contacts:[]};
    if (key === "get_routine_result_baselines") return [];
  }
  if ((accountCheck || rollback) && key === "management_assets" && company &&
      url.searchParams.get("select")==="id,title,current_published_version_id,status,archived_at")
    return (await db.query("select id,title,current_published_version_id,status,archived_at from public.management_assets where organization_id=$1",[company])).rows;
  if (rollback && req.method === "GET" && company && key === "manual_action_point_followups")
    return (await db.query("select id,action_point_id,status,created_at from app_private.manual_action_point_followups where organization_id=$1 order by created_at desc",[company])).rows;
  if (rollback && req.method === "GET" && company && key === "manual_action_point_reports")
    return (await db.query("select followup_id,status,summary,evidence,registered_at,confirmed_at from app_private.manual_action_point_reports where organization_id=$1 order by registered_at desc",[company])).rows;
  if ((accountCheck || rollback) && key === "admin_company_action_points") {
    const eq = name => url.searchParams.get(name)?.replace(/^eq\./,"") ?? null;
    if (company && req.method === "GET")
      return (await db.query("select to_jsonb(p) data from app_private.admin_company_action_points p where organization_id=$1 and ($2::uuid is null or id=$2)",[company,eq("id")])).rows.map(r=>r.data);
    if (req.method === "POST" && args.organization_id===org) {
      await db.query(`insert into app_private.admin_company_action_points
        select p.* from jsonb_populate_record(null::app_private.admin_company_action_points,
          $1::jsonb || jsonb_build_object('created_at',now(),'updated_at',now())) p`,[JSON.stringify(args)]);
      return [];
    }
    if (company && req.method === "PATCH")
      return (await db.query(`update app_private.admin_company_action_points set title=$1,updated_at=$2
        where organization_id=$3 and id=$4 and updated_at=$5 returning id`,
        [args.title,args.updated_at,company,eq("id"),eq("updated_at")])).rows;
  }
  if (accountCheck && key==="acquisition_leads" && req.method==="PATCH" && company && url.searchParams.get("id")?.startsWith("eq.")) {
    const updated=await db.query(`update public.acquisition_leads set field_values=$1,company_size=$2,role=$3
      where id=$4 and organization_id=$5 returning id`,
      [JSON.stringify(args.field_values),args.company_size,args.role,url.searchParams.get("id").slice(3),company]);
    if (updated.rows.length!==1) throw new Error("Cadastro sem empresa correspondente");
    return null;
  }
  if (aurora && req.method==="GET" && key==="organization_people" && company &&
      url.searchParams.get("auth_user_id")?.startsWith("eq.") && url.searchParams.get("status")==="eq.ativo") return [];
  if (accountCheck && key==="organization_people" && url.searchParams.get("auth_user_id")?.startsWith("eq.")) {
    const actor=url.searchParams.get("auth_user_id").slice(3);
    if (!company || url.searchParams.get("status") !== "eq.ativo") throw new Error("Falta vínculo ativo da posição");
    if (req.method==="PATCH") return (await db.query("update public.organization_people set position=$1 where auth_user_id=$2 and organization_id=$3 and status='ativo' returning id",[args.position,actor,company])).rows[0];
    if (req.method==="GET") return (await db.query("select position from public.organization_people where auth_user_id=$1 and organization_id=$2 and status='ativo'",[actor,company])).rows;
  }
  if (rollback && key === "client_onboarding_completions" && company && req.method === "GET") return [];
  if (accessFallback && !rollback && req.method === "GET" && company) {
    if (key === "organization_module_access" && url.searchParams.get("select")==="organization_id,module_id,enabled") {
      checkedCompanies.add(company);
      return (await db.query("select * from public.organization_module_access where organization_id=$1",[company])).rows;
    }
    if (key === "client_onboarding_completions")
      return (await db.query("select organization_id from app_private.client_onboarding_completions where organization_id=$1",[company])).rows;
  }
  if (accountCheck && key==="account_profiles") {
    if (req.method==="POST" && req.headers.prefer?.includes("resolution=merge-duplicates"))
      return (await db.query(`insert into public.account_profiles(user_id,name,avatar_url,updated_at) values($1,$2,$3,$4)
        on conflict(user_id) do update set name=excluded.name,avatar_url=excluded.avatar_url,updated_at=excluded.updated_at
        returning name,avatar_url`, [args.user_id,args.name,args.avatar_url,args.updated_at])).rows[0];
    const filter=url.searchParams.get("user_id");
    if (req.method==="GET" && filter?.startsWith("eq."))
      return (await db.query("select name,avatar_url from public.account_profiles where user_id=$1",[filter.slice(3)])).rows;
    if (req.method==="GET" && filter?.startsWith("in.("))
      return (await db.query("select user_id,name,avatar_url from public.account_profiles where user_id=any($1::uuid[])",[filter.slice(4,-1).split(",")])).rows;
    throw new Error("Operação de perfil sem conta definida");
  }
  if (accountCheck && key==="omdx_question_aggregates")
    return (await db.query("select * from public.omdx_question_aggregates($1::uuid[])",[args.diagnostic_ids])).rows.map(
      row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==="bigint"?Number(v):v])));
  if (accountCheck && req.method==="GET") {
    const params = url.searchParams;
    const eq = name => params.get(name)?.replace(/^eq\./,"");
    const ids = name => params.get(name)?.slice(4,-1).split(",");
    if (key==="organization_members" && company && params.get("select")==="role" && params.has("user_id"))
      return (await db.query("select role from public.organization_members where organization_id=$1 and user_id=$2",[company,eq("user_id")])).rows;
    if (key==="admin_deliveries") return params.has("diagnostic_id")
      ? (await db.query("select * from public.admin_deliveries where diagnostic_id=any($1::uuid[])",[ids("diagnostic_id")])).rows
      : (await db.query("select specialist_id,organization_id,status from public.admin_deliveries")).rows;
    if (key==="organization_specialist_assignments" && company)
      return (await db.query("select specialist_id,updated_at from app_private.organization_specialist_assignments where organization_id=$1",[company])).rows;
    if (key==="specialists")
      return (await db.query("select * from public.specialists where $1::text is null or id=$1",[eq("id") ?? null])).rows;
    if (key==="diagnostic_templates") return (await db.query("select * from public.diagnostic_templates where slug=$1",[eq("slug")])).rows[0];
    if (key==="dimensions") return (await db.query("select * from public.dimensions order by number")).rows;
    if (key==="questions" || key==="likert_scale_points")
      return (await db.query("select * from public."+key+" where template_id=$1 order by "+(key==="questions"?"order_index":"value"),[eq("template_id")])).rows;
    if (key==="diagnostic_share_links") return params.has("token")
      ? (await db.query("select * from public.diagnostic_share_links where token=$1",[eq("token")])).rows
      : (await db.query("select * from public.diagnostic_share_links where diagnostic_id=any($1::uuid[])",[ids("diagnostic_id")])).rows;
    if (key==="diagnostics" && !params.has("organization_id") && !params.has("id") && eq("status")==="encerrado")
      return (await db.query("select *, general_score::float8 as general_score from public.diagnostics where status='encerrado' order by closed_at desc")).rows;
    if (key==="diagnostics") return company
      ? (await db.query("select *, general_score::float8 as general_score from public.diagnostics where organization_id=$1 and ($2::uuid is null or id=$2)",[company,eq("id")??null])).rows
      : (await db.query("select *, general_score::float8 as general_score from public.diagnostics where id=$1",[eq("id")])).rows;
    if (key==="organizations" && params.get("id")?.startsWith("in.("))
      return (await db.query("select * from public.organizations where id=any($1::uuid[])",[ids("id")])).rows;
    if (key==="diagnostic_sector_scopes") return [];
    if (key==="response_sessions") return (await db.query("select * from public.response_sessions where diagnostic_id=any($1::uuid[]) and status='concluido'",[ids("diagnostic_id")])).rows;
    if (key==="likert_answers") return (await db.query("select * from public.likert_answers where response_session_id=any($1::uuid[])",[ids("response_session_id")])).rows;
  }
  if (aurora && req.method === "GET" && key === "slack_installations" && url.searchParams.get("team_id")==="eq.T1")
    return [{ team_id: "T1", organization_id: org, bot_token: "fixture", bot_user_id: "BOT" }];
  if (req.method === "GET" && key === "slack_installations")
    return url.searchParams.get("organization_id") === "eq." + org && pipelinesOnly
      ? [{ team_id: "TLOCAL", bot_token: "directory-test" }] : [];
  if (req.method === "GET" && ["account_profiles","specialists","admin_deliveries"].includes(key)) return [];
  if (req.method === "GET" && key === "organization_asset_navigation" && company)
    return (await db.query("select preferences from public.organization_asset_navigation where organization_id=$1",[company])).rows;
  if (accountCheck && key === "customer_documents") {
    const id = url.searchParams.get("id")?.replace(/^eq\./,"");
    if (req.method === "GET" && id)
      return (await db.query("select * from public.customer_documents where id=$1",[id])).rows;
    if (req.method === "POST" && args.kind === "report" && [org,secondOrg].includes(args.organization_id) &&
        args.created_by === users[2].id && storage.has(args.storage_path)) {
      return (await db.query(`insert into public.customer_documents
        (id,organization_id,kind,category_key,title,file_name,storage_path,mime_type,byte_size,created_by)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
        [args.id,args.organization_id,args.kind,args.category_key,args.title,args.file_name,args.storage_path,
          args.mime_type,args.byte_size,args.created_by])).rows[0];
    }
    if (req.method === "DELETE" && company && id) {
      await db.query("delete from public.customer_documents where id=$1 and organization_id=$2",[id,company]);
      return null;
    }
  }
  if (req.method === "GET" && key === "customer_documents" && url.searchParams.get("id") === "eq." + guideId)
    return (await db.query("select * from public.customer_documents where id=$1",[guideId])).rows;
  if (req.method === "GET" && key === "customer_documents" && company)
    return (await db.query("select * from public.customer_documents where organization_id=$1 and ($2::text is null or kind=$2)",[company,url.searchParams.get("kind")?.replace(/^eq\./,"") ?? null])).rows;
  if (req.method === "GET" && ["diagnostics","organization_sectors","organization_sector_memberships","leadership_invitations","organization_people","organization_sector_slack_leaders",
    "operational_members","asset_question_audits","manual_action_point_followups","manual_action_point_reports",
    "admin_company_action_points"].includes(key)) return [];
  if (acquisitionSuite) {
    if (key === "organizations" && req.method === "GET" && url.searchParams.get("id")?.startsWith("in.(")) {
      const ids = url.searchParams.get("id").slice(4,-1).split(",");
      return (await db.query("select id,name from public.organizations where id=any($1::uuid[])", [ids])).rows;
    }
    const freshCompany = key === "get_verified_slack_identities" ? args.p_organization_id
      : key === "management_assets" && req.method === "GET" && scope?.match(/^in\.\(([a-f0-9-]{36})\)$/)?.[1];
    if (freshCompany && (await db.query("select 1 from public.acquisition_leads where organization_id=$1", [freshCompany])).rows.length)
      return [];
  }
  if (key === "get_verified_slack_identities" && (args.p_organization_id === org || (accountCheck && args.p_organization_id === secondOrg))) return [];
  if (accountCheck && req.method === "GET" && key === "organization_members" &&
      url.searchParams.get("role") === "eq.superadmin" && url.searchParams.has("user_id"))
    return (await db.query("select id from public.organization_members where role='superadmin' and user_id=$1",
      [url.searchParams.get("user_id").slice(3)])).rows;
  if (accountCheck && req.method === "GET" && key === "slack_delivery_jobs" && company) return [];
  if ((!pipelinesOnly || accountCheck) && req.method === "GET") {
    const params = url.searchParams;
    if (key==="organization_module_access") return [];
    if (key==="organizations" && params.has("or"))
      return (await db.query("select id,name,employee_count,created_at,updated_at from public.organizations order by name")).rows;
    if (key==="organization_members" && params.get("role")==="eq.cliente")
      return (await db.query("select organization_id,user_id from public.organization_members where role='cliente'")).rows;
    if (key==="users" && params.get("id")?.startsWith("in.("))
      return (await db.query("select id,name,email from next_auth.users where id=any($1::uuid[])",[params.get("id").slice(4,-1).split(",")])).rows;
    if (key==="acquisition_campaigns" && params.has("order"))
      return (await db.query("select to_jsonb(c) as data from public.acquisition_campaigns c order by updated_at desc")).rows.map(row => row.data);
    if (key==="acquisition_campaign_fields" && params.get("campaign_id")?.startsWith("in.("))
      return (await db.query("select * from public.acquisition_campaign_fields where campaign_id=any($1::text[]) order by order_index",[params.get("campaign_id").slice(4,-1).split(",")])).rows;
    if (key==="acquisition_leads" && (params.has("user_id") || params.has("organization_id"))) {
      const user = params.get("user_id");
      if ((user && !user.startsWith("eq.")) || (scope && !scope.startsWith("eq.")) ||
          params.get("status")!=="eq.account_created" || params.get("limit")!=="1" ||
          (params.has("order") && params.get("order")!=="updated_at.desc"))
        throw new Error("Filtro de cadastro por usuário ou empresa inválido");
      return (await db.query(`select * from public.acquisition_leads
        where status='account_created' and ($1::uuid is null or user_id=$1)
        and ($2::uuid is null or organization_id=$2) order by updated_at desc limit 1`,
        [user?.slice(3) ?? null,scope?.slice(3) ?? null])).rows;
    }
    if (key==="acquisition_leads" && params.get("order")==="created_at.desc")
      return (await db.query("select * from public.acquisition_leads order by created_at desc")).rows;
  }
  if (key === "organizations" && (!url.searchParams.has("id") || url.searchParams.get("id").startsWith("in.")))
    return (await db.query("select id,name from public.organizations where id=$1",[org])).rows;
  if (key === "management_assets") {
    const id = url.searchParams.get("id")?.replace(/^eq\./,"");
    if (req.method === "PATCH" && id && args.status === "arquivado" && args.archived_at) {
      await db.query("update public.management_assets set status='arquivado',archived_at=$1 where id=$2 and organization_id=$3",
        [args.archived_at,id,org]);
      return null;
    }
    if (id && !url.searchParams.has("status")) return (await db.query("select to_jsonb(a) as data from public.management_assets a where id=$1 and organization_id=$2",[id,org])).rows[0]?.data;
    if (url.searchParams.get("organization_id") === "in.(" + org + ")" &&
        url.searchParams.get("select") === "id,organization_id,title,status,archived_at,current_published_version_id")
      return (await db.query("select id,organization_id,title,status,archived_at,current_published_version_id from public.management_assets where organization_id=$1",[org])).rows;
    if (!company || url.searchParams.get("status") !== "eq.publicado") throw new Error("Filtro de publicação ausente");
    return (await db.query(`select a.*,to_jsonb(v) as current_version from public.management_assets a
      join public.management_asset_versions v on v.id=a.current_published_version_id
      where a.organization_id=$1 and a.status='publicado' and a.archived_at is null
      and ($2::uuid is null or a.id=$2) and ($3::text is null or a.type::text=$3)`,[company,id ?? null,url.searchParams.get("type")?.replace(/^eq\./,"") ?? null])).rows;
  }
  if (key === "management_asset_versions") {
    if (req.method === "POST" && args.organization_id === org && args.review_status === "rascunho")
      return (await db.query(`insert into public.management_asset_versions
        (asset_id,organization_id,version_number,content_format,content,summary,created_by_user_id,last_edited_by_user_id,review_status)
        values($1,$2,$3,'json',$4,$5,$6,$7,'rascunho') returning *`,
        [args.asset_id,org,args.version_number,JSON.stringify(args.content),args.summary,args.created_by_user_id,args.last_edited_by_user_id])).rows[0];
    const id = url.searchParams.get("asset_id")?.replace(/^eq\./,"");
    return (await db.query("select to_jsonb(v) as data from public.management_asset_versions v where asset_id=$1 and organization_id=$2",[id,org])).rows.map(r => r.data);
  }
  if (tables.has(key)) {
    const field = ["token","campaign_id","user_id","organization_id","id","email"].find(k => url.searchParams.has(k));
    if (!field) throw new Error("Filtro ausente");
    const value = url.searchParams.get(field).replace(/^(eq|ilike)\./,"");
    const { rows } = await db.query("select * from " + tables.get(key) + " where " + field + "=$1",[value]);
    return req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] : rows;
  }
  if (key === "get_user_session_version") return "initial";
  if (key === "get_user_access_snapshot") {
    if (accessFallback) {
      missingSnapshot = true;
      throw Object.assign(new Error("RPC ausente"),{code:"PGRST202"});
    }
    if (journey) {
      const { rows } = await db.query("select app_private.get_user_access_snapshot($1) as snapshot",[args.p_user_id]);
      checkedCompanies.add(rows[0].snapshot.organization?.id);
      return rows[0].snapshot;
    }
    const [user] = (await db.query("select id,name,image,email from next_auth.users where id=$1",[args.p_user_id])).rows;
    if (!user) return null;
    const memberships = (await db.query("select role,organization_id from public.organization_members where user_id=$1",[user.id])).rows;
    const [organization] = (await db.query("select id,name,employee_count from public.organizations where id=$1",[memberships[0].organization_id])).rows;
    const profile = accountCheck ? (await db.query("select name,avatar_url from public.account_profiles where user_id=$1",[user.id])).rows[0] : null;
    return { session_version: "initial", user, memberships, organization, profile: profile ?? null, module_access: [], onboarding_completed: true, slack_connected: false };
  }
  if (["read_work_items","read_editing_workspace"].includes(key) && (req.headers["x-symbach-work"]!=="2" || req.headers["x-symbach-dates"]!=="1" || req.headers["x-symbach-links"]!=="1" || req.headers["x-symbach-icons"]!=="1" || req.headers["x-symbach-briefs"]!=="1" || req.headers["x-symbach-appearance"]!=="1" || req.headers["x-symbach-group-visibility"]!=="1" || req.headers["x-symbach-ad-views"]!=="1" || req.headers["x-symbach-files"]!=="1" || req.headers["x-symbach-options"]!=="1" || req.headers["x-symbach-stages"]!=="1" || req.headers["x-symbach-order"]!=="1" || req.headers["x-symbach-groups"]!=="1"))
    throw new Error("Versão de leitura ausente");
  if (aurora && key === "get_routine_reply_contexts") return [];
  if (!operations.has(key) && !(aurora && ["claim_slack_delivery","transition_slack_delivery","enqueue_slack_delivery"].includes(key)))
    throw new Error("Operação não prevista");
  const params = Object.entries(args);
  if (params.some(([name]) => !/^p_[a-z_]+$/.test(name))) throw new Error("Parâmetro inválido");
  const call = params.map(([name],i) => name + " => $" + (i+1)).join(",");
  const values = params.map(([name,v]) => v !== null && ["p_versions","p_sealed_key","p_answers","p_input","p_commands","p_chunks","p_content","p_changes","p_preferences"].includes(name) ? JSON.stringify(v) : v);
  const { rows } = await db.query("select app_private." + key + "(" + call + ") as data",values);
  return rows[0].data;
}

const storage = new Map();
const samples = {acesso:[], dados:[]};
const api = createServer(async (req,res) => {
  res.setHeader("content-type","application/json");
  try {
    const bucket = "/storage/v1/object/customer-documents";
    if (accountCheck && req.headers.apikey === credentials && req.url.startsWith(bucket)) {
      const path = req.url.slice(bucket.length + 1).split("?")[0];
      if (req.method === "POST" && [org,secondOrg].includes(path.split("/")[0]) && path.endsWith(".pdf")) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const form = await new Response(Buffer.concat(chunks),{headers:{"content-type":req.headers["content-type"]}}).formData();
        const file = [...form.values()].find(value => typeof value !== "string");
        if (!file || storage.has(path)) throw new Error("Arquivo inválido");
        storage.set(path,Buffer.from(await file.arrayBuffer()));
        res.end(JSON.stringify({Key:"customer-documents/"+path,Id:randomUUID()}));
        return;
      }
      if (req.method === "GET" && storage.has(path)) {
        res.setHeader("content-type","application/pdf");
        res.end(storage.get(path));
        return;
      }
      if (req.method === "DELETE" && req.url === bucket) {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const {prefixes} = JSON.parse(raw);
        for (const key of prefixes) storage.delete(key);
        res.end("[]");
        return;
      }
      throw new Error("Operação de arquivo não prevista");
    }
    if (req.method === "GET" && req.url === "/storage/v1/object/customer-documents/teste/guia.pdf" && req.headers.apikey === credentials) {
      res.setHeader("content-type", "application/pdf");
      res.end("%PDF-guia-local");
      return;
    }
    if (req.method === "HEAD" && req.url.startsWith("/rest/v1/management_asset_chunks?") && req.headers.apikey === credentials) {
      const params = new URL(req.url,"http://localhost").searchParams;
      const id = params.get("version_id")?.replace(/^eq\./,"");
      const result = await db.query("select count(*) as total from public.management_asset_chunks where version_id=$1 and ($2 or embedding is not null)",[id,!params.has("embedding")]);
      res.setHeader("content-range","*/" + result.rows[0].total);
      res.end();
      return;
    }
    if (benchmark) {
      const start = performance.now();
      const kind = req.url.includes("get_user_access_snapshot") ? "acesso" : "dados";
      res.once("finish", () => samples[kind].push(performance.now()-start));
    }
    res.end(JSON.stringify(await respond(req)));
  }
  catch (error) {
    console.warn("Operação local recusada",req.url.split("?")[0],error.code ?? "fixture");
    res.statusCode = 400;
    res.end(JSON.stringify({ code: error.code ?? "fixture", message: "Falha na operação local" }));
  }
});
const listen = async server => {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return server.address().port;
};
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), NEXT_TELEMETRY_DISABLED: "1" };
let child;
async function runBrowserSuite() {
  const apiUrl = "http://127.0.0.1:" + await listen(api);
  const probe = createServer();
  const port = await listen(probe);
  probe.close();
  const url = "http://127.0.0.1:" + port;
  if (rollback) {
    const { prepareRollback } = await import("./rollback-database.mjs");
    await prepareRollback(db,root,app,users[2].id,org);
  } else for (const path of ["src","auth.ts","tsconfig.json","next.config.ts","postcss.config.mjs","package.json","public/symbach","public/demo/avatars","public/initiatives/avatars","public/auth","public/auth-figma-google.svg","public/auth-caio-farah.png"])
    cpSync(path,join(app,path),{ recursive: true });
  symlinkSync(realpathSync("node_modules"),join(app,"node_modules"),"dir");
  if (built) {
    cpSync(".next",join(app,".next"),{recursive:true,filter:source =>
      ![".next/dev",".next/cache",".next/trace"].includes(source)});
  } else {
    const slack = join(app, "src/lib/integrations/slack.ts");
    const adapter = readFileSync(slack, "utf8");
    if (!adapter.includes("https://slack.com/api/")) throw new Error("Revise o isolamento do Slack.");
    writeFileSync(slack, adapter.replaceAll("https://slack.com/api/", apiUrl + "/slack/"));
    const registry = join(app,"src/lib/data/company-registry-data-source.ts");
    const original = readFileSync(registry,"utf8");
    if (!original.includes("https://minhareceita.org/")) throw new Error("Revise o isolamento da consulta de CNPJ.");
    writeFileSync(registry,original.replaceAll("https://minhareceita.org/",apiUrl + "/registro/"));
    if (accountCheck || aurora) for (const file of ["data/agent-provider-data-source.ts","agent/answer-providers.ts"]) {
      const target = join(app,"src/lib",file);
      const source = readFileSync(target,"utf8");
      if (!source.includes("https://api.openai.com/")) throw new Error("Revise o isolamento do provedor");
      writeFileSync(target,source.replaceAll("https://api.openai.com/",apiUrl + "/mock-ai/"));
    }
    const font = realpathSync("node_modules/next/dist/next-devtools/server/font/geist-latin.woff2");
    writeFileSync(join(root,"fonts.cjs"),`module.exports=new Proxy({}, {get(_,url){
      if(typeof url!=="string"||!url.startsWith("https:"))return undefined;
      const family=new URL(url).searchParams.get("family").split(":")[0];
      return "/* latin */\\n@font-face {\\n  font-family: '"+family+"';\\n  font-style: normal;\\n  font-weight: 300 800;\\n  src: url("+${JSON.stringify(font)}+") format('woff2');\\n}";
    }});`);
  }
  const next = "node_modules/next/dist/bin/next";
  const launch = built
    ? ["--require",realpathSync("tests/e2e/sprint-fetch.cjs"),next,"start"]
    : [next,"dev","--webpack"];
  child = spawn(process.execPath,[...launch,"--hostname","127.0.0.1","--port",String(port)],
    { cwd: app, stdio: "inherit", env: { ...env, ...(!built ? { NEXT_FONT_GOOGLE_MOCKED_RESPONSES: join(root,"fonts.cjs") } : {}), AUTH_SECRET: secret,
      ...(process.argv.includes("--memory-local") ? { GROQ_API_KEY:"test-only" } : {}),
      ...(aurora ? { OPENAI_API_KEY: "aurora-local", SLACK_SIGNING_SECRET: slackSigningSecret, SLACK_DELIVERY_WORKER_SECRET: deliverySecret } : {}),
      ...(process.argv.includes("--meta-local") ? {PUBLIC_APP_URL:url,META_APP_ID:"123",META_APP_SECRET:"ficticio"} : {}),
      ...(assistantCheck ? {SUPABASE_JWT_SECRET:randomUUID()+randomUUID()} : {}),
      AUTH_URL: url, AUTH_TRUST_HOST: "true", SUPABASE_URL: apiUrl, SUPABASE_SERVICE_ROLE_KEY: credentials,
      SUPABASE_ANON_KEY: "local", FEATURE_ACQUISITION: "true", SYMBACH_BETA_CAMPAIGN_SLUG: "beta-teste" } });
  console.log({server:child.pid,app,url,adapter:process.pid,apiUrl});
  for (let i=0; i<80; i++) {
    if (child.exitCode !== null) throw new Error("Next.js indisponível");
    const response = await fetch(url+(rollback ? "/api/admin/acquisition" : "/api/operations/pipelines")).catch(() => null);
    if (response?.status === 401) break;
    if (i===79) throw new Error("Ambiente isolado indisponível");
    await sleep(500);
  }
  async function issueSession(user, suffix="") {
    const name = "authjs.session-token";
    const value = await encode({ secret, salt: name, token: { ...user, userId: user.id, sub: user.id, company: user.organizationId === org ? "Empresa Teste" : "Empresa B" } });
    const path = join(root,user.id+suffix+".json");
    writeFileSync(path,JSON.stringify({ cookies: [{ name,value,domain:"127.0.0.1",path:"/",expires:-1,httpOnly:true,secure:false,sameSite:"Lax" }], origins: [] }),{ mode: 0o600 });
    return path;
  }
  const paths = await Promise.all(users.map(user=>issueSession(user)));
  if (aurora) {
    const { reviewAurora } = await import("./aurora.mjs");
    const cycle = await reviewAurora(url, teams.map(team => team.map(person => ({
      id: person.id, name: person.name, organizationId: person.organizationId, path: paths[users.indexOf(person)],
    }))), process.argv.includes("--headless"), async (actor, input) => {
      const fn = input.action === "assign" ? "apply_project_assignment" : "project_guidance";
      return (await db.query("select app_private." + fn + "($1,$2,$3) as data",
        [org, actor, JSON.stringify(input)])).rows[0].data;
    }, async enabled => {
      const catalog = async payload => (await db.query("select app_private.admin_ai_catalog($1,$2) as data",
        [users[2].id, payload && JSON.stringify(payload)])).rows[0].data;
      const current = await catalog(null);
      const engine = { id: randomUUID(), name: "Teste", model: "aurora-local", provider: "openai", enabled: true };
      await catalog({ ...current, engines: enabled ? [engine] : [],
        assignments: { ...current.assignments, classifier: enabled ? engine.id : null } });
    }, enabled => {
      return db.query("select set_config('fixture.fail_piece',$1,false)", [enabled === true ? "52" : String(enabled)]);
    }, async (text, query, pipeline) => {
      const orderEvent = { type: "message", channel_type: "im", ts: "1000.000001", text };
      const enqueue = () => mention("order-fixture","DAURORA",orderEvent);
      // A precisão em milissegundos do JS pode datar o evento antes da autorização no PostgreSQL.
      const timestamp = async () => (await db.query("select extract(epoch from clock_timestamp())::text as ts")).rows[0].ts;
      const worker = async () => {
        const result = await fetch(url + "/api/internal/slack-deliveries", {
          method: "POST", headers: { Authorization: "Bearer " + deliverySecret },
        });
        if (!result.ok) throw new Error("Consumidor indisponível " + result.status);
        return (await result.json()).processed;
      };
      await db.query("select set_config('fixture.fail_piece','72',false)");
      await enqueue();
      let id;
      for (let n=0;n<120;n++) {
        const [job] = (await db.query("select id,status,retryable from app_private.slack_delivery_jobs where event_id='order-fixture'")).rows;
        if (job?.status==="falhou" && job.retryable) { id=job.id; break; }
        await sleep(50);
      }
      if (!id || localMessages.length) throw new Error("Resposta antes da recuperação do pedido");
      const partial = await query(id);
      if (partial.state !== "partial" || partial.next !== 2) throw new Error("Recibo parcial do Slack divergente");
      await db.query("select set_config('fixture.fail_piece','',false)");
      await db.transaction(async tx => {
        await tx.exec("set local role none");
        await tx.query("update app_private.slack_delivery_jobs set available_at=clock_timestamp() where id=$1 and status='falhou' and retryable",[id]);
      });
      if (!await worker()) throw new Error("Pedido não retomado");
      await enqueue();
      const saved = (await db.query("select id,attempts,replays::int from app_private.slack_delivery_jobs where event_id='order-fixture'")).rows[0];
      if (saved.id !== id || saved.attempts !== 2 || saved.replays !== 1 || await worker() || localMessages.length !== 1 ||
        localMessages[0].client_msg_id !== id || !localMessages[0].text.includes("Leva 23")) {
        console.log("Estado da entrega fictícia", (await db.query("select status,error_code,attempts from app_private.slack_delivery_jobs where id=$1",[id])).rows);
        throw new Error("Confira a entrega do pedido pelo Slack local");
      }
      const completed = await query(id);
      if (partial.batches[0].parent.id !== completed.batches[0].parent.id) throw new Error("Posição repetida após retomada");
      const grant = { action: "allow", team: "T1", channel: "CCOPY", pipeline, orders: false };
      await db.query("select app_private.project_slack_channel($1,$2,$3)", [org,teams[0][0].id, JSON.stringify(grant)]);
      async function mention(eventId, channel, extra = {}, valid = true) {
        const body = JSON.stringify({ event_id: eventId, type: "event_callback", team_id: "T1", event: {
          type: "app_mention", ts: "1100.001", user: "UAURORA", channel, text: "<@BOT> Quando sai a leva 23 da Aurora?", ...extra,
        } });
        const ts = String(Math.floor(Date.now()/1000));
        const signature = createHmac("sha256",valid ? slackSigningSecret : "invalid").update("v0:" + ts + ":" + body).digest("hex");
        const response = await fetch(url + "/api/integrations/slack/events", { method: "POST", body,
          headers: { "Content-Type": "application/json", "x-slack-request-timestamp":ts, "x-slack-signature":"v0=" + signature } });
        if (response.status !== (valid ? 200 : 401)) throw new Error("Evento inesperado " + response.status);
      }
      await mention("bad-signature","CCOPY",{},false);
      await mention("bot-event","CCOPY",{bot_id:"BOT"});
      await mention("blocked-channel","COTHER",{text:"<@BOT> " + text});
      // A verificação de orientações já arquivou a leva 12. As quatro peças remanescentes não reabrem o tópico.
      await mention("archived-query","CCOPY",{ts:"1100.002",text:"<@BOT> Quando sai a leva 12 da Aurora?"});
      await mention("copy-query","CCOPY");
      await mention("copy-query","CCOPY");
      for (let n=0;n<120;n++) {
        const jobs = (await db.query("select event_id,status,error_code from app_private.slack_delivery_jobs where event_id in ('copy-query','blocked-channel','archived-query')")).rows;
        if (jobs.length===3 && jobs.every(job=>job.status==="concluido")) break;
        if (n===119) throw new Error("Conferir consulta de canal " + JSON.stringify(jobs));
        await sleep(100);
      }
      const shared = localMessages[1];
      if (localMessages.length!==2 || shared.channel!=="CCOPY" || !shared.text.includes("Leva 23") ||
        /Vídeo|Narração|Eva Voz|Cris Copy|https:/.test(shared.text)) throw new Error("Consulta de canal fora do escopo");
      console.log("Webhook assinado, consulta na thread de Copywriting, canal recusado e pedido Slack recuperado sem duplicação.");
      exchangeOrders = async (video, final) => {
        if (final) {
          if (!await worker() || groupMessages.length!==2 || groupMessages[1].thread_ts!=="4200.000001" ||
            !groupMessages[1].text.includes("opção A") || /privad|Aurora|Atlas/i.test(groupMessages[1].text))
            throw new Error("Resultado fora do tópico ou com justificativa");
          return;
        }
        for (const id of [pipeline,video])
          await db.query("select app_private.project_slack_channel($1,$2,$3)",[org,teams[0][0].id,
            JSON.stringify({ ...grant, channel:"CLEAD", pipeline:id, leadership:true })]);
        const post = async (key,user,text,vote=false,time) => {
          await mention(key,vote?"CLEAD":"D"+user,{ type:"message",channel_type:vote?"group":"im",user,text,ts:time ?? await timestamp(),
            ...(vote && { thread_ts:"4200.000001" }) });
          for (let n=0;n<100;n++) {
            const row=(await db.query("select status,reply from app_private.slack_delivery_jobs where event_id=$1",[key])).rows[0];
            if (row?.status==="concluido" && !row.reply) return;
            await sleep(50);
          }
          throw new Error("Instrução sem processamento em " + key);
        };
        const slot=" em 20/03/2031 às 09:00 na ilha de edição";
        await post("priority-copy","ULCOPY","Priorize Aurora interna"+slot);
        const stamp=await timestamp();
        for (const key of ["priority-video","priority-video","priority-retry"])
          await post(key,"ULVIDEO","Priorize Atlas interna"+slot,false,stamp);
        if (!await worker() || groupMessages.length!==1 || groupMessages[0].thread_ts ||
          !groupMessages[0].text.includes("<@ULCOPY> e <@ULVIDEO>") || /Aurora|Atlas|interna/.test(groupMessages[0].text))
          throw new Error("Tópico de liderança ausente, repetido ou fora de escopo");
        await post("priority-outsider","UAURORA","Impasse",true);
        await post("priority-a","ULCOPY","A",true);
        if ((await db.query("select id from app_private.project_decisions where action='mediation'")).rows.length)
          throw new Error("Decisão fora de hora");
        await post("priority-b","ULVIDEO","B",true);
        const notices = await db.query(`select count(*)::int as total from app_private.project_notices n
          join app_private.project_decisions d on n.item_id=d.item_id and n.organization_id=d.organization_id
          where d.action='mediation' and n.kind='decision' and n.channel='slack' and n.cancelled_at is null`);
        if (notices.rows[0].total!==1) throw new Error("Deve haver um aviso de impasse");
      };
      sendLoad = async () => {
        for (const [key,channel,type] of [["load-group","CVIDEO","group"],["load-dm","DVIDEO","im"]]) {
          const event = { type:"message", channel_type:type, user:"UVIDEO", ts:await timestamp(),
            text:"Estou sobrecarregada por um motivo particular." };
          await mention(key,channel,event);
          await mention(key,channel,event);
          for (let n=0;n<100;n++) {
            const row=(await db.query("select status,question,reply from app_private.slack_delivery_jobs where event_id=$1",[key])).rows[0];
            if (row?.status==="concluido") {
              if (row.reply || row.question.text!=="Relato de sobrecarga") throw new Error("Exposição do relato na fila");
              break;
            }
            if (n===99) throw new Error("Relato não processado em " + key);
            await sleep(50);
          }
        }
        const events=await db.query("select category,resolution from app_private.project_capacity_cases where organization_id=$1 and person=$2 order by created_at",[org,teams[0][6].id]);
        if (events.rows.length!==2 || events.rows[0].resolution!=="assign" || events.rows[1].category!=="overload")
          throw new Error("Verificar duplicação de disponibilidade ou sobrecarga");
      };
      sendAbsence = async video => {
        await db.query("select app_private.project_slack_channel($1,$2,$3)",
          [org,teams[0][0].id,JSON.stringify({ ...grant, channel:"CVIDEO", pipeline:video, progress:true })]);
        for (const [id,channel,type] of [["abs-group","CVIDEO","group"],["abs-dm","DVIDEO","im"]]) {
          await mention(id,channel,{ type:"message",channel_type:type,user:"UVIDEO",ts:await timestamp(),
            text:"Vou faltar dia 10/03/2031 por um compromisso particular." });
          for (let n=0;n<100;n++) {
            const row=(await db.query("select status,question,reply from app_private.slack_delivery_jobs where event_id=$1",[id])).rows[0];
            if (row?.status==="concluido") {
              if (row.reply || row.question.text!=="Ausência 2031-03-10 2031-03-10") throw new Error("Justificativa pessoal na fila");
              break;
            }
            if (n===99) throw new Error("Aviso não processado em " + id + " " + row?.status);
            await sleep(50);
          }
        }
        const result=await db.query("select id from app_private.project_absences where organization_id=$1 and person=$2",[org,teams[0][6].id]);
        if (result.rows.length!==1) throw new Error("Período não consolidado");
      };
      checkSpontaneousProgress = async () => {
        const actor = teams[0][0].id;
        await db.query("select app_private.project_slack_channel($1,$2,$3)",
          [org,actor,JSON.stringify({ ...grant, progress: true })]);
        const { stage, offer } = (await db.query(`select p.stages->0->>'id' as stage, i.id as offer from app_private.work_pipelines p
          join app_private.work_items i on i.organization_id=p.organization_id and i.pipeline_id=p.id
          where p.organization_id=$1 and p.id=$2 and i.kind='offer' and not i.archived and i.title='Aurora'`,[org,pipeline])).rows[0];
        const titles = ["VSL principal", "Segunda abertura"];
        const create = titles.map(title=>({ action:"create",title,stageId:stage,offerId:offer,kind:"task",taskType:"operational",
          pipelineId:pipeline,description:"",assigneeId:actor,priority:"Normal" }));
        const data = (await db.query("select app_private.write_editing_items($1,$2,$3) as items",[org,actor,JSON.stringify(create)])).rows[0];
        const ids = data.items.map(r=>r.id);
        const now = () => (Date.now()/1000).toFixed(6);
        const post = async (key, message, extra = {}) => {
          await mention(key,"CCOPY",{ type:"message",channel_type:"channel",ts:now(),text:message,...extra });
          for (let n=0;n<100;n++) {
            const [job] = (await db.query("select status from app_private.slack_delivery_jobs where event_id=$1",[key])).rows;
            if (job?.status==="concluido") return;
            await sleep(50);
          }
          throw new Error("Processamento incompleto em " + key);
        };
        const progress = async () => (await db.query(`select i.title,i.version,c.body,c.author_id,e.actor_id from app_private.work_comments c
          join app_private.project_slack_progress_events e on e.organization_id=c.organization_id and e.comment_id=c.id
          join app_private.work_items i on i.organization_id=c.organization_id and i.id=c.item_id
          where i.organization_id=$1 and i.id=any($2::uuid[]) order by e.reported_at`, [org,ids])).rows;
        await sleep(10);
        const original = "Terminei a primeira parte da VSL da Aurora. Agora vou começar a segunda";
        const ts = now();
        await post("progress1",original,{ts});
        await post("progress1",original,{ts});
        await post("progress2",original,{ts});
        await mention("progress-edit","CCOPY",{ type:"message",channel_type:"channel",subtype:"message_changed",ts,text:"Terminei a segunda abertura" });
        if (localMessages.length!==2 || (await progress()).length!==1) throw new Error("Relato duplicado ou resposta desnecessária");
        progressThread = now();
        const pending = "Finalizei a primeira parte da Aurora.";
        await post("progress3",pending,{ts:progressThread});
        const ask = localMessages.at(-1);
        if (localMessages.length!==3 || ask.thread_ts!==progressThread || !ask.text.includes("<@UAURORA>") ||
          /VSL|Aurora|abertura|https:/.test(ask.text)) throw new Error("Esclarecimento fora de contexto");
        await post("progress4",titles[1],{thread_ts:progressThread,user:"UTHIRD"});
        if ((await progress()).length!==1) throw new Error("Terceiro decidiu o relato");
        await post("progress5",titles[1],{thread_ts:progressThread});
        const rows = await progress();
        if (rows.length!==2 || localMessages.length!==3 || rows.some((r,i)=>r.title!==titles[i] || r.version!==1 ||
          r.body!=="Andamento · "+[original,pending][i] || r.author_id!==actor || r.actor_id!==actor))
          throw new Error("Relato diferente do original ou tarefa alterada");
        console.log("Andamento espontâneo, edição ignorada, esclarecimento do próprio autor e comentários sem mudança de etapa conferidos.");
        const [publication] = (await db.query(`select id,current_published_version_id as version from public.management_assets
          where organization_id=$1 and title='Conferir roteiro'`,[org])).rows;
        await db.query("select app_private.project_process($1,$2,$3)",
          [org,actor,JSON.stringify({ ...grant, versionId:publication.version })]);
        await sleep(15);
        progressThread = now();
        const advancement = "Terminei a primeira parte da VSL principal da Aurora.";
        const question = "Como exporto a prévia?";
        for (const event of ["combined","combined","replayed"])
          await post(event,advancement+" "+question,{ts:progressThread});
        const after = await progress();
        const answer = localMessages.at(-1);
        if (after.length!==3 || after.at(-1).body!=="Andamento · "+advancement || after.at(-1).version!==1 ||
          localMessages.length!==4 || answer.thread_ts!==progressThread || !answer.text.includes("Exporte a prévia em MP4.") ||
          !answer.text.includes("Versão 1") || !answer.text.includes("Conferir roteiro") || /Aurora|outra empresa/i.test(answer.text))
          throw new Error("A resposta e o progresso precisam ser distintos e únicos na mesma conversa");
        await post("process-only",question,{thread_ts:progressThread});
        if (localMessages.length!==5 || !localMessages.at(-1).text.includes("Exporte a prévia em MP4.") || (await progress()).length!==3)
          throw new Error("A pergunta isolada não pode registrar andamento");
        await db.transaction(async tx => {
          await tx.exec("set local role none");
          await tx.query("update public.management_assets set status='arquivado',archived_at=clock_timestamp() where id=$1",[publication.id]);
        });
        await post("process-archived",question,{thread_ts:progressThread});
        if (localMessages.length!==6 || !localMessages.at(-1).text.includes("Não encontrei orientação") ||
          localMessages.at(-1).text.includes("MP4") || (await progress()).length!==3)
          throw new Error("Orientação retirada reapareceu");
        console.log("Uma resposta com trecho e versão na mesma thread, avanço único, pergunta isolada e retirada da publicação conferidos.");
        const target = completed.batches[0].reportTarget;
        const reference = "Reportar ação " + target.actionId + " v" + target.version;
        if (!localMessages[0].text.includes(reference)) throw new Error("Ação sem referência na DM");
        async function reportDM(eventId, text, count) {
          const event = { type:"message", channel_type:"im", ts:(Date.now()/1000).toFixed(6), text };
          await mention(eventId,"DAURORA",event);
          await mention(eventId,"DAURORA",event);
          for (let n=0;n<100;n++) {
            const state = (await db.query("select status from app_private.slack_delivery_jobs where event_id=$1",[eventId])).rows[0];
            if (state?.status==="concluido") break;
            await sleep(50);
          }
          if (localMessages.length!==count || !localMessages.at(-1).text.startsWith(count===9 ? "Vínculo atual ·" : "Protocolo "))
            throw new Error("Protocolo sem confirmação única na DM");
        }
        await reportDM("quality-dm", reference + " — Estou livre. Crie duas levas para Aurora.",7);
        const code = localMessages.at(-1).text.split(" ")[1];
        await reportDM("quality-track","Consultar protocolo " + code,8);
        const receipt = (await db.query("select protocol,reporter from app_private.project_quality_cases where organization_id=$1 and channel='slack'",[org])).rows;
        const commands = await db.query(`select 1 from app_private.slack_delivery_jobs j join app_private.project_intents i
          on i.organization_id=j.organization_id and i.request_id=j.id where j.event_id in ('quality-dm','quality-track')`);
        if (commands.rows.length || receipt.length!==1 || receipt[0].protocol!==code || receipt[0].reporter!==teams[0][0].id ||
          !localMessages.at(-1).text.includes(code) || (await db.query("select count(*)::int n from app_private.project_quality_deliveries")).rows[0].n!==6)
          throw new Error("Divergência entre reportes, entregas e consulta na DM");
        console.log("Dois relatos do painel, um por DM assinada e duas entradas de fila por protocolo conferidos.");
        const progressIds = (await db.query(`select j.event_id,s.job_id,s.comment_id from app_private.slack_delivery_jobs j
          join app_private.project_slack_progress_events s on s.job_id=j.id
          where j.organization_id=$1 and j.event_id in ('progress1','progress3') order by j.event_id`, [org])).rows;
        const action = progressIds[0].job_id;
        await reportDM("quality-preview","Consultar correção " + action,9);
        if (!localMessages.at(-1).text.includes(ids[1])) throw new Error("Destino ausente da prévia da DM");
        const transfer = "Reportar e corrigir " + action + " v1 para " + ids[1] + " v2 — O relato é da outra abertura.";
        await reportDM("quality-transfer",transfer,10);
        const issue = localMessages.at(-1).text.split(" ")[1];
        if (!localMessages.at(-1).text.includes("sem confirmação")) throw new Error("Versão inexistente aceita");
        await reportDM("quality-retry","Corrigir protocolo " + issue + " para " + ids[1] + " v1",11);
        if (!localMessages.at(-1).text.includes("Vínculo corrigido para Segunda abertura")) throw new Error("Retomada não confirmada");
        await reportDM("quality-again",transfer.replace(" v2"," v1"),12);
        if (!localMessages.at(-1).text.includes(issue) || (await progress()).filter(row => row.title===titles[1]).length!==2)
          throw new Error("Repetição da correção divergente");
        console.log("Prévia, versão desatualizada, retomada com o protocolo e reenvio na DM conferidos.");
        return { pipeline, source:ids[1], target:ids[0], action:progressIds[1].job_id, comment:progressIds[1].comment_id };
      };
      return completed;
    }, async tasks => {
      await db.transaction(async tx => {
        await tx.exec("set local role none");
        for (const { id, period } of tasks) {
          await tx.query(`update app_private.work_events set recorded_at=
            (date_trunc($1,statement_timestamp() at time zone 'America/Sao_Paulo')-interval '1 day'+version*interval '1 min')
            at time zone 'America/Sao_Paulo' where item_id=$2`, [period, id]);
        }
      });
      const generate = async () => (await db.query("select app_private.schedule_project_reports() as reports")).rows[0].reports;
      if ((await generate()) < 4 || await generate()) throw new Error("Apuração ausente ou repetida");
    }, video => sendAbsence(video), (video, final) => exchangeOrders(video, final), () => sendLoad(),
    async () => db.query("select app_private.project_pilot($1,$2,$3)", [secondOrg, users[2].id,
      JSON.stringify({mode:"admin",revision:1,flags:["panel","read","write"]})]), { path: paths[2] }, () => checkSpontaneousProgress(),
    () => db.query("update app_private.project_intents set started_at=started_at-interval '2 hours',finished_at=finished_at-interval '2 hours' where organization_id=$1",[org]),
    nativeAurora ? async (viewer,day) => (await db.query(
      "select app_private.project_day_tasks($1,$2,$3,'America/Sao_Paulo',false) as plan",[org,viewer,day])).rows[0].plan : null);
    if (process.argv.includes("--headless")) {
      const grouped = await db.query(`select n.channel,n.group_key,count(*)::int as total
        from app_private.project_notices n join app_private.work_items i on i.organization_id=n.organization_id and i.id=n.item_id
        where n.organization_id=$1 and n.kind='assigned' and n.recipient=$2 and i.batch between 19 and 24
        group by n.channel,n.group_key`,[org,teams[0][5].id]);
      if (grouped.rows.length!==6 || grouped.rows.some(group=>group.total!==6 || !group.group_key.startsWith("pedido/")))
        throw new Error("Agrupamento por pedido e canal divergente");
      console.log("Três pedidos, seis tarefas por pedido e apenas um grupo por destinatário e canal.");
      const corrections = (await db.query("select * from app_private.project_quality_corrections where organization_id=$1",[org])).rows;
      if (corrections.length!==2 || (await db.query("select count(*)::int n from app_private.project_quality_cases")).rows[0].n!==5)
        throw new Error("Quantidade de correções ou protocolos divergente");
    }
    const messages = await db.query(`select 1 from app_private.project_contacts
      union all select 1 from app_private.slack_delivery_jobs where event_id not in ('order-fixture','blocked-channel','copy-query','archived-query','progress1','progress2','progress3','progress4','progress5',
        'quality-dm','quality-track','quality-preview','quality-transfer','quality-retry','quality-again','combined','replayed','process-only','process-archived','abs-group','abs-dm','load-group','load-dm','priority-copy','priority-video','priority-retry','priority-outsider','priority-a','priority-b')
        and event_id not in (select 'mediacao/'||id||'/abertura' from app_private.project_mediations
          union all select 'mediacao/'||id||'/desfecho' from app_private.project_mediations)
        or (event_id in ('archived-query','blocked-channel','replayed') and (reply is not null or delivered_ts is not null)) limit 1`);
    if (messages.rows.length) throw new Error("O ensaio não pode gerar contatos ou mensagens adicionais.");
    const completion = await db.query("select 1 from app_private.client_onboarding_completions");
    if (completion.rows.length) throw new Error("A entrada no painel não conclui o onboarding.");
    const accounts = await db.query("select count(*)::int as total from public.organization_members");
    if (accounts.rows[0].total !== users.length) throw new Error("A preparação não pode criar contas.");
    if (nativeAurora) {
      const { checkAuroraReceipts } = await import("./aurora-receipts.mjs");
      await checkAuroraReceipts(db, org, secondOrg, cycle, {
        build:readFileSync(".next/BUILD_ID","utf8").trim(), accessFallback, messages:[...localMessages,...groupMessages],
      });
    }
    return;
  }
  if (review) {
    const { reviewCompanies } = await import("./review-companies.mjs");
    return reviewCompanies(url, [paths[0], paths[1], paths[4]], process.argv.includes("--headless"));
  }
  const fresh = await Promise.all(teams.map(team=>issueSession(team[4],"-fresh")));
  const config = join(root,"play.cjs");
  const outputDir = mkdtempSync(join(tmpdir(),"symbach-evidence-"));
  console.log("Evidências em " + outputDir);
  writeFileSync(config,"module.exports="+JSON.stringify({ testDir:join(process.cwd(),"tests/e2e"),workers:1,outputDir,use:{baseURL:url},expect:{timeout:15000} }));
  const grep = (pipelinesOnly || operationsSuite) && filter;
  const tests = spawn(process.execPath,["node_modules/@playwright/test/cli.js","test","--config="+config,
    ...(grep ? [grep] : []),
    ...(benchmark ? ["performance.spec.ts"] : assistantCheck ? ["assistant-api.spec.ts"] : rollback ? ["rollback.spec.ts"] : demoEvolution ? ["demo-evolution.spec.ts"] : accountCheck ? ["account-parity.spec.ts","password-recovery.spec.ts","auth-redirect.spec.ts"] : journey ? ["company-journey.spec.ts"] : pipelinesOnly ? ["work-pipelines.spec.ts", ...(process.argv.includes("--memory-local") ? ["organizational-memory.spec.ts"] : []), ...(process.argv.includes("--meta-local") ? ["demo-task-selection.spec.ts"] : [])] : acquisitionSuite ? ["acquisition-beta.spec.ts"] : ["method-catalog.spec.ts","process-workspace.spec.ts","project-contacts.spec.ts"])],
    { stdio:"inherit",env:{...env,DIRECTSCAL_E2E_ASSISTANT:String(assistantCheck),DIRECTSCAL_E2E_ROLLBACK:String(rollback),DIRECTSCAL_E2E_BETA:"true",DIRECTSCAL_E2E_PROJECTS:"true",DIRECTSCAL_E2E_PROCESS:"true",
      DIRECTSCAL_E2E_BUILD: String(built),
      DIRECTSCAL_E2E_MEMORY_LOCAL: String(process.argv.includes("--memory-local")),
      DIRECTSCAL_E2E_META_LOCAL: String(process.argv.includes("--meta-local")),
      DIRECTSCAL_E2E_AGENT_LEGACY:JSON.stringify([users[0].id,"Empresa Teste"]),DIRECTSCAL_E2E_OWNER_STATE:paths[0],DIRECTSCAL_E2E_MEMBER_STATE:paths[1],DIRECTSCAL_E2E_SUPERADMIN_STATE:paths[2],
      DIRECTSCAL_E2E_GUIDE_ID:guideId,DIRECTSCAL_E2E_REPORTS:JSON.stringify(reports),DIRECTSCAL_E2E_COMPANIES:JSON.stringify([org,secondOrg]),
      DIRECTSCAL_E2E_TEAMS: JSON.stringify(teams.map((team,i)=>team.map(person=>({
        id:person.id, path:paths[users.indexOf(person)], fresh:person===team[4] ? fresh[i] : undefined,
      })))),
      DIRECTSCAL_E2E_REVIEWER_STATE:acquisitionSuite ? paths[5] : "",DIRECTSCAL_E2E_COOWNER_STATE:paths[3],DIRECTSCAL_E2E_OTHER_ORG_STATE:paths[4],
      DIRECTSCAL_E2E_MEMBER_NAME:users[1].name,DIRECTSCAL_E2E_DISPOSABLE:"true"} });
  const [status] = await once(tests,"exit");
  if (benchmark) {
    for (const [kind, values] of Object.entries(samples)) {
      values.sort((a,b)=>a-b);
      const percentile = p => values[Math.ceil(values.length*p)-1];
      console.log(kind, {count:values.length,p50:percentile(.5),p95:percentile(.95)});
    }
    if (status !== 0) throw new Error("Ensaio de desempenho falhou");
    return;
  }
  if (rollback) {
    if (status !== 0 || refusedLegacyWrites !== 1 || !missingSnapshot) throw new Error("Reversão local sem comprovação do bloqueio SQL");
    child.kill();
    await once(child,"exit");
    child = undefined;
    await new Promise(resolve => api.close(resolve));
    const { verifyResumption } = await import("./rollback-database.mjs");
    await verifyResumption(db,users[2].id);
    return;
  }
  if (assistantCheck && status === 0) {
    const { verifyAssistant } = await import("./assistant-database.mjs");
    await verifyAssistant(db);
  }
  if (journey && status === 0 && (accessFallback !== missingSnapshot || ![org,secondOrg].every(id=>checkedCompanies.has(id))))
    throw new Error("Consulta de acesso incompleta nas empresas da jornada");
  if (pipelinesOnly && status === 0) {
    const hits = await db.query(`select h.version_id, a.current_published_version_id, a.organization_id
      from public.search_management_asset_chunks_for_organization('roteiro proposta', $1) h
      join public.management_assets a on a.id=h.asset_id`, [org]);
    if (!hits.rows.length || hits.rows.some(row => row.version_id !== row.current_published_version_id || row.organization_id !== org))
      throw new Error("A busca deve recuperar somente as versões vigentes da empresa.");
    const other = await db.query("select * from public.search_management_asset_chunks_for_organization('roteiro proposta', $1)", [secondOrg]);
    if (other.rows.length) throw new Error("A empresa sem ativos recebeu fontes.");
  }
  await db.exec(`set request.headers = '{"x-symbach-work":"2"}';`);
  const previous = (await db.query("select app_private.read_editing_workspace($1,$2,null,true) as data",[org,users[0].id])).rows[0].data;
  if (previous.pipelines.some(board=>/"(collapsedGroups|archivedPreferences)":/.test(JSON.stringify(board.preferences)))) throw new Error("Leitor anterior recebeu grupos recolhidos");
  if (previous.pipelines.some(board=>"appearance" in board)) throw new Error("Leitor anterior recebeu cabeçalho compartilhado");
  if ("adView" in previous) throw new Error("Leitor anterior recebeu visualizações de anúncios");
  if ("fieldFiles" in previous || previous.pipelines.some(board=>board.properties.some(field=>field.type==="file"))) throw new Error("Leitor anterior recebeu campos de arquivo");
  if (previous.pipelines.some(board=>board.properties.some(field=>"colors" in field)))
    throw new Error("Leitor anterior recebeu cores das opções");
  if (previous.pipelines.some(board=>"retiredStages" in board || /"stage(Order|Colors)":/.test(JSON.stringify(board.preferences))))
    throw new Error("Leitor anterior recebeu preferências de colunas");
  const legacyGroup = filters => filters?.groupBy && !["none","stage","offer","priority","assignee"].includes(filters.groupBy);
  if (previous.pipelines.some(board=>"taskOrders" in board || legacyGroup(board.preferences) || board.preferences.tabs?.some(tab=>legacyGroup(tab.filters))))
    throw new Error("Leitor anterior recebeu agrupamento por campo");
  if (previous.rows.some(row=>"creative_brief" in row || "related_task_ids" in row || "link_history" in row || "schedule" in row || !("ad_status" in row)) ||
    previous.pipelines.some(board=>board.preferences.sort==="startOn" || board.preferences.tabs?.some(tab=>tab.filters?.sort==="startOn")))
    throw new Error("Formato de datas incompatível com a versão anterior");
  await db.exec(`set request.headers = '{}';`);
  const legacy = (await db.query("select app_private.read_editing_workspace($1,$2,null,true) as data",[org,users[0].id])).rows[0].data;
  if (legacy.rows.some(row=>"creative_brief" in row || "related_task_ids" in row || "link_history" in row || "schedule" in row || "ad_status" in row || "completed_at" in row) ||
      legacy.pipelines.some(board=>"sidebarIcon" in board || "sharing" in board || JSON.stringify(board.preferences).includes("columnOrder")))
    throw new Error("O formato anterior recebeu campos novos");
  if (legacy.rows.length) {
    const item=legacy.rows[0];
    const detail=(await db.query("select app_private.read_work_items($1,$2,$3,$4) as data",[org,users[0].id,item.pipeline_id,item.id])).rows[0].data[0];
    if(detail.events.some(event=>"schedule" in event.snapshot || "ad_status" in event.snapshot)) throw new Error("Histórico incompatível");
  }
  const withoutHistory=legacy.rows.find(row=>row.kind==="product" && row.title==="Produto Alfa" && row.version===1);
  if (withoutHistory) {
    const result=await db.query("select app_private.read_work_items($1,$2,$3,$4) as data",
      [org,users[0].id,withoutHistory.pipeline_id,withoutHistory.id]);
    if (result.rows[0].data[0].events?.length!==0) throw new Error("Histórico vazio incompatível no leitor anterior");
  }
  if (process.argv.includes("--pipelines") && status === 0 &&
      (await db.query("select 1 from app_private.work_attachments where filename='falha-apos-inserir.txt' limit 1")).rows.length)
    throw new Error("Gravação parcial após falha no anexo");
  if (accountCheck && status === 0 && storage.size) throw new Error("PDF residual no armazenamento de teste");
  if (acquisitionSuite && status === 0) {
    const { rows: [counts] } = await db.query(`select count(*)::int as total,
      count(distinct organization_id)::int as orgs, count(distinct user_id)::int as accounts
      from public.acquisition_leads`);
    if (counts.total !== 4 || counts.orgs !== 4 || counts.accounts !== 4)
      throw new Error("Esperadas quatro inscrições, cada uma com sua própria conta e empresa.");
  }
  process.exitCode = status === 0 ? 0 : 1;
}
try {
  await seed();
  if (!releaseCheck || rollback) await runBrowserSuite();
} finally {
  if (child && child.exitCode === null) {
    child.kill();
    await once(child,"exit");
  }
  if (api.listening) api.close();
  await db.close();
  rmSync(root,{recursive:true,force:true});
}
