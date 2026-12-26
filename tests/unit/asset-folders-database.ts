import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

export async function installAssetFolders(db: PGlite) {
  const sql = (name: string) => readFileSync("supabase/migrations/" + name + ".sql","utf8");
  await db.exec("create extension unaccent with schema extensions; grant usage on schema extensions to service_role");
  await db.exec(sql("20261017101500_organization_asset_navigation"));
  await db.exec(sql("20261017135944_management_asset_categories"));
  await db.exec(sql("20261017141222_delete_management_asset_category"));
  const documents = sql("20261031230000_customer_uploaded_documents");
  await db.exec(documents.slice(documents.indexOf("create table public.customer_documents")));
  await db.exec(sql("20261224194309_asset_folder_files"));
}
