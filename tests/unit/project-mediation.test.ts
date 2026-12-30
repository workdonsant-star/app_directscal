import { beforeEach, expect, it, vi } from "vitest";
import { mediationCommand, mediationResult } from "@/lib/contracts/project-mediation";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { decisionChange } from "@/lib/contracts/project-decisions";
import { prepareMediation } from "@/lib/integrations/project-mediation";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), person: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", () => ({ getSlackWorkspaceUser: mocks.person }));
const id = () => crypto.randomUUID();
const text = "Priorize Aurora em 10/03/2031 às 09:00 na ilha de edição.";
const direct = { kind: "direct" as const, channel: "D1", ts: "123.01", teamId: "T1", userId: "UL1", text };
const target = { ...direct, kind: "thread_reply" as const, threadTs: "122.01", channel: "CLEAD" };
const topic = { kind: "mediacao", teamId: "T1", userId: "UL1", secondUser: "UL2", ts: "0.0", channel: "CLEAD", cycleId: id() };
const installation = { organizationId: id(), teamId: "T1", botUserId: "BOT", botToken: "fixture" };
const job = (question: unknown) => slackDeliveryJobSchema.parse({ id: id(), event_id: "fixture", organization_id: installation.organizationId,
  team_id: "T1", lease_id: id(), attempts: 1, reply: null, question });
beforeEach(() => { vi.resetAllMocks(); mocks.person.mockImplementation(async (_, userId) => ({ userId })); });

it("limita ordens ao pedido inequívoco e votos ao tópico", () => {
  expect(mediationCommand(direct)).toEqual({ action: "order", reference: "Aurora", slot: "2031-03-10T09:00", resource: "editing" });
  expect(mediationCommand({ ...direct, text: "Priorize Atlas" })).toMatchObject({ reference: "Atlas", slot: null });
  for (const text of ["Priorize qual?", "Priorize a outra em 31/02/2031 às 12:00", "Aprovar — confirmado", "B", "Impasse"])
    expect(mediationCommand({ ...direct, text })).toBeNull();
  expect(mediationCommand({ ...target, text: "Prefiro a opção B" })).toEqual({ action: "vote", vote: "B" });
  expect(mediationCommand({ ...target, text: "Sem acordo." })).toEqual({ action: "vote", vote: "impasse" });
  expect(mediationCommand({ ...target, text: "A ou B?" })).toBeNull();
});

it("usa só referências, horários e menções validadas, sem o texto da DM", async () => {
  const output = { state: "topic", first: "11aaaa11", second: "22bbbb22", when: "10/03/2031 09:00", suggestion: "B" };
  mocks.rpc.mockResolvedValue({ data: output });
  const prepared = await prepareMediation(job(topic), installation);
  expect(prepared && prepared.text).toContain("<@UL1> e <@UL2>");
  expect(prepared && prepared.text).toContain("Sugiro B");
  expect(prepared && prepared.text).not.toMatch(/Aurora|ilha|https/);
  expect(mediationResult.safeParse({ ...output, text }).success).toBe(false);
  expect(() => job({ ...topic, secondUser: "U> <@canal" })).toThrow();
  mocks.person.mockResolvedValue(null);
  expect(await prepareMediation(job(topic), installation)).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledOnce();
});

it("avisa em privado sobre a configuração e publica o resultado sem o motivo", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { state: "unconfigured" } })
    .mockResolvedValueOnce({ data: { state: "result", winner: "A", agreed: false } });
  const failed = await prepareMediation(job(direct), installation);
  expect(failed && failed.text).toContain("grupo de liderança");
  const result = await prepareMediation(job({ ...topic, threadTs: "112.023" }), installation);
  expect(result && result.text).toContain("A opção A tem prioridade.");
  expect(result && result.text).not.toContain("@");
  expect(mocks.rpc.mock.calls[1][1].p_input).toMatchObject({ action: "render" });
});

it("não aceita opção arbitrária para a decisão", () => {
  const answer = { action: "respond", answer: "approve", id: id(), requestId: id(), revision: 1, version: 1, reason: "Antecipar" };
  expect(decisionChange.safeParse({ ...answer, choice: "B" }).success).toBe(true);
  expect(decisionChange.safeParse({ ...answer, choice: "C" }).success).toBe(false);
});
