import { beforeEach, expect, it, vi } from "vitest";
import { inspection, slackDeliveryJobSchema, type SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { projectDaySummary, projectSilences } from "@/lib/contracts/project-workday";
import { scheduleProjectWorkday, workdayMessage } from "@/lib/integrations/project-workday";
import { reconcileProjectNotice, scheduleProjectNotices } from "@/lib/integrations/project-notices";
import { processSlackDelivery } from "@/lib/integrations/slack-delivery";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), install: vi.fn(), user: vi.fn(), dm: vi.fn(), history: vi.fn(), bot: vi.fn(),
  claim: vi.fn(), defer: vi.fn(), post: vi.fn(), transition: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/slack-identity-data-source", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", () => ({
  getSlackInstallation: mocks.install, getSlackWorkspaceUser: mocks.user, openSlackDirectConversation: mocks.dm,
  getSlackBotUserId: mocks.bot, fetchSlackConversation: mocks.history, postSlackMessage: mocks.post,
}));
vi.mock("@/lib/integrations/slack-delivery-store", () => ({ claimSlackDelivery: mocks.claim, transitionSlackDelivery: mocks.transition }));
vi.mock("@/lib/integrations/routine-contacts", () => ({ deferRoutineContact: mocks.defer }));
vi.mock("@/lib/integrations/project-quality", () => ({ prepareQualityReport: vi.fn() }));
vi.mock("@/lib/integrations/project-orders", () => ({}));
vi.mock("@/lib/integrations/slack-question-service", () => ({}));
vi.mock("@/lib/integrations/routine-replies", () => ({}));
vi.mock("@/lib/data/manual-action-point-followups", () => ({}));

const id = crypto.randomUUID();
const org = crypto.randomUUID();
const job: SlackDeliveryJob = {
  id, event_id: "aviso/" + id, organization_id: org, team_id: "T1", attempts: 1, lease_id: crypto.randomUUID(), reply: null,
  question: { kind: "aviso", cycleId: crypto.randomUUID(), teamId: "T1", userId: "U1", channel: "pendente", ts: "0.0" },
};
const pending = { id, team: "T1", user: "U1", org, channel: "D1", updatedAt: "2027-01-04T15:00:00Z" };
const proof = { client_msg_id: id, ts: "1234.0001", user: "B1" };
const send = { data: { disposition: "enviar", kind: "assigned" } };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.install.mockResolvedValue({ teamId: "T1", organizationId: org, botToken: "fixture" });
  mocks.user.mockResolvedValue({ userId: "U1" });
  mocks.bot.mockResolvedValue("B1");
  mocks.dm.mockResolvedValue("D1");
  mocks.claim.mockResolvedValue(job);
  mocks.transition.mockResolvedValue(true);
  mocks.post.mockResolvedValue({ ts: proof.ts, channel: "D1" });
});
it("permite só avisos com destino resolvido pelo serviço e no máximo 25 novos envios por ciclo", async () => {
  expect(slackDeliveryJobSchema.parse(job)).toEqual(job);
  expect(slackDeliveryJobSchema.safeParse({ ...job, question: { ...job.question, channel: "D1" } }).success).toBe(false);
  expect(inspection.safeParse({ ...pending, channel: "C1" }).success).toBe(false);
  mocks.rpc.mockResolvedValueOnce({ data: 25 }).mockResolvedValueOnce({ data: 26 });
  expect(await scheduleProjectNotices()).toBe(25);
  await expect(scheduleProjectNotices()).rejects.toThrow();
});
it("não repete a ação de negócio depois do commit e da perda de confirmação", async () => {
  mocks.rpc.mockResolvedValue(send);
  mocks.transition.mockImplementation(async (_, __, op) => { if (op === "concluir") throw new Error(); return true; });
  await expect(processSlackDelivery()).rejects.toThrow();
  expect(mocks.post).toHaveBeenCalledExactlyOnceWith("fixture", expect.objectContaining({ channel: "D1", clientMsgId: id }));
  mocks.rpc.mockResolvedValueOnce({ data: pending }).mockResolvedValueOnce({ data: true });
  mocks.history.mockResolvedValue([proof]);
  expect(await reconcileProjectNotice()).toBe(true);
  expect(mocks.rpc).toHaveBeenLastCalledWith("project_notice_dispatch", { p_input: {
    action: "confirm", channel: "D1", id, ts: proof.ts, updatedAt: pending.updatedAt,
  } });
  expect(mocks.post).toHaveBeenCalledTimes(1);
});
it("não infere entrega, ausência ou autorização para repetir a partir de histórico parcial", async () => {
  mocks.rpc.mockResolvedValue({ data: pending });
  for (const messages of [[], [{ ...proof, user: "U1" }], [{ ...proof, client_msg_id: crypto.randomUUID() }], [proof, proof]]) {
    mocks.history.mockResolvedValue(messages);
    expect(await reconcileProjectNotice()).toBe(false);
  }
  mocks.dm.mockResolvedValue("D2");
  expect(await reconcileProjectNotice()).toBe(false);
  expect(mocks.history).toHaveBeenCalledTimes(4);
  expect(mocks.rpc.mock.calls.every(([, args]) => args.p_input.action === "inspect")).toBe(true);
  expect(mocks.post).not.toHaveBeenCalled();
});

const dayJob = { ...job, question: { ...job.question, kind: "expediente" } };
const summary = projectDaySummary.parse({
  slot: "open", day: "2027-01-08", total: 1, done: 0,
  items: [{ id: crypto.randomUUID(), pipelineId: crypto.randomUUID(), version: 1, title: "Roteiro | <@U1>",
    deadline: "2027-01-08", dueTime: "11:00", priority: "Alta", dependency: "Áudio", commitment: "2027-01-09",
    done: false, delivered: false, informed: false, gap: true }],
});
it("confere contagens do agendador, escopo privado, jornada e critério de fechamento", async () => {
  const counts = { queued: 2, silences: 1 };
  mocks.rpc.mockResolvedValueOnce({ data: counts }).mockResolvedValueOnce({ data: { ...counts, queued: 51 } });
  expect(await scheduleProjectWorkday()).toEqual(counts);
  await expect(scheduleProjectWorkday()).rejects.toThrow();
  expect(slackDeliveryJobSchema.parse(dayJob)).toEqual(dayJob);
  expect(slackDeliveryJobSchema.safeParse({ ...dayJob, question: { ...dayJob.question, channel: "CTEAM" } }).success).toBe(false);
  expect(projectDaySummary.safeParse({ ...summary, slot: "close", items: [{ ...summary.items[0], gap: false }] }).success).toBe(false);
  expect(projectSilences.safeParse([{ id, deliveredAt: pending.updatedAt, recordedAt: pending.updatedAt,
    repliedAt: null, text: "Relato privado" }]).success).toBe(false);
  const message = workdayMessage(summary);
  expect(message).toContain("Alta · 08/01/2027 às 11:00 · Depende de Áudio · Compromisso em 09/01/2027");
  expect(message).toContain("Roteiro");
  expect(message).not.toContain("/operacoes/esteiras");
  expect(message).not.toContain("<@U1>");
});

it("revalida uma DM preparada e descarta a cobrança que perdeu o motivo antes de reservar", async () => {
  const old = { ...dayJob, reply: { text: "Texto anterior", channel: "D1" } };
  mocks.claim.mockResolvedValue(old);
  const opening = { data: { disposition: "enviar", summary } };
  mocks.rpc.mockResolvedValueOnce(opening).mockResolvedValueOnce({ data: { disposition: "cancelar" } });
  await processSlackDelivery();
  expect(mocks.post).not.toHaveBeenCalled();
  expect(mocks.transition).toHaveBeenLastCalledWith(id, job.lease_id, "ignorar", undefined);
  mocks.rpc.mockResolvedValue(opening);
  await processSlackDelivery();
  expect(mocks.post).toHaveBeenCalledExactlyOnceWith("fixture", expect.objectContaining({
    channel: "D1", clientMsgId: id, text: workdayMessage(summary),
  }));
});

it("mantém o silêncio pessoal e respeita o cancelamento por troca de sessão", async () => {
  mocks.claim.mockResolvedValue(dayJob);
  mocks.rpc.mockResolvedValueOnce({ data: { disposition: "adiar", availableAt: pending.updatedAt } });
  await processSlackDelivery();
  expect(mocks.defer).toHaveBeenCalledOnce();
  expect(mocks.user).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValue({ data: { disposition: "enviar", summary } });
  mocks.transition.mockImplementation(async (_, __, op) => op !== "enviar");
  await processSlackDelivery();
  expect(mocks.post).not.toHaveBeenCalled();
});

it("direciona a decisão para Sua vez por DM e evita divulgar a tarefa", async () => {
  mocks.rpc.mockResolvedValue({ data: { disposition: "enviar", kind: "decision", reference: "0123456789ab" } });
  await processSlackDelivery();
  expect(mocks.post).toHaveBeenCalledExactlyOnceWith("fixture", expect.objectContaining({
    channel: "D1", clientMsgId: id, text: expect.stringContaining("0123456789ab em Sua vez"),
  }));
  expect(mocks.post.mock.calls[0][1].text).not.toContain(job.question.userId);
});
it("adia no silêncio e cancela quando a reserva detecta revogação durante o preparo", async () => {
  const availableAt = "2027-01-05T15:00:00Z";
  mocks.rpc.mockResolvedValueOnce({ data: { disposition: "adiar", availableAt } })
    .mockResolvedValueOnce(send).mockResolvedValueOnce({ data: { disposition: "cancelar" } });
  await processSlackDelivery();
  expect(mocks.defer).toHaveBeenCalledWith(job, availableAt);
  expect(mocks.dm).not.toHaveBeenCalled();
  await processSlackDelivery();
  expect(mocks.transition.mock.calls.map(call => call[2])).toEqual(["preparar", "ignorar"]);
  expect(mocks.post).not.toHaveBeenCalled();
});
