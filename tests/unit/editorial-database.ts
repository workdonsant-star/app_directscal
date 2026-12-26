import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

export async function installEditorial(db: PGlite) {
  const migration = (name: string) => readFileSync("supabase/migrations/" + name + ".sql", "utf8");
  const assets = migration("20260925190000_management_asset_search_index");
  const editorial = migration("20261001120000_management_asset_editorial_agent");
  const publish = migration("20261029210000_direct_management_asset_publishing");
  await db.exec(assets.slice(0, assets.indexOf("create table if not exists public.management_asset_scopes")) +
    assets.slice(assets.indexOf("create table if not exists public.management_asset_chunks")).split(");\n")[0] + ");" +
    editorial.slice(editorial.indexOf("do $$", editorial.indexOf("-- Estado editorial")), editorial.indexOf("drop trigger")) +
    `create schema extensions;
    create extension vector with schema extensions;
    alter table public.management_asset_versions add column last_edited_by_user_id uuid;
    alter table public.management_asset_chunks add column embedding extensions.vector(768), add column embedding_model text;
    grant select on public.organizations,public.management_asset_chunks to service_role;
    grant select,insert,update on public.management_assets,public.management_asset_versions to service_role;` +
    publish.slice(0, publish.indexOf("-- A edição do dono")));
  for (const name of ["20261221170000_google_meet_memory", "20261223200000_process_workspace", "20261223201000_editorial_generation"])
    await db.exec(migration(name));
}
