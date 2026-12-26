import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

export async function installCosts(db: PGlite, org: string, owner: string, taskId: string, editorial = false) {
  if (!editorial) await db.exec(`create table app_private.method_uses(organization_id uuid,recommendation_id uuid,created_at timestamptz);
    create table app_private.editorial_generation(organization_id uuid,recommendation_id uuid,generation_ms int,review_minutes int,corrections int);
    grant select on next_auth.users,app_private.method_uses,app_private.editorial_generation to service_role;`);
  await db.exec(readFileSync("supabase/migrations/20261223204000_monthly_costs.sql","utf8"));
  const productId = crypto.randomUUID(), offerId = crypto.randomUUID();
  if (!editorial) await db.query("insert into app_private.method_uses values($1,gen_random_uuid(),'2026-12-12')",[org]);
  if (!editorial) await db.exec("insert into app_private.editorial_generation select organization_id,recommendation_id,350,30,2 from app_private.method_uses");
  for (const [id,kind,name] of [[productId,"product","Produto Alfa"],[offerId,"offer","Oferta Alfa"]]) {
    await db.query(`insert into app_private.work_items(organization_id,pipeline_id,id,title,kind,stage_id,created_by,product_id)
      select organization_id,pipeline_id,$1,$2,$3,stage_id,$4,$5 from app_private.work_items where id=$6`,
    [id,name,kind,owner,kind === "offer" ? productId : null,taskId]);
  }
  await db.query("update app_private.work_items set offer_id=$1 where id=$2",[offerId,taskId]);
  return { productId, offerId };
}
