import { expect, it, vi } from "vitest";
import { conversationRequest } from "@/lib/contracts/project-conversation";
import { changedSources, isProjectFollowUp } from "@/lib/data/project-conversation";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/project-intent", () => ({}));
vi.mock("@/lib/data/project-work", () => ({}));
vi.mock("@/lib/data/work-pipelines", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));

it("pede dados atuais sem interpretar uma ordem como continuidade", () => {
  for (const text of ["E agora?", "O que mudou?", "E a previsão?", "Qual o prazo agora?", "Atualize."])
    expect(isProjectFollowUp(text)).toBe(true);
  for (const text of ["E agora crie mais uma", "E se fizéssemos duas levas?", "Atualize a prioridade"])
    expect(isProjectFollowUp(text)).toBe(false);
});

it("só descreve alterações de fontes ainda disponíveis e não expõe dados do responsável anterior", () => {
  const row = { id: crypto.randomUUID(), version: 1, assigneeId: crypto.randomUUID(), stageId: crypto.randomUUID(), deadline: "2027-01-08" };
  const hidden = { ...row, id: crypto.randomUUID() };
  const current = { ...row, version: 2, assigneeId: null, deadline: null, stageId: crypto.randomUUID() };
  expect(changedSources(null, [row])).toEqual([]);
  expect(changedSources([row, hidden], [row])).toEqual([]);
  expect(changedSources([row, hidden], [current])).toEqual([{ id: row.id, fields: ["deadline", "assignee", "stage"] }]);
  expect(changedSources([], [current])).toEqual([{ id: row.id, fields: ["new"] }]);
});

it("não aceita alçada, empresa ou histórico enviados pelo navegador", () => {
  const request = { action: "refresh", requestId: crypto.randomUUID(), threadId: crypto.randomUUID() };
  expect(conversationRequest.safeParse(request).success).toBe(true);
  for (const extra of [{ role: "owner" }, { org: crypto.randomUUID() }, { history: [] }, { message: "Crie" }])
    expect(conversationRequest.safeParse({ ...request, ...extra }).success).toBe(false);
});
