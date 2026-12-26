import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { campaignWriteSchema } from "@/lib/contracts/admin";

const sql = (file: string) => readFileSync("supabase/migrations/" + file + ".sql", "utf8");

it("salva a campanha inteira, preserva visitas e desfaz a troca de campos se um deles falhar", async () => {
  const db = new PGlite();
  try {
    const base = sql("20260517000100_production_base_auth");
    const acquisition = sql("20260517000400_acquisition_campaign_auth");
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls;" +
        base.slice(
          base.indexOf("create schema"),
          base.indexOf("create table if not exists public.diagnostic_templates"),
        ) +
        acquisition.slice(0, acquisition.indexOf("create index")),
    );
    await db.exec(
      "grant insert,update,delete on public.acquisition_campaigns,public.acquisition_campaign_fields to authenticated",
    );
    await db.exec(sql("20261225190000_atomic_campaign_editing"));
    expect(
      (
        await db.query(`select has_table_privilege('authenticated','public.acquisition_campaigns','update')
      or has_table_privilege('authenticated','public.acquisition_campaign_fields','delete') as direct`)
      ).rows,
    ).toEqual([{ direct: false }]);
    const actor = randomUUID();
    await db.query("insert into next_auth.users(id,email) values($1,'editor@example.invalid')", [actor]);
    await db.query(
      `with org as (insert into public.organizations(name) values('Equipe') returning id)
      insert into public.organization_members(organization_id,user_id,role) select id,$1,'superadmin' from org`,
      [actor],
    );
    const save = async (create: boolean, input: unknown, id = actor) => {
      const result = await db.query<{ data: unknown }>(
        "select app_private.save_acquisition_campaign($1,$2,$3) as data",
        [id, create, JSON.stringify(input)],
      );
      return campaignWriteSchema.parse(result.rows[0].data);
    };
    const draft = {
      id: "demo",
      name: "Teste",
      source: "Site",
      moduleId: "module_omdx",
      slug: "teste",
      status: "ativo",
      visits: 100,
      fields: [
        {
          id: "nome",
          label: "Nome",
          type: "text",
          required: true,
          order: 0,
          placeholder: null,
          options: null,
        },
      ],
    };
    await db.exec("set role authenticated");
    await expect(save(true, draft)).rejects.toMatchObject({ code: "42501" });
    await db.exec("reset role");
    await expect(save(true, draft, randomUUID())).rejects.toMatchObject({ code: "PT403" });
    const initial = await save(true, draft);
    expect(initial.visits).toBe(0);
    await db.exec("update public.acquisition_campaigns set visits=5");
    const broken = { ...initial, name: "Inválida", fields: [...draft.fields, ...draft.fields] };
    expect(campaignWriteSchema.safeParse(broken).success).toBe(false);
    await expect(save(false, broken)).rejects.toMatchObject({ code: "23505" });
    expect(
      (
        await db.query(
          "select name,label from public.acquisition_campaigns join public.acquisition_campaign_fields on campaign_id=acquisition_campaigns.id",
        )
      ).rows,
    ).toEqual([{ name: "Teste", label: "Nome" }]);
    const changed = await save(false, {
      ...initial,
      fields: [{ ...draft.fields[0], label: "Nome completo" }],
    });
    expect(changed.visits).toBe(5);
    expect(changed.updatedAt).not.toBe(initial.updatedAt);
    await expect(save(false, initial)).rejects.toMatchObject({ code: "PT409" });
  } finally {
    await db.close();
  }
}, 30000);
