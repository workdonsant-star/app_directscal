import { describe, expect, it } from "vitest";
import { evaluateWorkName } from "@/lib/contracts/work-generation";
import { evaluateName, withNamingDefaults, example, fieldBlock, literal, rulesSchema, type Target } from "@/lib/contracts/nomenclature";
import { createDemoDrTask, createDemoState, loadDemoState, previewTaskNames, restoreDemoState, suggestedVslTitle } from "@/lib/data/demo/demo-state";

const active = (target: Target) => ({ ...example(target), active: true });
const input = {
  title: "", pipeline: "copywriting", status: "A fazer", taskType: "creative_batch",
  owner: "Camila Rocha", offerId: "atlas", namingValues: { batch: "3" },
} as const;

describe("Nomenclaturas", () => {
  it("usa a oferta sem exigir sigla ou produto e mantém as desativações explícitas", () => {
    const { vsl, creative } = withNamingDefaults({});
    expect(vsl.active && creative.active).toBe(true);
    const values = { offer: "XPTO", custom: "Abertura" };
    expect(evaluateWorkName(vsl, values)).toEqual({ name: "XPTO - Abertura" });
    expect(evaluateWorkName(creative, { ...values, ad: "1", hook: "2" })).toEqual({ name: "XPTOAD01H02" });
    expect(evaluateWorkName(vsl, { ...values, product: "Guia", offerCode: "X" })).toEqual({ name: "X - Guia - Abertura" });
    const custom = { ...vsl, blocks: [fieldBlock("productCode"), literal(" / "), fieldBlock("custom"), literal(" - "), fieldBlock("product")] };
    expect(evaluateWorkName(custom, values)).toEqual({ name: "Abertura" });
    expect(withNamingDefaults({ vsl: example("vsl") }).vsl.active).toBe(false);
  });

  it("valida referências, tipo, ordem, caixa e preenchimento mínimo", () => {
    expect(rulesSchema.safeParse({ offer: example("creative") }).success).toBe(false);
    expect(rulesSchema.safeParse({ offer: { ...example("offer"), blocks: [fieldBlock("hook")] } }).success).toBe(false);
    const rule = example("creative");
    const values = { offerCode: "atl", ad: "121", hook: "2" };
    expect(evaluateName(rule, values)).toEqual({ name: "atlAD121H02" });
    rule.blocks.shift();
    rule.blocks.push({ kind: "field", field: "offerCode", width: 1, format: "upper" });
    expect(evaluateName(rule, values)).toEqual({ name: "AD121H02ATL" });
    expect(evaluateName(rule, { ...values, ad: "0" })).toHaveProperty("error");
  });

  it("usa a mesma regra na prévia e na criação e recusa levas incompletas", () => {
    const state = restoreDemoState(JSON.stringify({ ...createDemoState(), namingRules: { creative_batch: active("creative_batch") } }));
    expect(previewTaskNames(state, input).name).toBe("[ATL] [Leva 03]");
    expect(createDemoDrTask(state, { ...input, creativeBrief: { hooks: 2, bodies: 1, sourceId: null } }).state.drCreatedTasks?.[0].title).toBe("[ATL] [Leva 03]");
    expect(() => createDemoDrTask(state, { ...input, namingValues: { batch: "" } })).toThrow("Número da leva");
  });

  it("sugere a próxima leva por oferta mesmo em estados antigos e respeita desativação", () => {
    const state = { ...createDemoState(), namingRules: {} };
    const task = { ...input, title: "Manual", namingValues: {}, creativeBrief: { hooks: 1, bodies: 1, sourceId: null } };
    const first = createDemoDrTask(state, task);
    const restored = restoreDemoState(JSON.stringify(first.state));
    expect(restored.drCreatedTasks?.[0]).toMatchObject({ title: "[ATL] [Leva 01]", batch: "1" });
    expect(previewTaskNames(restored, task).name).toBe("[ATL] [Leva 02]");
    expect(previewTaskNames(restored, { ...task, offerId: "horizonte" }).name).toBe("[HOR] [Leva 01]");
    const disabled = { ...state, namingRules: { creative_batch: example("creative_batch") } };
    expect(createDemoDrTask(disabled, task).state.drCreatedTasks?.[0].title).toBe("Manual");
  });

  it("aplica Tarefa mãe na operacional e exige apenas os vínculos usados", () => {
    const state = { ...createDemoState(), namingRules: { mother: active("mother") } };
    const task = { ...input, taskType: "operational", title: "Revisar" } as const;
    expect(() => createDemoDrTask(state, { ...task, offerId: null })).toThrow("Selecione uma oferta");
    expect(createDemoDrTask(state, task).state.drCreatedTasks?.[0].title).toBe("Atlas Essencial - Revisar");
    state.namingRules.mother.blocks = [fieldBlock("owner"), literal(" / "), fieldBlock("custom")];
    expect(createDemoDrTask(state, { ...task, offerId: null }).state.drCreatedTasks?.[0].title).toBe("Camila Rocha / Revisar");
  });

  it("compõe a VSL com sigla, produto e nome personalizado na prévia e na gravação", () => {
    const vsl = { ...input, taskType: "vsl", title: " Testing ", namingValues: {} } as const;
    const initial = createDemoState();
    const legacy = restoreDemoState(JSON.stringify({ ...initial, version: 1, namingRules: { mother: active("mother") } }));
    expect(legacy.namingRules?.mother).toEqual(active("mother"));
    for (const state of [initial, legacy]) {
      const name = "ATL - Método Atlas - Testing";
      expect(previewTaskNames(state, vsl).name).toBe(name);
      expect(previewTaskNames(state, { ...vsl, offerId: "horizonte" }).name).toBe("HOR - Formação Horizonte - Testing");
      const created = createDemoDrTask(state, vsl);
      expect(restoreDemoState(JSON.stringify(created.state)).drCreatedTasks?.[0].title).toBe(name);
      expect(() => createDemoDrTask(state, { ...vsl, title: " " })).toThrow("Nome personalizado");
      expect(() => createDemoDrTask(state, { ...vsl, title: "x".repeat(160) })).toThrow("160");
    }
  });

  it("migra o modelo original da v1 uma vez e conserva os dados da operação", () => {
    const created = createDemoDrTask(createDemoState(), { ...input, taskType: "mother", title: "Produção",
      offerId: null, newOfferName: "Oferta piloto" }).state;
    const vsl = { ...example("vsl"), blocks: [literal("VSL - "), fieldBlock("offer")] };
    const raw = { ...created, version: 1, namingRules: { vsl, mother: active("mother") },
      drTagColorsGray: undefined, drLinkFileProps: undefined, drTaskOrder: ["t5", "t1"] };
    const { state, status } = loadDemoState(JSON.stringify(raw));
    expect(status).toBe("migrated");
    expect(state).toMatchObject({ version: 2, drTagColorsGray: true, drLinkFileProps: true,
      drTaskOrder: raw.drTaskOrder,
      namingRules: { vsl: active("vsl"), mother: active("mother") } });
    expect(state.drCreatedTasks).toEqual(created.drCreatedTasks);
    expect(state.drCreatedOffers).toEqual(created.drCreatedOffers);
    expect(loadDemoState(JSON.stringify(state))).toEqual({ status: "current", state });
    const edited = { ...state, namingRules: { vsl } };
    expect(restoreDemoState(JSON.stringify(edited))).toEqual(edited);
  });

  it("distingue armazenamento vazio, inválido e versão futura", () => {
    expect(loadDemoState(null).status).toBe("empty");
    for (const raw of ["{", '{"version":1}', JSON.stringify({ ...createDemoState(), version: 3 })]) {
      expect(loadDemoState(raw).status).toBe("unreadable");
    }
  });

  it("resolve a regra na criação mesmo em memória antiga e permite corrigir um título manual uma vez", () => {
    const task = { ...input, id: "teste", title: "Testing XPTO", taskType: "vsl" } as const;
    const name = "ATL - Método Atlas - Testing XPTO";
    const state = { ...createDemoState(), namingRules: {} };
    expect(createDemoDrTask(state, task).state.drCreatedTasks?.[0].title).toBe(name);
    const disabled = { ...state, namingRules: { vsl: example("vsl") } };
    expect(createDemoDrTask(disabled, task).state.drCreatedTasks?.[0].title).toBe(task.title);
    const once = createDemoDrTask(disabled, { ...task, useDefaultVsl: true });
    expect(once.state.drCreatedTasks?.[0].title).toBe(name);
    expect(once.state.namingRules?.vsl?.active).toBe(false);
    expect(suggestedVslTitle(disabled, task)).toBe(name);
    expect(suggestedVslTitle(disabled, { ...task, title: name })).toBeUndefined();
    expect(suggestedVslTitle(disabled, { ...task, offerId: null })).toBeUndefined();
  });

  it("preserva a regra de VSL editada ou desativada ao restaurar", () => {
    for (const enabled of [true, false]) {
      const vsl = { ...example("vsl"), active: enabled, blocks: [fieldBlock("offer")] };
      const state = restoreDemoState(JSON.stringify({ ...createDemoState(), version: 1, namingRules: { vsl } }));
      const created = createDemoDrTask(state, { ...input, taskType: "vsl", title: "Testing" });
      expect(created.state.drCreatedTasks?.[0].title).toBe(enabled ? "Atlas Essencial" : "Testing");
    }
  });

  it("gera oferta e tarefa mãe juntas e reutiliza a sigla após recarregar", () => {
    const state = { ...createDemoState(), namingRules: { offer: active("offer"), mother: active("mother"), creative_batch: active("creative_batch") } };
    const created = createDemoDrTask(state, { ...input, taskType: "mother", title: "Produção", offerId: null,
      newOfferName: "Dezembro", namingValues: { offerCode: "XYZ", productCode: "ESS" } });
    expect(created.state.drCreatedTasks?.[0].title).toBe("XYZ - ESS - Dezembro - Produção");
    const restored = restoreDemoState(JSON.stringify(created.state));
    expect(previewTaskNames(restored, { ...input, offerId: created.offerId }).name).toBe("[XYZ] [Leva 03]");
  });
});

describe("Geração de subtarefas da leva", () => {
  const batch = { ...input, title: "Leva", creativeBrief: { hooks: 2, bodies: 5, sourceId: "t24" } };

  it("combina cada body com cada hook e continua os anúncios por oferta após recarregar", () => {
    const first = createDemoDrTask(createDemoState(), batch);
    const restored = restoreDemoState(JSON.stringify(first.state));
    const items = restored.drTaskDetails?.[first.taskId].subtasks ?? [];
    expect(items).toHaveLength(10);
    expect(new Set(items.map(item => item.id)).size).toBe(10);
    expect(items.slice(0, 3).map(item => item.title)).toEqual(["ATLAD01H01", "ATLAD01H02", "ATLAD02H01"]);
    expect(items.at(-1)).toMatchObject({ title: "ATLAD05H02", done: false, creative: true, combination: { ad: 5, hook: 2 } });
    const next = createDemoDrTask(restored, batch);
    expect(next.state.drTaskDetails?.[next.taskId].subtasks?.[0].title).toBe("ATLAD06H01");
    const other = createDemoDrTask(next.state, { ...batch, offerId: "horizonte" });
    expect(other.state.drTaskDetails?.[other.taskId].subtasks?.[0].combination).toEqual({ ad: 1, hook: 1 });
  });

  it("aplica os blocos ativos da leva e do criativo e recusa nomes repetidos sem consumir anúncios", () => {
    const creative = { ...active("creative"), blocks: [fieldBlock("parent"), literal(" / "), { ...fieldBlock("ad"), width: 3 }, literal("-"), fieldBlock("hook")] };
    const state = { ...createDemoState(), namingRules: { creative_batch: active("creative_batch"), creative } };
    const result = createDemoDrTask(state, batch);
    expect(result.state.drTaskDetails?.[result.taskId].subtasks?.[1].title).toBe("[ATL] [Leva 03] / 001-02");
    creative.blocks.pop();
    expect(() => createDemoDrTask(state, batch)).toThrow("nomes repetidos");
    expect(state.drLastAdByOffer).toBeUndefined();
    expect(() => createDemoDrTask(state, { ...batch, creativeBrief: { ...batch.creativeBrief, bodies: 10000000 } })).toThrow("até 500");
  });
});
