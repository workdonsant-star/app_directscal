import { beforeEach, expect, it, vi } from "vitest";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { isDirectBatchOrder, prepareSlackOrder } from "@/lib/integrations/project-orders";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), send: vi.fn(), person: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: () => { throw new Error("Não use a sessão do painel."); } }));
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
  mocks.actor.mockResolvedValue({ actorId, message });
  mocks.person.mockResolvedValue({ id: "U1" });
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
