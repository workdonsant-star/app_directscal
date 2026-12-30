import { describe, expect, it, vi } from "vitest";
import { projectWorkQuery, type ProjectWorkSources } from "@/lib/contracts/project-work";
import { resolveProjectPortfolio, resolveProjectWork } from "@/lib/data/project-work";
import { completionPlan } from "@/lib/project-plan";
import { projectToday, todayVisit } from "@/lib/contracts/project-today";
import { todaySummary } from "@/lib/project-today";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
vi.mock("@/lib/data/work-pipelines", () => ({}));

const id = () => crypto.randomUUID();
const readAt = "2027-01-02T13:00:00.000Z";
const request = { offer: "Aurora", batch: 12 };
const offer = { id: id(), title: "Aurora", code: "AUR", version: 1, pipelineId: id(), pipeline: "Copywriting" };
const task = {
  id: id(), version: 2, pipelineId: offer.pipelineId, pipeline: offer.pipeline, boardVersion: 1,
  stageId: id(), stage: "Revisão", done: false, title: "Criativo", assignee: null, assigneeId: null,
  inOffer: true, kind: "creative", batch: 12, ad: 45, hook: 1, dependencies: [], parentId: null,
  originalDeadline: "2027-01-07", deadline: "2027-01-08", dueTime: "10:00", updatedAt: readAt,
  enteredAt: "2027-01-02T12:00:00.000Z", samples: 3, median: 7200,
};
const sources: ProjectWorkSources = { offers: [offer], readAt, tasks: [task], transfers: [], commitments: [] };

describe("plano por oferta", () => {
  const main = { ...offer, assigneeId: null, assignee: null, phase: "Em teste", deadline: null };
  const other = { ...main, id: id() };
  const item = { ...task, offerId: offer.id, assigneeId: id(), assignee: "Ana" };
  const linked = { ...item, id: id(), title: "Voz", deadline: null };
  const complete = { ...item, id: id(), done: true };
  it("recalcula Hoje por oferta sem duplicar uma tarefa atrasada e bloqueada ou o combinado compartilhado", () => {
    const second = { ...linked, offerId: other.id };
    const project = { id: id(), title: "Revisão", version: 4, deadline: null, status: "planejada", itemIds: [item.id, linked.id] };
    const portfolio = resolveProjectPortfolio({ ...sources, offers: [main, other], tasks: [
      { ...item, deadline: "2027-01-02", dueTime: "09:30", dependencies: [linked.id] }, second, complete,
    ], commitments: [project] });
    const data = projectToday.parse({ ...portfolio, seen: { [item.id]: 1, [main.id]: 1, [project.id]: 4, [complete.id]: complete.version },
      differences: { [item.id]: ["deadline"] }, timeZone: "America/Sao_Paulo", actions: [{ id: linked.id, kind: "confirmed" }] });
    const overview = todaySummary(data, "");
    expect(overview.metrics.map(row => row.entries.length)).toEqual([2, 1, 1, 1]);
    const one = todaySummary(data, main.id);
    expect(one.versions.map(row => row.id).sort()).toEqual([main.id, item.id, complete.id, project.id].sort());
    expect(one.actions).toEqual([]);
    expect(one.changes.map(row => row.id)).toEqual([item.id]);
    expect(one.changes[0].detail).toContain("Novo prazo em 02/01/2027 às 09:30");
    expect(one.rows[0]).toMatchObject({ late: true, blocked: true, estimate: null, completed: 1 });
    expect(todaySummary({ ...data, timeZone: "America/Manaus" }, main.id).rows[0]).toMatchObject({ late: false, blocked: true });
    expect(todaySummary(data, other.id).metrics.map(row => row.entries.length)).toEqual([1, 1, 0, 0]);
    expect(todaySummary({ ...data, seen: {} }, "").changes).toEqual([]);
  });
  it("rejeita marcação duplicada, fora de intervalo ou atribuída a outra pessoa", () => {
    const visit = { action: "seen", items: [{ id: item.id, version: 3 }] };
    expect(todayVisit.parse(visit)).toEqual(visit);
    for (const bad of [{ actor: id() }, { items: [] }, { items: [...visit.items, ...visit.items] }, { items: [{ id: item.id, version: 0 }] }])
      expect(todayVisit.safeParse({ ...visit, ...bad }).success).toBe(false);
  });
  it("separa homônimas, ignora etapas concluídas e pergunta só pelos campos ausentes", () => {
    const { offers } = resolveProjectPortfolio({ ...sources, offers: [main, other], tasks: [
      { ...item, dependencies: [linked.id, complete.id] }, linked, complete, { ...item, id: id(), offerId: other.id, assigneeId: null },
    ] });
    expect(completionPlan(offers[0].tasks)).toMatchObject({ estimate: null, steps: [
      { task: { id: linked.id }, level: 1, question: "Qual é o prazo combinado?" },
      { task: { id: item.id }, level: 2, waiting: [{ id: linked.id }], question: null },
    ] });
    expect(completionPlan(offers[1].tasks)).toMatchObject({ estimate: "2027-01-02T14:00:00.000Z", steps: [
      { task: { deadline: task.deadline }, question: "Quem assume esta tarefa?" },
    ] });
  });
  it("não inventa uma sequência ou uma data para dependências circulares", () => {
    const { offers } = resolveProjectPortfolio({ ...sources, offers: [main], tasks: [
      { ...item, dependencies: [linked.id] }, { ...linked, dependencies: [item.id] },
    ] });
    expect(completionPlan(offers[0].tasks)).toMatchObject({ estimate: null, steps: [{ level: null }, { level: null }] });
    expect(completionPlan([])).toEqual({ estimate: null, steps: [] });
  });
});

describe("fontes do Gestor", () => {
  it("recusa seletores incompletos, duplicação de origem e tentativa de atribuir alçada", () => {
    for (const value of [{}, { offer: " " }, { offer: "Aurora", offerId: id() }, { offer: "Aurora", batch: "0" },
      { offer: "Aurora", batch: "12.5" }, { offer: "Aurora", actorId: id() }])
      expect(projectWorkQuery.safeParse(value).success).toBe(false);
    expect(projectWorkQuery.parse({ offer: " Aurora ", batch: "12" })).toEqual(request);
  });
  it("separa compromisso e mediana, explicando a lacuna com histórico insuficiente ou tempo ultrapassado", () => {
    for (const [samples, median, reason, at] of [
      [3, 7200, "median", "2027-01-02T14:00:00.000Z"], [2, 7200, "insufficient_history", null],
      [3, 3500, "elapsed", null], [0, null, "insufficient_history", null],
    ] as const) {
      const answer = resolveProjectWork(request, { ...sources, tasks: [{ ...task, samples, median }] });
      expect(answer).toMatchObject({ status: "found", tasks: [{
        originalDeadline: "2027-01-07", deadline: "2027-01-08", forecast: { at, reason },
      }] });
    }
  });
  it("conta uma única peça até a conclusão do vídeo e conserva os IDs de passagem", () => {
    const video = { ...task, id: id(), inOffer: false, pipelineId: id(), pipeline: "Vídeo", batch: null };
    const pair = { sourceId: task.id, videoId: video.id, returned: false };
    for (const [done, returned, completed] of [[false, false, 0], [true, false, 1], [true, true, 0]] as const) {
      const transfers = [{ ...pair, returned }];
      const answer = resolveProjectWork(request, {
        ...sources, transfers, tasks: [{ ...task, done: true }, { ...video, done }],
      });
      expect(answer).toMatchObject({ status: "found", transfers, progress: { pieces: 1, completed } });
    }
  });
  it("não adivinha referências por título nem mistura outras levas com a consulta", () => {
    const other = { ...task, id: id(), batch: 2, title: "Leva 12 da Aurora" };
    const result = { ...sources, tasks: [other, task] };
    expect(resolveProjectWork({ ...request, itemId: other.id }, result).status).toBe("unavailable");
    expect(resolveProjectWork({ ...request, batch: 7 }, result).status).toBe("unavailable");
    expect(resolveProjectWork(request, { ...result, offers: [offer, { ...offer, id: id() }] })).toEqual({
      status: "clarify", readAt, message: expect.any(String), choices: expect.any(Array),
    });
  });
});
