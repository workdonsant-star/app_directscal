import { describe, expect, it } from "vitest";
import { createDemoDrTask, createDemoState, restoreDemoState } from "@/lib/data/demo/demo-state";
import { demoDrBoardViewSchema, demoDrDefaultBoardView, sortDemoDrTasks, demoDrAllTasks, demoDrTaskFieldsSchema, resolveDemoDrOffers } from "@/lib/data/demo/demo-dr-operations";

const creativeBrief = { hooks: 3, bodies: 2, sourceId: null };
const base = { title: "Produzir VSL", pipeline: "copywriting" as const, status: "A fazer" as const, owner: "Camila Rocha", offerId: "atlas" };

describe("Criação de tarefas nas esteiras", () => {
  it("herda etiquetas aplicáveis da oferta na própria esteira para uma tarefa mãe", () => {
    const initial = createDemoState();
    const result = createDemoDrTask(initial, { ...base, taskType: "mother" });
    const task = demoDrAllTasks(result.state.drCreatedTasks).find(item => item.id === result.taskId);
    expect(task).toMatchObject({ taskType: "mother", owner: base.owner, offerId: "atlas" });
    expect(result.state.drTaskDetails?.[result.taskId]?.tags).toEqual(expect.arrayContaining(["vsl", "brasil", "produtor", "financas"]));
    expect(result.state.drCreatedOffers).toBeUndefined();
    expect(initial.drCreatedTasks).toBeUndefined();
  });

  it("cria a oferta e seu registro no portfólio na mesma atualização da tarefa mãe", () => {
    const result = createDemoDrTask(createDemoState(), { ...base, taskType: "mother", offerId: null, newOfferName: "Nova oferta" });
    expect(result.offerId).toMatch(/^of-/);
    const restored = restoreDemoState(JSON.stringify(result.state));
    expect(resolveDemoDrOffers(restored.drOfferEdits, restored.drCreatedOffers)).toContainEqual(expect.objectContaining({ id: result.offerId, name: "Nova oferta" }));
    expect(demoDrAllTasks(restored.drCreatedTasks)).toContainEqual(expect.objectContaining({ id: result.offerTaskId, pipeline: "kickoff", offerId: result.offerId, title: "Nova oferta" }));
    expect(restored.drTaskDetails?.[result.taskId]?.tags).toEqual([]);
    expect(demoDrTaskFieldsSchema.partial().safeParse({ offerId: result.offerId }).success).toBe(true);
    const repeated = createDemoDrTask(restored, { ...base, taskType: "mother", offerId: null, newOfferName: "nova oferta" });
    expect(repeated.offerId).toBe(result.offerId);
    expect(repeated.state.drCreatedOffers).toHaveLength(1);
    expect(repeated.offerTaskId).toBeUndefined();
  });

  it("vincula a leva de criativos sem copiar etiquetas e exige responsável e oferta", () => {
    const initial = createDemoState();
    const result = createDemoDrTask(initial, { ...base, taskType: "creative_batch", creativeBrief });
    expect(result.state.drTaskDetails?.[result.taskId]?.tags).toEqual([]);
    expect(result.state.drCreatedTasks?.[0]).toMatchObject({ taskType: "creative_batch", owner: base.owner, offerId: "atlas" });
    expect(() => createDemoDrTask(initial, { ...base, taskType: "creative_batch", offerId: null })).toThrow("Selecione uma oferta");
    expect(() => createDemoDrTask(initial, { ...base, taskType: "mother", owner: "" })).toThrow();
  });

  it("permite tarefa operacional sem oferta", () => {
    const result = createDemoDrTask(createDemoState(), { ...base, taskType: "operational", offerId: null });
    expect(result.state.drCreatedTasks?.[0]).toMatchObject({ taskType: "operational", offerId: null });
    expect(result.state.drTaskDetails?.[result.taskId]?.tags).toEqual([]);
  });
});

describe("Ordenação das tarefas", () => {
  it("preserva a data de criação e a escolha do quadro ao recarregar", () => {
    const { state } = createDemoDrTask(createDemoState(), { ...base, taskType: "mother" });
    const sort = { field: "createdAt", direction: "desc" };
    const restored = restoreDemoState(JSON.stringify({
      ...state, drBoardViews: { copywriting: { ...demoDrDefaultBoardView, sort } },
    }));
    expect(restored.drBoardViews?.copywriting?.sort).toEqual(sort);
    expect(restored.drCreatedTasks?.[0].createdAt).toMatch(/^\d{4}-/);
    expect(demoDrBoardViewSchema.safeParse({ ...demoDrDefaultBoardView, sort: { ...sort, field: "unknown" } }).success).toBe(false);
  });

  it("ordena números em nomes, mantém empates estáveis e deixa vazios no fim", () => {
    const rows = demoDrAllTasks().slice(0, 4);
    const keys = ["Áudio 10", undefined, "audio 2", "ÁUDIO 2"];
    const key = (_task: unknown, i: number) => keys[i];
    const [a, b, c, d] = rows;
    expect(sortDemoDrTasks(rows, "asc", key)).toEqual([c, d, a, b]);
    expect(sortDemoDrTasks(rows, "desc", key)).toEqual([a, c, d, b]);
    expect(rows).toEqual([a, b, c, d]);
  });
});

it("valida as quantidades e a origem da modelagem antes de salvar a leva", () => {
  const state = createDemoState();
  const input = { ...base, taskType: "creative_batch" as const };
  expect(() => createDemoDrTask(state, input)).toThrow("quantidades");
  for (const invalid of [{ hooks: 0 }, { bodies: 1.5 }, { sourceId: "t1" }]) {
    expect(() => createDemoDrTask(state, { ...input, creativeBrief: { ...creativeBrief, ...invalid } })).toThrow();
  }
  for (const sourceId of ["t24", "t5~ad-01"]) {
    const brief = { ...creativeBrief, sourceId };
    const result = createDemoDrTask(state, { ...input, creativeBrief: brief });
    expect(restoreDemoState(JSON.stringify(result.state)).drCreatedTasks?.[0].creativeBrief).toEqual(brief);
    expect(() => createDemoDrTask({ ...state, drArchivedTaskIds: ["t24", "t5"] }, { ...input, creativeBrief: brief })).toThrow("disponível");
  }
});

it("cria a oferta e as combinações na mesma leva e continua a numeração na oferta salva", () => {
  const input = { ...base, taskType: "creative_batch" as const, offerId: null, newOfferName: "Oferta piloto",
    creativeBrief, namingValues: { offerCode: "PIL" } };
  const first = createDemoDrTask(createDemoState(), input);
  const saved = restoreDemoState(JSON.stringify(first.state));
  expect(saved.drCreatedOffers?.[0].id).toBe(first.offerId);
  expect(saved.drTaskDetails?.[first.taskId].subtasks).toHaveLength(6);
  expect(saved.drTaskDetails?.[first.taskId].subtasks?.[0].title).toBe("PILAD01H01");
  const next = createDemoDrTask(saved, input);
  expect(next.offerId).toBe(first.offerId);
  expect(next.state.drCreatedOffers).toHaveLength(1);
  expect(next.state.drTaskDetails?.[next.taskId].subtasks?.[0].title).toBe("PILAD03H01");
});
