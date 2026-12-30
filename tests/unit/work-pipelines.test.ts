import { blockReason, execute, logPlan, newPlan, proposal } from "@/components/demo/demo-evolution-model";
import { currentPlan, evolutionData, type EvolutionCommand } from "@/lib/contracts/company-evolution";
import * as portfolio from "@/app/api/operations/portfolio/route";
import * as evolution from "@/app/api/operations/evolution/route";
import * as overview from "@/app/api/operations/overview/route";
import { PUT } from "@/app/api/operations/names/route";
import { example } from "@/lib/contracts/nomenclature";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as files from "@/app/api/operations/attachments/route";
import * as comments from "@/app/api/operations/comments/route";
import * as items from "@/app/api/operations/items/route";
import { GET, POST, PATCH } from "@/app/api/operations/pipelines/route";

const state = vi.hoisted(() => ({ session: vi.fn(), snapshot: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/integrations/slack",()=>({
  getSlackBotTokenForOrganization:async()=>({teamId:"T1",botToken:"fixture"}),
  listSlackWorkspaceUsers:async()=>[{userId:"U1"}],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: state.session }));
vi.mock("@/lib/auth/access-snapshot", () => ({ getUserAccessSnapshot: state.snapshot }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => ({ schema: () => ({ rpc: state.rpc }) }),
}));

const db = new PGlite();
const owner = crypto.randomUUID();
const member = crypto.randomUUID();
const org = crypto.randomUUID();
const url = "http://localhost/api/operations/pipelines";
const config = {
  action: "create", title: "Copy", participants: { [member]: "member" },
  stages: [{ id: crypto.randomUUID(), title: "Entrada" }],
};

function login(id: string) {
  const role = id === owner ? "cliente" : "admin";
  state.session.mockResolvedValue({ user: { id, role }, token: `authjs:${id}` });
  state.snapshot.mockResolvedValue({ user: { id }, organization: { id: org }, memberships: [{ organization_id: org, role }] });
}

function send(method: "POST" | "PATCH", body: unknown) {
  return (method === "POST" ? POST : PATCH)(new Request(url, {
    method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
  }));
}

beforeAll(async () => {
  const base = readFileSync("supabase/migrations/20260517000100_production_base_auth.sql", "utf8");
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;" +
    base.slice(base.indexOf("create schema"), base.indexOf("create table if not exists public.diagnostic_templates")) +
    "grant select,update on public.organization_members to service_role;");
  await db.exec(readFileSync("supabase/migrations/20261223190000_shared_pipelines.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223191000_work_items.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223192000_work_comments.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223193000_work_attachments.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223194000_work_transfers.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223222219_work_overview.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223223907_work_portfolio.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223223116_company_evolution.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261224190702_evolution_review_guide.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223225438_read_work_workspace.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223231017_work_collaboration.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223231437_work_squads.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261223232452_work_editing.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261224210209_work_creative_inheritance.sql", "utf8"));
  await db.exec(readFileSync("supabase/tests/shared-pipelines.sql", "utf8"));
  await db.query("insert into public.organizations(id,name) values($1,'Empresa')", [org]);
  await db.query("insert into next_auth.users(id) values($1),($2)", [owner, member]);
  await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'cliente'),($1,$3,'admin')", [org, owner, member]);
  await db.exec("set role service_role");
  state.rpc.mockImplementation(async (name, args) => {
    const params = new Map([
      ["work_portfolio", [JSON.stringify(args.p_input)]],
      ["evolution_workspace", [JSON.stringify(args.p_input)]],
      ["work_overview", [JSON.stringify(args.p_input)]],
      ["work_squads_board", [JSON.stringify(args.p_input)]],
      ["work_files", [args.p_item, JSON.stringify(args.p_input)]],
      ["work_collaboration", [args.p_item, args.p_input === null ? null : JSON.stringify(args.p_input)]],
      ["read_editing_workspace",[args.p_ids,args.p_items]],
      ["save_work_naming", [JSON.stringify(args.p_input)]],
      ["configure_work_pipeline", [JSON.stringify(args.p_input)]],
      ["read_work_items", [args.p_pipeline, args.p_item]],
      ["write_editing_items", [JSON.stringify(args.p_commands)]],
    ]).get(name);
    if (!params) throw new Error("RPC desconhecida");
    try {
      const result = await db.query<{ data: unknown }>(
        `select app_private.${name}($1,$2,$3${params.length === 2 ? ",$4" : ""}) as data`,
        [args.p_org, args.p_actor, ...params],
      );
      return { data: result.rows[0].data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  });
}, 30000);
afterAll(async () => { await db.close(); });

describe("Esteiras autenticadas", () => {
  it("recusa consulta e gravações da preparação após troca de sessão antes da RPC", async () => {
    login(owner);
    const calls = state.rpc.mock.calls.length;
    for (const [method, handle] of Object.entries({ GET, POST, PATCH })) {
      const response = await handle(new Request(url, {
        method, headers: { "X-Agent-Scope": "outra-sessao", "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify(config),
      }));
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "session_changed" });
    }
    expect(state.rpc).toHaveBeenCalledTimes(calls);
  });
  it("rejeita capa truncada, alterações ambíguas e versões inválidas antes da RPC", async () => {
    login(owner);
    const calls = state.rpc.mock.calls.length;
    const edit = { action: "appearance", id: crypto.randomUUID(), version: 0 };
    for (const body of [
      { ...edit, change: { background: "data:image/jpeg;base64,/9j/AAAA" } },
      { ...edit, change: { background: null, description: "Equipe" } },
      { ...edit, version: -1, change: { description: "Equipe" } },
    ]) expect((await send("PATCH", body)).status).toBe(400);
    for (const query of ["version=0", "version=1&version=1", "version=1&include=items"]) {
      expect((await GET(new Request(url + "?cover=" + edit.id + "&" + query))).status).toBe(400);
    }
    expect(state.rpc).toHaveBeenCalledTimes(calls);
  });

  it("recusa sessão ausente, provisória, global e local", async () => {
    for (const session of [null, { acquisition: true }, { leadershipInvitation: true }, { user: { id: owner, role: "superadmin" } }, { token: "local" }]) {
      state.session.mockResolvedValue(session && { user: { id: owner, role: "cliente" }, token: `authjs:${owner}`, ...session });
      expect((await GET(new Request(url))).status).toBe(session ? 403 : 401);
    }
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("recusa falsificação de empresa, Slack ID e etapas duplicadas", async () => {
    login(owner);
    for (const changes of [{ organizationId: org }, { participants: { U123: "leader" } }, { stages: [...config.stages, ...config.stages] }]) {
      expect((await send("POST", { ...config, ...changes })).status).toBe(400);
    }
    expect((await GET(new Request(url + "?id=invalid"))).status).toBe(400);
  });
  it("valida o arquivo e as chaves de grupos antes de gravar a visualização", async () => {
    login(owner);
    const before=state.rpc.mock.calls.length;
    for (const preferences of [
      {collapsedGroups:["stage:1","stage:1"]},
      {collapsedGroups:Array.from({length:501},(_,n)=>"stage:"+n)},
      {archivedPreferences:{sort:"adRevenue"}},
      {archivedPreferences:{tabs:[]}},
      {tabs:[{id:"todas",name:"Todas",layout:"lista",filters:{collapsedGroups:["x".repeat(151)]}}]},
    ]) {
      expect((await send("PATCH",{action:"preferences",id:crypto.randomUUID(),preferences})).status).toBe(400);
    }
    expect(state.rpc.mock.calls).toHaveLength(before);
  });
  it("persiste configuração e visão pessoal e revoga leituras após remoção", async () => {
    login(owner);
    const response = await send("POST", config);
    expect(response.status).toBe(201);
    const { id } = await response.json();
    const read = () => GET(new Request(url + "?id=" + id));
    login(member);
    expect((await send("POST", config)).status).toBe(403);
    expect((await send("PATCH", { action: "preferences", id, preferences: { favorite: "list" } })).status).toBe(200);
    expect((await (await read()).json()).pipelines[0]).toMatchObject({ role: "member", stages: config.stages, preferences: { favorite: "list" } });
    login(owner);
    expect((await (await read()).json()).pipelines[0].preferences).toEqual({});
    const update = { ...config, id, version: 1, participants: {}, action: "update" };
    expect((await send("PATCH", update)).status).toBe(200);
    expect((await send("PATCH", update)).status).toBe(409);
    login(member);
    expect((await read()).status).toBe(403);
    expect((await (await GET(new Request(url))).json()).pipelines).toEqual([]);
  });
});

const itemUrl = "http://localhost/api/operations/items";
function change(method: "POST" | "PATCH", ...commands: unknown[]) {
  return items[method](new Request(itemUrl, {
    method, body: JSON.stringify(commands), headers: { "Content-Type": "application/json" },
  }));
}

it("isola o painel e a capacidade, rejeita edição concorrente e respeita revogação", async () => {
  const endpoint = "http://localhost/api/operations/overview";
  const month = "2026-12";
  const get = () => overview.GET(new Request(endpoint + "?month=" + month));
  const put = (creatives: number) => overview.PUT(new Request(endpoint, {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ month, revision: 0, capacity: { creatives } }),
  }));
  login(owner);
  const board = { ...config, title: "Tráfego" };
  const { id } = await (await send("POST", board)).json();
  const base = { pipelineId: id, stageId: config.stages[0].id, action: "create" };
  const [{ id: offerId }] = await (await change("POST", { ...base, kind: "offer", title: "Oferta", productId: null })).json();
  const creative = { ...base, kind: "task", taskType: "creative", title: "Teste", offerId, ad: 3, hook: 2 };
  expect((await change("POST", { ...creative, hook: undefined })).status).toBe(400);
  expect((await change("POST", creative)).status).toBe(201);
  expect((await change("POST", creative)).status).toBe(409);
  expect((await put(0)).status).toBe(400);
  expect((await put(5)).status).toBe(200);
  expect((await put(7)).status).toBe(409);
  await expect(db.query("select app_private.work_overview($1,$2,$3)", [crypto.randomUUID(), owner, { month }]))
    .rejects.toMatchObject({ code: "PT403" });
  login(member);
  expect((await put(3)).status).toBe(403);
  const panel = await (await get()).json();
  expect(panel).toMatchObject({ owner: false, capacity: { creatives: 5 }, revision: 1 });
  expect(panel.tasks).toHaveLength(1);
  expect(panel.tasks[0].events).toMatchObject([{ title: "Entrada", archived: false }]);
  expect(panel.tasks[0].events[0]).not.toHaveProperty("snapshot");
  login(owner);
  expect((await send("PATCH", { ...board, action: "update", id, version: 1, participants: {} })).status).toBe(200);
  login(member);
  expect((await (await get()).json()).tasks).toEqual([]);
});

it("preserva oferta, autoria, primeira etapa e versões em duas sessões", async () => {
  login(owner);
  const done = { id: crypto.randomUUID(), title: "Concluída", completed: true };
  const stages = [...config.stages, done];
  const { id: pipelineId } = await (await send("POST", { ...config, stages })).json();
  const base = { pipelineId, stageId: stages[0].id, action: "create" };
  const product = await change("POST", { ...base, kind: "product", title: "Produto" });
  expect(product.status).toBe(201);
  const [{ id: productId }] = await product.json();
  const offer = { ...base, kind: "offer", productId, title: "Oferta" };
  const [{ id: offerId }] = await (await change("POST", offer)).json();
  const get = (id: string) => items.GET(new Request(itemUrl + "?pipelineId=" + pipelineId + "&id=" + id));
  login(member);
  expect((await (await get(offerId)).json())[0]).toMatchObject({ productId, createdBy: owner });
  const task = {
    ...base, kind: "task", taskType: "operational", title: "Escrever", priority: "Alta",
    description: "Primeira versão", offerId, assigneeId: member, deadline: "2027-01-30",
  };
  expect((await change("POST", { ...task, offerId: productId })).status).toBe(403);
  expect((await change("POST", { ...task, assigneeId: crypto.randomUUID() })).status).toBe(403);
  const [{ id }] = await (await change("POST", task)).json();
  login(owner);
  const edit = { ...task, action: "update", id, version: 1, stageId: done.id };
  expect((await change("PATCH", edit, { ...edit, id: crypto.randomUUID() })).status).toBe(403);
  expect((await change("PATCH", edit)).status).toBe(200);
  expect((await change("PATCH", edit)).status).toBe(409);
  expect((await send("PATCH", { ...config, action: "update", id: pipelineId, version: 1 })).status).toBe(409);
  login(member);
  const lifecycle = { pipelineId, id };
  expect((await change("PATCH", { ...lifecycle, action: "archive", version: 2 })).status).toBe(200);
  expect((await change("PATCH", { ...lifecycle, action: "restore", version: 3 })).status).toBe(200);
  expect((await change("PATCH", { ...edit, stageId: base.stageId, version: 4 })).status).toBe(200);
  const [detail] = await (await get(id)).json();
  expect(detail).toMatchObject({ version: 5, createdBy: member, archived: false, offerId });
  expect(detail.events).toHaveLength(5);
  expect(detail.events[0]).toMatchObject({ previousStage: null, currentStage: base.stageId, actorId: member, snapshot: { assigneeId: member } });
  expect(detail.events[1]).toMatchObject({ previousStage: base.stageId, currentStage: done.id, completed: true, actorId: owner });
  expect(detail.events[2].snapshot.archived).toBe(true);
  expect(detail.events[4].completed).toBe(false);
  login(owner);
  expect((await send("PATCH", { ...config, stages, action: "update", id: pipelineId, version: 1, participants: {} })).status).toBe(200);
  login(member);
  expect((await get(id)).status).toBe(403);
  expect((await get(offerId)).status).toBe(403);
});

it("impede vínculo e leitura entre empresas, inclusive com um comando autorizado no lote", async () => {
  login(owner);
  const { id: pipelineId } = await (await send("POST", config)).json();
  const base = { action: "create", pipelineId, stageId: config.stages[0].id, title: "Teste" };
  const [{ id: offerId }] = await (await change("POST", { ...base, kind: "offer", productId: null })).json();
  const other = crypto.randomUUID();
  const outsider = crypto.randomUUID();
  await db.exec("reset role");
  await db.query("insert into public.organizations(id,name) values($1,'Outra empresa')", [other]);
  await db.query("insert into next_auth.users(id) values($1)", [outsider]);
  await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'cliente')", [other, outsider]);
  await db.exec("set role service_role");
  state.session.mockResolvedValue({ user: { id: outsider, role: "cliente" }, token: `authjs:${outsider}` });
  state.snapshot.mockResolvedValue({ user: { id: outsider }, organization: { id: other }, memberships: [{ organization_id: other, role: "cliente" }] });
  const { id: otherBoard } = await (await send("POST", { ...config, participants: {} })).json();
  const query = (board: string) => items.GET(new Request(itemUrl + "?pipelineId=" + board));
  expect((await query(pipelineId)).status).toBe(403);
  const task = { ...base, pipelineId: otherBoard, kind: "task", taskType: "operational", offerId: null };
  expect((await change("POST", task, { ...task, offerId })).status).toBe(403);
  expect(await (await query(otherBoard)).json()).toEqual([]);
});

it("permite respostas, protege autoria e conserva o tópico após apagar o texto", async () => {
  login(owner);
  const { id: pipelineId } = await (await send("POST", config)).json();
  const task = { action: "create", pipelineId, stageId: config.stages[0].id, title: "Tarefa", kind: "task", taskType: "operational", offerId: null };
  const [{ id }, second] = await (await change("POST", task, task)).json();
  const comment = (method: keyof typeof comments, body?: object, item = id) => comments[method](new Request(
    "http://localhost/api/operations/comments?itemId=" + item,
    { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } },
  ));
  const create = { action: "create", body: "Revisar o roteiro" };
  expect((await comment("POST", { ...create, authorId: member })).status).toBe(400);
  const result = await comment("POST", create);
  expect(result.status).toBe(201);
  const [parent] = (await result.json()).comments;
  const add = { action:"add",title:"Verificar o prazo" };
  const [check] = (await (await comment("POST",add)).json()).checks;
  const finish = {action:"finish",id:check.id,version:1};
  expect((await comment("PATCH",finish,second.id)).status).toBe(409);
  expect((await comment("PATCH",finish)).status).toBe(200);
  expect((await comment("PATCH",finish)).status).toBe(409);
  const react = {action:"react",id:parent.id,emoji:"1f44d",active:true};
  expect((await comment("PATCH",{...react,emoji:"ffffff"})).status).toBe(400);
  expect((await comment("PATCH",react,second.id)).status).toBe(409);
  expect((await comment("PATCH",react)).status).toBe(200);
  expect((await (await comment("PATCH",react)).json()).reactions).toHaveLength(1);
  const edit = { action: "edit", id: parent.id, version: 1, body: "Revisar o texto" };
  expect((await comment("PATCH", edit)).status).toBe(200);
  expect((await comment("PATCH", edit)).status).toBe(409);
  login(member);
  const remove = { action: "delete", id: parent.id, version: 2 };
  expect((await comment("DELETE", remove)).status).toBe(403);
  expect((await comment("PATCH", { ...edit, version: 2 })).status).toBe(403);
  const reply = { ...create, body: "Revisado", parentId: parent.id };
  expect((await comment("POST", reply, second.id)).status).toBe(409);
  expect((await comment("POST", reply)).status).toBe(201);
  login(owner);
  expect((await comment("DELETE", remove)).status).toBe(200);
  const history = await (await comment("GET")).json();
  expect(history.reactions).toEqual([]);
  expect((await comment("PATCH",react)).status).toBe(409);
  expect(history.checks[0]).toMatchObject({done:true,version:2});
  expect((await comment("PATCH",{...finish,action:"reopen",version:2})).status).toBe(200);
  const removed=await (await comment("DELETE",{...finish,action:"remove",version:3})).json();
  expect(removed.checks).toEqual([]);
  expect(removed.checkEvents).toHaveLength(4);
  expect(history.comments[0]).toMatchObject({ body: null, authorId: owner, version: 3 });
  expect(history.comments[1]).toMatchObject({ body: "Revisado", authorId: member, parentId: parent.id });
  expect(history.activity.map((entry: { action: string }) => entry.action)).toEqual(["create", "edit", "reply", "delete"]);
  expect(JSON.stringify(history)).not.toContain("Revisar o texto");
  await send("PATCH", { ...config, id: pipelineId, version: 1, action: "update", participants: {} });
  login(member);
  expect((await comment("GET")).status).toBe(403);
  expect((await comment("POST", create)).status).toBe(403);
  expect((await comment("POST",add)).status).toBe(403);
});

it("guarda bytes privados por tarefa e revalida acesso em listagem, download e remoção", async () => {
  login(owner);
  const { id: pipelineId } = await (await send("POST", config)).json();
  const task = { action: "create", pipelineId, stageId: config.stages[0].id, title: "Roteiro", kind: "task", taskType: "operational", offerId: null };
  const [first, second] = await (await change("POST", task, task)).json();
  const url = "http://localhost/api/operations/attachments?itemId=" + first.id;
  const upload = (body: string | Uint8Array<ArrayBuffer>, name = "Revisão.txt", type = "text/plain") => files.POST(new Request(url, {
    method: "POST", body, headers: { "Content-Type": type, "X-File-Name": encodeURIComponent(name) },
  }));
  expect((await upload("")).status).toBe(400);
  expect((await upload("não é um PDF", "x.pdf", "application/pdf")).status).toBe(415);
  expect((await upload("arquivo", "../arquivo.txt")).status).toBe(400);
  expect((await upload(new Uint8Array(4194305))).status).toBe(413);
  expect(await (await files.GET(new Request(url))).json()).toEqual([]);
  const png = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2r2UAAAAASUVORK5CYII=", "base64"));
  const image = await upload(png, "imagem.png", "image/png");
  expect(image.status).toBe(201);
  const [imageMeta] = await image.json();
  const imageUrl = url + "&id=" + imageMeta.id;
  expect(new Uint8Array(await (await files.GET(new Request(imageUrl))).arrayBuffer())).toEqual(png);
  expect((await change("PATCH", { action: "archive", pipelineId, id: first.id, version: 1 })).status).toBe(200);
  expect((await files.GET(new Request(imageUrl))).status).toBe(200);
  expect((await upload("Bloqueado")).status).toBe(409);
  expect((await files.DELETE(new Request(imageUrl, { method: "DELETE" }))).status).toBe(409);
  expect((await change("PATCH", { action: "restore", pipelineId, id: first.id, version: 2 })).status).toBe(200);
  expect((await files.DELETE(new Request(imageUrl, { method: "DELETE" }))).status).toBe(200);
  const text = "Roteiro de teste\n".repeat(100);
  const uploaded = await upload(text);
  expect(uploaded.status).toBe(201);
  const [meta] = await uploaded.json();
  expect(meta).toMatchObject({ filename: "Revisão.txt", authorId: owner, size: Buffer.byteLength(text) });
  expect(meta.bytes).toBeUndefined();
  const download = url + "&id=" + meta.id;
  const remove = () => files.DELETE(new Request(download, { method: "DELETE" }));
  login(member);
  expect((await files.GET(new Request(download.replace(first.id, second.id)))).status).toBe(403);
  const response = await files.GET(new Request(download));
  expect(response.headers.get("content-disposition")).toContain("attachment; filename*=UTF-8''Revis%C3%A3o.txt");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.text()).toBe(text);
  expect((await remove()).status).toBe(403);
  login(owner);
  await send("PATCH", { ...config, id: pipelineId, version: 1, action: "update", participants: {} });
  login(member);
  expect((await files.GET(new Request(url))).status).toBe(403);
  expect((await files.GET(new Request(download))).status).toBe(403);
  expect((await upload("Envio após revogação")).status).toBe(403);
  login(owner);
  expect(await (await files.GET(new Request(url))).json()).toEqual([meta]);
  expect((await remove()).status).toBe(200);
  expect((await files.GET(new Request(download))).status).toBe(403);
  expect(await (await files.GET(new Request(url))).json()).toEqual([]);
});

it("reverte o anexo integralmente se a gravação falhar", async () => {
  login(owner);
  const { id: pipelineId } = await (await send("POST", config)).json();
  const [{ id }] = await (await change("POST", { action: "create", pipelineId, stageId: config.stages[0].id,
    title: "Arquivo", kind: "task", taskType: "operational", offerId: null })).json();
  const url = "http://localhost/api/operations/attachments?itemId=" + id;
  await db.exec(`reset role;
    create function pg_temp.fail_attachment() returns trigger language plpgsql as $$
    begin raise exception 'Falha injetada'; end $$;
    create trigger fail_attachment after insert on app_private.work_attachments for each row execute function pg_temp.fail_attachment();
    set role service_role;`);
  try {
    const response = await files.POST(new Request(url, {
      method: "POST", body: "Texto válido", headers: { "Content-Type": "text/plain", "X-File-Name": "texto.txt" },
    }));
    expect(response.status).toBe(503);
    expect(await (await files.GET(new Request(url))).json()).toEqual([]);
  } finally {
    await db.exec("reset role; drop trigger fail_attachment on app_private.work_attachments; set role service_role;");
  }
});

it("valida campos por esteira, protege valores arquivados e mantém histórico", async () => {
  login(owner);
  const tags = { id: crypto.randomUUID(), title: "Canal", type: "tags", options: ["Meta", "Busca"] };
  const editor = { id: crypto.randomUUID(), title: "Editor", type: "person", options: [] };
  const link = { id: crypto.randomUUID(), title: "Link", type: "url", options: [] };
  const category = { ...tags, id: crypto.randomUUID(), title: "Origem", type: "category" };
  const empty = { ...category, id: crypto.randomUUID(), title: "Produto", options: [] };
  const emptyTags = { ...tags, id: crypto.randomUUID(), title: "Canais", options: [] };
  const properties = [tags, editor, link, category, empty, emptyTags];
  expect((await send("POST", { ...config, properties: [{ ...editor, options: ["Inválida"] }] })).status).toBe(400);
  expect((await send("POST", { ...config, properties: [tags, tags] })).status).toBe(400);
  const { id: pipelineId } = await (await send("POST", { ...config, properties })).json();
  login(member);
  const base = { action: "create", kind: "product", title: "Teste", pipelineId, stageId: config.stages[0].id };
  const create = (key: string, ...values: string[]) => change("POST", { ...base, properties: { [key]: values } });
  expect((await create(emptyTags.id, "Não cadastrado")).status).toBe(400);
  expect((await create(empty.id, "Não cadastrado")).status).toBe(400);
  expect((await create(tags.id, "Outro")).status).toBe(400);
  expect((await create(editor.id, crypto.randomUUID())).status).toBe(403);
  expect((await create(editor.id, "inexistente")).status).toBe(400);
  expect((await create(link.id, "javascript:alert(1)")).status).toBe(400);
  expect((await create(category.id, "Meta", "Busca")).status).toBe(400);
  expect((await create(crypto.randomUUID(), "Meta")).status).toBe(409);
  const values = { [tags.id]: tags.options, [editor.id]: [owner, member], [link.id]: ["https://example.org/"] };
  const [{ id }] = await (await change("POST", { ...base, properties: values })).json();
  const update = { ...config, id: pipelineId, version: 1, properties: [] };
  expect((await send("PATCH", { ...update, action: "update" })).status).toBe(403);
  login(owner);
  expect((await change("PATCH", { ...base, action: "update", id, version: 1 })).status).toBe(200);
  expect((await change("PATCH", { action: "archive", pipelineId, id, version: 2 })).status).toBe(200);
  const read = await items.GET(new Request(itemUrl + "?pipelineId=" + pipelineId + "&id=" + id));
  const [row] = await read.json();
  expect(row.properties).toEqual(values);
  expect(row.events[1].snapshot.properties).toEqual(values);
  expect((await send("PATCH", { ...update, action: "update" })).status).toBe(409);
  expect((await send("PATCH", { ...update, action: "update", properties: [{ ...tags, options: ["Meta"] }, editor, link] })).status).toBe(409);
  expect((await send("PATCH", { ...update, action: "update", properties: [{ ...tags, title: "Mídia" }, editor, link] })).status).toBe(200);
});

it("conclui Copy e Vídeo atomicamente, muda o modo sem duplicar e preserva os campos da VSL", async () => {
  login(owner);
  const stages = [...config.stages, { id: crypto.randomUUID(), title: "Concluída", completed: true }];
  const field = (title: string, type: string, options: string[] = []) => ({ id: crypto.randomUUID(), title, type, options });
  const product = field("Produto", "category", ["Um","Dois"]);
  const link = field("Fonte","url");
  const blank = field("Área","person");
  const copy = { ...config, stages, title:"Copywriting", properties:[product,link,blank,field("Rótulo","category")] };
  const {id:pipelineId} = await (await send("POST",copy)).json();
  const base = {pipelineId,stageId:stages[0].id, action:"create"};
  const [{id:offerId}] = await (await change("POST",{...base,kind:"offer",title:"Oferta",productId:null})).json();
  const task = {...base, title:"Leva teste", kind:"task", taskType:"creative_batch", offerId, assigneeId:owner,properties:{[product.id]:["Um"]}};
  const [parent] = await (await change("POST",task)).json();
  const piece = {...task,title:"Peça",taskType:"creative",properties:{[product.id]:["Dois"]}};
  const [a,b,c] = await (await change("POST", ...["A","B","C"].map(title=>({...piece,title,parentId:parent.id})))).json();
  const done = {action:"update",stageId:stages[1].id};
  const read = async (id:string) => (await items.GET(new Request(itemUrl+"?pipelineId="+id))).json() as Promise<import("@/lib/contracts/mappers").WorkItem[]>;
  const board = async (id:string) => (await (await GET(new Request(url+"?id="+id))).json()).pipelines[0];
  expect((await board(pipelineId)).editingMode).toBe("batch");
  expect((await change("PATCH",{...piece,...a,...done,title:"A"})).status).toBe(200);
  expect((await change("PATCH",{...task,...parent,...done})).status).toBe(422);
  expect((await read(pipelineId)).find(i=>i.id===parent.id)?.version).toBe(1);
  const destProduct=field("PRÓDUTO","category",["Existente"]);
  const video = {...config, title:"Vídeo",stages,properties:[destProduct,field("Fonte","person"),field("Rótulo","category")],participants:{}};
  const {id:dest}=await (await send("POST",video)).json();
  login(member);
  expect((await change("PATCH",{...task,...parent,...done})).status).toBe(403);
  login(owner);
  const mode = (editingMode:string,version:number)=>send("PATCH",{...copy,id:pipelineId,action:"update",editingMode,version});
  expect((await mode("individual",1)).status).toBe(200);
  expect((await change("PATCH",{...piece,...b,...done,title:"B"})).status).toBe(200);
  expect(await read(dest)).toHaveLength(1);
  expect((await mode("batch",2)).status).toBe(200);
  expect((await change("PATCH",{...task,...parent,...done})).status).toBe(200);
  const rows=await read(dest);
  expect(rows).toHaveLength(4);
  const group=rows.find(i=>i.title===task.title)!;
  expect(rows.find(i=>i.title==="B")?.parentId).toBeNull();
  expect(rows.filter(i=>i.parentId===group.id)).toHaveLength(2);
  expect(rows.find(i=>i.title==="C")?.properties[destProduct.id]).toEqual(["Dois"]);
  expect((await board(dest)).properties[0].options).toEqual(["Existente","Um","Dois"]);
  expect((await read(pipelineId)).find(i=>i.id===c.id)?.stageId).toBe(stages[1].id);
  const editGroup={...task,properties:group.properties,pipelineId:dest,id:group.id,version:group.version,...done};
  expect((await change("PATCH",editGroup)).status).toBe(200);
  expect((await read(dest)).filter(i=>i.stageId===stages[1].id)).toHaveLength(3);
  const back=rows.find(i=>i.title==="C")!;
  expect((await change("PATCH",{action:"return",pipelineId:dest,id:back.id,version:2,reason:"Rever"})).status).toBe(200);
  expect((await change("PATCH",{...piece,...c,...done,version:3,title:"C",description:"Correção"})).status).toBe(200);
  expect((await read(dest)).find(i=>i.id===back.id)).toMatchObject({description:"Correção",stageId:stages[0].id,transfer:{returned:false}});
  expect((await change("PATCH",{...task,...parent,version:3,...done})).status).toBe(409);
  expect((await change("PATCH",{...task,...parent,action:"update",version:2})).status).toBe(200);
  expect((await change("PATCH",{...task,...parent,...done,version:3})).status).toBe(200);
  expect(await read(dest)).toHaveLength(4);
  const vsl={...task,title:"Filme",taskType:"vsl",stageId:done.stageId,properties:{[link.id]:["https://example.org/roteiro"]}};
  expect((await change("POST",vsl)).status).toBe(201);
  const saved=await board(dest);
  expect(saved.properties.find((v:{title:string})=>v.title==="Rótulo").options).toEqual([]);
  const f=saved.properties.find((v:{title:string})=>v.title==="Fonte (VSL)");
  expect(saved.properties.map((v:{title:string})=>v.title)).toContain("Área");
  expect((await read(dest)).find(i=>i.title==="Oferta - Filme")?.properties[f.id]).toEqual(["https://example.org/roteiro"]);
  const large = {...task, title:"Leva 500",brief:{batch:7,firstAd:100,bodies:100,hooks:5}};
  expect((await change("POST",{...large,brief:{...large.brief,bodies:101}})).status).toBe(400);
  const nested={...piece,parentId:c.id};
  expect((await change("POST",nested)).status).toBe(400);
  const batch=await (await change("POST",large)).json();
  expect(batch).toHaveLength(501);
  expect((await change("PATCH",{...task,...done,...batch[0],title:large.title})).status).toBe(200);
  const all=await read(dest);
  const parentVideo=all.find(i=>i.title===large.title)!;
  expect(all.filter(row=>row.parentId===parentVideo.id)).toHaveLength(500);
  const conflict={...large,brief:{...large.brief,batch:8,firstAd:1}};
  expect((await change("POST",conflict)).status).toBe(409);
  expect((await read(pipelineId)).some(r=>r.batch===8)).toBe(false);
  for(const id of [pipelineId,dest]){
    const {version,stages,properties,participants,title}=await board(id);
    expect((await send("PATCH",{action:"update",id,version,stages,properties,participants,title:title+" anterior"})).status).toBe(200);
  }
},30000);

it("envia 2 + 8 peças, repete sem duplicar e preserva o par após devolução", async () => {
  login(owner);
  const done = { id: crypto.randomUUID(), title: "Concluída", completed: true };
  const stages = [...config.stages, done];
  const pipeline = async (title: string) => (await (await send("POST", { ...config, title, stages })).json()).id;
  const pipelineId = await pipeline("Copy");
  const destination = await pipeline("Vídeo");
  const base = { action: "create", pipelineId, stageId: stages[0].id };
  const [{ id: offerId }] = await (await change("POST", { ...base, title: "Oferta", kind: "offer", productId: null })).json();
  const task = { ...base, kind: "task", offerId, assigneeId: member };
  const [{ id: parentId }] = await (await change("POST", { ...task, taskType: "creative_batch", title: "Leva" })).json();
  const pieces = Array.from({ length: 10 }, (_, i) => ({ ...task, parentId, taskType: "creative", title: "Peça " + i }));
  const receipts: { id: string; version: number }[] = await (await change("POST", ...pieces)).json();
  const commands = receipts.map(item => ({ ...item, action: "send", pipelineId, destination }));
  const read = async (board: string, id?: string) => (await items.GET(new Request(itemUrl + "?pipelineId=" + board + (id ? "&id=" + id : "")))).json();
  const first = await change("PATCH", commands[0]);
  expect(first.status).toBe(200);
  const [video] = await first.json();
  expect((await change("PATCH", commands[1])).status).toBe(200);
  expect((await change("PATCH", commands[2], { ...commands[3], destination: crypto.randomUUID() })).status).toBe(403);
  expect(await read(destination)).toHaveLength(2);
  expect(await (await change("PATCH", ...commands)).json()).toHaveLength(8);
  expect(await (await change("PATCH", ...commands)).json()).toEqual([]);
  expect(await read(destination)).toHaveLength(10);
  login(member);
  const back = { ...video, pipelineId: destination, action: "return", reason: "Revisar abertura" };
  expect((await change("PATCH", back)).status).toBe(200);
  expect(await (await change("PATCH", back)).json()).toEqual([]);
  const [copy] = await read(pipelineId, commands[0].id);
  expect(copy).toMatchObject({ version: 3, stageId: base.stageId, transfer: { returned: true, counterpart: video.id } });
  expect((await change("PATCH", commands[0])).status).toBe(409);
  login(owner);
  expect(await (await change("PATCH", { ...commands[0], version: 3 })).json()).toEqual([{ id: video.id, version: 3 }]);
  const [updated] = await read(pipelineId, copy.id);
  login(member);
  const [edited] = await read(destination, video.id);
  expect(edited.transfer.history).toEqual(updated.transfer.history);
  expect(edited.transfer.history).toHaveLength(3);
  expect(edited.transfer.history[1]).toMatchObject({ reason: back.reason, actorId: member });
  expect(edited.offerId).toBe(offerId);
  expect(await read(destination)).toHaveLength(10);
  expect((await change("PATCH", { ...pieces[0], parentId: undefined, action: "update", id: video.id,
    pipelineId: destination, version: 3, offerId: null })).status).toBe(409);
});

it("versiona a regra compartilhada e cria a leva inteira ou nenhuma peça", async () => {
  const publish = (version: number, rules: object) => PUT(new Request("http://localhost/api/operations/names", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version, rules }),
  }));
  const rules = Object.fromEntries((["creative_batch", "creative", "vsl"] as const)
    .map(type => [type, { ...example(type), active: true }]));
  login(member);
  expect((await publish(0, rules)).status).toBe(403);
  login(owner);
  expect((await publish(0, { vsl: rules.creative })).status).toBe(400);
  expect(await (await publish(0, rules)).json()).toEqual({ version: 1 });
  expect((await publish(0, {})).status).toBe(409);
  const { id: pipelineId } = await (await send("POST", config)).json();
  login(member);
  const base = { action: "create", pipelineId, stageId: config.stages[0].id };
  const [{ id: productId }] = await (await change("POST", { ...base, kind: "product", title: "Essencial" })).json();
  const [{ id: offerId }] = await (await change("POST", { ...base, kind: "offer", productId, title: "Atlas", code: "ATL" })).json();
  const task = { ...base, kind: "task", taskType: "creative_batch", title: "Abertura", offerId, assigneeId: owner };
  const brief = { firstAd: 10, batch: 7, bodies: 2, hooks: 5 };
  const create = (values: object) => change("POST", { ...task, brief: { ...brief, ...values } });
  expect((await create({ hooks: 251 })).status).toBe(400);
  const generated = await create({});
  expect(generated.status).toBe(201);
  const receipts = await generated.json();
  expect(receipts).toHaveLength(11);
  expect((await create({ batch: 8, firstAd: 9 })).status).toBe(409);
  const read = async () => (await items.GET(new Request(itemUrl + "?pipelineId=" + pipelineId))).json();
  const rows = await read();
  expect(rows).toHaveLength(13);
  expect(rows[2]).toMatchObject({ title: "[ATL] [Leva 07]", namingVersion: 1, batch: 7 });
  expect(rows[12]).toMatchObject({ title: "ATLAD11H05", parentId: receipts[0].id, offerId, hook: 5, ad: 11 });
  expect((await change("POST", { ...task, taskType: "vsl" })).status).toBe(201);
  expect((await read()).at(-1).title).toBe("ATL - Essencial - Abertura");
  login(owner);
  const field = (field:string) => ({kind:"field",field,format:"original",width:2});
  const creative = { target:"creative",active:true,blocks:[
    field("productCode"),field("batch"),field("offerCode"),field("ad"),field("hook"),
  ]};
  expect((await publish(1, {creative,mother:{...example("mother"),active:true}})).status).toBe(200);
  const child = { ...task, taskType:"creative", parentId:receipts[0].id, ad:12, hook:1,
    namingValues:{productCode:"ESS",batch:"8",offerCode:"OUT"} };
  expect((await change("POST",{...child,parentId:null})).status).toBe(400);
  expect((await change("POST",{...child,namingValues:{batch:"0"}})).status).toBe(400);
  expect((await change("POST",{...child,taskType:"vsl",ad:undefined,hook:undefined})).status).toBe(400);
  expect((await change("POST",child)).status).toBe(201);
  expect((await read()).find((row:{ad:number})=>row.ad===12)).toMatchObject({
    title:"ESS07ATL1201", parentId:receipts[0].id, namingVersion:2, ad:12, hook:1,
  });
  expect((await change("POST",child)).status).toBe(409);
  const piece = { ...task, taskType:"creative", parentId:receipts[0].id, title:"Variação livre", manualTitle:true };
  expect((await change("POST",{...piece,parentId:null})).status).toBe(400);
  expect((await change("POST",{...piece,parentId:receipts[1].id})).status).toBe(400);
  expect((await change("POST",{...piece,ad:13,hook:1})).status).toBe(400);
  expect((await change("POST",{...piece,namingValues:{batch:"1"}})).status).toBe(400);
  expect((await change("POST",piece)).status).toBe(201);
  expect((await read()).find((row:{title:string})=>row.title===piece.title)).toMatchObject({
    taskType:"creative", parentId:receipts[0].id, offerId, ad:null, hook:null,
  });
  const manual = {...task,taskType:"operational",parentId:receipts[0].id,title:"Texto livre"};
  expect((await change("POST",manual)).status).toBe(201);
  expect((await read()).some((row:{title:string})=>row.title==="Texto livre")).toBe(true);
  expect((await publish(2, {})).status).toBe(200);
  expect((await read())[2].title).toBe("[ATL] [Leva 07]");
});

it("isola a evolução, mede conclusão e exige autorização individual por etapa", async () => {
  const endpoint = "http://localhost/api/operations/evolution";
  const read = () => evolution.GET(new Request(endpoint));
  login(owner);
  const scope = (await read()).headers.get("X-Evolution-Scope")!;
  const post = (revision: number, command: unknown, expected: string | null = scope) => evolution.POST(new Request(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json", ...(expected === null ? {} : {"X-Evolution-Scope": expected}) }, body: JSON.stringify({ revision, command }),
  }));
  login(member);
  expect((await read()).status).toBe(403);
  login(owner);
  await expect(db.query("select app_private.company_evolution($1,$2,$3)", [crypto.randomUUID(),owner,{}]))
    .rejects.toMatchObject({ code: "PT403" });
  const done = { id: crypto.randomUUID(), title: "Entregue", completed: true };
  const { id: pipelineId } = await (await send("POST", { ...config, title: "Copywriting", stages: [...config.stages,done] })).json();
  const base = { action: "create", pipelineId, stageId: done.id };
  const [{ id: offer }] = await (await change("POST", { ...base, kind: "offer", title: "Produto", productId: null })).json();
  expect((await change("POST", { ...base, kind: "task", taskType: "operational", title: "Texto", offerId: offer })).status).toBe(201);
  expect(await (await read()).json()).toMatchObject({ revision: 0, periods: expect.arrayContaining([expect.objectContaining({process:"Copy",volume:1})]) });
  const decision = { action: "decision", issue: "Relato isolado", evidence: "Solicitação", method: null, result: "Esclarecimento solicitado" };
  expect(scope).toMatch(/^[a-f0-9]{64}$/);
  const calls = state.rpc.mock.calls.length;
  for (const stale of [null, "inválido", "f".repeat(64)]) {
    expect((await post(0,decision,stale)).status).toBe(403);
    expect((await post(0,{action:"publishGuide"},stale)).status).toBe(403);
  }
  const mismatch = await evolution.GET(new Request(endpoint,{headers:{"X-Evolution-Scope":"e".repeat(64)}}));
  expect(mismatch.status).toBe(403);
  expect(mismatch.headers.has("X-Evolution-Scope")).toBe(false);
  expect(state.rpc).toHaveBeenCalledTimes(calls);
  expect((await post(0,{...decision,result:"Aprovada"})).status).toBe(400);
  expect((await post(0,decision)).status).toBe(200);
  expect((await post(0,decision)).status).toBe(409);
  const start = { action:"start", offer, recipient:member, budget:1 };
  expect((await post(1,{...start,recipient:crypto.randomUUID()})).status).toBe(403);
  expect((await post(1,{...start,step:2})).status).toBe(400);
  expect((await post(1,start)).status).toBe(200);
  const execute = {action:"execute"};
  const grant = {action:"grant", seconds:300};
  expect((await post(2,execute)).status).toBe(409);
  expect((await post(2,grant)).status).toBe(200);
  expect((await post(3,{action:"revoke"})).status).toBe(200);
  expect((await post(4,execute)).status).toBe(409);
  expect((await post(4,grant)).status).toBe(200);
  const guide = { action:"publishGuide" };
  const before = await (await read()).json();
  expect(before.guideSimulatedAt).toBeNull();
  login(member);
  expect((await post(5,guide)).status).toBe(403);
  login(owner);
  expect((await post(4,guide)).status).toBe(409);
  expect((await post(5,{...guide,organization_id:org})).status).toBe(400);
  const published = await (await post(5,guide)).json();
  expect(published).toEqual({...before,guideSimulatedAt:expect.any(String)});
  expect(await (await post(5,guide)).json()).toEqual(published);
  expect(await (await read()).json()).toEqual(published);
  await expect(db.query("select app_private.evolution_workspace($1,$2,$3)", [crypto.randomUUID(),owner,{action:"publishGuide",revision:0}]))
    .rejects.toMatchObject({ code: "PT403" });
  expect((await (await post(5,execute)).json()).history.at(-1).entry).toMatchObject({step:1,spent:1});
  expect((await post(6,grant)).status).toBe(409);
  expect((await post(6,execute)).status).toBe(409);
  expect((await (await read()).json()).revision).toBe(6);
  const [{ id: another }] = await (await change("POST", { ...base, kind:"offer", title:"Outro produto", productId:null })).json();
  const edit = { action:"edit", recipient:member, budget:5 };
  expect((await (await post(6,edit)).json()).history.at(-1).entry).toMatchObject({offer,step:1,spent:1});
  expect((await post(7,grant)).status).toBe(200);
  expect((await post(8,{...edit,offer:another,step:2})).status).toBe(400);
  expect((await post(8,{...edit,offer:another,budget:0})).status).toBe(409);
  expect((await post(8,{...edit,offer:crypto.randomUUID()})).status).toBe(403);
  const switched = await (await post(8,{...edit,offer:another})).json();
  expect(switched.history.at(-1).entry).toMatchObject({offer:another,step:0,spent:1,expires:null});
  expect((await post(8,execute)).status).toBe(409);
  expect((await post(9,execute)).status).toBe(409);
  expect((await post(9,grant)).status).toBe(200);
  expect((await (await post(10,execute)).json()).history.at(-1).entry).toMatchObject({offer:another,step:1,spent:2});
});

it("o portfólio só reúne decisões das tarefas e ofertas visíveis",async()=>{
  login(owner);
  const {id:pipelineId}=await (await send("POST",{...config,title:"Vitrine"})).json();
  const {id:privateId}=await (await send("POST",{...config,title:"Suporte",participants:{}})).json();
  const base={action:"create",pipelineId,stageId:config.stages[0].id};
  const [{id:offerId}]=await (await change("POST",{...base,kind:"offer",title:"Serviço",productId:null})).json();
  const [{id}]=await (await change("POST",{...base,pipelineId:privateId,kind:"task",taskType:"operational",title:"Teste",offerId})).json();
  for(const body of ["[Decisão] Prosseguir","Comentário comum"]){
    const response=await comments.POST(new Request("http://localhost/api/operations/comments?itemId="+id,{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"create",body}),
    }));
    expect(response.status).toBe(201);
  }
  const read=(query:string)=>portfolio.GET(new Request("http://localhost/api/operations/portfolio?"+query));
  const workspace = (extra="")=>GET(new Request(url+"?include=items"+extra));
  expect((await workspace("&include=items")).status).toBe(400);
  expect((await (await workspace("&id="+privateId)).json()).rows).toMatchObject([{id,events:[]}]);
  const list="pipelineId="+pipelineId;
  const detail=list+"&offerId="+offerId;
  expect((await read(list+"&"+list)).status).toBe(400);
  expect(await (await read(list)).json()).toMatchObject({tasks:[{id}],decisions:[]});
  expect(await (await read(detail)).json()).toMatchObject({tasks:[{id}],decisions:[{itemId:id,body:"[Decisão] Prosseguir"}]});
  login(member);
  expect((await workspace("&id="+privateId)).status).toBe(403);
  const visible=await (await workspace()).json();
  expect(visible.rows).toEqual(expect.arrayContaining([expect.objectContaining({id:offerId})]));
  expect(visible.rows.some((row:{id:string})=>row.id===id)).toBe(false);
  expect(await (await read(detail)).json()).toMatchObject({owner:false,tasks:[],decisions:[]});
  expect((await read("pipelineId="+privateId)).status).toBe(403);
  expect((await read(list+"&offerId="+id)).status).toBe(403);
});

it("salva squads por empresa, recusa não donos e revisões vencidas",async()=>{
 const squads=await import("@/app/api/operations/squads/route");
 const path="http://localhost/api/operations/squads";
 const read=()=>squads.GET(new Request(path));
 const write=(body:object,key=scope)=>squads.PUT(new Request(path,{method:"PUT",headers:{"Content-Type":"application/json","X-Squad-Scope":key},body:JSON.stringify(body)}));
 login(owner);
 const response=await read();
 const scope=response.headers.get("X-Squad-Scope")!;
 const initial=await response.json();
 expect((await write(initial,"outro")).status).toBe(409);
 expect(initial.revision).toBe(0);
 initial.board.tribes.push({id:"a",name:"Teste"});
 expect((await write(initial)).status).toBe(200);
 expect((await write(initial)).status).toBe(409);
 expect(await (await read()).json()).toEqual({...initial,revision:1});
 expect((await write({...initial,revision:1,board:{...initial.board,squads:[{id:"s",tribeId:"x",name:"Time",charter:""}]}})).status).toBe(400);
 const board={...initial.board,squads:[{id:"s",tribeId:"a",name:"Equipe",charter:""}],assignments:[{personId:"T2/U1",squadId:"s",chapterId:null}]};
 expect((await write({revision:1,board})).status).toBe(400);
 board.assignments[0].personId="T1/U1";
 expect((await write({revision:1,board})).status).toBe(200);
 login(member);
 expect((await read()).status).toBe(403);
 expect((await write({...initial,revision:1})).status).toBe(403);
});

it("propaga campos da leva sem desfazer exceções e preserva a ordem dos recibos", async () => {
  login(owner);
  const field = (title:string, type:string, options:string[]=[]) => ({id:crypto.randomUUID(),title,type,options});
  const channel=field("Canal","tags",["A","B"]);
  const country=field("País","category",["BR","PT"]);
  const editor=field("Editor","person");
  const copy=field("Link Copy","url");
  const video=field("Link Vídeo","url");
  const {id:pipelineId}=await (await send("POST",{...config,title:"Herança",properties:[channel,country,editor,copy,video]})).json();
  const properties={
    [channel.id]:["A"],[country.id]:["BR"],[editor.id]:[owner],
    [copy.id]:["https://example.org/copy"],[video.id]:["https://example.org/mae"],
  };
  const base={pipelineId,stageId:config.stages[0].id,kind:"task",offerId:null,assigneeId:owner};
  const batch={...base,title:"Lote",taskType:"creative_batch",properties};
  const [parent]=await (await change("POST",{...batch,action:"create"})).json();
  const child={...base,taskType:"creative",title:"Individual"};
  const [a,b,c]=await (await change("POST",...["Individual","Comum","Livre"].map((title,i)=>({
    ...child,action:"create",parentId:parent.id,title,taskType:i===2?"operational":"creative",
  })))).json();
  async function read(id:string) {
    return (await (await items.GET(new Request(itemUrl+"?pipelineId="+pipelineId+"&id="+id))).json())[0];
  }
  const inherited={ [channel.id]:["A"],[country.id]:["BR"],[editor.id]:[owner],[copy.id]:properties[copy.id] };
  expect((await read(a.id)).properties).toEqual(inherited);
  expect((await read(c.id)).properties).toEqual({});
  const custom={...inherited,[country.id]:["PT"],[video.id]:["https://example.org/peca"]};
  delete custom[copy.id];
  const first={...child,...a,action:"update",properties:custom};
  expect((await change("PATCH",first)).status).toBe(200);
  const next={...batch,...parent,action:"update",assigneeId:member,
    properties:{...properties,[channel.id]:["B"],[editor.id]:[member],[country.id]:["PT"]}};
  const edited=await change("PATCH",{...first,version:2,title:"Novo"},next);
  expect(await edited.json()).toEqual([{id:a.id,version:3},{id:parent.id,version:2}]);
  const updated={...custom,[channel.id]:["B"],[editor.id]:[member]};
  expect(await read(a.id)).toMatchObject({properties:updated,assigneeId:member});
  expect(await read(b.id)).toMatchObject({version:2,assigneeId:member});
  expect((await read(b.id)).events).toHaveLength(2);
  expect((await change("PATCH",{...child,...b,action:"update"})).status).toBe(409);
  expect((await change("PATCH",{...batch,...parent,action:"update",version:2})).status).toBe(200);
  expect((await read(a.id)).properties).toEqual(custom);
  expect((await read(b.id)).properties).toEqual(inherited);
  expect(await read(c.id)).toMatchObject({version:1,properties:{},assigneeId:owner});
  expect((await change("PATCH",{action:"archive",pipelineId,id:a.id,version:4})).status).toBe(200);
  expect((await change("PATCH",{...next,version:3})).status).toBe(200);
  expect(await read(a.id)).toMatchObject({version:5,archived:true,properties:custom});
  expect((await change("PATCH",{action:"restore",pipelineId,id:a.id,version:5})).status).toBe(200);
  expect(await read(a.id)).toMatchObject({version:6,archived:false,properties:updated,assigneeId:member});
  const access=await db.query("select has_table_privilege('authenticated','app_private.work_creative_overrides','select') allowed");
  expect(access.rows).toEqual([{allowed:false}]);
});

it("prioriza as mães da oferta e aceita complementos só em tarefas raiz elegíveis", async()=>{
  login(owner);
  const channel=crypto.randomUUID(), country=crypto.randomUUID(), link=crypto.randomUUID();
  const properties=[
    {id:channel,title:"Canal",type:"tags",options:["A","B","C"]},
    {id:country,title:"País",type:"category",options:["BR","PT"]},
    {id:link,title:"Link Copy",type:"url",options:[]},
  ];
  const {id:pipelineId}=await (await send("POST",{...config,title:"Origem das etiquetas",properties})).json();
  const base={action:"create",pipelineId,stageId:config.stages[0].id};
  const offer={...base,kind:"offer",productId:null};
  const [first,second]=await (await change("POST",{...offer,title:"Vale"},{...offer,title:"Oeste"})).json();
  const task={...base,kind:"task",taskType:"operational",title:"Início",offerId:first.id,assigneeId:owner};
  const mother={...task,taskType:"mother"};
  const newOffer={title:"Rio",productId:null};
  for(const invalid of [{...mother,assigneeId:null},{...mother,offerId:null},{...mother,newOffer},
    {...task,newOffer,offerId:null},{...mother,namingValues:{batch:"7"}},{...mother,namingValues:{owner:"Ana"}}]) {
    expect((await change("POST",invalid)).status).toBe(400);
  }
  const [simple,hidden]=await (await change("POST",
    {...task,properties:{[channel]:["A"],[country]:["BR"],[link]:["https://example.org/texto"]}},
    {...task,properties:{[channel]:["C"]}},
    {...task,offerId:second.id,properties:{[channel]:["C"]}},
    {...mother,properties:{[channel]:["B","A"],[country]:["PT"]}})).json();
  expect((await change("PATCH",{...hidden,pipelineId,action:"archive"})).status).toBe(200);
  expect((await change("POST",{...task,parentId:simple.id,properties:{[channel]:["C"]}})).status).toBe(201);
  const [inherited,empty,batch]=await (await change("POST",mother,{...mother,properties:{}},{...task,taskType:"creative_batch"})).json();
  const read=async (id:string)=>(await (await items.GET(new Request(itemUrl+"?pipelineId="+pipelineId+"&id="+id))).json())[0];
  expect((await read(inherited.id)).properties).toEqual({[channel]:["B","A"],[country]:["PT"]});
  expect((await read(empty.id)).properties).toEqual({});
  expect((await read(batch.id)).properties).toEqual({});
  const {naming}=await (await GET(new Request(url))).json();
  const publish=(version:number,rules:object)=>PUT(new Request(url,{method:"PUT",body:JSON.stringify({version,rules}),headers:{"Content-Type":"application/json"}}));
  const rule={...example("vsl"),target:"mother",active:true};
  const response=await publish(naming.version,{mother:rule});
  expect(response.status).toBe(200);
  const {version}=await response.json();
  try {
    const namingValues={offerCode:"VLE",product:"Guia"};
    for(const entry of [task,mother]){
      const [created]=await (await change("POST",{...entry,namingValues})).json();
      expect((await read(created.id)).title).toBe("VLE - Guia - Início");
    }
    expect((await change("POST",{...task,parentId:simple.id,namingValues})).status).toBe(400);
    expect((await read(first.id)).code).toBeNull();
  } finally {
    expect((await publish(version,naming.rules)).status).toBe(200);
  }
});

const planCases = [
  "direto", "retomar antes da consulta", "retomar após consulta", "retomar após preparo",
  "negar e reautorizar", "trocar destinatário e reautorizar",
  "revogar", "cancelar", "trocar destinatário", "expirar", "esgotar orçamento", "remover acesso",
] as const;

it.each(planCases)("plano pareado · %s", async scenario => {
  login(owner);
  await db.exec("begin");
  try {
    const endpoint = "http://localhost/api/operations/evolution";
    const readPlan = async () => evolutionData.parse(await (await evolution.GET(new Request(endpoint))).json());
    const scope = (await evolution.GET(new Request(endpoint))).headers.get("X-Evolution-Scope")!;
    let data = await readPlan();
    const write = async (command: EvolutionCommand, expected = 200, revision = data.revision) => {
      const response = await evolution.POST(new Request(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Evolution-Scope":scope }, body: JSON.stringify({ revision,command }),
      }));
      expect(response.status, command.action).toBe(expected);
      if (expected === 200) data = evolutionData.parse(await response.json());
    };
    const previous = currentPlan(data);
    if (previous && ["Ativo","Pausado"].includes(previous.status)) await write({action:"cancel"});
    const { id: pipelineId } = await (await send("POST",{...config,title:"Piloto"})).json();
    const [{ id: offer }] = await (await change("POST", {
      pipelineId, stageId:config.stages[0].id, action:"create",kind:"offer",title:"Horizonte Pro",productId:null,
    })).json();
    const initial = data.revision;
    const budget = scenario === "esgotar orçamento" ? 1 : 5;
    let demo = {...newPlan(),budget};
    await write({action:"start",offer,recipient:member,budget});
    const attempt = {action:"execute"} as const;
    async function approve() {
      await write({action:"grant",seconds:900});
      demo = logPlan(demo,"Permitir uma vez",{
        grant:{action:proposal(demo).key,until:currentPlan(data)!.expires!},
      },Date.now());
    }
    async function interrupt(action:"pause"|"deny") {
      await write({action});
      demo=logPlan(demo,action,{status:"Pausado"},Date.now());
      data=await readPlan();
      demo=structuredClone(demo);
      expect(currentPlan(data)).toMatchObject({status:"Pausado",step:demo.step,spent:demo.spent,expires:null});
      await write({action:"resume"});
      demo=logPlan(demo,"Retomar",{status:"Ativo"},Date.now());
      await write(attempt,409);
      expect(execute(demo,Date.now())).toMatchObject({step:demo.step,spent:demo.spent});
    }
    const pauseAt=["retomar antes da consulta","retomar após consulta","retomar após preparo"].indexOf(scenario);
    const blocked = ["revogar","cancelar","trocar destinatário","expirar","esgotar orçamento","remover acesso"].includes(scenario);
    const expectedSteps = scenario==="esgotar orçamento"?1:blocked?2:3;
    for (let step=0;step<3;step++) {
      if (step===pauseAt) await interrupt("pause");
      if (step===1 && scenario==="negar e reautorizar") await interrupt("deny");
      if (step===expectedSteps && scenario==="esgotar orçamento") {
        expect(blockReason(demo,Date.now())).toBe("Orçamento insuficiente");
        expect(execute(demo,Date.now())).toMatchObject({step:1,spent:1});
        await write({action:"grant",seconds:900},409);
        await write(attempt,409);
        break;
      }
      await approve();
      if (step===2) {
        if (scenario.startsWith("trocar destinatário")) {
          await write({action:"edit",recipient:owner,budget});
          demo=logPlan(demo,"Alterar destino",{recipient:"Rafael · Vídeo"},Date.now());
          if (!blocked) {
            await write(attempt,409);
            expect(blockReason(demo,Date.now())).toBe("Aguardando autorização");
            await approve();
          }
        } else if (scenario==="revogar" || scenario==="cancelar") {
          await write({action:scenario==="revogar"?"revoke":"cancel"});
          demo=logPlan(demo,scenario,scenario==="cancelar"?{status:"Cancelado"}:{},Date.now());
        } else if (scenario==="remover acesso") {
          await db.exec("reset role");
          await db.query("delete from public.organization_members where organization_id=$1 and user_id=$2",[org,member]);
          await db.exec("set role service_role");
          demo=logPlan(demo,scenario,{access:false},Date.now());
        }
      }
      const revision=data.revision;
      if (step===expectedSteps) {
        const now=scenario==="expirar"?Date.parse(demo.grant!.until):Date.now();
        expect(execute(demo,now)).toMatchObject({step,spent:demo.spent});
        const clock=vi.spyOn(Date,"now").mockReturnValue(now);
        await db.exec("savepoint blocked");
        try {
          await write(attempt,scenario==="remover acesso"?403:409);
          if (scenario === "remover acesso") await db.exec("rollback to savepoint blocked");
          expect((await readPlan()).history).toEqual(data.history);
        } finally { clock.mockRestore(); }
        break;
      }
      demo=execute(demo,Date.now());
      await write(attempt);
      await write(attempt,409,revision);
      data=await readPlan();
      expect(currentPlan(data)).toMatchObject({step:step+1,status:demo.status,spent:demo.spent,expires:null});
      expect(execute(demo,Date.now())).toMatchObject({step:step+1,spent:demo.spent});
    }
    const persisted=await readPlan();
    expect(persisted.revision).toBe(data.revision);
    const expected = { step:expectedSteps,spent:[0,1,2,4][expectedSteps],
      status:scenario==="cancelar"?"Cancelado":blocked?"Ativo":"Concluído" };
    expect(currentPlan(persisted)).toMatchObject(expected);
    expect(demo).toMatchObject(expected);
    const effects=persisted.history.filter(row=>row.revision>initial && row.entry.action==="plan" && row.entry.event==="execute");
    expect(effects).toHaveLength(expectedSteps);
    expect(demo.receipt?.confirmed===true).toBe(!blocked);
  } finally {
    await db.exec("rollback");
  }
});

const interruptions = ["antes da gravação", "resposta perdida", "cancelamento", "acesso removido"] as const;
const recoveryCases = ["consulta", "preparo", "envio simulado"].flatMap((stage, step) =>
  interruptions.map(failure => ({ stage, step, failure })));

it.each(recoveryCases)("recuperação do plano · $stage · $failure", async ({step, failure}) => {
  login(owner);
  await db.exec("begin");
  try {
    const url = "http://localhost/api/operations/evolution";
    const scope = (await evolution.GET(new Request(url))).headers.get("X-Evolution-Scope")!;
    const read = async () => evolutionData.parse(await (await evolution.GET(new Request(url))).json());
    const post = async (revision: number, command: EvolutionCommand, status = 200) => {
      const response = await evolution.POST(new Request(url, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Evolution-Scope": scope },
        body: JSON.stringify({ revision, command }),
      }));
      expect(response.status, command.action).toBe(status);
      if (status === 200) return evolutionData.parse(await response.json());
      return read();
    };
    let data = await read();
    if (["Ativo","Pausado"].includes(currentPlan(data)?.status ?? ""))
      data = await post(data.revision, { action: "cancel" });
    const { id: pipelineId } = await (await send("POST", { ...config, title: "Ensaio de retomada" })).json();
    const [{ id: offer }] = await (await change("POST", {
      pipelineId, stageId: config.stages[0].id, action: "create", kind: "offer", title: "Oferta piloto", productId: null,
    })).json();
    const start = data.revision;
    data = await post(start, { action: "start", offer, recipient: member, budget: 4 });
    const execute = { action: "execute" } as const;
    for (let i = 0; i <= step; i++) {
      data = await post(data.revision, { action: "grant", seconds: 900 });
      if (i < step) data = await post(data.revision, execute);
    }
    const authorized = data.revision;
    const rpc = state.rpc.getMockImplementation()!;
    let intercepted: unknown;
    // A primeira RPC lê a revisão. A segunda tenta gravar o efeito.
    state.rpc.mockImplementationOnce(rpc).mockImplementationOnce(async (name, args) => {
      intercepted = args.p_input;
      if (failure === "acesso removido") {
        await db.exec("reset role");
        await db.query("delete from public.organization_members where organization_id=$1 and user_id=$2", [org, member]);
        await db.exec("set role service_role; savepoint denied");
        const result = await rpc(name, args);
        if (result.error) await db.exec("rollback to savepoint denied");
        return result;
      }
      if (failure === "resposta perdida") {
        await rpc(name, args);
      }
      throw new Error("Falha simulada de transporte");
    });
    const denied = failure === "acesso removido";
    const observed = await post(authorized, execute, denied ? 403 : 503);
    expect(intercepted).toMatchObject({ revision: authorized, entry: { event: "execute", step: step + 1 } });
    const recorded = failure === "resposta perdida";
    expect(observed.revision).toBe(authorized + Number(recorded));
    if (!recorded) expect(observed.history).toEqual(data.history);
    if (denied) expect(observed.people.some(person => person.id === member)).toBe(false);
    const stopped = denied || failure === "cancelamento";
    if (stopped) {
      const cancelled = await post(observed.revision, { action: "cancel" });
      expect(currentPlan(cancelled)?.status).toBe("Cancelado");
      await post(cancelled.revision, execute, 409);
    } else if (!recorded) {
      await post(observed.revision, execute);
    }
    await post(authorized, execute, 409);
    if (!stopped) {
      let resumed = await read();
      expect(currentPlan(resumed)).toMatchObject({ step: step + 1, expires: null });
      for (let i = step + 1; i < 3; i++) {
        await post(resumed.revision, execute, 409);
        const allowed = await post(resumed.revision, { action: "grant", seconds: 900 });
        resumed = await post(allowed.revision, execute);
      }
    }
    const final = await read();
    const completed = stopped ? step : 3;
    const history = final.history.filter(row => row.revision > start).map(row => row.entry);
    const effects = history.filter(entry => entry.action === "plan" && entry.event === "execute");
    expect(effects).toMatchObject([1, 2, 4].slice(0, completed).map((spent, i) => ({
      step: i + 1, spent, recipient: member, offer, expires: null,
    })));
    expect(history.filter(entry => entry.action === "plan" && entry.event === "grant")).toHaveLength(stopped ? step + 1 : 3);
    expect(currentPlan(final)).toMatchObject({
      step: completed, spent: [0, 1, 2, 4][completed], expires: null,
      status: stopped ? "Cancelado" : "Concluído",
    });
  } finally {
    await db.exec("rollback");
  }
});
