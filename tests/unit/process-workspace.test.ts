import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/operations/processes/route";
import { reviewInterview, reviewQuestions } from "@/lib/contracts/process-workspace";
import { assessStage } from "@/lib/contracts/process-map";
import { seal, syncMeet } from "@/lib/integrations/meet-store";
import { squadScope } from "@/lib/data/work-pipelines";

const state = vi.hoisted(() => ({ session: vi.fn(), snapshot: vi.fn(), rpc: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: state.session }));
vi.mock("@/lib/auth/access-snapshot", () => ({ getUserAccessSnapshot: state.snapshot }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: state.rpc, from: state.from }) }) }));

const db = new PGlite();
const owner = crypto.randomUUID();
const other = crypto.randomUUID();
const org = crypto.randomUUID();
const url = "http://localhost/api/operations/processes";
const transcript = "Pessoa: Minha etapa é editar vídeo. Recebo roteiro. Entrego arquivo. Hoje levo 15 minutos. Faço 20 vezes por mês. 2 devoluções por mês.";
const map = { id: crypto.randomUUID(), name: "Vídeo", sector: "Vídeo", meeting: "meet-a", transcript, stages: reviewInterview(transcript) };
let scope = "";
function login(id: string) {
  scope = squadScope(org,id);
  state.session.mockResolvedValue({ user: { id, role: "cliente" }, token: "authjs:" + id });
  state.snapshot.mockResolvedValue({ user: { id }, organization: { id: org }, memberships: [{ organization_id: org, role: "cliente" }] });
}
const read = (query = "", expected = scope) => GET(new Request(url + query, {headers:{"X-Process-Scope":expected}}));
const post = (data: object, expected: string | null = scope) => POST(new Request(url, { method: "POST",
  headers: { "Content-Type": "application/json", ...(expected === null ? {} : {"X-Process-Scope":expected}) }, body: JSON.stringify(data) }));

beforeAll(async () => {
  const base = readFileSync("supabase/migrations/20260517000100_production_base_auth.sql", "utf8");
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;" +
    base.slice(base.indexOf("create schema"), base.indexOf("create table if not exists public.diagnostic_templates")) +
    "grant select,update on public.organization_members to service_role;");
  for (const name of ["20261221170000_google_meet_memory", "20261223200000_process_workspace", "20261224191548_memory_search", "20261226013500_meet_sync_guard"])
    await db.exec(readFileSync("supabase/migrations/" + name + ".sql", "utf8"));
  await db.query("insert into public.organizations(id,name) values($1,'Teste')", [org]);
  await db.query("insert into next_auth.users(id) values($1),($2)", [owner, other]);
  await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'cliente'),($1,$3,'cliente')", [org, owner, other]);
  await db.query("insert into app_private.meet_transcripts(organization_id,user_id,source,title,started_at,minutes,content) values($1,$2,'meet-a','Vídeo',now(),15,$3)", [org, owner, transcript]);
  await db.exec("set role service_role");
  state.rpc.mockImplementation(async (name, args) => {
    expect(name).toBe("process_workspace");
    try {
      const data = await db.query<{ data: unknown }>("select app_private.process_workspace($1,$2,$3) as data", [args.p_org, args.p_actor, JSON.stringify(args.p_input)]);
      return { data: data.rows[0].data, error: null };
    } catch (error) { return { error, data: null }; }
  });
}, 30000);
afterAll(async () => { await db.close(); });

it("não presume identidade, preserva marcas de revisão e aponta divergências", () => {
  expect(map.stages[0]).toMatchObject({ owner: "", returns: 2, monthlyRuns: 20, currentMinutes: 15, input: "roteiro", output: "arquivo" });
  expect(assessStage(map.stages[0]).label).toBe("A avaliar");
  const stages = reviewInterview(transcript + "\nOutra pessoa: Minha etapa é editar vídeo. Hoje levo 40 minutos.");
  expect(reviewQuestions({ ...map, stages }).join(" ")).toContain("divergentes");
});

it("recusa entrevista colada na aba de outro dono mesmo com revisões iguais", async () => {
  login(owner);
  const original = scope;
  login(other);
  const command = { action:"save", revision:0, maps:[{...map,meeting:undefined}] };
  expect((await post(command,original)).status).toBe(403);
  expect((await post(command,null)).status).toBe(403);
  expect((await read("",original)).status).toBe(403);
  login(owner);
  expect((await read("?source=meet-a",squadScope(org,other))).status).toBe(403);
  expect((await read("",squadScope(crypto.randomUUID(),owner))).status).toBe(403);
  login(other);
  expect(await (await read()).json()).toMatchObject({revision:0,maps:[]});
});

it("isola o Meet, preserva as duas medições e não duplica a entrevista", async () => {
  const save = { action: "save", revision: 0, maps: [map] };
  login(other);
  expect((await read("?source=meet-a")).status).toBe(403);
  expect((await post(save)).status).toBe(403);
  login(owner);
  expect(await (await read("?source=meet-a")).json()).toEqual({ content: transcript });
  expect((await post({ ...save, maps: [{ ...map, transcript: transcript + " Texto inventado.", stages: [] }] })).status).toBe(400);
  expect((await post({ ...save, maps: [{ ...map, transcript: transcript + "\nTexto inventado." }] })).status).toBe(403);
  expect((await post(save)).status).toBe(200);
  expect((await post(save)).status).toBe(409);
  expect((await post({ ...save, revision: 1, maps: [map, { ...map, id: "copy" }] })).status).toBe(400);
  expect((await post({ ...save, revision: 1, maps: [{ ...map, meeting: undefined }] })).status).toBe(409);
  expect((await post({ ...save, revision: 1, maps: [{ ...map, stages: [{ ...map.stages[0], excerpt: undefined }] }] })).status).toBe(409);
  const evidence = { start: "2026-11-01", end: "2026-11-30", intervention: "2026-12-01",
    indicator: "Tempo por vídeo", value: 15, unit: "min", quality: "reconstruído",
    maturity: "Coleta 1", observation: "Medição de amostra", record: "Lote 1", gaps: "Estimativa da equipe" };
  const diagnose = { action: "diagnose", revision: 1, processId: map.id, evidence };
  expect((await post(diagnose)).status).toBe(200);
  const corrected = { ...map, stages: [{ ...map.stages[0], reviewed: true, owner: "Editor", currentMinutes: 12 }] };
  expect((await post({ ...save, revision: 2, maps: [corrected] })).status).toBe(200);
  const result = await post({ ...diagnose, revision: 3, evidence: { ...evidence, start: "2026-12-01", end: "2026-12-20", value: 12 } });
  expect((await result.json()).diagnoses).toMatchObject([
    { version: 2, evidence: { value: 12 }, snapshot: { stages: [{ owner: "Editor" }] } },
    { version: 1, evidence: { value: 15 }, snapshot: { stages: [{ owner: "" }] } },
  ]);
  login(other);
  expect(await (await read()).json()).toMatchObject({ maps: [], meetings: [], diagnoses: [] });
});

it("pesquisa na Memória sem acentos, sem curingas e sem cruzar os donos", async () => {
  const search = async (actor:string, query:string, page=1) =>
    (await db.query<{rows:unknown[]}>("select app_private.memory_search($1,$2,$3,$4) as rows",[org,actor,query,page])).rows[0].rows;
  await db.query(`insert into app_private.meet_transcripts(organization_id,user_id,source,title,started_at,minutes,content,participants,notes)
    values($1,$2,'other','Fechamento',now(),30,'Conclusão',array['Luísa'], '{"summary":"Ajustes","decisions":["Revisar previsão"]}')`,[org,other]);
  expect(await search(owner,"VIDEO")).toHaveLength(1);
  expect(await search(owner,"devolucoes")).toHaveLength(1);
  expect(await search(owner,"luisa")).toHaveLength(0);
  expect(await search(other,"luisa")).toHaveLength(1);
  expect(await search(other,"previsao")).toHaveLength(1);
  expect(await search(other,"ajustes")).toHaveLength(1);
  expect(await search(other,"%")).toHaveLength(0);
  expect(await search(other,"_")).toHaveLength(0);
  expect(await search(other,"",2)).toHaveLength(0);
  await expect(search(crypto.randomUUID(),"")).rejects.toMatchObject({code:"PT403"});
  await expect(search(owner,"",0)).rejects.toMatchObject({code:"PT400"});
  await db.query(`insert into app_private.meet_transcripts(organization_id,user_id,source,title,started_at,minutes,content)
    select $1,$2,'page-'||n,'Página '||n,now() - n*interval '1 day',5,'Material' from generate_series(1,22) n`,[org,other]);
  const first = await search(other,"pagina");
  expect(first).toHaveLength(21);
  expect(first[0]).toMatchObject({title:"Página 1",participants:[]});
  expect(first[0]).not.toHaveProperty("organization_id");
  expect(first[0]).not.toHaveProperty("user_id");
  expect(await search(other,"pagina",2)).toEqual([first[20],expect.objectContaining({title:"Página 22"})]);
  expect(await search(owner,"pagina")).toHaveLength(0);
});

it("Meet só grava e conclui na autorização vigente, inclusive após resumo demorado", async () => {
  const first = "2026-12-01T12:00:00Z";
  const next = "2026-12-01T13:00:00Z";
  const connect = (at: string, notes: boolean) => db.query(
    "insert into app_private.meet_connections(organization_id,user_id,credential,connected_at,ai_notes) values($1,$2,'fixture',$3,$4)",
    [org,owner,at,notes]);
  const guard = (at: string, action: string, item?: object, actor = owner) => db.query(
    "select app_private.meet_sync_guard($1,$2,$3,$4,$5)", [org,actor,at,action,item ? JSON.stringify(item) : null]);
  const item = {source:"fixture-sync", title:"Primeira", started_at:next, participants:["Teste"], minutes:5, content:"Trecho", notes:null};
  const late = {...item, source:"fixture-late", notes:{summary:"Resumo",tasks:[],decisions:[]}};
  await connect(first,true);
  await guard(first,"check");
  await expect(guard(first,"save",item,other)).rejects.toMatchObject({code:"PT403"});
  await guard(first,"save",item);
  await guard(first,"save",{...item,title:"Duplicada"});
  await guard(first,"check");
  await db.query("delete from app_private.meet_connections where organization_id=$1 and user_id=$2",[org,owner]);
  await expect(guard(first,"save",late)).rejects.toMatchObject({code:"PT403"});
  await expect(guard(first,"finish")).rejects.toMatchObject({code:"PT403"});
  await connect(next,false);
  await expect(guard(first,"save",item)).rejects.toMatchObject({code:"PT403"});
  await expect(guard(first,"finish")).rejects.toMatchObject({code:"PT403"});
  await expect(guard(next,"save",late)).rejects.toMatchObject({code:"PT403"});
  expect((await db.query("select last_success from app_private.meet_connections")).rows).toEqual([{last_success:null}]);
  await guard(next,"finish");
  await db.query("update public.organization_members set role='admin' where user_id=$1",[owner]);
  try {
    await expect(guard(next,"save",{...late,notes:null})).rejects.toMatchObject({code:"PT403"});
    await expect(guard(next,"check")).rejects.toMatchObject({code:"PT403"});
  } finally {
    await db.query("update public.organization_members set role='cliente' where user_id=$1",[owner]);
  }
  expect((await db.query("select title,participants from app_private.meet_transcripts where source like 'fixture-%'")).rows)
    .toEqual([{title:"Primeira",participants:["Teste"]}]);
  expect((await db.query("select has_function_privilege('authenticated','app_private.meet_sync_guard(uuid,uuid,timestamptz,text,jsonb)','execute') as allowed")).rows)
    .toEqual([{allowed:false}]);
});

it("interrompe syncMeet se o dono desconectar durante o resumo, antes da próxima reunião", async () => {
  const actor = {organization_id:org,user_id:other};
  const connected = new Date(Date.now()-3600000).toISOString();
  const start = new Date(Date.now()-1800000).toISOString();
  const end = new Date(Date.now()-600000).toISOString();
  const event = { status:"confirmed", organizer:{self:true}, start:{dateTime:start}, end:{dateTime:end},
    conferenceData:{conferenceId:"abc-defg-hij",conferenceSolution:{key:{type:"hangoutsMeet"}}} };
  const source = "conferenceRecords/sim/transcripts/late";
  const responses = [
    {access_token:"test"}, {items:[event,event]},
    {conferenceRecords:[{name:"conferenceRecords/sim",startTime:start,endTime:end}]},
    {transcripts:[{name:source,state:"FILE_GENERATED",startTime:start}]},
    {participants:[]}, {transcriptEntries:[{participant:"p",text:"Teste",startTime:start}]},
  ];
  const fetcher = vi.fn(async (url: string) => {
    if (url.startsWith("https://api.groq.com/")) {
      await db.query("delete from app_private.meet_connections where organization_id=$1 and user_id=$2",[org,other]);
      return Response.json({choices:[{message:{content:JSON.stringify({summary:"Teste",tasks:[],decisions:[]})}}]});
    }
    return Response.json(responses.shift());
  });
  vi.stubGlobal("fetch",fetcher);
  for (const name of ["AUTH_GOOGLE_ID","AUTH_GOOGLE_SECRET","GROQ_API_KEY"]) vi.stubEnv(name,"test");
  vi.stubEnv("MEET_ENCRYPTION_KEY","ab".repeat(32));
  const previousRpc = state.rpc.getMockImplementation();
  try {
    const credential = seal("test",actor,"grant");
    await db.query("insert into app_private.meet_connections(organization_id,user_id,credential,connected_at,ai_notes) values($1,$2,$3,$4,true)",[org,other,credential,connected]);
    const failed = vi.fn();
    const builder = { update:vi.fn().mockReturnThis(), match:vi.fn().mockReturnThis(), select:vi.fn().mockReturnThis(),
      single:async () => ({data:{connected_at:connected,credential,ai_notes:true,automatic:false}}),
      gte:async () => ({data:[]}), eq:failed };
    state.from.mockReturnValue(builder);
    const actions: string[] = [];
    state.rpc.mockImplementation(async (name,args) => {
      actions.push(args.p_action);
      expect(name).toBe("meet_sync_guard");
      try {
        const result = await db.query<{ok:boolean}>("select app_private.meet_sync_guard($1,$2,$3,$4,$5) as ok",
          [args.p_org,args.p_actor,args.p_connected_at,args.p_action,args.p_item && JSON.stringify(args.p_item)]);
        return {data:result.rows[0].ok};
      } catch (error) { return {error}; }
    });
    await expect(syncMeet(actor)).rejects.toThrow("Sincronização não concluída");
    expect(fetcher).toHaveBeenCalledTimes(7);
    expect(actions.at(-1)).toBe("save");
    expect(failed).toHaveBeenCalledWith("connected_at",connected);
    expect((await db.query("select source from app_private.meet_transcripts where source=$1",[source])).rows).toEqual([]);
  } finally {
    state.from.mockReset();
    if (previousRpc) state.rpc.mockImplementation(previousRpc);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
