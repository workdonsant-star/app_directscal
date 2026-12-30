import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { installCosts } from "./cost-database";
import * as costs from "@/app/api/operations/costs/route";
import { costSheet } from "@/lib/contracts/monthly-costs";
import { monthlyCosts } from "@/lib/data/monthly-costs";
import { installDigest } from "./digest-database";
import * as digest from "@/app/api/operations/digest/route";
import { digestInsights } from "@/lib/contracts/management-digest";
import { installProjectTest } from "./project-database";
import { GET, POST, PATCH } from "@/app/api/operations/project-contacts/route";
import * as executions from "@/app/api/operations/agents/executions/route";
import * as guidance from "@/app/api/operations/agents/guidance/route";
import * as preferences from "@/app/api/operations/agents/preferences/route";
import { assignmentGuidance, projectLanguage } from "@/lib/data/project-guidance";
import { squadScope } from "@/lib/data/work-pipelines";
import { pilotCapabilities } from "@/lib/contracts/agent-operations";
import { projectReadiness } from "@/lib/contracts/project-contacts";
import { recordProjectWorker } from "@/lib/data/project-readiness";
import { processSlackDelivery } from "@/lib/integrations/slack-delivery";
import { scheduleProjects } from "@/lib/integrations/project-contacts";
import { claimSlackDelivery, enqueueSlackDelivery, transitionSlackDelivery } from "@/lib/integrations/slack-delivery-store";
import { dbWorkItemsSchema } from "@/lib/contracts/work-items";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn(), snapshot: vi.fn(), install: vi.fn(), post: vi.fn(),
  person: vi.fn(async () => ({ userId: "U1" } as { userId: string } | null)) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: mocks.session }));
vi.mock("@/lib/auth/access-snapshot", () => ({ getUserAccessSnapshot: mocks.snapshot }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", async original => ({ ...await original<typeof import("@/lib/integrations/slack")>(),
  getSlackInstallation: mocks.install, getSlackWorkspaceUser: mocks.person,
  getSlackBotTokenForOrganization: mocks.install,
  openSlackDirectConversation: async () => "D1", postSlackMessage: mocks.post }));
vi.mock("@/lib/data/manual-action-point-followups", () => ({ prepareManualActionPointReply: async () => null }));
vi.mock("@/lib/integrations/routine-replies", () => ({ prepareRoutineReply: async () => null }));
vi.mock("@/lib/integrations/slack-question-service", () => ({ prepareSlackQuestion: async () => null }));

const db = new PGlite();
const org = crypto.randomUUID(), owner = crypto.randomUUID(), member = crypto.randomUUID();
const url = "http://localhost/api/operations/project-contacts";
const read = () => GET(new Request(url));
let scope = "";
const write = (body: object) => POST(new Request(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Agent-Scope":scope }, body: JSON.stringify(body) }));
const restrict = (flags: string[], revision=1, expected=scope) => PATCH(new Request(url, { method: "PATCH",
  headers: { "Content-Type":"application/json", "X-Agent-Scope":expected }, body: JSON.stringify({ revision, flags }) }));
let fixture: Awaited<ReturnType<typeof installProjectTest>>;
function login(id: string) {
  scope = squadScope(org,id);
  const role = id === owner ? "cliente" : "admin";
  mocks.session.mockResolvedValue({ token: "authjs:" + id, user: { role, id } });
  mocks.snapshot.mockResolvedValue({ organization: { id: org }, user: { id }, memberships: [{ role, organization_id: org }] });
}
let isolated=false;
let ts = 100;
beforeAll(async () => {
  const base = readFileSync("supabase/migrations/20260517000100_production_base_auth.sql", "utf8");
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;" +
    base.slice(base.indexOf("create schema"), base.indexOf("create table if not exists public.diagnostic_templates")) +
    "grant select,update on public.organization_members to service_role; grant select on next_auth.users to service_role;");
  for (const file of ["20261223190000_shared_pipelines","20261223191000_work_items","20261223192000_work_comments","20261223193000_work_attachments","20261223194000_work_transfers"])
    await db.exec(readFileSync("supabase/migrations/" + file + ".sql","utf8"));
  await db.query("insert into public.organizations(id,name) values($1,'Empresa')", [org]);
  await db.query("insert into next_auth.users(id) values($1),($2)", [owner,member]);
  await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'cliente'),($1,$3,'admin')", [org,owner,member]);
  fixture = await installProjectTest(db, org, owner, member);
  await db.exec(readFileSync("supabase/migrations/20261225155538_company_agent_profiles.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/20261225160647_project_contact_schedules.sql","utf8")
    // A fila mantém o relógio real para a concessão e o adiamento.
    .replace(/clock_timestamp\(\)/g,(clock,index,sql)=> {
      const prefix=sql.slice(0,index);
      if(prefix.endsWith("lease_until>")||prefix.endsWith("'availableAt',")) return clock;
      const fallback=prefix.endsWith("local_now:=")?"timestamptz '2026-12-23 15:00:00+00'":clock;
      return "coalesce(nullif(current_setting('test.project_time',true),'')::timestamptz,"+fallback+")";
    }));
  await installCosts(db,org,owner,fixture.ids[0]);
  await installDigest(db,org,owner,fixture.ids[1]);
  await db.exec(readFileSync("supabase/migrations/20261228005500_project_reply_accent.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/20261229221000_project_pilot.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/20261229224500_project_readiness.sql","utf8")
    .replace("moment timestamptz:=clock_timestamp()", "moment timestamptz:=current_setting('test.project_time')::timestamptz")
    .replace("values(p_worker,clock_timestamp())", "values(p_worker,current_setting('test.project_time')::timestamptz)"));
  await db.exec(readFileSync("supabase/migrations/20261229230500_project_review_link.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/20261229233500_project_executions.sql","utf8"));
  for (const migration of ["20261101165000_agent_provider_connections", "20261225220000_ai_catalog", "20261230003000_project_intents"])
    await db.exec(readFileSync("supabase/migrations/" + migration + ".sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261230005500_project_guidance.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/20261230012000_project_conversations.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/20261230040500_project_preferences.sql","utf8"));
  const operator = crypto.randomUUID();
  await db.query("insert into next_auth.users(id) values($1)",[operator]);
  await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'superadmin')",[org,operator]);
  await db.exec("set role service_role");
  await expect(db.query("select app_private.project_settings($1,$2,'{\"action\":\"list\"}')",[org,owner])).rejects.toMatchObject({code:"PT403"});
  await db.query("select app_private.project_pilot($1,$2,$3)", [org,operator,
    JSON.stringify({mode:"admin",revision:0,flags:pilotCapabilities})]);
  mocks.install.mockResolvedValue({ teamId: "T1", organizationId: org, botToken: "fixture" });
  mocks.post.mockImplementation(async () => ({ channel: "D1", ts: ++ts + ".0" }));
  mocks.rpc.mockImplementation(async (name, args = {}) => {
    const params = Object.values(args).map(v => v !== null && typeof v === "object" ? JSON.stringify(v) : v);
    const call = "select app_private." + name + "(" + params.map((_,i) => "$" + (i+1)).join(",") + ") as data";
    if(isolated) await db.exec("savepoint rpc");
    try { return { data: (await db.query<{data: unknown}>(call,params)).rows[0].data, error: null }; }
    catch (error) {
      if(isolated) await db.exec("rollback to savepoint rpc");
      return { data: null, error };
    } finally { if(isolated) await db.exec("release savepoint rpc"); }
  });
},30000);
afterAll(async () => db.close());

const projectClock = (at: string) => db.query("select set_config('test.project_time',$1,true)",[at]);
async function setupSeries() {
  login(owner);
  await projectClock("2030-01-07 11:00:00+00");
  await db.exec("reset role; update app_private.routine_contact_policies set max_person_per_day=2; set role service_role");
  const routine = { id:"rotina", active:true, name:"Revisão", days:[0,1], times:["10:00","16:00"],
    question:"Como está a revisão?", blockers:true, confirm:true };
  const save = (revision:number, row:typeof routine) => db.query("select app_private.agent_profiles($1,$2,$3)",[org,owner,
    JSON.stringify({revision,catalog:{profiles:[],imports:[],routines:{projetos:[row]}}})]);
  await save(0,routine);
  const command = { action:"repeat",itemId:fixture.ids[0],version:1,boardVersion:1,routineId:routine.id,
    catalogRevision:1,exceptions:["2030-01-08"],target:null,escalate:true };
  const jobs = async () => (await db.query<{id:string}>("select job_id as id from app_private.project_contacts where schedule_id is not null and job_id is not null order by scheduled_at")).rows;
  return {routine,save,command,jobs};
}
async function isolatedSeries(run: (setup:Awaited<ReturnType<typeof setupSeries>>)=>Promise<void>) {
  const initialTs=ts;
  await db.exec("begin");
  isolated=true;
  try {await run(await setupSeries());}
  finally {
    isolated=false;
    await db.exec("rollback");
    mocks.post.mockClear();
    ts=initialTs;
  }
}

function preference(input?: object, expected = scope) {
  const request = new Request("http://localhost/api/operations/agents/preferences", {
    method: input ? "PATCH" : "GET", headers: { "X-Agent-Scope": expected, "Content-Type": "application/json" },
    body: input && JSON.stringify(input),
  });
  return input ? preferences.PATCH(request) : preferences.GET(request);
}
const weekday = { action: "workday", version: 0, settings: { start: "09:00", end: "18:00", days: [1,2,3,4,5] } };
const silence = { action: "quiet", version: 0, settings: { start: "20:00", end: "10:00" } };
const fridayNight = "2030-01-05T02:00:00Z";
async function nextWindow(organization: string, instant: string) {
  return (await db.query<{ at: Date | null }>("select app_private.project_next_window($1,$2,$3) at", [organization, member, instant]))
    .rows[0].at?.toISOString();
}

it("isola preferências por pessoa e empresa sem alterar política ou cota e respeita dois fusos", async () => {
  await isolatedSeries(async () => {
    const policy = async () => (await db.query("select * from app_private.routine_contact_policies where organization_id=$1", [org])).rows;
    const before = await policy();
    expect((await preference(weekday, "outra")).status).toBe(409);
    for (const settings of [{ ...weekday.settings, days: [] }, { ...weekday.settings, days: [1,1] },
      { ...weekday.settings, end: "08:30" }, { ...weekday.settings, timeZone: "America/Manaus" }])
      expect((await preference({ ...weekday, settings })).status).toBe(400);
    expect((await preference(weekday)).status).toBe(200);
    expect((await preference(weekday)).status).toBe(409);
    expect((await preference({ action: "briefing", version: 0, settings: { format: "daily", at: "16:30" } })).status).toBe(200);
    login(member);
    expect((await preference(weekday)).status).toBe(403);
    expect((await preference({ action: "briefing", version: 0, settings: { format: "short" } })).status).toBe(403);
    expect((await preference(silence)).status).toBe(200);
    const saved = await (await preference()).json();
    expect(saved.preferences).toEqual({ quiet: { version: 1, settings: silence.settings }, workday: { version: 1, settings: weekday.settings } });
    expect(await nextWindow(org, fridayNight)).toBe("2030-01-07T13:00:00.000Z");
    expect(await nextWindow(org, "2030-01-07T13:00:00Z")).toBe("2030-01-07T13:00:00.000Z");
    expect(await nextWindow(org, "2030-01-07T21:00:00Z")).toBe("2030-01-08T13:00:00.000Z");
    const other = crypto.randomUUID();
    await db.exec("reset role");
    await db.query("insert into public.organizations(id,name) values($1,'Outra empresa')", [other]);
    await db.query(`insert into app_private.routine_contact_policies select gen_random_uuid(),$1,revision,enabled,sector_ids,
      weekdays,start_hour,end_hour,'America/Manaus',max_company_per_day,max_person_per_day,reason,created_by,created_at,enabled_at,write_payload
      from app_private.routine_contact_policies where organization_id=$2`, [other, org]);
    await db.exec("set role service_role");
    expect(await nextWindow(other, fridayNight)).toBe("2030-01-07T10:00:00.000Z");
    expect((await preference({ ...silence, version: 1, settings: { start: "12:00", end: "13:30" } })).status).toBe(200);
    expect(await nextWindow(org, "2030-01-07T15:15:00Z")).toBe("2030-01-07T16:30:00.000Z");
    expect((await preference({ ...silence, version: 2, settings: null })).status).toBe(200);
    expect(await nextWindow(org, fridayNight)).toBe("2030-01-07T12:00:00.000Z");
    login(owner);
    const mine = await (await preference()).json();
    expect(mine.preferences.quiet).toBeUndefined();
    expect(mine.preferences.briefing.settings.at).toBe("16:30");
    expect(await policy()).toEqual(before);
  });
});

it("processa REVISÃO às 23h de sexta, adia avisos até segunda às 10h e elimina cobrança obsoleta", async () => {
  await isolatedSeries(async () => {
    await projectClock("2030-01-04T13:00:00Z");
    expect((await preference(weekday)).status).toBe(200);
    login(member);
    expect((await preference(silence)).status).toBe(200);
    login(owner);
    for (const [i, id] of fixture.ids.entries()) {
      expect((await write({ action: "schedule", itemId: id, version: 1, boardVersion: 1,
        scheduledAt: i ? fridayNight : "2030-01-04T13:00:00Z", target: fixture.stages[1].id,
        escalate: false, question: "Como está a edição?" })).status).toBe(200);
    }
    const job = async (n: number) => (await db.query<{ id: string }>(
      "select job_id as id from app_private.project_contacts where item_id=$1", [fixture.ids[n]])).rows[0].id;
    expect(await scheduleProjects()).toBe(1);
    await processSlackDelivery(await job(0));
    expect(mocks.post).toHaveBeenCalledTimes(1);
    const threadTs = ts + ".0";
    await projectClock(fridayNight);
    expect(await scheduleProjects()).toBe(2);
    for (const i of [1,2]) await processSlackDelivery(await job(i));
    expect(mocks.post).toHaveBeenCalledTimes(1);
    for (const text of ["REVISÃO https://example.invalid/entrega", "CONFIRMO"]) {
      const id = await enqueueSlackDelivery(crypto.randomUUID(), { kind: "direct", teamId: "T1", userId: "U1",
        channel: "D1", ts: ++ts + ".0", threadTs, text });
      await processSlackDelivery(id as string);
    }
    expect(mocks.post).toHaveBeenCalledTimes(3);
    expect((await db.query("select stage_id from app_private.work_items where id=$1", [fixture.ids[0]])).rows)
      .toEqual([{ stage_id: fixture.stages[1].id }]);
    await db.query("update app_private.work_items set version=version+1, stage_id=$2 where id=$1", [fixture.ids[1],fixture.stages[1].id]);
    await projectClock("2030-01-07T13:00:00Z");
    await db.exec("reset role; update app_private.slack_delivery_jobs set available_at=now() where status='recebido'; set role service_role");
    for (const i of [1,2]) await processSlackDelivery(await job(i));
    expect(mocks.post).toHaveBeenCalledTimes(4);
    expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("VSL 3");
  });
});

it("limpa conversas vencidas ao registrar o agendador e restringe a exclusão ao autor", async () => {
  await isolatedSeries(async () => {
    const offerId = crypto.randomUUID(), threadId = crypto.randomUUID();
    await db.query(`insert into app_private.work_items(organization_id,id,pipeline_id,kind,stage_id,title,created_by)
      values($1,$2,$3,'offer',$4,'Aurora',$5)`, [org, offerId, fixture.board, fixture.stages[0].id, owner]);
    await db.query(`insert into app_private.project_turns(organization_id,actor_id,thread_id,request_id,offer_id,kind,versions,read_at,stored_at)
      values($1,$2,$3,gen_random_uuid(),$4,'open','[]',now(),now()-interval '31 days'),
        ($1,$2,$3,gen_random_uuid(),$4,'refresh','[]',now(),now())`,[org,owner,threadId,offerId]);
    const count = async () => (await db.query("select request_id from app_private.project_turns")).rows.length;
    const remove = (actor: string) => mocks.rpc("project_conversation", { p_org: org, p_actor: actor, p_input: { action: "forget", threadId } });
    await projectClock("2030-01-07 11:00:00+00");
    await db.exec("select app_private.project_worker_seen('delivery')");
    expect(await count()).toBe(2);
    await db.exec("select app_private.project_worker_seen('schedule')");
    expect(await count()).toBe(1);
    await remove(member);
    expect(await count()).toBe(1);
    await remove(owner);
    expect(await count()).toBe(0);
  });
});

it("aplica orientações explícitas da esteira e separa a linguagem da distribuição", async () => {
  await isolatedSeries(async () => {
    const url = "http://localhost/api/operations/agents/guidance";
    const context = { p_org: org, p_actor: owner };
    const target = { pipelineId: fixture.board, taskType: null, offerId: null, batchId: null };
    const instruction = () => ({ ...target, eventId: crypto.randomUUID(), ruleId: crypto.randomUUID(), explicit: true, action: "add" });
    const save = (data: object, expected = scope) => guidance.POST(new Request(url, { method: "POST",
      headers: { "X-Agent-Scope": expected, "Content-Type": "application/json" }, body: JSON.stringify(data) }));
    const preferred = { ...instruction(), value: { type: "prefer", personId: member, until: null } };
    const exclusion = { ...instruction(), value: { type: "exclude", personId: member, until: null } };
    expect((await save(preferred, "outra")).status).toBe(409);
    for (const data of [{ ...preferred, explicit: false }, { ...preferred, origin: "report" },
      { ...preferred, actorId: owner }, { ...preferred, value: { type: "report", text: "Não gostei" } }])
      expect((await save(data)).status).toBe(400);
    expect((await save(preferred)).status).toBe(200);
    expect((await assignmentGuidance(context, target)).preferred).toEqual([member]);
    expect((await save(exclusion)).status).toBe(200);
    expect(await assignmentGuidance(context, target)).toMatchObject({ preferred: [], excluded: [member] });
    const language = { ...instruction(), value: { type: "language", style: "formal", until: null } };
    expect((await save(language)).status).toBe(200);
    const reader = { p_org: org, p_actor: member };
    expect(await projectLanguage(reader, target)).toBe("formal");
    await expect(assignmentGuidance(reader, target)).rejects.toMatchObject({ status: 403 });
    login(member);
    expect((await save(language)).status).toBe(403);
    login(owner);
    mocks.session.mockResolvedValueOnce({ token: "authjs:" + owner, user: { id: owner, role: "superadmin" } });
    expect((await save(language)).status).toBe(403);
    expect((await restrict(["write"])).status).toBe(200);
    expect((await save({ ...language, ...instruction() })).status).toBe(403);
    const history = await guidance.GET(new Request(url + "?pipelineId=" + fixture.board, { headers: { "X-Agent-Scope": scope } }));
    expect((await history.json()).events).toHaveLength(3);
  });
});

it("encerra a instrução na conclusão da leva mesmo quando a etapa é reaberta", async () => {
  await isolatedSeries(async () => {
    const offerId = crypto.randomUUID(), batchId = crypto.randomUUID();
    await db.query(`insert into app_private.work_items(organization_id,id,pipeline_id,kind,stage_id,title,created_by,task_type,offer_id,batch)
      values($1,$2,$3,'offer',$4,'Aurora',$5,null,null,null),
      ($1,$6,$3,'task',$4,'Leva doze',$5,'creative_batch',$2,12)`, [org, offerId, fixture.board, fixture.stages[0].id, owner, batchId]);
    const input = { pipelineId: fixture.board, offerId, batchId, taskType: null };
    const context = { p_org: org, p_actor: owner };
    const registered = await mocks.rpc("project_guidance", { ...context, p_input: { ...input, action: "add",
      eventId: crypto.randomUUID(), ruleId: crypto.randomUUID(), explicit: true, value: { type: "exclude", personId: member, until: null } } });
    expect(registered.data.events[0].active).toBe(true);
    expect((await assignmentGuidance(context, input)).excluded).toEqual([member]);
    expect((await assignmentGuidance(context, { ...input, batchId: null })).excluded).toEqual([]);
    await db.query(`insert into app_private.work_events(organization_id,item_id,version,actor_id,current_stage,stage_title,completed,snapshot)
      values($1,$2,2,$3,$4,'Aceita',true,'{}'),($1,$2,3,$3,$5,'Produção',false,'{}')`,
      [org, batchId, owner, fixture.stages[2].id, fixture.stages[0].id]);
    expect((await assignmentGuidance(context, input)).excluded).toEqual([]);
  });
});

it("revalida a reserva do classificador, a revisão, o papel e a autorização de escrita", async () => {
  await isolatedSeries(async () => {
    const offerId = crypto.randomUUID();
    await db.query(`insert into app_private.work_items(organization_id,id,pipeline_id,kind,stage_id,title,created_by)
      values($1,$2,$3,'offer',$4,'Aurora',$5)`, [org, offerId, fixture.board, fixture.stages[0].id, owner]);
    const digest = "b".repeat(64);
    const outcome = { status: "prepared", offerId };
    const run = (actor: string, requestId: string, extra = {}) => mocks.rpc("project_intent", {
      p_org: org, p_actor: actor, p_request: requestId, p_input: { digest, ...extra },
    });
    const requestId = crypto.randomUUID();
    const first = await run(owner, requestId);
    expect(first.data.mode).toBe("classify");
    expect((await run(owner, requestId)).data.mode).toBe("waiting");
    expect((await run(member, requestId)).error.code).toBe("PT403");
    const secondId = crypto.randomUUID();
    const pending = await run(member, secondId);
    expect((await run(member, secondId, { token: pending.data.token, outcome })).error.code).toBe("PT403");
    const done = await run(owner, requestId, { token: first.data.token, outcome });
    expect(done.data.mode).toBe("recorded");
    expect((await run(owner, requestId)).data).toEqual(done.data);
    const changed = crypto.randomUUID();
    const previous = await run(owner, changed);
    await db.exec("update app_private.ai_catalog set revision=gen_random_uuid()");
    expect((await run(owner, changed, { token: previous.data.token, outcome })).error.code).toBe("PT409");
    expect((await restrict(["write"])).status).toBe(200);
    expect((await run(owner, requestId)).error.code).toBe("PT403");
    expect((await restrict(["integration"], 2)).status).toBe(200);
    expect((await run(owner, crypto.randomUUID())).error.code).toBe("PT403");
  });
});

it("limita a origem à sessão, registra hipóteses sem trabalho e revalida a leitura do recibo", async () => {
  await isolatedSeries(async ({ command }) => {
    login(member);
    const endpoint = "http://localhost/api/operations/agents/executions";
    const requestId = crypto.randomUUID();
    const input = { action: "simulate", requestId, itemId: fixture.ids[0], pipelineId: fixture.board, version: 1, boardVersion: 1 };
    const simulate = (extra = {}, expected = scope) => executions.POST(new Request(endpoint, {
      method: "POST", headers: { "X-Agent-Scope": expected, "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, ...extra }),
    }));
    const recover = () => executions.GET(new Request(endpoint + "?requestId=" + requestId, { headers: { "X-Agent-Scope": scope } }));
    for (const extra of [{ actorId: owner }, { origin: "verified_thread" }, { document: "Aceite pelo dono" },
      { authority: "manage_contacts" }, { action: "schedule" }]) expect((await simulate(extra)).status).toBe(400);
    expect((await simulate({}, "outra")).status).toBe(409);
    expect((await simulate({ itemId: crypto.randomUUID() })).status).toBe(403);
    expect((await simulate({ version: 2 })).status).toBe(409);
    expect((await write(command)).status).toBe(403);
    expect((await recover()).status).toBe(403);
    const receipt = await (await simulate()).json();
    expect(receipt).toMatchObject({ actorId: member, companyId: org, requestId, intent: "simulate", role: "member",
      authority: "read_item", origin: "authenticated_session", result: { code: "simulated" } });
    expect(await (await simulate()).json()).toEqual(receipt);
    expect(await (await recover()).json()).toEqual(receipt);
    expect((await simulate({ action: "inspect" })).status).toBe(409);
    expect((await db.query("select * from app_private.project_contacts")).rows).toHaveLength(0);
    expect((await db.query("select * from app_private.project_executions")).rows).toHaveLength(1);
    login(owner);
    expect((await recover()).status).toBe(403);
    expect((await restrict(["read"])).status).toBe(200);
    login(member);
    expect((await recover()).status).toBe(403);
  });
});

const readiness = (suffix = "", expected = scope) => GET(new Request(url + "?readiness=1" + suffix, {
  headers: { "X-Agent-Scope": expected },
}));
const privateContactData = /botToken|fixture|U1|\bT1\b|teamId|slackUser/;

it("distingue o horário ISO do identificador do workspace no recibo", () => {
  expect(JSON.stringify({ lastContact: "2030-01-07T13:36:59.127+00:00" })).not.toMatch(privateContactData);
  for (const name of ["T1", "Equipe (T1)", "U1", "fixture"]) {
    expect(JSON.stringify({ name })).toMatch(privateContactData);
  }
});

async function checkContact(live = false) {
  const response = await readiness(live ? "&person=" + member : "");
  expect(response.status).toBe(200);
  const raw = await response.json();
  expect(JSON.stringify(raw)).not.toMatch(privateContactData);
  const state = projectReadiness.parse(raw);
  return { ...state, person: state.people.find(row => row.id === member)! };
}

it("confere autorização, identidade, troca de workspace, reconexão e consumidor sem escrever na fila", async () => {
  await isolatedSeries(async () => {
    expect((await readiness("&readiness=1")).status).toBe(400);
    expect((await readiness("", "outra")).status).toBe(409);
    expect((await readiness("&person=" + crypto.randomUUID())).status).toBe(403);
    login(member);
    expect((await readiness()).status).toBe(403);
    login(owner);
    expect(await checkContact()).toMatchObject({ consumer: false, scheduler: false, policy: true, window: true,
      person: { board: true, identity: "linked", sector: true, quota: false, lastContact: null } });
    await recordProjectWorker("delivery");
    await recordProjectWorker("schedule");
    expect(await checkContact(true)).toMatchObject({ consumer: true, scheduler: true, person: { identity: "active" } });
    await projectClock("2030-01-07 23:00:00-03");
    expect(await checkContact()).toMatchObject({ consumer: false, scheduler: false, window: false });
    await db.exec("reset role; update app_private.slack_identity_links set slack_team_id='T2'; set role service_role");
    expect((await checkContact()).person.identity).toBe("mismatch");
    expect((await readiness("&person=" + member)).status).toBe(403);
    await db.exec("reset role; update app_private.slack_identity_links set slack_team_id='T1'; set role service_role");
    expect((await checkContact(true)).person.identity).toBe("active");
    expect((await restrict(["integration"])).status).toBe(200);
    expect((await readiness("&person=" + member)).status).toBe(403);
    expect((await db.query("select id from app_private.slack_delivery_jobs")).rows).toHaveLength(0);
  });
});

it("distingue conta desativada de falha no Slack e impede envio à pessoa desligada", async () => {
  await isolatedSeries(async ({ command, jobs }) => {
    expect((await write(command)).status).toBe(200);
    await projectClock("2030-01-07 13:00:00+00");
    expect(await scheduleProjects()).toBe(1);
    const [{ id }] = await jobs();
    mocks.person.mockRejectedValueOnce(new Error("indisponível")).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect((await checkContact(true)).person.identity).toBe("unavailable");
    expect((await checkContact(true)).person.identity).toBe("inactive");
    await processSlackDelivery(id);
    expect(mocks.post).not.toHaveBeenCalled();
    expect((await checkContact()).person).toMatchObject({ lastContact: null, delivery: "skipped" });
  });
});

it("exibe o recibo confirmado e a cota do dia sem reprocessar o contato", async () => {
  await isolatedSeries(async ({ command, jobs }) => {
    expect((await write(command)).status).toBe(200);
    await projectClock("2030-01-07 13:00:00+00");
    expect(await scheduleProjects()).toBe(1);
    const [{ id }] = await jobs();
    await processSlackDelivery(id);
    await processSlackDelivery(id);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    await db.exec("reset role; update app_private.routine_contact_policies set max_person_per_day=1,max_company_per_day=1; set role service_role");
    expect(await checkContact()).toMatchObject({ companyQuota: true,
      person: { quota: true, delivery: "sent", lastContact: expect.any(String) } });
  });
});

it("aplica a restrição de cada capacidade, sem permitir troca de empresa ou revisão antiga", async () => {
  await isolatedSeries(async ({ command }) => {
    const policy = async () => (await GET(new Request(url+"?pilot=1"))).json();
    expect((await restrict(["read"],1,"outra")).status).toBe(409);
    expect((await restrict(["admin"])).status).toBe(400);
    expect((await restrict(["read","read"])).status).toBe(400);
    expect(await policy()).toMatchObject({revision:1,blocked:[]});
    let revision = 1;
    for (const flag of pilotCapabilities) {
      expect((await restrict([flag],revision++)).status).toBe(200);
      expect((await read()).status).toBe(["panel","read"].includes(flag) ? 403 : 200);
      expect((await write(command)).status).toBe(403);
    }
    expect((await restrict([])).status).toBe(409);
    expect((await restrict([],revision)).status).toBe(200);
    expect((await write(command)).status).toBe(200);
    login(member);
    expect((await restrict([],revision+1)).status).toBe(403);
  });
});

it("interrompe a agenda e o envio já preparado se o dono pausar no último instante", async () => {
  await isolatedSeries(async ({ command, jobs }) => {
    expect((await write(command)).status).toBe(200);
    await projectClock("2030-01-07 13:00:00+00");
    expect((await restrict(["read"])).status).toBe(200);
    expect(await scheduleProjects()).toBe(0);
    expect((await restrict([],2)).status).toBe(200);
    expect(await scheduleProjects()).toBe(1);
    const [{ id }] = await jobs();
    const installation = { teamId:"T1", organizationId:org, botToken:"fixture" };
    mocks.install.mockResolvedValueOnce(installation).mockImplementationOnce(async () => {
      expect((await restrict(["contact"],3)).status).toBe(200);
      return installation;
    });
    expect(await processSlackDelivery(id)).toBe(true);
    expect(await processSlackDelivery(id)).toBe(false);
    expect(mocks.post).not.toHaveBeenCalled();
    const result = await db.query("select status,reply is not null prepared,send_started_at,delivered_ts from app_private.slack_delivery_jobs where id=$1",[id]);
    expect(result.rows).toEqual([{status:"concluido",prepared:true,send_started_at:null,delivered_ts:null}]);
  });
});

it("não redireciona contato de projeto preparado para outra conversa após expiração do lease", async () => {
  await isolatedSeries(async ({ command, jobs }) => {
    expect((await write(command)).status).toBe(200);
    await projectClock("2030-01-07 13:00:00+00");
    expect(await scheduleProjects()).toBe(1);
    const [{ id }] = await jobs();
    const claimed = await claimSlackDelivery(id);
    if (!claimed) throw new Error("Contato não reservado");
    await transitionSlackDelivery(id, claimed.lease_id, "preparar", { text: "Revisão", channel: "D2" });
    await db.exec("reset role");
    await db.query("update app_private.slack_delivery_jobs set lease_until=clock_timestamp()-interval '1 minute' where id=$1", [id]);
    await db.exec("set role service_role");
    expect(await processSlackDelivery(id)).toBe(true);
    expect(mocks.post).not.toHaveBeenCalled();
    const result = await db.query(`select status, retryable, error_code, send_started_at, delivered_ts,
      reply->>'channel' as channel from app_private.slack_delivery_jobs where id=$1`, [id]);
    expect(result.rows).toEqual([{ status: "falhou", retryable: false, error_code: "contexto_indisponivel",
      send_started_at: null, delivered_ts: null, channel: "D2" }]);
    expect(await processSlackDelivery(id)).toBe(false);
    expect(await scheduleProjects()).toBe(0);
  });
});

it("interrompe o contato se a instalação for revogada durante o preparo", async () => {
  await isolatedSeries(async ({ command, jobs }) => {
    expect((await write(command)).status).toBe(200);
    await projectClock("2030-01-07 13:00:00+00");
    expect(await scheduleProjects()).toBe(1);
    const [{ id }] = await jobs();
    mocks.install.mockResolvedValueOnce({ teamId: "T1", organizationId: org, botToken: "fixture" })
      .mockResolvedValueOnce(null);
    expect(await processSlackDelivery(id)).toBe(true);
    expect(mocks.post).not.toHaveBeenCalled();
    const result = await db.query(`select status, retryable, error_code, send_started_at, delivered_ts,
      reply is not null as prepared from app_private.slack_delivery_jobs where id=$1`, [id]);
    expect(result.rows).toEqual([{ status: "falhou", retryable: false, error_code: "instalacao_indisponivel",
      send_started_at: null, delivered_ts: null, prepared: true }]);
    expect(await processSlackDelivery(id)).toBe(false);
    expect(await scheduleProjects()).toBe(0);
  });
});

it("pergunta às 10h e às 16h mesmo sem resposta, sem duplicar e sem incluir feriado",async()=>{
  await isolatedSeries(async({command,jobs})=>{
    login(member);
    expect((await write(command)).status).toBe(403);
    login(owner);
    expect((await write({...command,catalogRevision:0})).status).toBe(409);
    expect((await write({...command,exceptions:["2030-02-30"]})).status).toBe(400);
    const first=await write(command);
    expect(first.status).toBe(200);
    const id=(await first.json()).contacts[0].scheduleId;
    expect((await write(command)).status).toBe(409);
    expect(await scheduleProjects()).toBe(0);
    for (const [index,hour] of ["13","19"].entries()){
      await projectClock("2030-01-07 "+hour+":00:00+00");
      expect(await scheduleProjects()).toBe(1);
      expect(await scheduleProjects()).toBe(0);
      const list=await jobs();
      expect(list).toHaveLength(index+1);
      await processSlackDelivery(list[index].id);
      await processSlackDelivery(list[index].id);
      expect(mocks.post).toHaveBeenCalledTimes(index+1);
      expect(mocks.post.mock.calls[index][1].text).toContain("Como está a revisão?");
    }
    const result=await (await read()).json();
    expect(result.contacts.filter((c:{state:string})=>c.state==="aguardando resposta")).toHaveLength(2);
    expect(result.contacts[0].scheduledAt).toMatch(/^2030-01-14T13:00/);
    expect((await write({action:"stop",id})).status).toBe(200);
    await projectClock("2030-01-14 13:00:00+00");
    expect(await scheduleProjects()).toBe(0);
  });
});
it("aceita uma única referência HTTPS de entrega com endereço e porta válidos", async () => {
  const valid = async (text: string) => (await db.query<{ valid: boolean }>(
    "select app_private.valid_project_review($1) as valid", [text])).rows[0].valid;
  for (const value of ["https://example.invalid", "<https://example.invalid/v1?q=pe%C3%A7a#2>",
    "https://sub.example.invalid:8443/entrega", "https://[2001:db8::1]/v1", "https://192.0.2.50/arquivo"])
    expect(await valid("revisão " + value), value).toBe(true);
  for (const value of ["http://example.invalid", "https://", "https:///arquivo", "https://?id=1",
    "https://nome@example.invalid", "https://example.invalid:0", "https://example.invalid:65536",
    "https://in..valid", "https://[:::]", "https://999.0.2.50", "https://example.invalid/%GG",
    "https://example.invalid/a https://example.invalid/b", "<https://example.invalid|outro>",
    "https://example.invalid/\\arquivo", "https://example.invalid/" + "a".repeat(2000)])
    expect(await valid("REVISÃO " + value), value).toBe(false);
});

it.each(["comentários", "suspensão", "avanço", "pausa da empresa", "proposta anterior inválida"])("isola as confirmações das 10h e das 16h · %s", async scenario => {
  await isolatedSeries(async ({ command, jobs }) => {
    const target = ["avanço", "proposta anterior inválida"].includes(scenario) ? fixture.stages[1].id : null;
    const series = await write({ ...command, target });
    expect(series.status).toBe(200);
    const schedule = (await series.json()).contacts[0].scheduleId;
    const sendAt = async (hour: string) => {
      await projectClock("2030-01-07 " + hour + ":00:00+00");
      expect(await scheduleProjects()).toBe(1);
      const job = (await jobs()).at(-1)!;
      await processSlackDelivery(job.id);
      const sent = await db.query<{ delivered_ts: string }>(
        "select delivered_ts from app_private.slack_delivery_jobs where id=$1", [job.id]);
      return sent.rows[0].delivered_ts;
    };
    const reply = async (threadTs: string, text: string, replay = false) => {
      const event = crypto.randomUUID();
      const message = { kind: "direct" as const, teamId: "T1", userId: "U1", channel: "D1", ts: ++ts + ".0", threadTs, text };
      const id = await enqueueSlackDelivery(event, message);
      expect(id).toBeTruthy();
      await processSlackDelivery(id as string);
      if (replay) {
        const count = mocks.post.mock.calls.length;
        expect(await enqueueSlackDelivery(event, message)).toBe(id);
        expect(await processSlackDelivery(id as string)).toBe(false);
        expect(mocks.post).toHaveBeenCalledTimes(count);
      }
    };
    const comments = async () => (await db.query<{ body: string }>(
      "select body from app_private.work_comments where organization_id=$1 and item_id=$2",
      [org, command.itemId])).rows.map(row => row.body);
    const morning = await sendAt("13");
    if (scenario === "proposta anterior inválida") {
      await reply(morning, "REVISÃO https:///arquivo");
      expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("mais detalhes");
      await reply(morning, "REVISÃO <https://example.invalid/entrega>");
      expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("CONFIRMO");
      await db.query("update app_private.project_contacts set proposal='REVISÃO https:///arquivo' where item_id=$1", [command.itemId]);
      await reply(morning, "CONFIRMO", true);
      expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("mais detalhes");
      expect(await comments()).toEqual([]);
      expect((await db.query("select stage_id,version from app_private.work_items where id=$1",[command.itemId])).rows)
        .toEqual([{ stage_id: fixture.stages[0].id, version: 1 }]);
      return;
    }
    await reply(morning, "REVISÃO https://example.invalid/manha");
    expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("CONFIRMO");
    if (scenario === "pausa da empresa") {
      const messages = mocks.post.mock.calls.length;
      expect((await restrict(["read"])).status).toBe(200);
      await reply(morning, "CONFIRMO", true);
      expect(await comments()).toEqual([]);
      expect(mocks.post).toHaveBeenCalledTimes(messages);
      return;
    }
    const afternoon = await sendAt("19");
    expect(afternoon).not.toBe(morning);
    await reply(afternoon, "CONFIRMO");
    expect(await comments()).toEqual([]);
    await reply(afternoon, "REVISÃO https://example.invalid/tarde");
    expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("CONFIRMO");
    if (scenario === "suspensão") expect((await write({ action: "stop", id: schedule })).status).toBe(200);
    await reply(afternoon, "CONFIRMO", true);
    expect(await comments()).toEqual(scenario === "suspensão" ? [] : [expect.stringContaining("/tarde")]);
    await reply(morning, "CONFIRMO", true);
    const expected = scenario === "comentários" ? [[morning, "/manha"], [afternoon, "/tarde"]]
      : scenario === "avanço" ? [[afternoon, "/tarde"]] : [];
    expect(await comments()).toHaveLength(expected.length);
    const history = await db.query(`
      select j.delivered_ts, w.body from app_private.project_contacts c
      join app_private.slack_delivery_jobs j on j.id=c.job_id
      join app_private.work_comments w on w.id=c.comment_id and w.item_id=c.item_id
      join app_private.work_comment_events e on e.comment_id=w.id and e.action='create'
      where c.schedule_id=$1 order by c.scheduled_at`, [schedule]);
    expect(history.rows).toEqual(expected.map(([thread, link]) => ({
      delivered_ts: thread, body: expect.stringContaining(link),
    })));
    const task = await db.query("select stage_id,version from app_private.work_items where id=$1", [command.itemId]);
    expect(task.rows[0]).toEqual({ stage_id: target ?? fixture.stages[0].id, version: target ? 2 : 1 });
    const moves = await db.query("select current_stage from app_private.work_events where item_id=$1 and version>1", [command.itemId]);
    expect(moves.rows).toEqual(target ? [{ current_stage: target }] : []);
  });
});
it("retoma apenas o horário mais recente após interrupção",async()=>{
  await isolatedSeries(async({command,jobs})=>{
    expect((await write(command)).status).toBe(200);
    await projectClock("2030-01-07 19:01:00+00");
    expect(await scheduleProjects()).toBe(1);
    expect(await scheduleProjects()).toBe(0);
    await processSlackDelivery((await jobs())[0].id);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect((await (await read()).json()).contacts[1].scheduledAt).toMatch(/^2030-01-07T19:00/);
  });
});
it.each(["desativar","horário","versão","vínculo","cota","incerto","suspender"])("revalida a recorrência antes do consumo · %s", async cause=>{
  await isolatedSeries(async({command,save,routine,jobs})=>{
    const schedule=(await (await write(command)).json()).contacts[0].scheduleId;
    await projectClock("2030-01-07 13:00:00+00");
    await scheduleProjects();
    const first=(await jobs())[0].id;
    await processSlackDelivery(first);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    if(cause==="desativar") await save(1,{...routine,active:false});
    await projectClock("2030-01-07 19:00:00+00");
    expect(await scheduleProjects()).toBe(cause==="desativar"?0:1);
    if(cause==="desativar"){
      await save(2,routine);
      expect(await scheduleProjects()).toBe(0);
      expect((await (await read()).json()).tasks.some((t:{id:string})=>t.id===command.itemId)).toBe(true);
      return;
    }
    const second=(await jobs())[1].id;
    if(cause==="horário") await save(1,{...routine,times:["17:00"]});
    if(cause==="suspender") expect((await write({action:"stop",id:schedule})).status).toBe(200);
    if(cause==="versão") await db.query("update app_private.work_items set version=version+1 where id=$1",[command.itemId]);
    if(cause==="vínculo") await db.exec("reset role; delete from app_private.slack_identity_links; set role service_role");
    if(cause==="cota") await db.exec("reset role; update app_private.routine_contact_policies set max_person_per_day=1; set role service_role");
    if(cause==="incerto") await db.query("update app_private.slack_delivery_jobs set status='incerto' where id=$1",[second]);
    await processSlackDelivery(second);
    await processSlackDelivery(second);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(await scheduleProjects()).toBe(0);
  });
});

it("agenda um contato autorizado, pede confirmação e aplica um único efeito", async () => {
  login(member);
  expect((await read()).status).toBe(403);
  login(owner);
  const { ids, stages, board } = fixture;
  const schedule = { action: "schedule", itemId: ids[0], version: 1, boardVersion: 1, scheduledAt: "2026-01-01T00:00:00Z",
    target: stages[1].id, question: "Conseguiu editar?", escalate: true };
  expect((await write({ ...schedule, target: stages[2].id })).status).toBe(409);
  for (const itemId of ids) expect((await write({ ...schedule, itemId, target: itemId === ids[1] ? null : schedule.target })).status).toBe(200);
  expect(await scheduleProjects()).toBe(3);
  expect(await scheduleProjects()).toBe(0);
  const job = async (n: number) => (await db.query<{job_id:string}>("select job_id from app_private.project_contacts where item_id=$1",[ids[n]])).rows[0].job_id;
  const reply = async (text: string, threadTs: string, event = crypto.randomUUID()) => {
    const id = await enqueueSlackDelivery(event, { kind: "direct", teamId: "T1", userId: "U1", channel: "D1", ts: ++ts + ".0", threadTs, text });
    await processSlackDelivery(id as string);
    return id;
  };
  await db.exec("reset role; update app_private.routine_contact_policies set start_hour=14; set role service_role");
  await processSlackDelivery(await job(0));
  expect(mocks.post).not.toHaveBeenCalled();
  await db.exec("reset role; update app_private.routine_contact_policies set start_hour=6; update app_private.slack_delivery_jobs set available_at=now(); set role service_role");
  await processSlackDelivery(await job(0));
  expect(mocks.post.mock.calls[0][1].text).toContain("Gestor de projetos");
  await processSlackDelivery(await job(1));
  expect(mocks.post).toHaveBeenCalledTimes(1);
  await reply("REVISÃO https://example.invalid/vsl", "75.0");
  expect(mocks.post).toHaveBeenCalledTimes(1);
  await reply("Acho que sim", "101.0");
  expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("mais detalhes");
  await reply("REVISÃO https://example.invalid/vsl", "101.0");
  expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("CONFIRMO");
  expect((await db.query("select * from app_private.work_comments")).rows).toHaveLength(0);
  const confirmed = await reply("CONFIRMO", "101.0");
  expect(await processSlackDelivery(confirmed as string)).toBe(false);
  await reply("CONFIRMO", "101.0");
  expect((await db.query("select * from app_private.work_comments")).rows).toHaveLength(1);
  const item = await db.query<{data: unknown}>("select app_private.read_work_items($1,$2,$3,$4) as data",[org,member,board,ids[0]]);
  expect(dbWorkItemsSchema.parse(item.rows[0].data)[0]).toMatchObject({ stage_id: stages[1].id, version: 2, events: [{ completed: false }] });
  await db.exec("reset role; update app_private.routine_contact_policies set max_person_per_day=4; update app_private.slack_delivery_jobs set available_at=now() where status='recebido'; set role service_role");
  await processSlackDelivery(await job(1));
  await db.query("update app_private.slack_delivery_jobs set updated_at=now()-interval '25 hours' where id=$1",[await job(1)]);
  expect((await (await read()).json()).contacts).toContainEqual(expect.objectContaining({ state: "supervisão por silêncio" }));
  const root = ts + ".0";
  await reply("REVISÃO https://example.invalid/vsl",root);
  await reply("CONFIRMO",root);
  expect((await db.query<{stage_id: string}>("select stage_id from app_private.work_items where id=$1",[ids[1]])).rows[0].stage_id).toBe(stages[0].id);
  await processSlackDelivery(await job(2));
  const last = ts + ".0";
  await reply("REVISÃO https://example.invalid/vsl",last);
  await db.query("update app_private.work_items set version=version+1 where id=$1",[ids[2]]);
  await reply("CONFIRMO",last);
  expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("reavaliada");
  expect((await db.query("select * from app_private.work_comments")).rows).toHaveLength(2);
  expect((await write({ ...schedule, itemId: ids[2], version: 2 })).status).toBe(200);
  await scheduleProjects();
  await processSlackDelivery();
  const revoked = ts + ".0";
  await reply("BLOQUEIO aguardo aprovação",revoked);
  await db.query("delete from app_private.work_participants where user_id=$1",[member]);
  await reply("CONFIRMO",revoked);
  expect(mocks.post.mock.calls.at(-1)?.[1].text).toContain("reavaliada");
  expect((await db.query("select * from app_private.work_comments")).rows).toHaveLength(2);
});

it("limita o relatório ao dono e distingue registros, declarações e falta de dados", async () => {
  const request = (day = "") => digest.GET(new Request("http://localhost/api/operations/digest" + day));
  login(member);
  expect((await request()).status).toBe(403);
  login(owner);
  const report = await (await request()).json();
  expect(report.routines).toHaveLength(2);
  expect(JSON.stringify(report)).not.toContain("dado privado");
  expect(digestInsights(report).repeated).toHaveLength(1);
  const previous = await (await request("?day=2026-12-01")).json();
  expect(previous.routinesAvailable).toBe(false);
  expect(digestInsights(previous).empty).toBe(true);
  expect((await request("?day=2026-12-31")).status).toBe(400);
  const configure = () => digest.PUT(new Request("http://localhost/api/operations/digest", { method: "PUT",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cadence: "semanal", cutoff: "11:30", revision: 0 }) }));
  expect(await (await configure()).json()).toMatchObject({ cadence: "semanal", cutoff: "11:30", revision: 1 });
  expect((await configure()).status).toBe(409);
});

it("isola a folha, congela referências mensais e concilia rateio e produtividade", async () => {
  const endpoint = "http://localhost/api/operations/costs";
  const get = (month = "2026-12") => costs.GET(new Request(endpoint + "?month=" + month));
  const put = (sheet: object, revision = 0) => costs.PUT(new Request(endpoint, { method: "PUT",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sheet, revision, reason: "Referência" }) }));
  login(member);
  expect((await get()).status).toBe(403);
  login(owner);
  const { sources } = await (await get()).json();
  const product = sources.products[0].id;
  const offer = sources.offers[0].id;
  const range = (task: string, start: string, end: string) => ({ task, person: member, start: "2026-12-" + start, end: "2026-12-" + end });
  const sheet = costSheet.parse({
    month: "2026-12", capacityHours: 400,
    expenses: [
      { type: "salario", name: "Base", person: member, amount: 1200000, basisPoints: null },
      { type: "beneficio", name: "Benefício", person: member, amount: 200000, basisPoints: null },
      { type: "fixo", name: "Infraestrutura", person: null, amount: 600000, basisPoints: null },
    ],
    options: ["A","B"].map((level,i) => ({ product, level, units: 6, profile: "afiliado", amount: i ? 15500 : 14000 })),
    intervals: [range(fixture.ids[0],"01T00:00","04T08:00"),range(fixture.ids[1],"05T00:00","14T04:00")],
    productivity: { unit: "VSL", previousAccepted: 10, accepted: 15, previousHours: 20, hours: 40,
      previousManager: 10, manager: 5, previousTeam: 2, team: 6, consultant: 3, ai: 200, reviewCost: 800,
      cash: 30000, savings: 0, limits: "Amostra controlada" },
  });
  const stats = monthlyCosts(sheet,sources);
  expect(stats).toMatchObject({ used: 300, total: 2000000, remaining: 500000,
    productivity: { previous: 0.5, current: 0.375, coordination: 1, consulting: 3.5 } });
  expect(stats.byOffer.get(offer)).toBe(400000);
  expect(stats.byOffer.get(null)).toBe(1100000);
  expect(stats.commercial.map(row => row.perSale)).toEqual([14000,15500]);
  const collision = { ...sheet, capacityHours: 1, intervals: fixture.ids.map(id => range(id,"01T12:00","01T16:00")) };
  expect(monthlyCosts(collision,sources)).toMatchObject({ used: 4, remaining: 0, allocated: 2000000 });
  expect(monthlyCosts({ ...sheet, intervals: [] },sources).remaining).toBe(2000000);
  expect(monthlyCosts({ ...sheet, expenses: [{ type: "bonus", name: "Meta", person: member, amount: null, basisPoints: 250 }] },sources).remaining).toBeNull();
  for (const bad of [{ ...sheet, cpf: "proibido" }, { ...sheet, capacityHours: 0 }, { ...sheet, expenses: [...sheet.expenses,sheet.expenses[0]] },
    { ...sheet, intervals: [...sheet.intervals,sheet.intervals[0]] }, { ...sheet, options: [{ ...sheet.options[0], product: crypto.randomUUID() }] }])
    expect((await put(bad)).status).toBe(400);
  expect((await put(sheet)).status).toBe(200);
  expect((await (await put(sheet)).json()).versions).toHaveLength(1);
  expect((await put(collision)).status).toBe(409);
  expect((await put(collision,1)).status).toBe(200);
  expect((await put({ ...sheet, month: "2027-01", intervals: [], expenses: [] })).status).toBe(200);
  const history = await (await get()).json();
  expect(history.versions[1].sheet).toEqual(sheet);
  expect((await (await get("2027-01")).json()).versions).toHaveLength(1);
  login(member);
  expect((await put(sheet,2)).status).toBe(403);
});

it("congela o resumo por fuso e gestor, suspende acesso e impede cópia na reentrega", async () => {
  const post = (action: string, extras: object = {}) => digest.POST(new Request("http://localhost/api/operations/digest", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, recipient: member, period: "2026-12-23", zone: "UTC", ...extras }),
  }));
  login(member);
  expect((await post("preview")).status).toBe(403);
  login(owner);
  expect((await post("queue",{recipient:crypto.randomUUID()})).status).toBe(403);
  expect((await post("queue",{period:"2026-02-29"})).status).toBe(400);
  expect((await post("queue",{records:[]})).status).toBe(400);
  expect((await post("queue",{zone:"GMT"})).status).toBe(400);
  expect((await post("deliver")).status).toBe(409);
  expect((await post("queue",{period:"2026-12"})).status).toBe(409);
  expect((await post("preview",{period:"2026-12-25"})).status).toBe(400);
  const queued = await (await post("queue")).json();
  await db.exec("reset role");
  try {
    await db.exec(`insert into app_private.manual_action_point_reports
      select gen_random_uuid(),organization_id,id,'parcial','2026-12-23T01:00:00Z','privado'
      from app_private.manual_action_point_followups`);
  } finally {
    await db.exec("set role service_role");
  }
  expect(await (await post("preview")).json()).toEqual(queued);
  const local = await (await post("preview",{zone:"America/Sao_Paulo",period:"2026-12-22"})).json();
  expect(local.state.records.some((r:{status:string}) => r.status === "parcial")).toBe(true);
  const utc = await (await post("preview",{period:"2026-12-22"})).json();
  expect(utc.state.records.some((r:{status:string}) => r.status === "parcial")).toBe(false);
  expect((await db.query(`select has_function_privilege('authenticated','app_private.digest_release(uuid,uuid,jsonb)','execute')
    or has_table_privilege('anon','app_private.digest_releases','select')
    or has_column_privilege('service_role','app_private.digest_releases','records','update') as direct`)).rows[0]).toEqual({direct:false});
  expect(queued.state.status).toBe("Na fila");
  expect(JSON.stringify(queued)).not.toContain("dado privado");
  expect(queued.state.records.filter((r:{source:string}) => r.source === "Rotina")).toHaveLength(2);
  expect((await post("open")).status).toBe(409);
  expect(await (await post("revoke")).json()).toEqual({ state: { enabled:false } });
  expect(await (await post("preview",{period:"2026-11"})).json()).toEqual({ state: { enabled:false } });
  expect((await post("deliver")).status).toBe(403);
  expect(await (await post("restore")).json()).toEqual(queued);
  expect((await (await post("preview",{zone:"America/Sao_Paulo"})).json()).state.status).toBeNull();
  expect((await (await post("deliver")).json()).state.status).toBe("Entregue");
  expect((await post("ask",{question:"bloqueios"})).status).toBe(409);
  const opened = await (await post("open")).json();
  expect(opened.state).toEqual({...queued.state,status:"Lido"});
  expect(await (await post("deliver")).json()).toEqual(opened);
  expect(await (await post("queue")).json()).toEqual(opened);
  expect((await (await post("ask",{question:"bloqueios"})).json()).answer).toContain("Revisão semanal");
  expect((await (await post("ask",{question:"salário e bloqueios"})).json()).answer).toContain("Sem evidência");
  await post("revoke");
  expect((await post("ask",{question:"bloqueios"})).status).toBe(403);
  expect((await (await post("preview",{recipient:owner})).json()).state.status).toBeNull();
});
