import { beforeEach, expect, it, vi } from "vitest";
import { progressMatches, progressStatement } from "@/lib/contracts/project-slack-progress";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { getQuestionEvent } from "@/lib/integrations/slack-question";
import { prepareProjectProgress } from "@/lib/integrations/project-progress";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), person: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", () => ({ getSlackWorkspaceUser: mocks.person }));
const id = () => crypto.randomUUID();
const first = { id: id(), title: "VSL principal", offer: "Aurora", code: "AUR-123", version: 1, boardVersion: 2, ad: null, batch: null };
const other = { ...first, id: id(), title: "Segunda abertura", code: "AUR-124" };
const report = "Terminei a primeira parte da VSL da Aurora. Agora vou começar a segunda";
const ambiguous = "Terminei a primeira parte da Aurora.";
const installation = { organizationId: id(), teamId: "T1", botUserId: "BOT", botToken: "fixture" };
const actor = id();
const event = { type: "message", channel_type: "channel", user: "U1", channel: "CTEST", ts: "123.001", text: report };
const question = (overrides = {}) => getQuestionEvent({ type: "event_callback", team_id: "T1", event: { ...event, ...overrides } });
const job = (changes = {}) => slackDeliveryJobSchema.parse({ id: id(), event_id: "fixture", organization_id: installation.organizationId,
  team_id: "T1", lease_id: id(), attempts: 1, reply: null, question: { ...question(), ...changes } });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.person.mockResolvedValue({ userId: "U1" });
  mocks.rpc.mockResolvedValueOnce({ data: { state: "match", actor, items: [first, other], pending: null } });
});

it("filtra reação, edição, bot, hipótese, pedido e conversa de outra atividade", () => {
  expect(question()?.kind).toBe("ambient");
  for (const extra of [{ type: "reaction_added" }, { subtype: "message_changed" }, { edited: { ts: "123.002" } }, { bot_id: "BOT" },
    { text: "Se eu terminar a primeira parte da Aurora" }, { text: "Terminei mesmo?" },
    { text: "Aprovar — Aprovado o trabalho" }, { text: "O almoço está pronto" }]) expect(question(extra)).toBeNull();
  expect(progressMatches("Terminei a edição de Boreal", [first, other], false)).toEqual([]);
  expect(progressStatement("Terminei a primeira parte da Aurora. Como exporto a prévia?")).toBe(ambiguous);
});

it("distingue trabalho, oferta, código, lote e peça e não usa um trecho numérico parcial", () => {
  expect(progressMatches(report, [first, other], false)).toEqual([first]);
  expect(progressMatches(ambiguous, [first, other], false)).toEqual([first, other]);
  expect(progressMatches("AUR-124", [first, other], true)).toEqual([other]);
  expect(progressMatches("A segunda abertura", [first, other], true)).toEqual([other]);
  expect(progressMatches("AUR-1234", [first, other], true)).toEqual([]);
  expect(progressMatches("Não foi a VSL principal", [first, other], true)).toEqual([]);
  expect(progressMatches("Terminei a VSL principal de Aurora", [first, { ...first, id: id(), offer: "Boreal" }], false)).toEqual([first]);
  const one = { ...first, batch: 12, ad: 45 };
  expect(progressMatches("Terminei a peça 45 da leva 12", [one, { ...other, batch: 12, ad: 46 }], false)).toEqual([one]);
});

it("registra só a referência atribuída sem enviar resposta ou comando de conclusão", async () => {
  const incoming = job();
  mocks.rpc.mockResolvedValueOnce({ data: { state: "recorded" } });
  expect(await prepareProjectProgress(incoming, installation)).toBe(false);
  expect(mocks.rpc).toHaveBeenLastCalledWith("project_slack_progress", { p_org: installation.organizationId, p_actor: actor,
    p_input: { action: "save", job: incoming.id, lease: incoming.lease_id, statement: report, pending: null,
      items: [{ id: first.id, version: 1, boardVersion: 2 }] } });
});

it("dirige o esclarecimento ao autor sem mostrar as opções ou publicar em outro canal", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { state: "ask" } });
  const reply = await prepareProjectProgress(job({ text: ambiguous }), installation);
  expect(reply && reply.text).toMatch(/<@U1>.*thread/);
  expect(reply && reply.text).not.toMatch(/Aurora|VSL|abertura|AUR-/);
  expect(mocks.rpc.mock.calls[1][1].p_input.items).toHaveLength(2);
});

it("respeita rejeição da identidade, revogação e conversa não relacionada", async () => {
  mocks.person.mockResolvedValueOnce(null);
  expect(await prepareProjectProgress(job(), installation)).toBe(false);
  mocks.rpc.mockResolvedValueOnce({ data: { state: "ignored" } });
  expect(await prepareProjectProgress(job(), installation)).toBe(false);
  mocks.rpc.mockResolvedValueOnce({ data: { state: "skip" } });
  expect(await prepareProjectProgress(job({ kind: "thread_reply", ts: "123.3", text: "Como exportar?" }), installation)).toBeNull();
  expect(mocks.rpc).toHaveBeenCalledTimes(3);
});
