import { beforeEach, expect, it, vi } from "vitest";
import { deadlineResult } from "@/lib/contracts/project-deadlines";
import { personalDecisions } from "@/lib/contracts/project-decisions";
import { POST } from "@/app/api/operations/agents/deadlines/route";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/data/work-pipelines", async original => ({
  ...await original<typeof import("@/lib/data/work-pipelines")>(), getWorkContext: mocks.session, squadScope: () => "session",
}));

const id = () => crypto.randomUUID();
const context = { p_org: id(), p_actor: id() };
const proposal = { action: "simulate", itemId: id(), version: 1, boardVersion: 2, forecast: "2031-02-07",
  reason: "A gravação só termina no dia anterior." };
const result = { submitted: false, reference: "b".repeat(32), original: "2031-02-02", previous: "2031-02-04",
  forecast: proposal.forecast, explanation: "A data interfere em Atlas.", route: "decide", decisionId: null,
  timeZone: "America/Sao_Paulo", dueTime: "16:00", effects: [{ kind: "queue", title: "Atlas", version: 1,
    deadline: "2031-02-06", person: "Ana", risk: true }] };
function request(body: unknown, scope = "session", type = "application/json") {
  return POST(new Request("https://example.invalid/api/operations/agents/deadlines", {
    method: "POST", headers: { "X-Agent-Scope": scope, "Content-Type": type }, body: JSON.stringify(body),
  }));
}
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue(context); });

it("recusa troca de empresa, datas inválidas, envio sem simulação e autoridade forjada", async () => {
  expect((await request(proposal, "outra")).status).toBe(409);
  expect((await request(proposal, "session", "text/plain")).status).toBe(415);
  for (const fields of [{ forecast: "2031-02-29" }, { version: 0 }, { reason: " " }, { actor: id() }, { route: "apply" },
    { action: "submit", requestId: id() }, { action: "submit", reference: result.reference }])
    expect((await request({ ...proposal, ...fields })).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("mantém simulação e envio separados e falha sem expor dados internos", async () => {
  mocks.rpc.mockResolvedValue({ data: result });
  const receipt = await request(proposal);
  expect(receipt.headers.get("cache-control")).toContain("no-store");
  expect(await receipt.json()).toEqual(result);
  expect(mocks.rpc).toHaveBeenCalledWith("project_deadlines", { ...context, p_input: proposal });
  const submission = { ...proposal, action: "submit", requestId: id(), reference: result.reference };
  expect((await request(submission)).status).toBe(503);
  for (const status of [400, 403, 409]) {
    mocks.rpc.mockResolvedValueOnce({ error: { code: "PT" + status } });
    expect((await request(submission)).status).toBe(status);
  }
  const submitted = { ...result, submitted: true, decisionId: id() };
  mocks.rpc.mockResolvedValue({ data: submitted });
  expect(await (await request(submission)).json()).toEqual(submitted);
  expect(deadlineResult.safeParse({ ...submitted, effects: [{ ...result.effects[0], pipeline: id() }] }).success).toBe(false);
  expect(deadlineResult.safeParse({ ...submitted, route: "apply" }).success).toBe(false);
});

it("separa prazo original, vigente e proposto em Sua vez", () => {
  const entry = { id: id(), action: "deadline", state: "open", mine: true, title: "Aurora", version: 2, itemId: id(),
    pipelineId: id(), canOpen: true, delegation: null, requester: "Pessoa A", holder: "Pessoa B", revision: 1, reason: proposal.reason,
    impact: result.explanation, proposed: proposal.forecast, original: result.previous,
    evidence: { stage: "Produção", deadline: result.previous, original: result.original, dueTime: result.dueTime,
      effects: result.effects, timeZone: result.timeZone },
    createdAt: "2031-01-08T19:20:00Z", expiresAt: "2031-01-09T19:20:00Z", outcome: null };
  const valid = { canWrite: true, entries: [entry] };
  expect(personalDecisions.parse(valid)).toEqual({ ...valid, capacity: [] });
  expect(personalDecisions.safeParse({ ...valid, entries: [{ ...entry, proposed: "Alta" }] }).success).toBe(false);
});
