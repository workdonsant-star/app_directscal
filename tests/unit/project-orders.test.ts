import { beforeEach, expect, it, vi } from "vitest";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { isDirectBatchOrder, prepareSlackOrder } from "@/lib/integrations/project-orders";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), send: vi.fn(), person: vi.fn(), decide: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: () => { throw new Error("Não use a sessão do painel."); } }));
vi.mock("@/lib/data/project-decisions", () => ({ recordDecision: mocks.decide }));
vi.mock("@/lib/data/project-order", () => ({ slackOrderSender: mocks.actor }));
vi.mock("@/lib/data/project-conversation", () => ({ continueConversation: mocks.send }));
vi.mock("@/lib/integrations/slack", () => ({ getSlackWorkspaceUser: mocks.person }));

const message = "Crie duas levas para Aurora, cada uma com um hook e dois bodies";
const actorId = crypto.randomUUID();
const installation = { organizationId: crypto.randomUUID(), teamId: "T1", botToken: "fixture", botUserId: "B1" };
const job = (extra: object = {}) => slackDeliveryJobSchema.parse({
  id: crypto.randomUUID(), event_id: "fixture", organization_id: installation.organizationId, team_id: installation.teamId,
  question: { teamId: "T1", userId: "U1", kind: "direct", channel: "D1", ts: "1.000001", text: message, ...extra },
  lease_id: crypto.randomUUID(), attempts: 1, reply: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.actor.mockResolvedValue({ actorId, message, pipelines: null, decision: null });
  mocks.person.mockResolvedValue({ userId: "U1" });
  mocks.send.mockResolvedValue({ status: "clarification", message: "Quem escreve as peças?" });
});

it("encaminha ao serviço compartilhado somente a mensagem da entrega confirmada", async () => {
  const incoming = job();
  expect(await prepareSlackOrder(incoming, installation)).toEqual({ text: "Quem escreve as peças?" });
  expect(mocks.actor).toHaveBeenCalledWith(incoming.organization_id, incoming.id, incoming.lease_id);
  expect(mocks.send).toHaveBeenCalledWith({ p_org: incoming.organization_id, p_actor: actorId },
    { action: "ask", message, requestId: incoming.id }, incoming.lease_id);
});

it("preserva threads, canais, comandos de vínculo e consultas de ativos", () => {
  for (const extra of [{ threadTs: "1.000000" }, { kind: "mention" }, { channel: "C1" },
    { text: "Vincular código" }, { text: "Onde está o SOP de levas?" }])
    expect(isDirectBatchOrder(job(extra))).toBe(false);
});

it("não executa por outro workspace, identidade inativa ou mensagem divergente", async () => {
  expect(await prepareSlackOrder(job(), { ...installation, teamId: "T2" })).toBe(false);
  mocks.person.mockResolvedValueOnce(null);
  expect(await prepareSlackOrder(job(), installation)).toBe(false);
  mocks.actor.mockResolvedValueOnce({ actorId, message: "Outra mensagem" });
  expect(await prepareSlackOrder(job(), installation)).toBe(false);
  expect(mocks.send).not.toHaveBeenCalled();
});

it("leva a decisão do tópico e a revisão original para o mesmo serviço do painel", async () => {
  const decision = { id: crypto.randomUUID(), version: 4, revision: 2 };
  for (const [verb, answer] of [["Aprovar", "approve"], ["Recusar", "decline"], ["Pedir ajuste", "adjust"]]) {
    const text = verb + " — Prioridade revista pela direção.";
    const incoming = job({ threadTs: "0.123", text });
    mocks.actor.mockResolvedValueOnce({ actorId, message: text, pipelines: null, decision });
    const reply = await prepareSlackOrder(incoming, installation);
    expect(reply).toEqual({ text: expect.stringContaining(decision.id.slice(-12)) });
    expect(mocks.decide).toHaveBeenLastCalledWith({ p_org: incoming.organization_id, p_actor: actorId },
      { ...decision, requestId: incoming.id, action: "respond", answer, reason: "Prioridade revista pela direção." },
      { channel: "slack", leaseId: incoming.lease_id });
  }
  expect(mocks.send).not.toHaveBeenCalled();
});

it("recusa mensagem solta, conversa sem decisão, texto ambíguo e canal sem autorização", async () => {
  const decision = { id: crypto.randomUUID(), version: 1, revision: 2 };
  const text = "Aprovar — Seguir o plano.";
  expect(await prepareSlackOrder(job({ text }), installation)).toBe(false);
  mocks.actor.mockResolvedValueOnce({ actorId, message: text, pipelines: null, decision: null });
  expect(await prepareSlackOrder(job({ text, threadTs: "0.123" }), installation)).toBe(false);
  for (const question of ["Aprovar", "Aprovar — será que dá tempo?"]) {
    mocks.actor.mockResolvedValueOnce({ actorId, message: question, pipelines: null, decision });
    expect(await prepareSlackOrder(job({ text: question, threadTs: "0.123" }), installation))
      .toEqual({ text: expect.stringContaining("motivo") });
  }
  const blocked = "<@B1> " + message;
  mocks.actor.mockResolvedValueOnce({ actorId, message: blocked, pipelines: null, decision: null });
  expect(await prepareSlackOrder(job({ text: blocked, kind: "mention", threadTs: "1.000001", channel: "C1" }), installation)).toBe(false);
  expect(mocks.decide).not.toHaveBeenCalled();
  expect(mocks.send).not.toHaveBeenCalled();
});

it("limita a resposta ao canal, preserva a DM pessoal e deixa consultas de ativos para o agente existente", async () => {
  const copy = crypto.randomUUID();
  const entry = { title: "Abertura", kind: "creative_batch", inOffer: true, pipelineId: copy, batch: 12, stage: "Produção",
    assignee: "Redação privada", done: false, deadline: "2027-01-08", forecast: { explanation: "Dependência privada." } };
  const work = { offer: { title: "Aurora", pipelineId: copy }, status: "found",
    tasks: [entry, { ...entry, pipelineId: crypto.randomUUID(), batch: 48, stage: "Edição reservada" }] };
  const text = "Quando sai a leva 12 da Aurora?";
  mocks.send.mockResolvedValue({ status: "answered", work });
  mocks.actor.mockResolvedValueOnce({ actorId, message: text, pipelines: null });
  const direct = await prepareSlackOrder(job({ text }), installation);
  expect(direct && direct.text).toContain("Redação privada");
  const mention = "<@B1> " + text;
  mocks.actor.mockResolvedValueOnce({ actorId, message: mention, pipelines: [copy] });
  const channel = await prepareSlackOrder(job({ text: mention, kind: "mention", channel: "C1", threadTs: "1.000001" }), installation);
  expect(channel && channel.text).toContain("Leva 12 · Produção · prazo 08/01/2027");
  expect(channel && channel.text).not.toMatch(/48|privada|reservada|2 tarefas/);
  expect(await prepareSlackOrder(job({ text: "Onde está o SOP de entrega da Aurora?" }), installation)).toBeNull();
  expect(mocks.actor).toHaveBeenCalledTimes(2);
});
