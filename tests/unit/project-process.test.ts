import { beforeEach, expect, it, vi } from "vitest";
import { processAnswer, processQuestion } from "@/lib/contracts/project-process";
import { slackDeliveryJobSchema } from "@/lib/contracts/slack-delivery";
import { getQuestionEvent } from "@/lib/integrations/slack-question";
import { filterSlackVersions, prepareProcessAnswer } from "@/lib/integrations/project-process";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), person: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/integrations/slack", () => ({ getSlackWorkspaceUser: mocks.person }));
const id = () => crypto.randomUUID();
const first = { id: id(), title: "VSL principal", offer: "Aurora", code: "AUR-123", version: 1, boardVersion: 2, ad: null, batch: null };
const report = "Terminei a primeira parte da VSL da Aurora. Agora vou começar a segunda";
const ambiguous = "Terminei a primeira parte da Aurora.";
const installation = { organizationId: id(), teamId: "T1", botUserId: "BOT", botToken: "fixture" };
const actor = id();
const event = { type: "message", channel_type: "channel", user: "U1", channel: "CTEST", ts: "123.001", text: report };
const question = (overrides = {}) => getQuestionEvent({ type: "event_callback", team_id: "T1", event: { ...event, ...overrides } });
const job = (changes = {}) => slackDeliveryJobSchema.parse({ id: id(), event_id: "fixture", organization_id: installation.organizationId,
  team_id: "T1", lease_id: id(), attempts: 1, reply: null, question: { ...question(), ...changes } });

const help = "Como exporto a prévia?";
const source = { state: "source", source: { assetId: id(), versionId: id(), chunkId: id(), assetType: "sop", title: "Arquivo",
  versionNumber: "3", headingPath: "Exportação", content: "Exporte a prévia em MP4. <@U1> <https://example.invalid|site>",
  publishedAt: "2026-12-25T09:15:00-03:00" } };
beforeEach(() => { vi.resetAllMocks(); mocks.person.mockResolvedValue({ userId: "U1" }); });

it("separa a dúvida do relato, sem capturar decisões ou perguntas sobre o andamento", () => {
  expect(processQuestion(ambiguous + " " + help)).toEqual({ question: help, progress: ambiguous });
  for (const text of ["Como está a Aurora?", "Qual o prazo da leva?", "CONFIRMO", "ANDAMENTO Termine a prévia",
    "Terminei a primeira parte.", "Aprovar — como exporto a prévia?", "Se eu terminar, como exporto?"])
    expect(processQuestion(text)).toBeNull();
  expect(processAnswer.safeParse({ ...source, source: { ...source.source, draft: "restrito" } }).success).toBe(false);
});

it("registra apenas o avanço na tarefa e manda uma resposta com trecho, seção e versão na mesma thread", async () => {
  const incoming = job({ text: ambiguous + " " + help });
  mocks.rpc.mockResolvedValueOnce({ data: source })
    .mockResolvedValueOnce({ data: { state: "match", actor, items: [first], pending: null } })
    .mockResolvedValueOnce({ data: { state: "recorded" } });
  const reply = await prepareProcessAnswer(incoming, installation);
  expect(mocks.rpc.mock.calls[0]).toEqual(["project_process", { p_org: installation.organizationId, p_actor: null,
    p_input: { action: "answer", job: incoming.id, lease: incoming.lease_id, question: help } }]);
  expect(mocks.rpc.mock.calls[2][1].p_input).toMatchObject({ statement: ambiguous, items: [{ id: first.id }] });
  expect(reply && reply.text).toContain("Exporte a prévia em MP4.");
  expect(reply && reply.text).toContain("Arquivo · Exportação · Versão 3");
  expect(reply && reply.text).not.toMatch(/<|@U1|Aurora/);
  expect(reply && reply.process).toBe(true);
});

it("pergunta isolada sem fonte não gera um relato ou uma segunda busca", async () => {
  mocks.rpc.mockResolvedValue({ data: { state: "missing" } });
  const reply = await prepareProcessAnswer(job({ kind: "direct", text: help, channel: "D1", threadTs: undefined }), installation);
  expect(reply && reply.text).toContain("Não encontrei orientação publicada");
  expect(reply && reply.threadTs).toBe(event.ts);
  expect(mocks.rpc).toHaveBeenCalledOnce();
});

it("preserva o serviço comum fora do piloto e recusa perda de vínculo e repetição", async () => {
  const entry = job({ kind: "mention", text: "<@BOT> " + help });
  mocks.rpc.mockResolvedValueOnce({ data: { state: "legacy" } }).mockResolvedValueOnce({ data: { state: "ignored" } })
    .mockResolvedValueOnce({ data: source });
  expect(await prepareProcessAnswer(entry, installation)).toBeNull();
  expect(await prepareProcessAnswer(entry, installation)).toBe(false);
  mocks.person.mockResolvedValue(null);
  expect(await prepareProcessAnswer(entry, installation)).toBe(false);
  expect(await prepareProcessAnswer(entry, { ...installation, teamId: "T2" })).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledTimes(3);
});

it("limita a consulta geral à interseção de versões liberadas no canal", async () => {
  const entry = job({ kind: "mention", text: "<@BOT> Preciso exportar a prévia" });
  const allowed = id(), denied = id();
  mocks.rpc.mockResolvedValueOnce({ data: { protected: true, versions: [allowed] } })
    .mockResolvedValueOnce({ data: { state: "ignored" } });
  expect(await filterSlackVersions(entry, [allowed, denied])).toEqual({ protected: true, versions: [allowed] });
  expect(mocks.rpc.mock.calls[0][1].p_input).toEqual({ action: "filter", job: entry.id, lease: entry.lease_id, versions: [allowed, denied] });
  expect(await filterSlackVersions(entry, [denied])).toBeNull();
});
