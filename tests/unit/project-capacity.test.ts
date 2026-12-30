import { beforeEach, expect, it, vi } from "vitest";
import { capacitySignal } from "@/lib/contracts/project-capacity";
import { decisionChange, personalDecisions } from "@/lib/contracts/project-decisions";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { prepareCapacity } from "@/lib/integrations/project-capacity";
import { getQuestionEvent } from "@/lib/integrations/slack-question";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), person: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", () => ({ getSlackWorkspaceUser: mocks.person }));
const id = () => crypto.randomUUID();
const ts = (Date.parse("2031-02-02T01:30:00Z") / 1000).toFixed(6);
const event = { type: "message", user: "U1", channel: "C1", channel_type: "channel", ts, text: "Estou sobrecarregada por um motivo privado." };
const question = (changes = {}) => getQuestionEvent({ type: "event_callback", team_id: "T1", event: { ...event, ...changes } });
const installation = { organizationId: id(), teamId: "T1", botUserId: "BOT", botToken: "fixture" };
const job = () => slackDeliveryJobSchema.parse({ id: id(), event_id: "fixture", organization_id: installation.organizationId,
  team_id: "T1", lease_id: id(), attempts: 1, reply: null, question: question() });
beforeEach(() => { vi.resetAllMocks(); mocks.person.mockResolvedValue({ userId: "U1" }); });

it("registra apenas a categoria da declaração pessoal em mensagem, canal e menção", () => {
  expect(question()).toMatchObject({ kind: "ambient", text: "Relato de sobrecarga" });
  expect(question({ channel: "D1", channel_type: "im", text: "Eu me sinto muito sobrecarregado. Assunto pessoal." }))
    .toMatchObject({ kind: "direct", text: "Relato de sobrecarga" });
  expect(question({ type: "app_mention", text: "<@BOT> Terminei minha última edição. Estou livre." }))
    .toMatchObject({ kind: "mention", text: "Fila livre" });
  expect(capacitySignal("Estou disponível agora")).toBe("Fila livre");
  expect(capacitySignal("Estou sem tarefas")).toBe("Fila livre");
});

it("preserva pedidos do líder e não registra pergunta, hipótese, terceiro, edição ou disponibilidade futura", () => {
  for (const text of ["Crie uma edição para mim", "Se eu ficar livre", "Marina está sobrecarregada"]) expect(capacitySignal(text)).toBeNull();
  for (const text of ["Estou livre amanhã", "Estou livre?", "Estou sobrecarregado?"]) expect(question({ text })).toBeNull();
  expect(question({ edited: { user: "U1" } })).toBeNull();
  expect(question({ bot_id: "B1" })).toBeNull();
});

it("confere a identidade e o workspace sem enviar resposta ao canal", async () => {
  const incoming = job();
  mocks.rpc.mockResolvedValue({ data: { state: "recorded" } });
  expect(await prepareCapacity(incoming, installation)).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledWith("project_capacity", { p_org: installation.organizationId, p_actor: null,
    p_input: { job: incoming.id, lease: incoming.lease_id } });
  mocks.person.mockResolvedValue(null);
  expect(await prepareCapacity(incoming, installation)).toBe(false);
  expect(await prepareCapacity(incoming, { ...installation, teamId: "T2" })).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledOnce();
});

it("valida recorte, amostra e referência sem admitir motivo ou responsável escolhido pelo cliente", () => {
  const entry = { id: id(), person: "Marina", pipeline: "Vídeo", at: new Date().toISOString(), category: "overload" };
  const facts = { start: "2031-02-10", end: "2031-02-23", total: 2, today: 2, late: 0, blocked: 1, concurrent: 2,
    completed: 3, sample: 2, onTime: 1 };
  const valid = (change = {}) => personalDecisions.safeParse({ canWrite: true, entries: [],
    capacity: [{ ...entry, facts: { ...facts, ...change } }] }).success;
  expect(valid()).toBe(true);
  for (const change of [{ onTime: 3 }, { sample: 4 }, { today: 3 }, { start: "2031-02-09" }, { motive: "detalhes" }])
    expect(valid(change)).toBe(false);
  const command = { action: "capacity", id: entry.id, requestId: id() };
  const reference = "a".repeat(32);
  for (const resolution of ["assign", "dismiss", "reviewed"]) {
    const input = { ...command, resolution };
    expect(decisionChange.safeParse(input).success).toBe(resolution === "reviewed");
    expect(decisionChange.safeParse({ ...input, reference }).success).toBe(resolution !== "reviewed");
    expect(decisionChange.safeParse({ ...input, reference, personId: id() }).success).toBe(false);
  }
});
