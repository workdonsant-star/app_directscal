import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

export async function installProjectTest(db: PGlite, org: string, owner: string, member: string) {
  const sql = (name: string) => readFileSync("supabase/migrations/" + name + ".sql", "utf8");
  const contacts = sql("20261020133341_routine_contact_scheduler");
  const slack = sql("20261001120000_management_asset_editorial_agent");
  await db.exec(slack.slice(slack.indexOf("create table if not exists app_private.slack_installations"), slack.indexOf("drop trigger if exists slack_installations")) +
    `create table app_private.slack_event_receipts(event_id text);
     create table public.organization_people(id uuid,organization_id uuid,auth_user_id uuid,status text);
     create table public.organization_sector_memberships(person_id uuid,organization_id uuid,sector_id uuid);
     create table public.organization_sectors(id uuid,organization_id uuid,active boolean);
     create table app_private.organization_sector_slack_leaders(organization_id uuid,sector_id uuid,slack_team_id text,slack_user_id text);
     create table app_private.slack_identity_links(organization_id uuid,user_id uuid,slack_team_id text,slack_user_id text,challenge_id uuid default gen_random_uuid());
     create table app_private.asset_adherence_cycles(id uuid primary key);
     grant select on public.organization_people,public.organization_sector_memberships,public.organization_sectors,
       app_private.organization_sector_slack_leaders,app_private.slack_installations,app_private.slack_event_receipts,app_private.slack_identity_links to service_role;`);
  await db.exec(sql("20261020130040_slack_durable_delivery"));
  await db.exec(contacts.slice(0, contacts.indexOf("create function app_private.save_routine_contact_policy")) +
    contacts.slice(contacts.indexOf("create function app_private.defer_slack_delivery")).split("revoke all")[0] +
    "grant execute on function app_private.defer_slack_delivery(uuid,uuid,timestamptz) to service_role;");
  await db.exec(sql("20261020140528_routine_policy_recheck"));
  await db.exec(sql("20261223202000_project_contacts").replace("local_now:=clock_timestamp()", "local_now:=timestamptz '2026-12-23 15:00:00+00'"));
  const sector = crypto.randomUUID();
  await db.query("insert into app_private.slack_installations(team_id,organization_id,bot_token,scope) values('T1',$1,'fixture','users:read,im:write,chat:write,im:history')", [org]);
  await db.query("insert into app_private.slack_identity_links values($1,$2,'T1','U1')", [org, member]);
  await db.query("insert into public.organization_sectors values($1,$2,true)", [sector,org]);
  await db.query("insert into app_private.organization_sector_slack_leaders values($1,$2,'T1','U1')", [org,sector]);
  await db.query(`insert into app_private.routine_contact_policies values(gen_random_uuid(),$1,1,true,array[$2::uuid],array[1,2,3,4,5],6,22,
    'America/Sao_Paulo',5,1,'Teste',$3,now(),now(),'{}')`, [org,sector,owner]);
  const board = crypto.randomUUID();
  const stages = ["Produção", "Revisão", "Aceita"].map((title, index) => ({ title, id: crypto.randomUUID(), completed: index === 2 }));
  await db.query("insert into app_private.work_pipelines(organization_id,id,title,stages,created_by) values($1,$2,'Vídeo',$3,$4)", [org,board,JSON.stringify(stages),owner]);
  await db.query("insert into app_private.work_participants values($1,$2,$3,'member')", [org,board,member]);
  const ids = [crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
  for (const [index,id] of ids.entries()) await db.query(`insert into app_private.work_items(organization_id,pipeline_id,id,title,kind,task_type,stage_id,created_by,assignee_id,deadline)
    values($1,$2,$3,$4,'task','vsl',$5,$6,$7,current_date-1)`, [org,board,id,"VSL " + (index+1),stages[0].id,owner,member]);
  return { board, stages, ids };
}
