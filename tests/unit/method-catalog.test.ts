import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/methods/route";

import { vector } from "@electric-sql/pglite/vector";
import { evolutionGuides } from "@/lib/contracts/company-evolution";
import { installEditorial } from "./editorial-database";
import { GET as list, POST as write } from "@/app/api/admin/methods/drafts/route";

const state = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: state.session }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: state.rpc }) }) }));

const db = new PGlite({ extensions: { vector } });
const actor = crypto.randomUUID();
const client = crypto.randomUUID();
const org = crypto.randomUUID();
const url = "http://localhost/api/admin/methods";
const admin = { user: { id: actor, role: "superadmin" }, token: "authjs:" + actor };
const doc = { title: "Fluxo", category: "Comunicação", type: "sop",
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Modelo inicial" }] }] } };
const post = (data: object) => POST(new Request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }));

beforeAll(async () => {
  const base = readFileSync("supabase/migrations/20260517000100_production_base_auth.sql", "utf8");
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;" +
    base.slice(base.indexOf("create schema"), base.indexOf("create table if not exists public.diagnostic_templates")) +
    "grant select,update on public.organization_members to service_role;");
  await db.exec(readFileSync("supabase/migrations/20261223195000_method_catalog.sql", "utf8"));
  await db.query("insert into public.organizations(id,name) values($1,'Teste')", [org]);
  await db.query("insert into next_auth.users(id) values($1),($2)", [actor, client]);
  await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'superadmin'),($1,$3,'cliente')", [org, actor, client]);
  await installEditorial(db);
  await db.exec(readFileSync("supabase/migrations/20261225230000_evolution_guides.sql","utf8"));
  await db.exec("set role service_role");
  state.rpc.mockImplementation(async (name, args) => {
    expect(["method_catalog","editorial_generation"]).toContain(name);
    try {
      const data = await db.query<{ data: unknown }>("select app_private." + name + "($1,$2) as data", [args.p_actor, JSON.stringify(args.p_input)]);
      return { data: data.rows[0].data, error: null };
    } catch (error) { return { error, data: null }; }
  });
}, 30000);
afterAll(async () => { await db.close(); });

it("restringe a leitura e a escrita à operação com vínculo vigente", async () => {
  for (const session of [null, { ...admin, acquisition: true }, { ...admin, token: "local" },
    { ...admin, user: { role: "cliente", id: client } }, { user: { role: "superadmin", id: client }, token: "authjs:" + client }]) {
    state.session.mockResolvedValue(session);
    expect((await GET(new Request(url))).status).toBe(session ? 403 : 401);
    expect((await post({ action: "create", document: doc })).status).toBe(session ? 403 : 401);
  }
});

it("preserva o modelo referenciado e impede dois escritores na mesma revisão", async () => {
  state.session.mockResolvedValue(admin);
  expect((await post({ action: "create", document: { ...doc, evidence: "cliente" } })).status).toBe(400);
  const created = await post({ action: "create", document: doc });
  expect(created.status).toBe(201);
  const { selected: id } = await created.json();
  const pin = () => db.query("insert into app_private.method_uses(organization_id,recommendation_id,framework_id,version,created_by) values($1,gen_random_uuid(),$2,1,$3)", [org, id, actor]);
  await expect(pin()).rejects.toMatchObject({ code: "23503" });
  expect((await post({ action: "publish", id, revision: 1 })).status).toBe(200);
  await pin();
  const save = { action: "save", id, revision: 2, document: { ...doc, title: "Atualizado" } };
  expect((await post(save)).status).toBe(200);
  expect((await post(save)).status).toBe(409);
  const result = await (await post({ action: "publish", id, revision: 3 })).json();
  expect(result.items[0].versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
  const prior = await db.query<{ document: unknown }>("select document from app_private.method_uses join app_private.method_versions using(framework_id,version) where organization_id=$1", [org]);
  expect(prior.rows[0].document).toEqual(doc);
  await expect(db.query("update app_private.method_versions set version=4")).rejects.toMatchObject({ code: "42501" });
});

it("retoma só o documento ausente e indexa apenas a publicação individual", async () => {
  const drafts = url + "/drafts";
  const submit = (data: object) => write(new Request(drafts, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }));
  state.session.mockResolvedValue({ user: { id: client, role: "cliente" }, token: "authjs:" + client });
  expect((await list(new Request(drafts))).status).toBe(403);
  state.session.mockResolvedValue(admin);
  const { selected: frameworkId } = await (await post({ action: "create", document: doc })).json();
  await post({ action: "publish", id: frameworkId, revision: 1 });
  await db.query("insert into app_private.process_workspaces(organization_id,user_id) values($1,$2)", [org, client]);
  const diagnosis = crypto.randomUUID();
  await db.query("insert into app_private.process_diagnoses(organization_id,user_id,process_id,version,id,evidence,snapshot) values($1,$2,'video',1,$3,'{}',$4)",
    [org, client, diagnosis, JSON.stringify({ transcript: "fala privada" })]);
  const first = crypto.randomUUID(), second = crypto.randomUUID();
  for (const id of [first, second]) {
    await db.query("insert into app_private.process_interventions(id,organization_id,diagnosis_id,proposal,reference) values($1,$2,$3,$4,'Lote A')",
      [id, org, diagnosis, "Revisar o roteiro " + id]);
  }
  const guides = async (company = org, user = client) => evolutionGuides.parse(
    (await db.query<{guides:unknown}>("select app_private.evolution_guides($1,$2) as guides", [company,user])).rows[0].guides);
  await expect(guides(org,actor)).rejects.toMatchObject({code:"PT403"});
  await expect(guides(crypto.randomUUID())).rejects.toMatchObject({code:"PT403"});
  expect((await guides()).map(g => g.status)).toEqual(["Pendente","Pendente"]);
  const command = { action: "generate", organizationId: org, frameworkId, version: 1, id: first };
  expect((await submit({ ...command, organizationId: crypto.randomUUID() })).status).toBe(404);
  const created = await submit(command);
  expect(created.status).toBe(200);
  const [{ asset }] = await created.json();
  expect((await submit({ ...command, id: second, version: 3 })).status).toBe(404);
  expect((await (await submit(command)).json())[0].asset.id).toEqual(asset.id);
  const retry = await submit({ ...command, id: second });
  const [{ asset: other }] = await retry.json();
  expect((await db.query("select id from public.management_assets")).rows).toHaveLength(2);
  expect((await db.query("select * from public.management_asset_chunks")).rows).toHaveLength(0);
  const draft = await guides();
  expect(draft.map(g => g.status)).toEqual(["Rascunho","Rascunho"]);
  expect(JSON.stringify(draft)).not.toMatch(/Modelo inicial|fala privada|Fluxo/);
  const reject = { action: "reject", organizationId: org, id: second, assetId: other.id, updatedAt: other.updatedAt, minutes: 5, corrections: 2 };
  expect((await submit({ ...reject, assetId: asset.id })).status).toBe(409);
  expect((await (await submit(reject)).json())[0].asset.status).toBe("arquivado");
  expect((await guides()).find(g => g.id === second)).toMatchObject({status:"Arquivado",publication:null});
  const review = { ...reject, action: "review", id: first, assetId: asset.id, updatedAt: asset.updatedAt };
  expect((await (await submit(review)).json())[0].asset.minutes).toBe(5);
  await db.query("select app_private.publish_management_asset_version($1,id,$2) from public.management_asset_versions where asset_id=$3",
    [actor, JSON.stringify([{ content: "Modelo inicial", heading_path: "Revisão" }]), asset.id]);
  expect((await submit({ ...review, action: "reject" })).status).toBe(409);
  expect((await db.query("select asset_id from public.management_asset_chunks")).rows).toEqual([{ asset_id: asset.id }]);
  const rows = await (await list(new Request(drafts))).json();
  expect(JSON.stringify(rows)).not.toContain("fala privada");
  expect(rows).toContainEqual(expect.objectContaining({ id: first, asset: expect.objectContaining({ status: "publicado" }) }));
  const current = async () => (await guides()).find(g => g.id === first);
  expect(await current()).toMatchObject({status:"Publicado",publication:{asset:asset.id,version:"1"}});
  const version = crypto.randomUUID();
  await db.query(`insert into public.management_asset_versions(id,asset_id,organization_id,version_number,content_format,content,summary)
    select $1,asset_id,organization_id,'2',content_format,content,summary from public.management_asset_versions where asset_id=$2`,[version,asset.id]);
  expect((await current())?.publication?.version).toBe("1");
  await db.query("select app_private.publish_management_asset_version($1,$2,$3)",
    [actor,version,JSON.stringify([{content:"Nova versão",heading_path:"Revisão"}])]);
  expect(await current()).toMatchObject({publication:{versionId:version,version:"2"}});
  await db.query("update public.management_assets set archived_at=now(),status='arquivado' where id=$1",[asset.id]);
  expect(await current()).toMatchObject({status:"Arquivado",publication:null});
});
