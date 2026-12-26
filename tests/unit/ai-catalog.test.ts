import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import {
  catalogSchema,
  emptyAssignments,
  replaceEngines,
  type CatalogSnapshot,
} from "@/lib/contracts/ai-catalog";

const engine = {
  id: randomUUID(),
  name: "Planejamento",
  model: "modelo-local",
  provider: "google" as const,
  enabled: true,
};
const snapshot = {
  revision: randomUUID(),
  engines: [engine],
  assignments: { ...emptyAssignments, planner: engine.id },
};

it("recusa credenciais, duplicações, excesso e atribuições sem modelo disponível", () => {
  expect(catalogSchema.parse(snapshot)).toEqual(snapshot);
  for (const engines of [
    [engine, engine],
    [],
    [{ ...engine, enabled: false }],
    [{ ...engine, apiKey: "recusar" }],
    [{ ...engine, model: "sk-ficticio-exemplo-123456" }],
    [{ ...engine, name: "Bearer exemplo" }],
    [engine, ...Array.from({ length: 30 }, () => ({ ...engine, id: randomUUID() }))],
  ])
    expect(catalogSchema.safeParse({ ...snapshot, engines }).success).toBe(false);
  expect(replaceEngines(snapshot, [{ ...engine, enabled: false }]).assignments).toEqual(emptyAssignments);
});

it("serializa catálogo e conexões separadamente e confere o perfil a cada operação", async () => {
  const db = new PGlite();
  const actor = randomUUID();
  try {
    await db.exec(`create schema app_private; create schema next_auth;
      create role service_role bypassrls; create role anon; create role authenticated;
      grant usage on schema app_private to service_role;
      create table next_auth.users(id uuid primary key);
      create table public.organization_members(user_id uuid,role text);
      grant select,update on public.organization_members to service_role;
      insert into next_auth.users values ('${actor}');
      insert into public.organization_members values ('${actor}','superadmin');`);
    for (const migration of ["20261101165000_agent_provider_connections", "20261225220000_ai_catalog"])
      await db.exec(readFileSync("supabase/migrations/" + migration + ".sql", "utf8"));
    const grants = await db.query(
      "select has_function_privilege('authenticated','app_private.admin_ai_catalog(uuid,jsonb)','execute') as access, has_table_privilege('anon','app_private.ai_catalog','select') as read",
    );
    expect(grants.rows).toEqual([{ access: false, read: false }]);
    await db.exec("set role service_role");
    const catalog = async (input: CatalogSnapshot | null = null) =>
      (
        await db.query<{ data: CatalogSnapshot }>("select app_private.admin_ai_catalog($1,$2) data", [
          actor,
          input ? JSON.stringify(input) : null,
        ])
      ).rows[0].data;
    const base = await catalog();
    const next = { ...snapshot, revision: base.revision };
    const saved = await catalog(next);
    expect(saved.revision).not.toEqual(base.revision);
    await expect(catalog(next)).rejects.toMatchObject({ code: "PT409" });
    await expect(catalog({ ...saved, engines: [] })).rejects.toMatchObject({ code: "PT400" });
    const change = (revision: string | null, remove = false) =>
      db.query("select app_private.change_agent_connection($1,'openai',$2,'modelo',null,true,$3)", [
        actor,
        JSON.stringify({ openai: revision, gemini: null, anthropic: null }),
        remove,
      ]);
    const read = async () =>
      (await db.query<{ revision: string }>("select revision from app_private.agent_provider_connections"))
        .rows[0].revision;
    await change(null);
    const first = await read();
    await change(first);
    await expect(change(first, true)).rejects.toMatchObject({ code: "PT409" });
    const second = await read();
    expect(second).not.toEqual(first);
    expect(await catalog()).toEqual(saved);
    await db.exec("update public.organization_members set role='admin'");
    await expect(change(second, true)).rejects.toMatchObject({ code: "PT403" });
    await expect(catalog()).rejects.toMatchObject({ code: "PT403" });
    await expect(catalog(saved)).rejects.toMatchObject({ code: "PT403" });
    await db.exec("update public.organization_members set role='superadmin'");
    await change(second, true);
    expect(await catalog()).toEqual(saved);
  } finally {
    await db.close();
  }
}, 30000);
