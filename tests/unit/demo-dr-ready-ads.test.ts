import { expect, it } from "vitest";
import { resolveVideoProducts } from "@/lib/data/demo/demo-dr-vsl";
import { withReadyAdStatus } from "@/components/demo/demo-store";
import { editingSubtasks, withDemoDrMove, demoDrReadyAds, readyAdFields } from "@/components/demo/demo-dr-subtasks";
import { demoDrResolvedTasks } from "@/lib/data/demo/demo-dr-offer-summary";
import { inDemoEditingQueue, deleteDemoDrPipeline, changeDemoDrTaskLifecycle, changeDemoDrSubtaskLifecycle, creativeFields, creativeOverrides, createDemoDrTask, createDemoState, demoStateSchema, restoreDemoState, type DemoState } from "@/lib/data/demo/demo-state";

function ads(state: DemoState) {
  return demoDrReadyAds(state, demoDrResolvedTasks(state));
}

it("reúne anúncios editados e criativos de tráfego de todas as ofertas", () => {
  const state = createDemoState();
  expect(ads(state).map(task => task.id)).toEqual(["t23", "t24", "t25", "t26", "t27", "t28", "t29", "t30", "t31", "t32", "t33"]);
  const changed: DemoState = { ...state, drTaskStatuses: { t2: "Concluída", t21: "Concluída", t23: "Ajuste" },
    drArchivedTaskIds: ["t24"], drDeletedTaskIds: ["t25"] };
  expect(ads(changed).map(task => task.id)).toEqual(["t2", "t26", "t27", "t28", "t29", "t30", "t31", "t32", "t33"]);
});

it("mostra apenas peças concluídas em Vídeo sem repetir a leva", () => {
  const state: DemoState = { ...createDemoState(), drDeletedPipelineIds: ["trafego"],
    drTaskDetails: { t23: { subtasks: [
      { id: "a", title: "Peça A", creative: true, done: false },
      { id: "b", title: "Peça B", creative: true, done: false },
    ] }, "t23~a": { title: "Nova peça", offerId: "atlas" } },
    drTaskStatuses: { "t23~a": "Concluída" } };
  expect(ads(state)).toMatchObject([{ id: "t23~a", title: "Nova peça", offerId: "atlas" }]);
  expect(ads({ ...state, drTaskStatuses: {} })).toEqual([]);
});

it("mantém a conclusão de Vídeo e a chegada quando o gestor muda o teste", () => {
  const state = createDemoState();
  const video = ads(state).find(task => task.id === "t23")!;
  expect(video).toMatchObject({ status: "A fazer", createdAt: "2026-12-15T14:00:00.000Z" });
  const next = withReadyAdStatus(state, video, "Em produção", "Em teste");
  const restored = restoreDemoState(JSON.stringify({ ...next, drReadyAdsView: { columnOrder: ["createdAt", "status"] } }));
  expect(restored.drReadyAdsView?.columnOrder).toEqual(["createdAt", "status"]);
  expect(ads(restored).find(task => task.id === video.id)).toMatchObject({ status: "Em produção", createdAt: video.createdAt });
  expect(demoDrResolvedTasks(restored).find(task => task.id === video.id)?.status).toBe("Concluída");
  expect(restored.drTaskDetails?.t23.activity?.[0].move).toBeUndefined();
  expect(demoStateSchema.safeParse({ ...next, drTaskDetails: { t23: { readyAdStatus: "inexistente" } } }).success).toBe(false);
});

it("atualiza Tráfego e preserva a primeira entrada ao mudar de fase", () => {
  const state = createDemoState();
  const ad = ads(state).find(task => task.id === "t24")!;
  expect(ad.createdAt).toBe("2026-12-09T13:00:00.000Z");
  const next = withReadyAdStatus(state, ad, "Ajuste", "Rejeitado");
  expect(next.drTaskStatuses?.t24).toBe("Ajuste");
  expect(ads(next).find(task => task.id === ad.id)).toMatchObject({ createdAt: ad.createdAt, status: "Ajuste" });
});

it("herda os campos da leva e preserva os links específicos de cada peça", () => {
  const link = { id: crypto.randomUUID(), url: "https://example.org/edicao" };
  const state: DemoState = { ...createDemoState(), drTaskDetails: {
    t23: { urls: { links: [link] }, people: { revisao: ["Camila Rocha"] } },
    "t23~a": { urls: { material: [link] } },
    "t23~b": { urls: { links: [] } },
  } };
  expect(readyAdFields(state, "t23~a")).toMatchObject({
    tags: expect.arrayContaining(["ads-video"]), urls: { material: [link], links: [link] }, people: { revisao: ["Camila Rocha"] },
  });
  expect(readyAdFields(state, "t23~b").urls?.links).toEqual([]);
});

it("envia cada combinação uma vez e mantém a edição em curso quando a leva é concluída", () => {
  const { state, taskId } = createDemoDrTask(createDemoState(), {
    pipeline: "copywriting", taskType: "creative_batch", title: "Leva", owner: "Camila Rocha",
    offerId: "atlas", status: "Em revisão", creativeBrief: { bodies: 5, hooks: 2, sourceId: null },
  });
  state.drPipelineSettings = { copywriting: { editingMode: "individual" } };
  const source = taskId + "~" + state.drTaskDetails![taskId].subtasks![0].id;
  const changed = { ...state, drTaskDetails: { ...state.drTaskDetails, [source]: {
    title: "Criativo ajustado", owner: "Rafael Nunes", description: "Roteiro da peça",
  } } };
  const one = withDemoDrMove(changed, source, "A fazer", "Concluída", "Finalizou a copy.");
  const target = one.drCreatedTasks![1];
  expect(one.drCreatedTasks).toHaveLength(2);
  expect(target).toMatchObject({ pipeline: "video", editingSourceId: source, creative: true, offerId: "atlas",
    title: "Criativo ajustado", owner: "Rafael Nunes" });
  expect(one.drTaskDetails?.[target.id]).toMatchObject({ relatedTaskIds: [taskId], description: "Roteiro da peça" });
  expect(one.drTaskStatuses?.[taskId]).toBe("Em revisão");
  expect(one.drTaskStatuses?.[target.id]).toBe("A fazer");
  const editing = withDemoDrMove(one, target.id, "A fazer", "Em produção", "Editando.");
  const all = withDemoDrMove(restoreDemoState(JSON.stringify(editing)), taskId, "Em revisão", "Concluída", "Finalizou a leva.");
  const videos = all.drCreatedTasks!.filter(task => task.pipeline === "video");
  expect(videos).toHaveLength(10);
  expect(new Set(videos.map(task => task.editingSourceId)).size).toBe(10);
  expect(videos.every(task => all.drTaskStatuses?.[task.editingSourceId!] === "Concluída")).toBe(true);
  expect(all.drTaskStatuses?.[target.id]).toBe("Em produção");
  expect(ads(all).some(task => task.id === target.id)).toBe(false);
  const edited = withDemoDrMove(all, target.id, "Em produção", "Concluída", "Editou.");
  expect(ads(edited).filter(task => task.id === target.id)).toHaveLength(1);
  const reopened = withDemoDrMove(edited, source, "Concluída", "Ajuste", "Ajuste.");
  const resent = withDemoDrMove(reopened, source, "Ajuste", "Concluída", "Finalizou.");
  expect(resent.drCreatedTasks).toHaveLength(11);
  expect(resent.drTaskStatuses?.[target.id]).toBe("Concluída");
  expect(demoStateSchema.safeParse(resent).success).toBe(true);
});

it("ignora subtarefas comuns, evita envio sem destino e preserva levas com mais de 300 peças", () => {
  const initial = createDemoState();
  const ordinary = withDemoDrMove(initial, "t12", "Em revisão", "Concluída", "Concluiu.");
  expect(ordinary.drCreatedTasks).toBeUndefined();
  expect(() => withDemoDrMove({ ...initial, drDeletedPipelineIds: ["video"] }, "t5", "Em produção", "Concluída", "Concluiu.")).toThrow("excluída");
  const { state, taskId } = createDemoDrTask(initial, {
    pipeline: "copywriting", taskType: "creative_batch", title: "Leva", owner: "Camila Rocha",
    offerId: "atlas", status: "A fazer", creativeBrief: { bodies: 100, hooks: 5, sourceId: null },
  });
  state.drPipelineSettings = { copywriting: { editingMode: "individual" } };
  state.drTaskDetails![taskId].subtasks!.push({ id: "extra", title: "Conferência", done: false });
  const all = withDemoDrMove(state, taskId, "A fazer", "Concluída", "Concluiu.");
  expect(all.drTaskStatuses?.[taskId + "~extra"]).toBeUndefined();
  expect(restoreDemoState(JSON.stringify(all)).drCreatedTasks).toHaveLength(501);
});

it("envia VSL uma vez e mantém o andamento de Vídeo ao reconcluir", () => {
  const initial = createDemoState();
  const finish = (state: DemoState) => withDemoDrMove(state, "t1", "Em revisão", "Concluída", "Concluiu.");
  expect(() => finish({ ...initial, drDeletedPipelineIds: ["video"] })).toThrow("excluída");
  const sent = finish(initial);
  const [target] = sent.drCreatedTasks!;
  expect(target).toMatchObject({ pipeline: "video", taskType: "vsl", editingSourceId: "t1", offerId: "atlas" });
  expect(sent.drTaskStatuses?.[target.id]).toBe("A fazer");
  expect(sent.drTaskDetails?.[target.id]?.tags).toContain("meta-ads");
  const edited = withDemoDrMove(sent, target.id, "A fazer", "Concluída", "Editou.");
  const reopened = withDemoDrMove(edited, "t1", "Concluída", "Em revisão", "Reabriu.");
  const result = finish(reopened);
  expect(result.drCreatedTasks).toHaveLength(1);
  expect(result.drTaskStatuses?.[target.id]).toBe("Concluída");
  expect(ads(result).some(task => task.id === target.id)).toBe(false);
});

it("reconcilia os cinco tipos de campo da VSL por nome e tipo sem sobrescrever o destino", () => {
  const { state, taskId } = createDemoDrTask(createDemoState(), {
    pipeline: "devops", taskType: "vsl", title: "Teste", owner: "Camila Rocha", offerId: "atlas", status: "Em revisão",
  });
  const urls = [{ id: crypto.randomUUID(), url: "https://example.org/vsl" }];
  const files = [{ id: crypto.randomUUID(), name: "Texto.pdf", size: 99 }];
  const base = { color: "gray" as const, options: [] };
  state.drPipelineSettings = {
    devops: { taskDefaultsApplied: true, drTagProperties: [
      { ...base, id: "a", name: "País", type: "category", options: [{ id: "br", label: "Brasil" }] },
      { ...base, id: "b", name: "Temas", type: "tags", options: [{ id: "x", label: "Tema" }] },
      { ...base, id: "c", name: "Autor", type: "person" },
      { ...base, id: "d", name: "Fonte", type: "url" },
      { ...base, id: "e", name: "Documento", type: "file" },
      { ...base, id: "f", name: "Vazio", type: "url" },
    ] },
    video: { taskDefaultsApplied: true, drTagProperties: [
      { ...base, id: "country", name: "PAIS", type: "category", options: [{ id: "x", label: "BRASIL" }] },
      { ...base, id: "d", name: "Fonte", type: "person" },
    ] },
  };
  state.drTaskDetails![taskId] = { tags: ["br", "x"], people: { c: ["Camila Rocha"] }, urls: { d: urls }, files: { e: files } };
  const sent = withDemoDrMove(state, taskId, "Em revisão", "Concluída", "Finalizou.");
  const saved = restoreDemoState(JSON.stringify(sent));
  const catalog = saved.drPipelineSettings!.video!.drTagProperties!;
  expect(state.drPipelineSettings.video!.drTagProperties).toHaveLength(2);
  expect(catalog).toHaveLength(7);
  expect(catalog[1]).toMatchObject({ id: "d", type: "person" });
  const url = catalog.find(field => field.name === "Fonte (VSL)")!;
  expect(url.id).not.toBe("d");
  const tag = catalog.find(field => field.id === "b")!.options[0];
  expect(tag.id).not.toBe("x");
  const target = saved.drCreatedTasks!.find(task => task.editingSourceId === taskId)!;
  expect(saved.drTaskDetails![target.id]).toMatchObject({
    tags: ["x", tag.id], people: { c: ["Camila Rocha"] }, urls: { [url.id]: urls }, files: { e: files },
  });
});

it("recebe campos e opções da VSL com as cotas manuais de Vídeo preenchidas", () => {
  const state = createDemoState();
  const field = { id: "tema", name: "Tema", type: "tags" as const, color: "gray" as const };
  state.drPipelineSettings = {
    video: { taskDefaultsApplied: true, drTagProperties: [
      { ...field, options: Array.from({ length: 50 }, (_, i) => ({ id: "op-" + i, label: "Opção " + i })) },
      ...Array.from({ length: 17 }, (_, i) => ({ ...field, id: "extra-" + i, name: "Extra " + i, options: [] })),
    ] },
    copywriting: { taskDefaultsApplied: true, drTagProperties: [
      { ...field, options: [{ id: "nova", label: "Nova" }] },
      { ...field, id: "texto", name: "Texto", type: "url", options: [] },
    ] },
  };
  const first = withDemoDrMove(state, "t1", "Em revisão", "Concluída", "Finalizou.");
  const second = withDemoDrMove(first, "t6", "A fazer", "Concluída", "Finalizou.");
  const fields = demoStateSchema.parse(second).drPipelineSettings!.video!.drTagProperties!;
  expect(fields).toHaveLength(19);
  expect(fields[0].options).toHaveLength(51);
});

it("reflete a leva por campo, preserva exceções e separa os links de vídeo", () => {
  const { state, taskId } = createDemoDrTask(createDemoState(), {
    pipeline: "copywriting", taskType: "creative_batch", title: "", owner: "Camila Rocha",
    offerId: "atlas", status: "A fazer", creativeBrief: { bodies: 1, hooks: 2, sourceId: null },
  });
  state.drTagProperties = ["KPI", "Categoria", "Produto"].map((name, index) => ({
    id: "campo-" + index, name, type: "category", color: "gray", options: [{ id: "op-" + index, label: name }],
  }));
  const details = state.drTaskDetails!;
  const parent = details[taskId];
  const [a, b] = parent.subtasks!.map(item => taskId + "~" + item.id);
  const copy = { id: crypto.randomUUID(), url: "https://example.org/copy" };
  const video = { id: crypto.randomUUID(), url: "https://example.org/video" };
  parent.tags = ["meta-ads", "pais-br", "op-0", "op-1", "op-2"];
  parent.people = { editor: ["Diego Martins"] };
  parent.urls = { "link-copy": [copy], "link-video": [video] };
  parent.files = { arquivos: [{ id: crypto.randomUUID(), name: "Brief.pdf", size: 120 }] };
  parent.subtasks!.push({ id: "comum", title: "Revisão", done: false });
  expect(creativeFields(state, taskId + "~comum")).toBeUndefined();
  expect(creativeFields(state, taskId)).toBeUndefined();
  const first = creativeFields(state, a)!;
  expect(first.tags).toEqual(expect.arrayContaining(parent.tags));
  expect(first.owner).toBe("Camila Rocha");
  expect(first.people).toEqual(parent.people);
  expect(first.urls).toEqual({ "link-copy": [copy] });
  details[a] = creativeOverrides(state, a, {
    tags: first.tags!.filter(tag => tag !== "pais-br"), people: { editor: ["Rafael Nunes"] },
    urls: { ...first.urls, "link-video": [video] },
  });
  parent.owner = "Diego Martins";
  parent.people.editor = ["Camila Rocha"];
  parent.tags = ["google-ads", "pais-us", "op-0"];
  parent.urls["link-copy"] = [];
  const restored = restoreDemoState(JSON.stringify(state));
  expect(creativeFields(restored, a)).toMatchObject({
    owner: "Diego Martins", people: { editor: ["Rafael Nunes"] }, urls: { "link-copy": [], "link-video": [video] },
  });
  expect(creativeFields(restored, a)?.tags?.sort()).toEqual(["google-ads", "op-0"]);
  expect(creativeFields(restored, b)?.tags).toEqual(expect.arrayContaining(parent.tags));
  expect(creativeFields(restored, b)?.people).toEqual(parent.people);
  expect(readyAdFields(restored, b).urls?.["link-video"]).toBeUndefined();
  restored.drPipelineSettings = { copywriting: { editingMode: "individual" } };
  const sent = withDemoDrMove(restored, taskId, "A fazer", "Concluída", "Finalizou a leva.");
  const [one, two] = sent.drCreatedTasks!.slice(1);
  expect(sent.drTaskDetails?.[one.id]?.people?.editor).toEqual(["Rafael Nunes"]);
  expect(sent.drTaskDetails?.[one.id]?.urls?.["link-video"]).toEqual([video]);
  expect(sent.drTaskDetails?.[two.id]?.urls?.["link-video"]).toBeUndefined();
  expect(two.owner).toBe("Diego Martins");
  expect(sent.drTaskDetails?.[one.id]?.files).toEqual(parent.files);
  expect(sent.drTaskDetails?.[one.id]?.tags).not.toContain("pais-us");
  expect(demoStateSchema.safeParse(sent).success).toBe(true);
});

it("leva o Produto da mãe e o da peça ao catálogo de Vídeo sem duplicar ou confundir opções", () => {
  const { state, taskId } = createDemoDrTask(createDemoState(), {
    pipeline: "copywriting", taskType: "creative_batch", title: "", owner: "Camila Rocha",
    offerId: "atlas", status: "A fazer", creativeBrief: { bodies: 1, hooks: 3, sourceId: null },
  });
  const product = { id: "produto", name: "Produto", type: "category" as const, color: "gray" as const };
  state.drPipelineSettings = {
    copywriting: { editingMode: "individual", drTagProperties: [{ ...product, options: [
      { id: "atlas", label: "Atlas" }, { id: "beta", label: "Beta" }, { id: "unused", label: "Outro" },
    ] }] },
    video: { drTagProperties: [{ ...product, id: "prod-video", options: [
      { id: "local", label: "ATLAS" }, { id: "beta", label: "Gama" },
    ] }] },
  };
  const parent = state.drTaskDetails![taskId];
  parent.tags = ["atlas", "pais-br"];
  const [a, b] = parent.subtasks!.map(item => taskId + "~" + item.id);
  state.drTaskDetails![b] = { tags: ["beta"] };
  const first = withDemoDrMove(state, a, "A fazer", "Concluída", "Concluiu.");
  const sent = restoreDemoState(JSON.stringify(withDemoDrMove(first, taskId, "A fazer", "Concluída", "Concluiu.")));
  const [one, two, three] = sent.drCreatedTasks!.slice(1);
  const options = sent.drPipelineSettings!.video!.drTagProperties!.find(field => field.id === "prod-video")!.options;
  expect(options.map(option => option.label)).toEqual(["ATLAS", "Gama", "Beta"]);
  expect(options[2].id).not.toBe("beta");
  expect(sent.drTaskDetails![one.id].tags).toEqual(expect.arrayContaining(["local", "pais-br"]));
  expect(sent.drTaskDetails![two.id].tags).toEqual(expect.arrayContaining([options[2].id, "pais-br"]));
  expect(sent.drTaskDetails![three.id].tags).toContain("local");
  expect(resolveVideoProducts(sent)).toBe(sent);

  const legacy = structuredClone(sent);
  legacy.drTaskDetails![one.id] = { tags: ["atlas", "pais-br"] };
  legacy.drTaskDetails![two.id] = { tags: ["local", "atlas"] };
  legacy.drTaskDetails![three.id] = { tags: [] };
  const repaired = resolveVideoProducts(legacy);
  expect(repaired.drTaskDetails![one.id].tags).toEqual(["local", "pais-br"]);
  expect(repaired.drTaskDetails![two.id].tags).toEqual(["local", "atlas"]);
  expect(repaired.drTaskDetails![three.id].tags).toEqual([]);
  expect(resolveVideoProducts(repaired)).toBe(repaired);
});

it("concluir a edição da leva envia só os criativos ativos e preserva o teste já iniciado", () => {
  const { state, taskId } = createDemoDrTask(createDemoState(), {
    pipeline: "video", taskType: "creative_batch", title: "Leva", owner: "Camila Rocha",
    offerId: "atlas", status: "Em revisão", creativeBrief: { bodies: 2, hooks: 2, sourceId: null },
  });
  const items = state.drTaskDetails![taskId].subtasks!;
  const [a, b, c, archived] = items.map(item => taskId + "~" + item.id);
  items.push({ id: "extra", title: "Conferência", done: false });
  state.drArchivedTaskIds = [archived];
  const one = withDemoDrMove(state, a, "A fazer", "Concluída", "Editou.");
  const testing = withReadyAdStatus(one, ads(one).find(task => task.id === a)!, "Em produção", "Em teste");
  const all = withDemoDrMove(testing, taskId, "Em revisão", "Concluída", "Editou a leva.");
  const restored = restoreDemoState(JSON.stringify(all));
  const batch = (current: DemoState) => ads(current).filter(task => task.id.startsWith(taskId));
  expect(batch(restored)).toMatchObject([
    { id: a, status: "Em produção" }, { id: b, status: "A fazer" }, { id: c, status: "A fazer" },
  ]);
  expect(restored.drTaskDetails?.[a]?.activity).toEqual(testing.drTaskDetails?.[a]?.activity);
  expect(restored.drTaskDetails?.[b]?.activity?.[0].move).toEqual({ from: "A fazer", to: "Concluída" });
  expect(restored.drTaskStatuses?.[archived]).toBeUndefined();
  expect(restored.drTaskStatuses?.[taskId + "~extra"]).toBeUndefined();
  const reopened = withDemoDrMove(restored, b, "Concluída", "Ajuste", "Reabriu.");
  expect(batch(reopened).map(task => task.id)).toEqual([a, c]);
  expect(batch(withDemoDrMove(reopened, b, "Ajuste", "Concluída", "Editou.")).map(task => task.id)).toEqual([a, b, c]);
});

it("aguarda a mãe por padrão e preserva as peças da edição após recarga e troca de modo", () => {
  const state = createDemoState();
  state.drArchivedTaskIds = ["t5~ad-03"];
  state.drTaskDetails = { "t5~ad-01": { title: "Novo hook", owner: "Rafael Nunes" } };
  const one = withDemoDrMove(state, "t5~ad-01", "A fazer", "Concluída", "Finalizou uma peça.");
  expect(one.drCreatedTasks).toBeUndefined();
  const sent = restoreDemoState(JSON.stringify(withDemoDrMove(one, "t5", "Em produção", "Concluída", "Finalizou.")));
  expect(sent.drCreatedTasks).toHaveLength(1);
  const batch = sent.drCreatedTasks![0];
  expect(batch).toMatchObject({ pipeline: "video", editingSourceId: "t5", taskType: "creative_batch" });
  expect(sent.drTaskDetails![batch.id].subtasks!.map(item => item.id)).toEqual(["ad-01", "ad-02"]);
  expect(sent.drTaskDetails![batch.id + "~ad-01"]).toMatchObject({ title: "Novo hook", owner: "Rafael Nunes" });
  expect(sent.drTaskStatuses![batch.id + "~ad-01"]).toBe("A fazer");
  const edited = withDemoDrMove(sent, batch.id, "A fazer", "Concluída", "Editou.");
  expect(ads(edited).filter(task => task.id.startsWith(batch.id))).toHaveLength(2);
  edited.drPipelineSettings = { copywriting: { editingMode: "individual" } };
  const reopened = withDemoDrMove(edited, "t5", "Concluída", "Ajuste", "Reabriu.");
  const resent = withDemoDrMove(reopened, "t5", "Ajuste", "Concluída", "Finalizou.");
  expect(resent.drCreatedTasks).toHaveLength(1);
  expect(resent.drTaskStatuses![batch.id]).toBe("Concluída");
});

it("agrupa só o restante depois de um envio individual", () => {
  const state = createDemoState();
  state.drPipelineSettings = { copywriting: { editingMode: "individual" } };
  const one = withDemoDrMove(state, "t5~ad-01", "A fazer", "Concluída", "Finalizou uma peça.");
  one.drPipelineSettings = { copywriting: { editingMode: "batch" } };
  const sent = withDemoDrMove(one, "t5", "Em produção", "Concluída", "Finalizou.");
  expect(sent.drCreatedTasks).toHaveLength(2);
  const batch = sent.drCreatedTasks![1];
  expect(sent.drTaskDetails![batch.id].subtasks!.map(item => item.id)).toEqual(["ad-02", "ad-03"]);
});

it("permite restaurar peças arquivadas e não mostra a leva vazia após excluir as peças", () => {
  const sent = withDemoDrMove(createDemoState(), "t5", "Em produção", "Concluída", "Finalizou.");
  const parent = sent.drCreatedTasks![0].id;
  const edited = withDemoDrMove(sent, parent, "A fazer", "Concluída", "Editou.");
  const ids = ads(edited).filter(task => task.id.startsWith(parent + "~")).map(task => task.id);
  expect(ids).toHaveLength(3);
  const archived = changeDemoDrSubtaskLifecycle(edited, parent, ids, "archive");
  expect(ads(archived)).toEqual(ads(sent));
  const restored = changeDemoDrSubtaskLifecycle(archived, parent, ids, "restore");
  expect(ads(restored)).toEqual(ads(edited));
  const deleted = restoreDemoState(JSON.stringify(changeDemoDrSubtaskLifecycle(restored, parent, ids, "delete")));
  expect(ads(deleted)).toEqual(ads(sent));
  expect(demoDrResolvedTasks(deleted).some(task => task.id === parent)).toBe(true);
});

it("transfere a tarefa de Vídeo com conversa, vínculos e materiais no mesmo registro", () => {
  const root = { id: crypto.randomUUID(), author: "Camila Rocha", createdAt: "2026-12-20T10:00:00.000Z", text: "Subi o vídeo." };
  const details = {
    comments: [{ ...root, reactions: { "1f44d": ["Rafael Nunes"] } },
      { ...root, id: crypto.randomUUID(), parentId: root.id, text: "Aprovado." }],
    checklist: [{ id: "1", title: "Revisar", done: true }],
    files: { arquivos: [{ id: crypto.randomUUID(), name: "Roteiro.pdf", size: 123 }] },
    urls: { links: [{ id: crypto.randomUUID(), url: "https://example.org/video" }] },
    relatedTaskIds: ["t5"], description: "Material da edição", activity: [root],
  };
  const state = { ...createDemoState(), drTaskDetails: { t2: details } };
  const moved = restoreDemoState(JSON.stringify(withDemoDrMove(state, "t2", "Em produção", "Concluída", "Finalizou.")));
  const task = demoDrResolvedTasks(moved).find(task => task.id === "t2")!;
  expect(inDemoEditingQueue(moved, task)).toBe(false);
  const row = ads(moved).find(task => task.id === "t2")!;
  expect(row.createdAt).toBe(moved.drTaskDetails!.t2.readyAdMovedAt);
  expect(moved.drTaskDetails![row.id]).toMatchObject({ ...details, activity: expect.arrayContaining([root]) });
  expect(demoStateSchema.safeParse({ ...moved, drTaskDetails: { t2: { readyAdMovedAt: "inválida" } } }).success).toBe(false);
  moved.drTaskDetails!.t2.tags = [];
  expect(ads(deleteDemoDrPipeline(moved, "video")).filter(task => task.id === row.id)).toHaveLength(1);
  const back = withDemoDrMove(moved, row.id, "Concluída", "Ajuste", "Devolveu.");
  expect(ads(back).some(task => task.id === row.id)).toBe(false);
  expect(back.drTaskDetails!.t2.comments).toEqual(details.comments);
});

it("retira cada peça da fila e preserva sua conversa se a leva restante for excluída", () => {
  const sent = withDemoDrMove(createDemoState(), "t5", "Em produção", "Concluída", "Enviou.");
  const id = sent.drCreatedTasks![0].id;
  const key = id + "~ad-01";
  const comment = { id: crypto.randomUUID(), author: "Camila Rocha", createdAt: new Date().toISOString(), text: "Conferido." };
  sent.drTaskDetails![key].comments = [comment];
  const one = withDemoDrMove(sent, key, "A fazer", "Concluída", "Editou.");
  const parent = demoDrResolvedTasks(one).find(task => task.id === id)!;
  expect(editingSubtasks(one, parent).map(task => task.itemId)).toEqual(["ad-02", "ad-03"]);
  const kept = restoreDemoState(JSON.stringify(changeDemoDrTaskLifecycle(one, id, "delete")));
  expect(ads(kept).filter(task => task.id.startsWith(id))).toMatchObject([{ id: key }]);
  expect(kept.drTaskDetails![key].comments).toEqual([comment]);
  const all = withDemoDrMove(one, id, "A fazer", "Concluída", "Editou a leva.");
  expect(editingSubtasks(all, parent)).toEqual([]);
  expect(demoDrResolvedTasks(all).filter(task => inDemoEditingQueue(all, task)).some(task => task.id === id)).toBe(false);
});

it("preserva as preferências da Lista de anúncios e aceita versões com apenas ordenação", () => {
  const state = createDemoState();
  const sort = { field: "createdAt", direction: "desc" };
  const preferences = { sort, columnOrder: ["owner", "createdAt"], owner: "Camila Rocha",
    offerId: "atlas", listGroup: "offer", collapsedGroups: ["atlas"], visible: ["owner"], customVisible: ["video:links"] };
  for (const drReadyAdsView of [{ sort }, preferences]) {
    const saved = demoStateSchema.parse({ ...state, drReadyAdsView });
    expect(saved.drReadyAdsView).toEqual(drReadyAdsView);
    expect(saved.drBoardViews).toEqual(state.drBoardViews);
  }
  expect(demoStateSchema.safeParse({ ...state, drReadyAdsView: { listGroup: "inválido" } }).success).toBe(false);
});

it("restaura abas de anúncios com favorita, formato e filtros próprios", () => {
  const id = crypto.randomUUID();
  const board = {
    tabs: [
      { id: "todas", name: "Todas", layout: "lista" },
      { id, name: "Testes", layout: "kanban", preferences: { visible: ["owner"], owner: "", offerId: "atlas" } },
    ],
    preferredTab: id,
    archivedPreferences: { visible: ["offer"], owner: "", offerId: "" },
  };
  const saved = restoreDemoState(JSON.stringify({ ...createDemoState(), drReadyAdsView: board }));
  expect(saved.drReadyAdsView).toEqual(board);
});

it("inclui os anúncios arquivados apenas na consulta que alimenta as abas e permite restaurar", () => {
  const state = changeDemoDrTaskLifecycle(createDemoState(), "t23", "archive");
  expect(ads(state).some(task => task.id === "t23")).toBe(false);
  expect(demoDrReadyAds(state, demoDrResolvedTasks(state), undefined, true).some(task => task.id === "t23")).toBe(true);
  expect(ads(changeDemoDrTaskLifecycle(state, "t23", "restore")).some(task => task.id === "t23")).toBe(true);
});
