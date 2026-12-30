import { beforeEach, expect, it, vi } from "vitest";
import { decisionChange, personalDecisions, type DecisionChange } from "@/lib/contracts/project-decisions";
import { recordDecision } from "@/lib/data/project-decisions";
import { POST } from "@/app/api/operations/agents/decisions/route";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/data/work-pipelines", async original => ({
  ...await original<typeof import("@/lib/data/work-pipelines")>(), getWorkContext: mocks.session, squadScope: () => "session",
}));

const id = () => crypto.randomUUID();
const context = { p_org: id(), p_actor: id() };
const reply: DecisionChange = { action: "respond", id: id(), requestId: id(), answer: "adjust",
  revision: 1, version: 2, reason: "Explique o impacto na entrega." };
function request(body: unknown, scope = "session") {
  return POST(new Request("https://example.invalid/api/operations/agents/decisions", {
    method: "POST", headers: { "X-Agent-Scope": scope, "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}
beforeEach(() => { vi.clearAllMocks(); mocks.session.mockResolvedValue(context); });

it("separa a origem do corpo do painel e rejeita versão ausente, conflito e decisão sem justificativa", async () => {
  expect((await request(reply, "outra")).status).toBe(409);
  for (const fields of [{ channel: "slack" }, { leaseId: id() }, { actor: id() }, { action: "delegate" },
    { revision: 0 }, { version: undefined }, { reason: "  " }, { answer: "adjust", priority: "Urgente" }]) {
    expect((await request({ ...reply, ...fields })).status).toBe(400);
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValueOnce({ error: { code: "PT409" } });
  expect((await request(reply)).status).toBe(409);
});

it("usa o mesmo comando e a mesma RPC nos dois canais e só o servidor fornece o lease", async () => {
  const data = { id: reply.id, state: "answered" };
  mocks.rpc.mockResolvedValue({ data });
  const response = await request(reply);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(data);
  expect(mocks.rpc).toHaveBeenCalledWith("project_decisions", { ...context, p_input: { ...reply, channel: "panel" } });
  const source = { channel: "slack" as const, leaseId: id() };
  expect(await recordDecision(context, reply, source)).toEqual(data);
  expect(mocks.rpc).toHaveBeenLastCalledWith("project_decisions", { ...context, p_input: { ...reply, ...source } });
});

it("separa pedido de resposta e mantém coerência entre pendência e histórico", () => {
  const proposal = { action: "propose", requestId: id(), priority: "Alta", itemId: id(), reason: "Prazo antecipado.",
    version: 2, boardVersion: 3 };
  expect(decisionChange.parse(proposal)).toEqual(proposal);
  expect(decisionChange.safeParse({ ...proposal, holder: id() }).success).toBe(false);
  const entry = { id: id(), action: "priority", state: "open", mine: true, title: "Roteiro", version: 2, itemId: id(),
    pipelineId: id(), canOpen: true, delegation: null, requester: "Pessoa A", holder: "Pessoa B", revision: 1, reason: proposal.reason,
    impact: "Preservar as datas.", proposed: "Alta", original: "Normal", evidence: { stage: "Produção", deadline: null },
    createdAt: "2027-01-08T19:20:00Z", expiresAt: "2027-01-09T19:20:00Z", outcome: null };
  const valid = { canWrite: true, entries: [entry] };
  expect(personalDecisions.parse(valid)).toEqual({ ...valid, capacity: [] });
  expect(personalDecisions.safeParse({ canWrite: true, entries: [{ ...entry, state: "answered" }] }).success).toBe(false);
});
