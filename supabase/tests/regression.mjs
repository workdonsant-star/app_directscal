import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { vector } from "@electric-sql/pglite/vector";
import { startPostgres } from "./native-postgres.mjs";
import { checkConcurrency } from "./concurrency.mjs";
import { migrationState, verifyMigrationState } from "./migration-state.mjs";

const extensions = { vector, unaccent };
const native = process.argv.includes("--native");
const journey = process.argv.includes("--journey");
const accounts = process.argv.includes("--account");
const manual = process.argv.includes("--google-manual");
const rehearsal = process.argv.includes("--google-check");
const google = manual || rehearsal;
const oauth = google || process.argv.includes("--oauth");
const storage = process.argv.includes("--storage");
const rollback = process.argv.includes("--rollback");
const agents = process.argv.includes("--agents");
const processes = process.argv.includes("--processes");
const routines = process.argv.includes("--routines");
const evolution = process.argv.includes("--evolution");
const fallback = process.argv.includes("--access-fallback");
if (google || process.argv.some(flag => flag.startsWith("--google"))) {
  const flags = new Set(["--native", "--google-check", "--google-manual", "--access-fallback"]);
  if (manual === rehearsal || !native || process.argv.slice(2).some(flag => !flags.has(flag))) {
    throw new Error("Use --native com apenas um modo de login Google.");
  }
  if (manual) (await import("./google-manual.mjs")).validateManual();
}
const scenarios = [journey, accounts, oauth, storage, rollback, agents, processes, routines, evolution].filter(Boolean).length;
if (scenarios && !native) throw new Error("Use --native para os testes com PostgREST.");
if (scenarios > 1) throw new Error("Execute --journey, --account, --oauth, --rollback, --agents, --processes, --routines, --evolution e --storage separadamente.");
if (fallback && !scenarios) throw new Error("Escolha um cenário para testar a leitura alternativa.");
const db = native ? startPostgres() : new PGlite({ extensions });
const files = dir => readdirSync(dir).filter(file => file.endsWith(".sql")).sort();
const read = file => readFileSync(file, "utf8");
// Ajuste pontual de cadastro, sem DDL, e agendas HTTP do domínio de produção.
const excluded = new Set([
  "20260925192000_management_asset_owner_context.sql",
  "20261105160008_supabase_manual_action_point_cron.sql",
  "20261221171000_google_meet_schedule.sql",
]);

async function install() {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role authenticator;
    create role service_role bypassrls;
    create schema extensions;
    grant usage on schema extensions to service_role;
    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create schema cron;
    create table cron.job(jobname text, active boolean);
  `);
}

async function apply(database, migrations) {
  for (const file of migrations) {
    let sql = read("supabase/migrations/" + file);
    // PGlite já fornece gen_random_uuid no núcleo. HMAC só é usado nas agendas.
    if (!native && file === "20260517000100_production_base_auth.sql") {
      sql = sql.replace("create extension if not exists pgcrypto;", "");
    }
    try {
      // O histórico inclui quatro cadastros da operação. As suítes criam seus próprios perfis.
      if (file === "20261009130800_shared_person_profiles.sql") {
        sql = sql.replace(/^insert into public\.specialists .*$/gm, "");
      }
      assert.doesNotMatch(sql, /cron\.schedule\s*\(|net\.http_|insert into public\.specialists /i);
      if (file === "20261029150529_admin_company_deletion.sql") {
        // Antes da exclusão integral nem o servidor tem DELETE no histórico.
        await database.exec(read("supabase/tests/asset-adherence-model.sql"));
        await database.exec(read("supabase/tests/admin-adherence-operations.sql"));
      }
      await database.exec("begin;\n" + sql + "\ncommit;");
      if (file >= "20261224210511") await verifyMigrationState(database, file.slice(0, 14));
    } catch (error) {
      throw new Error(file + " · " + error.message + " " + (error.where ?? ""));
    }
  }
}

async function seed() {
  await db.exec(`
    do $$
    declare
      owner_id uuid := gen_random_uuid();
      org uuid := gen_random_uuid();
      asset uuid;
      draft uuid;
    begin
      insert into next_auth.users(id,email) values(owner_id,'cliente@example.invalid');
      with company as (
        insert into public.organizations(name) values('Outra empresa fictícia') returning id
      ), person as (
        insert into next_auth.users(email) values('outra@example.invalid') returning id
      )
      insert into public.organization_members(organization_id,user_id,role)
        select company.id,person.id,'cliente' from company,person;
      insert into public.organizations(id,name) values(org,'Empresa fictícia');
      insert into public.organization_members(organization_id,user_id,role) values(org,owner_id,'cliente');
      for i in 1..2 loop
        insert into public.management_assets(organization_id,type,title,created_by_user_id,status)
          values(org,'sop','Procedimento ' || i,owner_id,'rascunho') returning id into asset;
        insert into public.management_asset_versions(asset_id,organization_id,version_number,content_format,content,created_by_user_id)
          values(asset,org,'1','json','{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Teste"}]}]}',owner_id)
          returning id into draft;
        perform app_private.publish_management_asset_version(owner_id,draft,
          '[{"heading_path":"Teste","content":"Teste","token_count":1}]',now());
      end loop;
    end $$;
  `);
}

async function snapshot(database) {
  const { rows } = await database.query(`
    select m.organization_id, m.user_id, m.role, a.id, a.current_published_version_id, v.content
    from public.organization_members m
    left join public.management_assets a on a.organization_id=m.organization_id
    left join public.management_asset_versions v on v.id=a.current_published_version_id
    order by m.organization_id, m.user_id, a.id
  `);
  return rows;
}

const audit = read("supabase/tests/beta-release-readiness.sql");
const emailIndex = "20260517000700_unique_normalized_next_auth_user_email.sql";
const access = "20261102230000_user_access_snapshot.sql";
const prerequisites = [emailIndex, access];

async function checkUpgrade(database, upgrade, baseline) {
  const inspect = () => database.query(audit).rows;
  const before = inspect();
  assert.ok(before.some(row => row.name === "get_user_access_snapshot(uuid)" && row.result === "ausente"));
  assert.ok(before.some(row => row.name === "next_auth.users.email normalizado" &&
    row.result === "revisar unicidade normalizada"));
  const body = () => database.exec(`select pg_get_functiondef(
    'app_private.write_items_before_position(uuid,uuid,jsonb)'::regprocedure);`);
  const previous = body();
  // Uma alteração local mantém a assinatura e deve ser detectada mesmo assim.
  assert.equal(database.exec(`begin;
    do $test$ begin
      execute replace(pg_get_functiondef('app_private.project_reply(uuid,uuid,boolean)'::regprocedure),
        '^revisão ', '^outra ');
    end $test$;
    select result from (${migrationState}) as drift where name = 'project_reply(uuid,uuid,boolean)';
    rollback;`), "divergente");
  await verifyMigrationState(database);
  const index = read("supabase/migrations/" + emailIndex);
  assert.equal(database.exec(`begin;
    insert into next_auth.users(email) values (' Cliente@example.invalid ');
    ${index}
    select count(*) from (
      select lower(btrim(email)) from next_auth.users where email is not null
      group by lower(btrim(email)) having count(*) > 1
    ) collisions;
    select to_regclass('next_auth.next_auth_users_normalized_email_key') is null;
    rollback;`), "1\nt");
  assert.deepEqual(await snapshot(database), baseline);
  const sql = upgrade.map(file => read("supabase/migrations/" + file)).join("\n");
  assert.doesNotMatch(sql, /cron\.schedule\s*\(|net\.http_|insert into public\.specialists /i);
  assert.equal(database.exec(`begin;
    ${sql}
    select to_regprocedure('app_private.meet_sync_guard(uuid,uuid,timestamptz,text,jsonb)') is not null
      and to_regclass('next_auth.next_auth_users_normalized_email_key') is not null
      and to_regprocedure('app_private.get_user_access_snapshot(uuid)') is not null;
    rollback;`), "t");
  assert.deepEqual(inspect(), before);
  assert.equal(body(), previous);
  await verifyMigrationState(database);
  assert.deepEqual(await snapshot(database), baseline);
  console.log("✓ Colisão simulada detectada e atualização revertida com catálogo e dados preservados");
}

async function verifyCatalog(database) {
  const { rows } = await database.query(audit);
  for (const required of [
    "next_auth.users.email normalizado", "get_user_access_snapshot(uuid)",
    "meet_sync_guard(uuid,uuid,timestamptz,text,jsonb)", "directscal-manual-action-points",
  ]) assert.ok(rows.some(row => row.name === required), required);
  for (const { name, result } of rows) {
    if (name === "directscal-manual-action-points") assert.equal(result, "0 job(s) ativo(s)");
    else assert.ok(["colunas e privilégios conferidos", "assinatura e EXECUTE conferidos",
      "RLS e SELECT do servidor conferidos", "presente"].includes(result), name + " · " + result);
  }
}

try {
  await install();
  const migrations = files("supabase/migrations").filter(file => !excluded.has(file));
  const cut = migrations.indexOf("20261224210511_work_mother_offers.sql");
  assert.ok(cut > 0);
  const deferred = native ? prerequisites : [];
  const upgrade = [...deferred, ...migrations.slice(cut)];
  await apply(db, migrations.slice(0, cut).filter(file => !deferred.includes(file)));
  assert.deepEqual((await db.query("select id from public.specialists")).rows, []);
  await seed();
  const baseline = await snapshot(db);
  assert.equal(new Set(baseline.map(row => row.organization_id)).size, 2);
  assert.equal(baseline.filter(row => row.content).length, 2);
  const originalCatalog = (await db.query(audit)).rows;
  assert.ok(originalCatalog.some(row => row.name === "app_private.initiatives" && row.result === "ausente"));
  await verifyMigrationState(db);
  const backup = native ? db.backup() : await db.dumpDataDir("none");
  if (native) await checkUpgrade(db, upgrade, baseline);
  await apply(db, upgrade);
  await verifyCatalog(db);
  // Uma coluna existente não garante que o contato seja único e da mesma empresa.
  // Cada chamada nativa abre uma nova sessão psql. A transação precisa ser única.
  if (native) {
    const contactKey = `select result from (${audit.trim().replace(/;$/, "")}) checks
      where name='project_contacts.schedule_id';`;
    assert.equal(db.exec(`begin;
      alter index app_private.project_slot rename to slot_equivalente;
      ${contactKey}
      savepoint equivalente;
      drop index app_private.slot_equivalente;
      create unique index project_slot on app_private.project_contacts
        (organization_id,schedule_id,scheduled_at) where schedule_id is null;
      ${contactKey}
      rollback to equivalente;
      alter table app_private.project_contacts drop constraint project_contacts_organization_id_schedule_id_fkey;
      ${contactKey}
      rollback;`), "presente\nrevisar unicidade de contatos\nrevisar vínculo da série");
    await verifyCatalog(db);
    console.log("✓ Índice equivalente aceito, predicado divergente e vínculo de empresa ausente detectados");
  }
  assert.deepEqual(await snapshot(db), baseline);
  console.log(migrations.length, "migrações aplicadas localmente, sem agendas");

  const restored = native ? db.restore() : new PGlite({ extensions, loadDataDir: backup });
  try {
    assert.deepEqual((await restored.query(audit)).rows, originalCatalog);
    assert.deepEqual(await snapshot(restored), baseline);
    await verifyMigrationState(restored);
    await apply(restored, upgrade.filter(file => !fallback || file !== access));
    assert.deepEqual(await snapshot(restored), baseline);
    if (scenarios) {
      await restored.exec("alter role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;");
      const { runJourney } = await import("./postgrest-journey.mjs");
      if (rollback) {
        const { runRollback } = await import("./rollback-journey.mjs");
        await runRollback(db, restored, baseline, (database, dir, phase) =>
          runJourney(database, dir, baseline, { fallback, phase }));
      } else await runJourney(restored, db.dir, baseline, { fallback, accounts, oauth, google, manual, storage, agents, processes, routines, evolution });
    }
    if (fallback) await apply(restored, [access]);
    await verifyCatalog(restored);
    await verifyMigrationState(restored, migrations.at(-1).slice(0,14));
    console.log("✓ Corpos de 17 funções conferidos por etapa nas duas bases");
    const current = await snapshot(restored);
    if (journey || evolution) {
      // O JOIN retorna uma linha por documento e membro, inclusive os 16 novos membros.
      assert.equal(new Set(current.map(row => row.user_id)).size, 18);
      assert.equal(new Set(current.map(row => row.id)).size, 4);
      for (const row of baseline) {
        const original = current.find(item => item.organization_id === row.organization_id
          && item.user_id === row.user_id && item.role === row.role && (!row.id || row.id === item.id));
        assert.ok(original);
        if (row.id) assert.deepEqual(original, row);
      }
    } else if (accounts || storage || rollback || agents || processes || routines) {
      assert.deepEqual(current.filter(item => baseline.some(row => row.user_id === item.user_id &&
        (!processes || row.id === item.id))), baseline);
    } else assert.deepEqual(current, baseline);
    await restored.exec(read("supabase/tests/user-access-snapshot.sql"));
    await restored.exec(read("supabase/tests/shared-pipelines.sql"));
    console.log("✓ Cópia restaurada e atualizada em outro banco com duas empresas");
  } finally {
    if (!native) await restored.close();
  }

  // O ensaio de acesso termina na base restaurada, sem acionar os testes de canais.
  const tests = oauth ? [] : files("supabase/tests").filter(file => file !== "beta-release-readiness.sql");
  for (const file of tests) {
    try {
      const sql = read("supabase/tests/" + file);
      assert.match(sql, /^begin;/im);
      assert.match(sql, /^rollback;/im);
      assert.doesNotMatch(sql, /^commit;/im);
      await db.exec(sql);
      assert.deepEqual(await snapshot(db), baseline);
      console.log("✓", file);
    } catch (error) {
      console.error(file, error.message, error.where?.split("\n").at(-1));
      await db.exec("rollback");
      process.exitCode = 1;
    }
  }
  if (tests.length && !process.exitCode) console.log(tests.length, "testes SQL aprovados");
  if (!oauth && native && !process.exitCode) await checkConcurrency(db, baseline);
} finally {
  await db.close();
}
