import { beforeEach, expect, it, vi } from "vitest";
import { absenceNotice } from "@/lib/contracts/project-absence";
import { personalDecisions } from "@/lib/contracts/project-decisions";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { prepareProjectAbsence } from "@/lib/integrations/project-absence";
import { getQuestionEvent } from "@/lib/integrations/slack-question";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), person: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", () => ({ getSlackWorkspaceUser: mocks.person }));
const id = () => crypto.randomUUID();
const ts = (Date.parse("2031-02-02T01:30:00Z") / 1000).toFixed(6);
const event = { type: "message", user: "U1", channel: "C1", channel_type: "channel", ts, text: "Vou faltar amanhã por um motivo pessoal." };
const question = (changes = {}) => getQuestionEvent({ type: "event_callback", team_id: "T1", event: { ...event, ...changes } });
const installation = { organizationId: id(), teamId: "T1", botUserId: "BOT", botToken: "fixture" };
const job = () => slackDeliveryJobSchema.parse({ id: id(), event_id: "fixture", organization_id: installation.organizationId,
  team_id: "T1", lease_id: id(), attempts: 1, reply: null, question: question() });
beforeEach(() => { vi.resetAllMocks(); mocks.person.mockResolvedValue({ userId: "U1" }); });

it("retira motivos antes da fila e interpreta a data na hora da mensagem em Brasília", () => {
  expect(question()).toMatchObject({ kind: "ambient", text: "Ausência 2031-02-02 2031-02-02" });
  expect(question({ channel: "D1", channel_type: "im", text: "Estarei ausente dia 02/02/2031, consulta particular." }))
    .toMatchObject({ kind: "direct", text: "Ausência 2031-02-02 2031-02-02" });
  expect(question({ type: "app_mention", text: "<@BOT> Vou ficar ausente de 2/2 até 5/2. Assunto particular" }))
    .toMatchObject({ kind: "mention", text: "Ausência 2031-02-02 2031-02-05" });
  expect(absenceNotice("Não poderei trabalhar hoje", ts)).toBe("Ausência 2031-02-01 2031-02-01");
});

it("não interpreta hipóteses, terceiros, edição ou intervalo indefinido", () => {
  for (const text of ["A Ana vai faltar hoje", "Se eu faltar amanhã", "Vou faltar amanhã?", "Vou faltar de 10/02 até 05/02",
    "Vou faltar dia 31/02", "Estarei ausente de 02/02 até sexta", "Vou faltar amanhã de manhã"]) expect(question({ text })).toBeNull();
  expect(question({ edited: { user: "U1" } })).toBeNull();
  expect(question({ bot_id: "B1" })).toBeNull();
  expect(question({ text: "ANDAMENTO · Falta revisar" })).toBeNull();
});

it("só encaminha a reserva verificada, sem resposta pública nem indicação fornecida pelo autor", async () => {
  const incoming = job();
  mocks.rpc.mockResolvedValue({ data: { state: "recorded" } });
  expect(await prepareProjectAbsence(incoming, installation)).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledWith("project_absence", { p_org: installation.organizationId, p_actor: null,
    p_input: { job: incoming.id, lease: incoming.lease_id } });
  mocks.person.mockResolvedValue(null);
  expect(await prepareProjectAbsence(incoming, installation)).toBe(false);
  expect(await prepareProjectAbsence(incoming, { ...installation, teamId: "T2" })).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledOnce();
});

it("exige uma indicação nominal e evidência de experiência sem dados pessoais da ausência", () => {
  const base = { id: id(), revision: 1, state: "open", mine: true, canOpen: true, delegation: null, requester: "Cris",
    holder: "Ivo", createdAt: new Date().toISOString(), expiresAt: new Date().toISOString(), reason: "Manter data",
    impact: "Troca", itemId: id(), title: "Edição", version: 1, pipelineId: id(), outcome: null,
    action: "substitute", proposed: "Leo", original: null };
  const evidence = { stage: "Edição", deadline: "2031-02-02", matching: 2, open: 3, dueFirst: 1 };
  const valid = (changes = {}, proposed = "Leo") => personalDecisions.safeParse({ canWrite: true,
    entries: [{ ...base, proposed, evidence: { ...evidence, ...changes } }] }).success;
  expect(valid()).toBe(true);
  expect(valid({}, "")).toBe(false);
  for (const invalid of [{ matching: 0 }, { dueFirst: 4 }, { motive: "detalhe" }]) expect(valid(invalid)).toBe(false);
});
