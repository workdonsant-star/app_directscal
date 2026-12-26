import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

export async function installDigest(db: PGlite, org: string, owner: string, item: string) {
  await db.exec(`create table app_private.manual_action_point_followups(id uuid, organization_id uuid,action_point_id uuid,title text,created_at timestamptz);
    create table app_private.manual_action_point_reports(id uuid,organization_id uuid,followup_id uuid,status text,confirmed_at timestamptz,summary text);
    grant select on app_private.manual_action_point_followups,app_private.manual_action_point_reports to service_role;`);
  await db.exec(readFileSync("supabase/migrations/20261223203000_management_digest.sql","utf8")
    .replace("clock_timestamp() at time zone", "timestamptz '2026-12-23 16:00:00+00' at time zone"));
  await db.exec(readFileSync("supabase/migrations/20261224190142_digest_releases.sql","utf8").replaceAll("clock_timestamp()", "timestamptz '2026-12-24 16:00:00+00'"));
  await db.query(`insert into app_private.manual_action_point_followups values(gen_random_uuid(),$1,gen_random_uuid(),'Revisão semanal','2026-12-21')`,[org]);
  for (const at of ["2026-12-23T09:00:00Z","2026-12-23T10:00:00Z",null])
    await db.query(`insert into app_private.manual_action_point_reports select gen_random_uuid(),organization_id,id,'bloqueado',$1,'dado privado' from app_private.manual_action_point_followups`,[at]);
  await db.query(`insert into app_private.work_events(organization_id,item_id,version,actor_id,recorded_at,current_stage,stage_title,completed,snapshot)
    select organization_id,id,1,$2,'2026-12-23T09:00:00Z',stage_id,'Produção',false,to_jsonb(i)-'organization_id'
    from app_private.work_items i where i.id=$1`,[item,owner]);
}
