import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Somente as definições do lote Beta. Nenhuma conexão ou leitura de ambiente.
function migration(file) {
  return readFileSync(new URL("../migrations/" + file + ".sql", import.meta.url), "utf8");
}

function body(file, name) {
  const declaration = new RegExp("create (?:or replace )?function app_private\\." + name + "\\(", "i");
  const parts = migration(file).split(declaration);
  assert.equal(parts.length, 2, file + " · " + name);
  const match = parts[1].match(/^[^$]*?\bas\s+\$\$([\s\S]*?)\$\$/i);
  assert.ok(match, file + " · delimitador inesperado em " + name);
  return match[1];
}

const contacts = "20261223202000_project_contacts";
const schedule = "20261225160647_project_contact_schedules";
const campaign = "20261225190000_atomic_campaign_editing";
const catalog = "20261225220000_ai_catalog";
const accent = "20261228005500_project_reply_accent";
const pilot = "20261229221000_project_pilot";
const review = "20261229230500_project_review_link";
const preferences = "20261230040500_project_preferences";
const progress = "20261230091000_project_slack_progress";
const copyFile = "20261230094500_project_copy_review";
export function withMaterial(definition) {
  const block = migration(copyFile).split("'app_private.project_reply(uuid,uuid,boolean)'::regprocedure")[1];
  const anchor = block.split("$old$")[1];
  const replacement = block.split("$new$")[1];
  assert.equal(definition.split(anchor).length, 2);
  return definition.replace(anchor, replacement);
}
const workday = "20261230101500_project_workday";
function withTeamProgress(definition) {
  const block = migration(workday).split("'app_private.schedule_projects()'::regprocedure")[1];
  const anchor = block.split("$before$")[1];
  const replacement = block.split("$after$")[1];
  assert.equal(definition.split(anchor).length, 2);
  return definition.replace(anchor, replacement);
}
function withProgress(definition) {
  const block = migration(progress).split("'app_private.schedule_projects()'::regprocedure")[1];
  const anchor = block.split("$old$")[1];
  const replacement = block.split("$new$")[1];
  assert.equal(definition.split(anchor).length, 2);
  return definition.replace(anchor, replacement);
}
const contactContext = "project_contact_context(uuid,uuid,boolean)";
function withWindow(definition) {
  const source = migration(preferences);
  const anchor = source.split("$old$")[1];
  const replacement = source.split("$new$")[1];
  assert.equal(definition.split(anchor).length, 2);
  return definition.replace(anchor, replacement);
}
export function withReviewGuard(definition) {
  const changes = [...migration(review).matchAll(/\(\$old\$([\s\S]*?)\$old\$,\s+\$new\$([\s\S]*?)\$new\$\)/g)];
  assert.equal(changes.length, 2);
  for (const [, anchor, replacement] of changes) {
    assert.equal(definition.split(anchor).length, 2);
    definition = definition.replace(anchor, replacement);
  }
  return definition;
}
const guards = new Map(Array.from(migration(pilot).matchAll(
  /\('([^']+)', \$old\$([\s\S]*?)\$old\$,\s+\$new\$([\s\S]*?)\$new\$\)/g,
), ([, signature, anchor, replacement]) => [signature, { anchor, replacement }]));
assert.equal(guards.size, 4);
export function withPilotGuard(signature, definition) {
  const guard = guards.get(signature);
  if (!guard) return definition;
  assert.equal(definition.split(guard.anchor).length, 2, signature);
  return definition.replace(guard.anchor, guard.replacement);
}
const routines = [
  // A migração de ordenação renomeou write_editing_items sem mudar o corpo.
  ["20261224210511_work_mother_offers", "write_items_before_position(uuid,uuid,jsonb)",
    body("20261224142448_work_portfolio_creation", "write_editing_items")],
  ["20261225150000_initiative_projects", "initiative_projects(uuid,uuid,jsonb)"],
  ["20261225155538_company_agent_profiles", "agent_profiles(uuid,uuid,jsonb)"],
  [schedule, "next_project_slot(jsonb,timestamptz,date[])"],
  [schedule, "stop_changed_project_routines()"],
  [schedule, "project_settings(uuid,uuid,jsonb)", body(contacts, "project_settings")],
  [schedule, "schedule_projects()", body(contacts, "schedule_projects")],
  [schedule, "project_contact_context(uuid,uuid,boolean)", body(contacts, "project_contact_context")],
  [campaign, "touch_campaign_version()"],
  [campaign, "save_acquisition_campaign(uuid,boolean,jsonb)"],
  ["20261225205500_manual_followup_reservation", "reserve_manual_followup(uuid,uuid,uuid,uuid,timestamptz,uuid,text,text)"],
  [catalog, "admin_ai_catalog(uuid,jsonb)"],
  [catalog, "touch_provider_revision()"],
  [catalog, "change_agent_connection(uuid,text,jsonb,text,jsonb,boolean,boolean)"],
  ["20261225230000_evolution_guides", "evolution_guides(uuid,uuid)"],
  ["20261226013500_meet_sync_guard", "meet_sync_guard(uuid,uuid,timestamptz,text,jsonb)"],
  [accent, "project_reply(uuid,uuid,boolean)", body(contacts, "project_reply")],
];

function digest(source) {
  return createHash("sha256").update(source).digest("hex");
}

const values = routines.map(([file, signature, previous]) => {
  const name = signature.split("(")[0];
  const candidate = file === accent
    ? previous.replaceAll("answer~*'^revisão ", "answer~*'^revis[ãÃ]o ")
    : body(file, name);
  assert.notEqual(candidate, previous, signature);
  const prior = previous ? "'" + digest(previous) + "'" : "null";
  const guard = guards.get(signature);
  const guarded = withPilotGuard(signature, candidate);
  const preceding = signature === "schedule_projects()" ? withProgress(guarded) : file === accent ? withReviewGuard(guarded) : signature === contactContext ? withWindow(guarded) : guarded;
  const final = signature === "schedule_projects()" ? withTeamProgress(preceding) : file === accent ? withMaterial(preceding) : preceding;
  const version = signature === "schedule_projects()" ? workday : file === accent ? copyFile : signature === contactContext ? preferences : guard ? pilot : file;
  return `('${version.slice(0, 14)}', '${signature}', ${prior}, '${digest(candidate)}', '${digest(guarded)}', '${digest(preceding)}', '${digest(final)}')`;
});

export const migrationState = `with expected(version, name, prior, base, guarded, reviewed, candidate) as (
  values ${values.join(",\n         ")}
), inspected as (
  select e.*, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex') as actual
  from expected e
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure('app_private.' || e.name)
)
select version, name, case
  when actual is null then 'ausente'
  when actual = prior then 'anterior'
  when actual = candidate then 'candidata'
  when actual = reviewed and name = 'schedule_projects()' then 'sem dispensa pelo painel'
  when actual = reviewed then 'sem material de copy'
  when actual = guarded and name = 'schedule_projects()' then 'sem dispensa por progresso'
  when actual = guarded and name = '${contactContext}' then 'sem janela pessoal'
  when actual = guarded then 'sem validação de link'
  when actual = base then 'sem controle do piloto'
  else 'divergente'
end as result
from inspected order by version, name`;

export async function verifyMigrationState(database, through = "") {
  const { rows } = await database.query(migrationState);
  const results = new Map(rows.map(row => [row.name, row.result]));
  assert.equal(results.size, routines.length);
  for (const [file, name, previous] of routines) {
    const expected = file.slice(0, 14) > through ? previous ? "anterior" : "ausente"
      : guards.has(name) && through < pilot.slice(0,14) ? "sem controle do piloto"
      : name === "schedule_projects()" && through < progress.slice(0,14) ? "sem dispensa por progresso"
      : name === "schedule_projects()" && through < workday.slice(0,14) ? "sem dispensa pelo painel"
      : name === contactContext && through < preferences.slice(0,14) ? "sem janela pessoal"
      : file === accent && through < review.slice(0,14) ? "sem validação de link"
      : file === accent && through < copyFile.slice(0,14) ? "sem material de copy" : "candidata";
    assert.equal(results.get(name), expected, name + " · etapa " + (through || "inicial"));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(migrationState + ";\n");
