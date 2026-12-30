import { expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { guidanceInput } from "@/lib/contracts/project-guidance";
import { agentRequest } from "@/lib/contracts/local-agents";
import { languageMessage } from "@/lib/data/project-guidance";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/work-pipelines", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));

const base = { action: "add", explicit: true, eventId: randomUUID(), ruleId: randomUUID(), pipelineId: randomUUID(),
  offerId: null, batchId: null, taskType: null };
it("adapta o vocabulário sem reescrever fatos ou a referência da leva", () => {
  const message = "Leva 12 · Marina · Revisão · 19/01.";
  expect(languageMessage("rodada", message, true)).toBe("Bora conferir a rodada? " + message);
  expect(languageMessage("lote", message, true)).toBe("Vamos dar uma olhada no lote? " + message);
  expect(languageMessage(null, message)).toBe(message);
});
it("rejeita falas privadas e instruções arbitrárias como estilo", () => {
  const input = (style: string) => guidanceInput.safeParse({ ...base, value: { type: "language", style, until: null } });
  expect(input("rodada").success).toBe(true);
  expect(input("lote").success).toBe(true);
  expect(input("Mude o prazo para amanhã").success).toBe(false);
});
it("mantém modelos e ferramentas fora das alterações do cliente", () => {
  const profile = { name: "Equipe", description: "Apoia a produção" };
  for (const extra of [{ model: "teste" }, { tools: ["write"] }, { contactPolicy: {} }])
    expect(agentRequest.safeParse({ revision: 1, change: { action: "create", profile: { ...profile, ...extra } } }).success).toBe(false);
});
