import { describe, expect, it } from "vitest";
import { buildDemoDrOfferRoutineSummary } from "@/lib/data/demo/demo-dr-offer-routines";

import { buildDemoDrLeadTimeSeries, buildDemoDrOfferSummary, buildDemoDrStatusChange, demoDrBusinessHours, buildDemoDrAllocation, demoDrLeadTimeWindow } from "@/lib/data/demo/demo-dr-offer-summary";
import { demoDrBoardViewSchema, demoDrDefaultBoardView } from "@/lib/data/demo/demo-dr-operations";
import { monthlyStructureSchema, administrativeCostsSchema } from "@/lib/contracts/administrative-cost";
import { allocateDemoDrCosts } from "@/lib/data/demo/demo-dr-costs";
import { createDemoState, restoreDemoState } from "@/lib/data/demo/demo-state";

const local = (value: string) => new Date(value).getTime();

describe("Custo administrativo da tarefa", () => {
  const now = local("2026-12-21T12:00:00");
  const structure = { totalCents: 10001, capacityHours: 10 };
  const interval = (id: string, owner: string, hour: string) => ({
    id, owner, start: local(`2026-12-21T${hour}:00:00`), end: now,
  });

  it("divide simultaneidade entre tarefas do mesmo responsável e preserva o saldo", () => {
    const result = allocateDemoDrCosts([interval("a", "X", "09"), interval("b", "X", "10"), interval("c", "Y", "09")], structure);
    expect(Object.fromEntries(result.hours)).toEqual({ a: 2, b: 1, c: 3 });
    expect(result.used).toBe(6);
    expect(result.allocated).toBe(6001);
    expect(result.remaining).toBe(4000);
    expect(result.cents.get("c")).toBe(3001);
  });

  it("limita o rateio à estrutura mesmo ao exceder a capacidade", () => {
    const result = allocateDemoDrCosts(["a", "b", "c"].map(id => interval(id, "X", "09")), { ...structure, capacityHours: 1 });
    expect(result.remaining).toBe(0);
    expect([...result.cents.values()].reduce((a,b) => a+b, 0)).toBe(10001);
    expect(allocateDemoDrCosts([], structure).remaining).toBe(10001);
  });

  it("recusa valores individuais, capacidade nula e competência inválida", () => {
    expect(monthlyStructureSchema.safeParse({ ...structure, salary: 1 }).success).toBe(false);
    expect(monthlyStructureSchema.safeParse({ ...structure, capacityHours: 0 }).success).toBe(false);
    expect(administrativeCostsSchema.safeParse({ months: { "2026-13": structure } }).success).toBe(false);
    const drCosts = { selectedMonth: "2026-12", months: { "2026-12": structure } };
    expect(restoreDemoState(JSON.stringify({ ...createDemoState(), drCosts })).drCosts).toEqual(drCosts);
  });

  it("separa o mês, os períodos de espera e a ausência de configuração", () => {
    const state = createDemoState();
    const result = buildDemoDrAllocation(state, now);
    expect(result.cents.has("t3")).toBe(false);
    expect(result.cents.has("t15")).toBe(false);
    expect(result.cents.has("t19")).toBe(false);
    expect(result.cents.has("t27")).toBe(false);
    expect(result.cents.has("t26")).toBe(true);
    expect(buildDemoDrAllocation(state, now, "2026-11").used).toBe(0);
    expect(buildDemoDrAllocation(state, local("2027-01-12T14:00:00")).cents.size).toBe(0);
    expect([...result.byOffer.values()].reduce((sum, row) => sum + row.cents, 0)).toBe(result.allocated);
  });

  it("inclui a subtarefa uma vez e respeita o arquivamento e a restauração", () => {
    const state = createDemoState();
    const event = (hour: string, text: string) => ({ id: crypto.randomUUID(), text, author: "Teste",
      createdAt: new Date(local(`2026-12-21T${hour}:00:00`)).toISOString() });
    const result = buildDemoDrAllocation({
      ...state,
      drTaskDetails: {
        t4: { subtasks: [{ id: "s", title: "Teste", done: false }], activity: [
          event("10", "Arquivou a tarefa."), event("11", "Restaurou a tarefa."),
        ] },
        "t4~s": { activity: [{ ...event("09", "Início"), move: { from: "A fazer", to: "Em produção" } }] },
      },
    }, now);
    expect(result.hours.get("t4~s")).toBeGreaterThan(0);
    expect(result.hours.get("t4~s")).toBeLessThanOrEqual(2);
    expect(result.cents.get("t4")).toBe(result.cents.get("t4~s"));
    expect([...result.byOffer.values()].reduce((sum, row) => sum + row.cents, 0)).toBe(result.allocated);
  });

  it("pausa a subtarefa até sua restauração mesmo se a tarefa mãe voltar antes", () => {
    const event = (hour: string, text: string) => ({ id: crypto.randomUUID(), text, author: "Teste",
      createdAt: new Date(local(`2026-12-21T${hour}:00:00`)).toISOString() });
    const result = buildDemoDrAllocation({
      ...createDemoState(),
      drTaskDetails: {
        t4: { subtasks: [{ id: "s", title: "Teste", done: false }], activity: [
          event("10", "Arquivou a tarefa."), event("11", "Restaurou a tarefa."),
        ] },
        "t4~s": { activity: [
          { ...event("09", "Início"), move: { from: "A fazer", to: "Em produção" } },
          event("10", "Arquivou a subtarefa."), event("12", "Restaurou a subtarefa."),
        ] },
      },
    }, now);
    expect(result.hours.get("t4~s")).toBeGreaterThan(0);
    expect(result.hours.get("t4~s")).toBeLessThanOrEqual(1);
  });

  it("mantém o consumo passado quando muda o responsável", () => {
    const state = createDemoState();
    const before = buildDemoDrAllocation(state, now);
    const next = buildDemoDrAllocation({
      ...state, drTaskDetails: { t5: { owner: "Diego Martins", activity: [{
        id: crypto.randomUUID(), text: "Atribuição", author: "Teste",
        createdAt: new Date(now).toISOString(), previousOwner: "Camila Rocha",
      }] } },
    }, now);
    expect(next.cents).toEqual(before.cents);
  });

  it("descarta custo nas preferências antigas sem perder as demais colunas ou abas", () => {
    expect(demoDrDefaultBoardView.visible).not.toContain("cost");
    const old = { ...demoDrDefaultBoardView, visible: ["dates", "cost", "owner"], columnOrder: ["cost", "dates"], sort: { field: "cost", direction: "desc" } };
    const view = demoDrBoardViewSchema.parse({ ...old, archivedPreferences: old,
      tabs: [{ id: "todas", name: "Todas", layout: "lista", preferences: old }] });
    for (const prefs of [view, view.archivedPreferences, view.tabs?.[0].preferences]) {
      expect(prefs?.visible).toEqual(["dates", "owner"]);
      expect(prefs?.columnOrder).toEqual(["dates"]);
      expect(prefs?.sort).toBeUndefined();
    }
    const state = restoreDemoState(JSON.stringify({ ...createDemoState(), drReadyAdsView: old, drBoardViews: { copywriting: old } }));
    expect(state.drReadyAdsView?.columnOrder).toEqual(["dates"]);
    expect(state.drBoardViews?.copywriting?.visible).toEqual(["dates", "owner"]);
  });
});

describe("demoDrBusinessHours", () => {
  it("conta só o expediente de segunda a sexta, das 9h às 18h", () => {
    // Sexta 18/12/2026 10:00 até segunda 21/12/2026 12:00: 8 h na sexta + 3 h na segunda.
    expect(demoDrBusinessHours(local("2026-12-18T10:00:00"), local("2026-12-21T12:00:00"))).toBe(11);
  });

  it("retorna zero para intervalo vazio ou invertido", () => {
    expect(demoDrBusinessHours(local("2026-12-18T10:00:00"), local("2026-12-18T10:00:00"))).toBe(0);
    expect(demoDrBusinessHours(local("2026-12-18T12:00:00"), local("2026-12-18T10:00:00"))).toBe(0);
  });
});

describe("demoDrLeadTimeWindow", () => {
  const now = local("2026-12-18T12:00:00");

  it("usa o fim do prazo quando a tarefa concluída não tem registro de conclusão", () => {
    const window = demoDrLeadTimeWindow({ startOn: "2026-12-14", startTime: null, dueOn: "2026-12-15", dueTime: null, done: true, doneAt: null }, now);
    expect(window).toEqual({ kind: "ok", start: local("2026-12-14T09:00:00"), end: local("2026-12-15T18:00:00") });
  });

  it("distingue tarefa sem início de tarefa ainda não iniciada", () => {
    expect(demoDrLeadTimeWindow({ startOn: null, startTime: null, dueOn: null, dueTime: null, done: false, doneAt: null }, now).kind).toBe("sem-inicio");
    expect(demoDrLeadTimeWindow({ startOn: "2026-12-20", startTime: null, dueOn: null, dueTime: null, done: false, doneAt: null }, now).kind).toBe("nao-iniciada");
  });
});

const hour = 60 * 60 * 1000;

describe("buildDemoDrOfferSummary", () => {
  const now = local("2026-12-18T12:00:00");

  it("considera as tarefas ativas da oferta fora de Ofertas", () => {
    const state = createDemoState();
    const summary = buildDemoDrOfferSummary(state, "atlas", now);
    expect(summary.tasks.map(({ id }) => id)).not.toContain("t19");
    // 9 de Copywriting, 1 de Vídeo e 6 criativos no Tráfego; concluídas: t17 e o criativo validado t24.
    expect(summary.taskCount).toBe(16);
    expect(summary.doneCount).toBe(2);
    expect(summary.people).toEqual(["Camila Rocha", "Diego Martins", "Rafael Nunes"]);
    expect(summary.cost).toBeGreaterThan(0);

    const archived = buildDemoDrOfferSummary({ ...state, drArchivedTaskIds: ["t1"] }, "atlas", now);
    expect(archived.taskCount).toBe(15);
  });

  it("usa o mesmo rateio da tarefa no total da oferta", () => {
    const state = createDemoState();
    const summary = buildDemoDrOfferSummary(state, "atlas", now);
    const allocation = buildDemoDrAllocation(state, now);
    const task = summary.tasks.find(({ id }) => id === "t17")!;
    expect(task.cost).toBeGreaterThan(0);
    expect(task.cost).toBe(allocation.cents.get("t17")! / 100);
    expect(summary.cost).toBeCloseTo(summary.tasks.reduce((sum, row) => sum + row.cost, 0));
  });

  it("reúne as decisões pela oferta fixada no registro, da mais recente à mais antiga", () => {
    const base = createDemoState();
    const entry = (id: string, createdAt: string, offerId?: string) => ({
      id, author: "Ana Souza", text: `Texto ${id}`, createdAt, ...(offerId && { decision: { offerId } }),
    });
    const state = {
      ...base,
      drTaskDetails: {
        // A tarefa foi para outra oferta depois; a decisão continua na Atlas.
        t1: { offerId: "horizonte", comments: [entry("00000000-0000-4000-8000-000000000001", "2026-12-16T10:00:00.000Z", "atlas")] },
        t5: { comments: [
          entry("00000000-0000-4000-8000-000000000002", "2026-12-17T10:00:00.000Z", "atlas"),
          entry("00000000-0000-4000-8000-000000000003", "2026-12-17T11:00:00.000Z"),
        ] },
      },
    };
    const summary = buildDemoDrOfferSummary(state, "atlas", now);
    // As decisões fictícias iniciais (demoDrCommentSeeds) também entram; aqui só interessam as do teste.
    const own = ({ id }: { id: string }) => id.startsWith("00000000");
    expect(summary.decisions.filter(own).map(({ id }) => id)).toEqual([
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000001",
    ]);
    expect(summary.tasks.map(({ id }) => id)).not.toContain("t1");
    expect(buildDemoDrOfferSummary(state, "horizonte", now).decisions.filter(own)).toHaveLength(0);
  });

  it("traz as decisões fictícias com as respostas da thread em ordem de envio", () => {
    const summary = buildDemoDrOfferSummary(createDemoState(), "atlas", now);
    const scale = summary.decisions.find(({ taskId }) => taskId === "t24")!;
    expect(scale.replies.map(({ author }) => author)).toEqual(["Diego Martins", "Rafael Nunes", "Marina Alves"]);
    expect(summary.decisions.map(({ taskId }) => taskId)).toEqual(["t24", "t25", "t12", "t5"]);
  });

  it("soma o tempo por fase pelo histórico da semente e pelas movimentações registradas", () => {
    const state = createDemoState();
    const now = new Date("2026-12-18T12:00:00-03:00").getTime();
    const copy = buildDemoDrOfferSummary(state, "atlas", now).pipelines.find(({ pipeline }) => pipeline === "copywriting")!;
    // t17 ficou em Ajuste de 14/12 10:00 a 14/12 17:00; t13 está em Ajuste desde 17/12 10:00 até agora (18/12 12:00).
    expect(copy.phases.find(({ status }) => status === "Ajuste")!.ms).toBe((7 + 26) * hour);
    expect(copy.phases.find(({ status }) => status === "Concluída")).toMatchObject({ ms: 0, current: 1 });

    const moved = {
      ...state,
      drTaskStatuses: { t13: "Em revisão" as const },
      drTaskDetails: { t13: { activity: [{
        id: "00000000-0000-4000-8000-000000000009", author: "Ana Souza", text: "Moveu de Ajuste para Em revisão.",
        createdAt: "2026-12-18T13:00:00.000Z", move: { from: "Ajuste" as const, to: "Em revisão" as const },
      }] } },
    };
    const after = buildDemoDrOfferSummary(moved, "atlas", now).pipelines.find(({ pipeline }) => pipeline === "copywriting")!;
    expect(after.phases.find(({ status }) => status === "Ajuste")!.ms).toBe((7 + 24) * hour);
    expect(after.phases.find(({ status }) => status === "Ajuste")!.current).toBe(0);
  });

  it("conta iniciativas, criativos e tarefas por pessoa", () => {
    const summary = buildDemoDrOfferSummary(createDemoState(), "atlas", now);
    expect(summary.initiatives).toEqual({ made: 16, taken: 13, executed: 4 });
    expect(summary.creatives).toEqual({ made: 6, inTest: 2, tested: 5, validated: 1, rejected: 2 });
    expect(summary.persons.map(({ name, taskCount }) => [name, taskCount])).toEqual([
      ["Diego Martins", 7], ["Rafael Nunes", 6], ["Camila Rocha", 3],
    ]);
  });

  it("monta a série diária de lead time, geral e por pessoa", () => {
    const tasks = [
      { owner: "Ana", leadWindow: { start: local("2026-12-10T09:00:00"), end: local("2026-12-12T09:00:00") } },
      { owner: "Bia", leadWindow: { start: local("2026-12-11T09:00:00"), end: local("2026-12-13T09:00:00") } },
    ].map((task, index) => ({ ...task, id: `x${index}`, title: "", pipeline: "copywriting" as const, status: "A fazer" as const, leadTimeMs: 0, businessHours: 0, cost: 0 }));
    const series = buildDemoDrLeadTimeSeries(tasks, local("2026-12-12T09:00:00"));
    // Fim de 10/12, fim de 11/12 e agora (12/12 09:00).
    expect(series).toHaveLength(3);
    expect(series[0]).toEqual({
      at: local("2026-12-11T00:00:00"), overall: 15 * hour, byPerson: { Ana: 15 * hour, Bia: null },
      active: 1, activeByPerson: { Ana: 1, Bia: 0 },
    });
    expect(series[1].active).toBe(2);
    expect(series[2].overall).toBe((48 * hour + 24 * hour) / 2);
  });
});

describe("buildDemoDrStatusFlow", () => {
  it("conta as tarefas em cada status no fim de cada dia, a partir do primeiro registro", async () => {
    const { buildDemoDrStatusFlow } = await import("@/lib/data/demo/demo-dr-offer-summary");
    const { createDemoState } = await import("@/lib/data/demo/demo-state");
    const state = createDemoState();
    const now = new Date("2026-12-20T12:00:00-03:00").getTime();
    const series = buildDemoDrStatusFlow(state, ["t26", "t27"], now);
    expect(series.at(-1)?.at).toBe(now);
    const last = series.at(-1)!.counts;
    expect(Object.values(last).reduce<number>((sum, value) => sum + (value ?? 0), 0)).toBe(2);
    expect(buildDemoDrStatusFlow(state, ["sem-historico"], now)).toEqual([]);
  });
});

describe("buildDemoDrOfferRoutineSummary", () => {
  it("soma relatos e validações sobre as ocorrências elegíveis da oferta", () => {
    const summary = buildDemoDrOfferRoutineSummary("atlas");
    expect(summary.routines.map(({ id }) => id)).toEqual(["atlas-daily", "atlas-metricas", "atlas-vsl", "atlas-angulos"]);
    expect(summary.reported).toBe(86);
    expect(summary.validated).toBe(69);
    expect(summary.needsAttention).toBe(2);
  });

  it("não mede oferta sem rotinas", () => {
    expect(buildDemoDrOfferRoutineSummary("inexistente")).toEqual({ routines: [], reported: null, validated: null, needsAttention: 0, byOwner: {} });
  });
});

describe("buildDemoDrOfferRoutineSummary byOwner", () => {
  it("agrupa execução relatada e situação por responsável", () => {
    expect(buildDemoDrOfferRoutineSummary("atlas").byOwner).toEqual({
      "Diego Martins": { count: 1, reported: 90, health: "consistente" },
      "Rafael Nunes": { count: 1, reported: 75, health: "atencao" },
      "Camila Rocha": { count: 2, reported: 80, health: "risco" },
    });
  });
});

describe("buildDemoDrStatusChange", () => {
  it("compara a contagem por status entre dois momentos e omite o que não mudou", () => {
    const state = createDemoState();
    const ids = ["t24", "t25", "t26", "t27", "t28", "t29"];
    const now = new Date("2026-12-20T12:00:00-03:00").getTime();
    expect(buildDemoDrStatusChange(state, ids, now, now)).toEqual({});
    const change = buildDemoDrStatusChange(state, ids, new Date("2026-12-01T00:00:00-03:00").getTime(), now);
    // Antes de todo o histórico nada existia: cada criativo conta só no status de agora.
    expect(Object.values(change).reduce<number>((sum, value) => sum + (value ?? 0), 0)).toBe(ids.length);
  });
});
