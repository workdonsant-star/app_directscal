import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/agent/follow-up/manual-follow-up-question-provider", () => ({ generateManualFollowupQuestion: vi.fn() }));
vi.mock("@/lib/data/agent-provider-data-source", () => ({ getActiveAgentProvider: vi.fn(), verifyAgentProvider: vi.fn() }));
vi.mock("@/lib/data/admin-adherence-data-source", () => ({ routineOrganizationId: vi.fn(() => "org-a") }));
vi.mock("@/lib/integrations/slack", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/integrations/slack")>(),
  getSlackBotTokenForOrganization: vi.fn(), getSlackWorkspaceUser: vi.fn(), openSlackDirectConversation: vi.fn(), postSlackMessage: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: vi.fn() }));

import { generateManualFollowupQuestion } from "@/lib/agent/follow-up/manual-follow-up-question-provider";
import { startManualActionPointFollowup } from "@/lib/data/manual-action-point-followups";
import { getActiveAgentProvider, verifyAgentProvider } from "@/lib/data/agent-provider-data-source";
import { getSlackBotTokenForOrganization, getSlackWorkspaceUser, openSlackDirectConversation, postSlackMessage } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const intent = { actionPointId: "point-a", expectedUpdatedAt: "2026-12-25T12:00:00Z", previousFollowupId: null };
const inserted = vi.fn();
const updated = vi.fn();
let version = "version-a";
let uncertain = false;
const slots = new Set<string>();
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

beforeEach(() => {
  vi.clearAllMocks();
  version = "version-a";
  uncertain = false;
  slots.clear();
  const point = { updated_at: intent.expectedUpdatedAt, frequency: "semanal", send_time: "09:00:00", weekdays: [1], schedule_starts_on: "2026-11-02", deadline: null,
    id: "point-a", organization_id: "org-a", asset_id: "asset-a", asset_version_id: "version-a", slack_team_id: "team-a", slack_user_id: "user-a", title: "Matriz de direitos de decisão", action: "Toda semana, revisar as decisões abertas." };
  const asset = { id: "asset-a", title: "Matriz", status: "publicado", archived_at: null, get current_published_version_id() { return version; } };
  const from = (table: string) => {
    let mode = "select";
    const filters = new Map<string, string>();
    const chain = {
      select: () => chain, eq: (key: string, value: string) => { filters.set(key, value); return chain; }, in: () => chain, order: () => chain, limit: () => chain,
      maybeSingle: async () => ({ data: mode === "update" ? { id: "cycle-a" } : table === "admin_company_action_points" ? point : table === "management_assets" ? asset :
        (uncertain && filters.get("status") === "incerto") || slots.has(filters.get("scheduled_slot") ?? "") ? { id: "cycle-a" } : null, error: null }),
      update: (value: { status: string }) => {
        updated(table, value);
        if (value.status === "incerto") uncertain = true;
        mode = "update"; return chain; },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: [{ question: "Pergunta anterior" }], error: null })),
    };
    return chain;
  };
  const rpc = (_name: string, args: { p_id: string; p_slot: string | null }) => {
    if (args.p_slot) slots.add(args.p_slot);
    return inserted(args) ?? { data: args.p_id, error: null };
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({ schema: () => ({ from, rpc }), from } as unknown as ReturnType<typeof createSupabaseAdminClient>);
  vi.mocked(getActiveAgentProvider).mockResolvedValue({ provider: "openai", model: "modelo-ficticio", apiKey: "chave-ficticia" } as Awaited<ReturnType<typeof getActiveAgentProvider>>);
  vi.mocked(verifyAgentProvider).mockResolvedValue(undefined);
  vi.mocked(getSlackBotTokenForOrganization).mockResolvedValue({ teamId: "team-a", botToken: "token" } as Awaited<ReturnType<typeof getSlackBotTokenForOrganization>>);
  vi.mocked(getSlackWorkspaceUser).mockResolvedValue({ userId: "user-a", name: "Mary Verguerio", avatarUrl: null });
  vi.mocked(openSlackDirectConversation).mockResolvedValue("D1");
  vi.mocked(postSlackMessage).mockResolvedValue({ channel: "D1", ts: "123.456" });
});

describe("envio da pergunta manual", () => {
  it("gera com o nome e histórico da mesma ação e persiste exatamente o texto enviado", async () => {
    vi.mocked(generateManualFollowupQuestion).mockResolvedValue("Mary, como está indo a manutenção da Matriz de direitos de decisão?");
    await startManualActionPointFollowup("org-a", "admin-a", "point-a", intent);
    expect(generateManualFollowupQuestion).toHaveBeenCalledWith(expect.objectContaining({ provider: "openai" }), expect.objectContaining({ name: "Mary", title: "Matriz de direitos de decisão", previousQuestions: ["Pergunta anterior"] }));
    expect(inserted).toHaveBeenCalledWith(expect.objectContaining({ p_question: "Mary, como está indo a manutenção da Matriz de direitos de decisão?" }));
    expect(postSlackMessage).toHaveBeenCalledWith("token", expect.objectContaining({ text: "Mary, como está indo a manutenção da Matriz de direitos de decisão?" }));
  });

  it("bloqueia tela antiga antes de gerar e conflito na reserva antes do Slack", async () => {
    const run = (input = intent) => startManualActionPointFollowup("org-a", "admin-a", "point-a", input);
    await expect(run({ ...intent, expectedUpdatedAt: "2026-12-24T12:00:00Z" })).rejects.toMatchObject({ status: 409 });
    await expect(startManualActionPointFollowup("org-a", "admin-a", "point-a", {
      ...intent, previousFollowupId: "outra-pergunta",
    })).rejects.toMatchObject({ status: 409 });
    expect(generateManualFollowupQuestion).not.toHaveBeenCalled();
    expect(verifyAgentProvider).not.toHaveBeenCalled();
    vi.mocked(generateManualFollowupQuestion).mockResolvedValueOnce("A revisão aconteceu?");
    inserted.mockReturnValueOnce({ error: { code: "PT409" } });
    await expect(run()).rejects.toMatchObject({ status: 409 });
    expect(openSlackDirectConversation).not.toHaveBeenCalled();
    expect(postSlackMessage).not.toHaveBeenCalled();
  });

  it("não grava nem envia quando a geração falha", async () => {
    vi.mocked(generateManualFollowupQuestion).mockRejectedValue(new Error("falha do provedor"));
    await expect(startManualActionPointFollowup("org-a", "admin-a", "point-a", intent)).rejects.toThrow("não conseguiu preparar a pergunta");
    expect(inserted).not.toHaveBeenCalled();
    expect(postSlackMessage).not.toHaveBeenCalled();
  });

  it("explica a indisponibilidade do Gemini sem enviar a pergunta", async () => {
    vi.mocked(generateManualFollowupQuestion).mockRejectedValue(new Error("O Gemini está temporariamente sobrecarregado. Nenhuma pergunta foi enviada. Tente novamente em alguns minutos."));
    await expect(startManualActionPointFollowup("org-a", "admin-a", "point-a", intent)).rejects.toThrow("Gemini está temporariamente sobrecarregado");
    expect(inserted).not.toHaveBeenCalled();
    expect(postSlackMessage).not.toHaveBeenCalled();
  });
});

describe("homologação local da ocorrência", () => {
  const slot = "2026-11-02T09:00:America/Sao_Paulo";
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T12:03:00Z"));
    vi.mocked(generateManualFollowupQuestion).mockResolvedValue("A revisão aconteceu?");
  });
  it("registra a versão e o destinatário uma vez e não presume falha sem relato", async () => {
    const run = () => startManualActionPointFollowup("org-a", null, "point-a", slot);
    await run();
    await expect(run()).rejects.toThrow("já foi preparada");
    expect(inserted).toHaveBeenCalledTimes(1);
    expect(inserted).toHaveBeenCalledWith(expect.objectContaining({
      p_slot: slot, p_point: "point-a", p_actor: null, p_updated_at: intent.expectedUpdatedAt,
    }));
    expect(postSlackMessage).toHaveBeenCalledTimes(1);
    expect(updated.mock.calls.map(([table, row]) => [table, row.status])).toEqual([
      ["manual_action_point_followups", "enviando"], ["manual_action_point_followups", "enviado"],
    ]);
  });
  it("bloqueia troca de publicação, instalação divergente e destinatário inativo antes da gravação", async () => {
    const run = () => startManualActionPointFollowup("org-a", null, "point-a", slot);
    version = "version-b";
    await expect(run()).rejects.toThrow("ativo publicado mudou");
    version = "version-a";
    vi.mocked(getSlackBotTokenForOrganization).mockResolvedValueOnce(null);
    await expect(run()).rejects.toThrow("Reconecte");
    vi.mocked(getSlackWorkspaceUser).mockResolvedValueOnce(null);
    await expect(run()).rejects.toThrow("não está ativo");
    expect(inserted).not.toHaveBeenCalled();
    expect(postSlackMessage).not.toHaveBeenCalled();
  });
  it.each([null, { teamId: "team-b", botToken: "outro" }, { teamId: "team-a", botToken: "substituido" }])(
    "não usa a instalação anterior se a conexão mudar ao abrir a conversa · %#", async current => {
      vi.mocked(openSlackDirectConversation).mockImplementationOnce(async () => {
        vi.mocked(getSlackBotTokenForOrganization).mockResolvedValueOnce(current);
        return "D1";
      });
      await expect(startManualActionPointFollowup("org-a", null, "point-a", slot)).rejects.toThrow("conexão");
      expect(updated).toHaveBeenLastCalledWith("manual_action_point_followups",
        expect.objectContaining({ status: "falhou", error_code: "instalacao_indisponivel" }));
      expect(postSlackMessage).not.toHaveBeenCalled();
      await expect(startManualActionPointFollowup("org-a", null, "point-a", slot)).rejects.toThrow("já foi preparada");
    });
  it("bloqueia a ocorrência seguinte quando o recibo aponta para outra conversa", async () => {
    const slack = await vi.importActual<typeof import("@/lib/integrations/slack")>("@/lib/integrations/slack");
    const transport = vi.fn().mockResolvedValue(Response.json({ ok: true, channel: "D2", ts: "123.456" }));
    vi.stubGlobal("fetch", transport);
    vi.mocked(postSlackMessage).mockImplementationOnce(slack.postSlackMessage);
    await expect(startManualActionPointFollowup("org-a", null, "point-a", slot)).rejects.toThrow("ficou incerto");
    expect(updated).toHaveBeenLastCalledWith("manual_action_point_followups",
      expect.objectContaining({ status: "incerto", error_code: "envio_sem_confirmacao" }));
    vi.setSystemTime(new Date("2026-11-09T12:04:00Z"));
    await expect(startManualActionPointFollowup("org-a", null, "point-a", slot.replace("02T", "09T"))).rejects.toThrow("envio incerto");
    expect(transport).toHaveBeenCalledTimes(1);
    expect(postSlackMessage).toHaveBeenCalledTimes(1);
  });
  it("não repete envio sem confirmação mesmo na próxima semana", async () => {
    vi.mocked(postSlackMessage).mockRejectedValueOnce(new Error("tempo esgotado"));
    await expect(startManualActionPointFollowup("org-a", null, "point-a", slot)).rejects.toThrow("ficou incerto");
    vi.setSystemTime(new Date("2026-11-09T12:04:00Z"));
    await expect(startManualActionPointFollowup("org-a", null, "point-a", slot.replace("02T", "09T"))).rejects.toThrow("envio incerto");
    expect(postSlackMessage).toHaveBeenCalledTimes(1);
    expect(updated).toHaveBeenLastCalledWith("manual_action_point_followups", expect.objectContaining({ status: "incerto" }));
  });
});
