import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { vector } from "@electric-sql/pglite/vector";

const extensions = { vector, unaccent };
const db = new PGlite({ extensions });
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
    if (file === "20260517000100_production_base_auth.sql") {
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
      await database.exec(sql);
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
  const upgrade = migrations.slice(cut);
  await apply(db, migrations.slice(0, cut));
  assert.deepEqual((await db.query("select id from public.specialists")).rows, []);
  await seed();
  const baseline = await snapshot(db);
  assert.equal(new Set(baseline.map(row => row.organization_id)).size, 2);
  assert.equal(baseline.filter(row => row.content).length, 2);
  const originalCatalog = (await db.query(audit)).rows;
  assert.ok(originalCatalog.some(row => row.name === "app_private.initiatives" && row.result === "ausente"));
  const backup = await db.dumpDataDir("none");
  await apply(db, upgrade);
  await verifyCatalog(db);
  assert.deepEqual(await snapshot(db), baseline);
  console.log(migrations.length, "migrações aplicadas em memória, sem agendas");

  const restored = new PGlite({ extensions, loadDataDir: backup });
  try {
    assert.deepEqual((await restored.query(audit)).rows, originalCatalog);
    assert.deepEqual(await snapshot(restored), baseline);
    await apply(restored, upgrade);
    await verifyCatalog(restored);
    assert.deepEqual(await snapshot(restored), baseline);
    await restored.exec(read("supabase/tests/user-access-snapshot.sql"));
    await restored.exec(read("supabase/tests/shared-pipelines.sql"));
    console.log("✓ Cópia restaurada e atualizada em outra instância com duas empresas");
  } finally {
    await restored.close();
  }

  const tests = files("supabase/tests").filter(file => file !== "beta-release-readiness.sql");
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
  if (!process.exitCode) console.log(tests.length, "testes SQL aprovados");
} finally {
  await db.close();
}
