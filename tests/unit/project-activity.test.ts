import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { readActivityQuery, activityEvent, activityPage } from "@/lib/contracts/project-activity";

const row = { actionId: randomUUID(), itemId: randomUUID(), version: 1, title: "Leva 20", pipelineId: randomUUID(),
  pipeline: "Copywriting", agent: "projetos", at: "2026-12-28T12:30:00Z", diagnostic: null, category: "execution",
  channel: "panel", kind: "batch", basis: null, details: false, outcome: "created", pending: "deadline" };

it("recusa repetição, datas impossíveis, escopo externo e paginação inválida", () => {
  for (const query of ["agent=rotinas&agent=projetos", "date=2026-02-29", "actor=1", "page=-1", "page=100001", "q=%20"])
    expect(readActivityQuery(new URLSearchParams(query))).toBeNull();
});
it("aceita um recorte por data, agente, esteira e tarefa", () => {
  const query = { agent: "projetos", pipelineId: row.pipelineId, itemId: row.itemId, date: "2026-12-29" };
  expect(readActivityQuery(new URLSearchParams(query))).toEqual({ ...query, page: 1 });
});
it("exige origem e limita a projeção pública", () => {
  expect(activityEvent.parse(row)).toEqual(row);
  for (const extra of [{ notes: "suporte" }, { statement: "privado" }, { version: 0 }, { pipelineId: null }])
    expect(activityEvent.safeParse({ ...row, ...extra }).success).toBe(false);
  expect(activityPage.safeParse({ entries: Array(21).fill(row), page: 1, total: 21, hasEvents: true, pipelines: [] }).success).toBe(false);
});
it("identifica uma rotina pelo diagnóstico sem dados da pessoa", () => {
  expect(activityEvent.safeParse({ ...row, agent: "rotinas", kind: "routine", outcome: "opened",
    pending: null, pipelineId: null, pipeline: null, diagnostic: randomUUID() }).success).toBe(true);
});
