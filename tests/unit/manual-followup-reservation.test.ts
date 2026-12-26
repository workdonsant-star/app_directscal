import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { manualFollowupInputSchema } from "@/lib/contracts/admin-company-action-points";

const org = randomUUID(),
  actor = randomUUID(),
  point = randomUUID(),
  asset = randomUUID(),
  version = randomUUID();
const time = "2026-12-25T09:00:00.123456-03:00";

it("exige a versão e o último envio explícitos, sem aceitar destinatário no corpo", () => {
  const body = { actionPointId: point, expectedUpdatedAt: time, previousFollowupId: null };
  expect(manualFollowupInputSchema.parse(body)).toEqual(body);
  expect(manualFollowupInputSchema.safeParse({ actionPointId: point }).success).toBe(false);
  expect(manualFollowupInputSchema.safeParse({ ...body, slackUserId: "other" }).success).toBe(false);
});

it("reserva cada teste exibido uma vez e mantém ocorrências independentes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema app_private; create schema next_auth;
 create table next_auth.users(id uuid primary key);
 create table public.organizations(id uuid primary key);
 create table public.organization_members(user_id uuid, role text);
 create table public.management_assets(id uuid primary key, organization_id uuid, status text, archived_at timestamptz, current_published_version_id uuid);
 create table public.management_asset_versions(id uuid primary key);
 create table app_private.slack_delivery_jobs(id uuid primary key);
 grant usage on schema app_private to service_role;
 grant select,update on public.management_assets,public.organization_members to service_role;
 insert into next_auth.users values ('${actor}');
 insert into public.organizations values ('${org}');
 insert into public.organization_members values ('${actor}','superadmin');
 insert into public.management_asset_versions values ('${version}');
 insert into public.management_assets values ('${asset}','${org}','publicado',null,'${version}');
 `);
    const files = readdirSync("supabase/migrations");
    for (const prefix of [
      "20261104203000",
      "20261104211000",
      "20261104214500",
      "20261105145200",
      "20261105145908",
      "20261225205500",
    ]) {
      await db.exec(
        readFileSync("supabase/migrations/" + files.find((file) => file.startsWith(prefix)), "utf8"),
      );
    }
    await db.exec(`set role service_role;
 insert into app_private.admin_company_action_points(id,organization_id,asset_id,asset_version_id,slack_team_id,slack_user_id,title,reason,action,continuity,created_by,updated_by,updated_at)
 values ('${point}','${org}','${asset}','${version}','T1','U1','Revisão','Controle','Revisar','Repetir','${actor}','${actor}','${time}');`);
    const reserve = (
      previous: string | null = null,
      slot: string | null = null,
      user = actor,
      company = org,
      stamp = time,
    ) =>
      db
        .query<{ id: string }>("select app_private.reserve_manual_followup($1,$2,$3,$4,$5,$6,$7,$8) id", [
          randomUUID(),
          company,
          slot ? null : user,
          point,
          stamp,
          previous,
          slot,
          "Tudo certo?",
        ])
        .then((r) => r.rows[0].id);
    const sent = () =>
      db.exec(
        "update app_private.manual_action_point_followups set status='enviado',channel_id='D1',message_ts='1.2' where status='preparado'",
      );
    const conflict = { code: "PT409" };
    await expect(reserve(null, null, randomUUID())).rejects.toMatchObject({ code: "PT403" });
    await expect(reserve(null, null, actor, randomUUID())).rejects.toMatchObject({ code: "PT404" });
    await expect(reserve(null, null, actor, org, time.replace("456", "455"))).rejects.toMatchObject(conflict);
    await db.exec("update public.management_assets set archived_at=now()");
    await expect(reserve()).rejects.toMatchObject(conflict);
    await db.exec("update public.management_assets set archived_at=null");
    const first = await reserve();
    await expect(reserve(first)).rejects.toMatchObject(conflict);
    await sent();
    await expect(reserve()).rejects.toMatchObject(conflict);
    expect(await reserve(first)).not.toBe(first);
    await sent();
    const morning = "2026-12-25T10:00:America/Sao_Paulo";
    await reserve(null, morning);
    await sent();
    await expect(reserve(null, morning)).rejects.toMatchObject({ code: "23505" });
    await reserve(null, morning.replace("10:", "16:"));
    await db.exec(
      "update app_private.manual_action_point_followups set status='incerto' where status='preparado'",
    );
    await expect(reserve(null, morning.replace("25T", "26T"))).rejects.toMatchObject(conflict);
    const result = await db.query(
      "select slack_user_id,slack_team_id,asset_version_id,started_by from app_private.manual_action_point_followups order by created_at",
    );
    expect(result.rows).toEqual(
      [actor, actor, null, null].map((started_by) => ({
        slack_user_id: "U1",
        slack_team_id: "T1",
        asset_version_id: version,
        started_by,
      })),
    );
  } finally {
    await db.close();
  }
}, 30000);
