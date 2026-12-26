import {
  manualTaskCount, demoDrTaskDescriptions, demoDrAllTasks, demoDrBoardIdentity, demoDrStatusHistorySeeds, demoDrSubtasks, demoDrTaskSeeds, demoDrTaskCode, demoDrTaskFieldsSchema, type DemoDrStatus, type DemoDrTask, type DemoDrTaskFields, type DemoDrWorkItem,
} from "@/lib/data/demo/demo-dr-operations";
import { demoDrDoneAt } from "@/lib/data/demo/demo-dr-offer-summary";
import { resolveVideoProducts, videoVslProperties } from "@/lib/data/demo/demo-dr-vsl";
import { updatePropertyCatalog } from "@/lib/data/demo/demo-dr-property-sharing";
import { inDemoEditingSubtasks, isDemoVideoAd, creativeFields, copyDemoDrTask, type DemoState } from "@/lib/data/demo/demo-state";
import { createDemoDrTaskEntry, saveDemoDrTaskFields, updateDemo, withDemoDrActivity } from "./demo-store";

// Subtarefa é uma tarefa completa, aberta na mesma modal. O ID composto (tarefa~subtarefa) guarda
// status, campos, comentários e atividade nos mesmos mapas das tarefas, sem novo formato de estado.
const separator = "~";

export type DemoDrSubtaskView = { id: string; itemId: string; title: string; status: DemoDrStatus };

export function demoDrSubtaskId(parentId: string, itemId: string) {
  return `${parentId}${separator}${itemId}`;
}

export function demoDrSubtaskItems(state: DemoState, parentId: string): DemoDrWorkItem[] {
  return state.drTaskDetails?.[parentId]?.subtasks ?? demoDrSubtasks[parentId] ?? [];
}

// Status salvo da subtarefa; sem ele, o antigo "feito" vira Concluída e o restante A fazer.
export function demoDrSubtaskViews(state: DemoState, parentId: string): DemoDrSubtaskView[] {
  return demoDrSubtaskItems(state, parentId).map((item) => {
    const id = demoDrSubtaskId(parentId, item.id);
    return {
      id, itemId: item.id,
      title: state.drTaskDetails?.[id]?.title ?? item.title,
      status: state.drTaskStatuses?.[id] ?? (item.done ? "Concluída" : "A fazer"),
    };
  });
}

export function editingSubtasks(state: DemoState, parent: DemoDrTask) {
  const items = demoDrSubtaskItems(state, parent.id);
  return demoDrSubtaskViews(state, parent.id).filter((_, index) => inDemoEditingSubtasks(state, parent, items[index]));
}

export function resolveDemoDrTask(state: DemoState, tasks: DemoDrTask[], id: string):
  { task: DemoDrTask; parent?: DemoDrTask; code: string } | undefined {
  const [parentId, itemId] = id.split(separator);
  const parent = tasks.find((entry) => entry.id === parentId);
  if (!parent) return undefined;
  if (!itemId) return { task: parent, code: demoDrTaskCode(parent) };
  const views = demoDrSubtaskViews(state, parentId);
  const index = views.findIndex((view) => view.itemId === itemId);
  if (index < 0) return undefined;
  const view = views[index];
  return {
    parent,
    // Responsável e oferta editados na subtarefa valem sobre os da tarefa mãe.
    task: {
      ...parent, id: view.id, title: view.title, status: view.status,
      taskType: undefined, creativeBrief: undefined, creative: demoDrSubtaskItems(state, parentId)[index]?.creative,
      owner: state.drTaskDetails?.[view.id]?.owner ?? parent.owner,
      offerId: state.drTaskDetails?.[view.id]?.offerId !== undefined ? state.drTaskDetails[view.id]!.offerId ?? null : parent.offerId,
    },
    code: `${demoDrTaskCode(parent)}.${index + 1}`,
  };
}

class EditingUnavailable extends Error {}

export function saveDemoDrMove(update: (state: DemoState) => DemoState, onError: (error: string) => void) {
  try {
    updateDemo(update);
    onError("");
    return true;
  } catch (error) {
    if (!(error instanceof EditingUnavailable)) throw error;
    onError(error.message);
    return false;
  }
}

function sendVslToVideo(state: DemoState, task: DemoDrTask): DemoState {
  if (state.drCreatedTasks?.some(entry => entry.pipeline === "video" && entry.editingSourceId === task.id)) return state;
  if (state.drDeletedPipelineIds?.includes("video")) {
    throw new EditingUnavailable("A esteira de Vídeo foi excluída. Não foi possível concluir e enviar a VSL.");
  }
  const values = { ...demoDrTaskSeeds[task.id], ...state.drTaskDetails?.[task.id] };
  const { catalog, fields } = videoVslProperties(state, task.pipeline, values);
  const id = `nt-${crypto.randomUUID().replaceAll("-", "")}`;
  const origin = demoDrBoardIdentity(task.pipeline, state.drBoardViews).name;
  const arrival = createDemoDrTaskEntry(state, `Recebeu a VSL de ${origin}.`);
  return withDemoDrActivity({
    ...updatePropertyCatalog(state, "video", catalog),
    drCreatedTasks: [...(state.drCreatedTasks ?? []), {
      id, pipeline: "video", taskType: "vsl", editingSourceId: task.id, createdAt: arrival.createdAt,
      title: values.title ?? task.title, owner: values.owner ?? task.owner,
      offerId: values.offerId === undefined ? task.offerId : values.offerId,
    }],
    drTaskStatuses: { ...state.drTaskStatuses, [id]: "A fazer" },
    drTaskDetails: { ...state.drTaskDetails, [id]: {
      ...fields, description: values.description ?? demoDrTaskDescriptions[task.id], priority: values.priority,
      links: values.links, attachments: values.attachments, relatedTaskIds: [task.id],
      activity: [{ ...arrival, move: { from: null, to: "A fazer" } }],
    } },
  }, task.id, `Enviou a VSL para ${demoDrBoardIdentity("video", state.drBoardViews).name}.`);
}

// Mantém uma única conversa por ID. Só o destino e a chegada mudam.
function moveVideoAds(state: DemoState, parent: DemoDrTask, id: string): DemoState {
  if (parent.taskType === "vsl" || state.drArchivedTaskIds?.includes(parent.id)) return state;
  const items = demoDrSubtaskItems(state, parent.id).filter(item => item.creative);
  if (!items.length && (id !== parent.id || !isDemoVideoAd(state, parent))) return state;
  const details = { ...state.drTaskDetails };
  const statuses = { ...state.drTaskStatuses };
  const archived = new Set(state.drArchivedTaskIds);
  const targets = items.length
    ? items.map(item => ({ key: demoDrSubtaskId(parent.id, item.id), done: item.done }))
    : [{ key: id, done: false }];
  for (const { key, done } of targets) {
    if ((id !== parent.id && key !== id) || archived.has(key)) continue;
    const current = details[key];
    if (current?.readyAdMovedAt) continue;
    const previous = statuses[key] ?? (done ? "Concluída" : "A fazer");
    const entry = createDemoDrTaskEntry(state, "Moveu o criativo para Ads prontos.");
    const move = previous === "Concluída" ? undefined : { from: previous, to: "Concluída" as const };
    statuses[key] = "Concluída";
    details[key] = {
      ...current,
      readyAdMovedAt: move ? entry.createdAt : demoDrDoneAt(state, key) ?? entry.createdAt,
      activity: [...(current?.activity ?? []), { ...entry, move }],
    };
  }
  return { ...state, drTaskDetails: details, drTaskStatuses: statuses };
}

export function returnToCopy(state: DemoState, videoId: string, reason: string): DemoState {
  const text = reason.trim();
  if (!text || text.length > 500) throw new EditingUnavailable("Informe o motivo do ajuste em até 500 caracteres.");
  const video = state.drCreatedTasks?.find(task => task.id === videoId && task.pipeline === "video" && task.creative);
  const source = video?.editingSourceId;
  const [batch, piece] = source?.split(separator) ?? [];
  const from = state.drTaskStatuses?.[videoId] ?? "A fazer";
  if (!source || !piece || from === "Concluída" || state.drDeletedPipelineIds?.includes("copywriting")
    || [batch, videoId].some(id => state.drDeletedTaskIds?.includes(id))
    || [batch, source, videoId].some(id => state.drArchivedTaskIds?.includes(id))
    || !demoDrSubtaskItems(state, batch).some(item => item.id === piece && item.creative)) {
    throw new EditingUnavailable("A peça ou a origem em Copywriting está indisponível.");
  }
  if (state.drTaskDetails?.[videoId]?.copyRevision) return state;
  const previous = state.drTaskStatuses?.[source] ?? "Concluída";
  const revision = createDemoDrTaskEntry(state, text);
  const next = withDemoDrActivity({
    ...state,
    drTaskStatuses: { ...state.drTaskStatuses, [videoId]: "Ajuste", [source]: "Ajuste" },
    drTaskDetails: { ...state.drTaskDetails, [videoId]: { ...state.drTaskDetails?.[videoId], copyRevision: revision } },
  }, videoId, "Devolveu para Copywriting · " + text, { from, to: "Ajuste" });
  const revised = withDemoDrActivity(next, source, "Vídeo pediu ajuste · " + text, { from: previous, to: "Ajuste" });
  const batchStatus = state.drTaskStatuses?.[batch] ?? demoDrAllTasks(state.drCreatedTasks).find(t => t.id === batch)?.status;
  if (batchStatus !== "Concluída") return revised;
  return withDemoDrActivity({ ...revised, drTaskStatuses: { ...revised.drTaskStatuses, [batch]: "Ajuste" } },
    batch, "Reabriu a leva para ajuste de copy.", { from: batchStatus, to: "Ajuste" });
}

export function withDemoDrMove(state: DemoState, id: string, from: DemoDrStatus | null, to: DemoDrStatus, message: string): DemoState {
  if (from === to) return state;
  if (state.drTaskDetails?.[id]?.copyRevision) throw new EditingUnavailable("Aguarde a correção de Copywriting antes de mover esta peça.");
  const next = withDemoDrActivity({ ...state, drTaskStatuses: { ...state.drTaskStatuses, [id]: to } }, id, message, { from, to });
  if (to !== "Concluída") {
    if (next.drTaskDetails[id].readyAdMovedAt) next.drTaskDetails[id].readyAdMovedAt = undefined;
    return next;
  }

  const [parentId, itemId] = id.split(separator);
  const parent = demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).find(task => task.id === parentId);
  if (!itemId && parent?.taskType === "vsl" && parent.pipeline !== "video") return sendVslToVideo(next, parent);
  if (parent?.pipeline === "video") return moveVideoAds(next, parent, id);
  if (parent?.pipeline !== "copywriting") return next;
  const grouped = state.drPipelineSettings?.copywriting?.editingMode !== "individual";
  const revisions = state.drCreatedTasks?.filter(task => task.pipeline === "video" && task.editingSourceId?.startsWith(parentId + separator)
    && (!itemId || task.editingSourceId === id) && state.drTaskDetails?.[task.id]?.copyRevision) ?? [];
  if (grouped && itemId && !revisions.length) return next;
  const pieces = demoDrSubtaskItems(state, parentId).filter(item => item.creative && !state.drArchivedTaskIds?.includes(demoDrSubtaskId(parentId, item.id)) && (!itemId || item.id === itemId));
  if (!pieces.length) return next;

  const details = { ...next.drTaskDetails };
  const statuses = { ...next.drTaskStatuses };
  for (const item of pieces) {
    const sourceId = demoDrSubtaskId(parentId, item.id);
    const piece = details[sourceId];
    const previous = statuses[sourceId] ?? (item.done ? "Concluída" : "A fazer");
    if (previous === "Concluída") continue;
    statuses[sourceId] = to;
    const message = "Concluiu o criativo com a leva.";
    const activity = [...(piece?.activity ?? []), { ...createDemoDrTaskEntry(state, message), move: { from: previous, to } }];
    details[sourceId] = { ...piece, activity };
  }

  for (const video of revisions) {
    const source = video.editingSourceId!;
    if (state.drDeletedPipelineIds?.includes("video") || state.drDeletedTaskIds?.includes(video.id)
      || state.drArchivedTaskIds?.includes(video.id) || state.drArchivedTaskIds?.includes(source)) {
      throw new EditingUnavailable("Restaure a peça e a esteira de Vídeo para reenviar.");
    }
    const target = details[video.id];
    const copy = details[source];
    statuses[video.id] = "A fazer";
    details[video.id] = {
      ...target, copyRevision: undefined,
      description: copy?.description ?? details[parentId]?.description ?? target?.description,
      activity: [...(target?.activity ?? []), { ...createDemoDrTaskEntry(state, "Recebeu a copy corrigida."), move: { from: "Ajuste", to: "A fazer" } }],
    };
    details[source] = { ...copy, activity: [...(copy?.activity ?? []), createDemoDrTaskEntry(state, "Reenviou a correção para Vídeo.")] };
  }
  const destination = demoDrBoardIdentity("video", state.drBoardViews).name;
  const sent = new Set(state.drCreatedTasks?.map(task => task.editingSourceId));
  const created = [...(state.drCreatedTasks ?? [])];
  const common = { ...demoDrTaskSeeds[parentId], ...details[parentId] };
  const completed = { ...next, drTaskDetails: details, drTaskStatuses: statuses };
  const pending = pieces.filter(item => !sent.has(demoDrSubtaskId(parentId, item.id)));
  if (sent.has(parentId) || !pending.length) return completed;
  if (state.drDeletedPipelineIds?.includes("video")) {
    throw new EditingUnavailable("A esteira de Vídeo foi excluída. Não foi possível concluir e enviar os criativos.");
  }
  const offerId = common.offerId === undefined ? parent.offerId : common.offerId;
  const batchId = grouped ? `nt-${crypto.randomUUID().replaceAll("-", "")}` : undefined;
  if (batchId) {
    const arrival = createDemoDrTaskEntry(state, "Recebeu a tarefa de Copywriting.");
    created.push({
      id: batchId, pipeline: "video", taskType: "creative_batch", editingSourceId: parentId,
      createdAt: arrival.createdAt, title: common.title ?? parent.title, owner: common.owner ?? parent.owner,
      offerId, batch: parent.batch, creativeBrief: parent.creativeBrief,
    });
    statuses[batchId] = "A fazer";
    details[batchId] = {
      description: common.description ?? demoDrTaskDescriptions[parentId], priority: common.priority,
      tags: common.tags, people: common.people, urls: common.urls, files: common.files,
      links: common.links, attachments: common.attachments, checklist: common.checklist,
      relatedTaskIds: [parentId], activity: [{ ...arrival, move: { from: null, to: "A fazer" } }],
      subtasks: pending.map(item => ({ ...item, done: false })),
    };
  }
  const arrivals = new Set<string>();
  for (const item of pending) {
    const sourceId = demoDrSubtaskId(parentId, item.id);
    const piece = details[sourceId];
    const targetId = batchId ? demoDrSubtaskId(batchId, item.id) : `nt-${crypto.randomUUID().replaceAll("-", "")}`;
    const arrival = createDemoDrTaskEntry(state, `Recebeu o criativo de Copywriting · ${common?.title ?? parent.title}.`);
    const fields = readyAdFields(state, sourceId);
    if (!batchId) created.push({
      id: targetId, pipeline: "video", creative: true, editingSourceId: sourceId, createdAt: arrival.createdAt,
      title: piece?.title ?? item.title, owner: piece?.owner ?? common?.owner ?? parent.owner,
      offerId: piece?.offerId === undefined ? offerId : piece.offerId, batch: parent.batch,
    });
    statuses[targetId] = "A fazer";
    details[targetId] = {
      ...(batchId && { title: piece?.title, owner: piece?.owner, offerId: piece?.offerId, clearedBatchFields: piece?.clearedBatchFields }),
      description: piece?.description ?? common?.description, priority: piece?.priority ?? common?.priority,
      tags: fields.tags, people: fields.people, urls: fields.urls, files: fields.files,
      links: piece?.links, attachments: piece?.attachments, relatedTaskIds: [parentId],
      activity: [{ ...arrival, move: { from: null, to: "A fazer" } }],
    };
    details[sourceId] = {
      ...piece, activity: [...(piece?.activity ?? []), createDemoDrTaskEntry(state, `Enviou o criativo para ${destination}.`)],
    };
    arrivals.add(targetId);
  }
  const count = arrivals.size;
  if (batchId) arrivals.add(batchId);
  const result = resolveVideoProducts({ ...completed, drCreatedTasks: created }, arrivals);
  return withDemoDrActivity(result, parentId, batchId ? `Enviou a tarefa inteira para ${destination}.` : `Enviou ${count} ${count === 1 ? "criativo" : "criativos"} para ${destination}.`);
}

export function moveDemoDrSubtask(parentId: string, view: DemoDrSubtaskView, status: DemoDrStatus, onError: (error: string) => void) {
  if (status === view.status) return false;
  return saveDemoDrMove(current => withDemoDrActivity(
    withDemoDrMove(current, view.id, view.status, status, `Moveu de ${view.status} para ${status}.`),
    parentId, `Moveu a subtarefa ${view.title} para ${status}.`,
  ), onError);
}

// Campos editados direto na tabela de subtarefas da tarefa mãe (responsável, prioridade, datas).
export type DemoDrSubtaskFields = Partial<Pick<DemoDrTaskFields, "owner" | "priority" | "startOn" | "startTime" | "dueOn" | "dueTime" | "tags" | "people" | "urls" | "files">>;

const subtaskFieldsSchema = demoDrTaskFieldsSchema.pick({
  owner: true, priority: true, startOn: true, startTime: true, dueOn: true, dueTime: true,
  tags: true, people: true, urls: true, files: true,
}).partial();

export function saveDemoDrSubtaskFields(parentId: string, subtaskId: string, fields: DemoDrSubtaskFields, message: string) {
  const parsed = subtaskFieldsSchema.safeParse(fields);
  if (!parsed.success) return false;
  return subtaskId.startsWith(`${parentId}~`) && saveDemoDrTaskFields(subtaskId, parsed.data, message);
}

// Cria a subtarefa já com responsável, prioridade e datas escolhidos na linha nova da tabela.
export function createDemoDrSubtask(parentId: string, title: string, fields: DemoDrSubtaskFields, creative = false) {
  const parsed = subtaskFieldsSchema.safeParse(fields);
  const name = title.trim().slice(0, 160);
  if (!parsed.success || !name) return false;
  const itemId = crypto.randomUUID();
  const id = demoDrSubtaskId(parentId, itemId);
  updateDemo((current) => {
    const parentDetails = current.drTaskDetails?.[parentId];
    const items = parentDetails?.subtasks ?? demoDrSubtasks[parentId] ?? [];
    const next = {
      ...current,
      drTaskDetails: {
        ...current.drTaskDetails,
        [parentId]: { ...parentDetails, subtasks: [...items, { id: itemId, title: name, done: false, creative }] },
        [id]: { ...parsed.data },
      },
    };
    return withDemoDrActivity(withDemoDrActivity(next, id, "Criou a subtarefa."), parentId, `Criou a subtarefa: ${name}.`);
  });
  return true;
}

// Copia os valores efetivos da tarefa, inclusive os exemplos que ainda não foram editados.
export function duplicateDemoDrTask(task: DemoDrTask) {
  const id = `nt-${crypto.randomUUID().replace(/-/g, "")}`;
  const title = `${task.title.slice(0, 152).trimEnd()} (cópia)`;
  let created = false;
  updateDemo((current) => {
    if (manualTaskCount(current.drCreatedTasks) >= 300) return current;
    const next = copyDemoDrTask(current, task, id, task.pipeline, title);
    created = true;
    return withDemoDrActivity(next, id, "Duplicou a tarefa.");
  });
  return created ? title : undefined;
}

// Campos preenchidos na peça prevalecem sobre os valores comuns da leva.
export function readyAdFields(state: DemoState, id: string): Partial<DemoDrTaskFields> {
  const fields = { ...demoDrTaskSeeds[id], ...state.drTaskDetails?.[id] };
  const [parentId, item] = id.split("~");
  if (!item) return fields;
  const parent = { ...demoDrTaskSeeds[parentId], ...state.drTaskDetails?.[parentId] };
  const creative = creativeFields(state, id, "delivery");
  if (creative) return creative;
  return {
    ...fields,
    tags: fields.tags ?? parent.tags,
    people: { ...parent.people, ...fields.people },
    urls: { ...parent.urls, ...fields.urls },
    files: { ...parent.files, ...fields.files },
  };
}

// Uma leva com peças individuais não gera uma segunda linha para a tarefa mãe.
export function demoDrReadyAds(state: DemoState, tasks: DemoDrTask[], statuses?: { id: DemoDrStatus }[], includeArchived = false) {
  const ads: DemoDrTask[] = [];
  for (const task of tasks) {
    if (task.pipeline !== "video" && task.pipeline !== "trafego") continue;
    const deleted = state.drDeletedPipelineIds?.includes(task.pipeline);
    const unavailable = deleted || state.drArchivedTaskIds?.includes(task.id);
    if (task.pipeline === "video" && task.taskType === "vsl") continue;
    const traffic = task.pipeline === "trafego";
    const pieces = demoDrSubtaskItems(state, task.id).filter(item => item.creative);
    if (pieces.length) {
      for (const item of pieces) {
        const id = demoDrSubtaskId(task.id, item.id);
        const moved = state.drTaskDetails?.[id]?.readyAdMovedAt;
        if ((!includeArchived && state.drArchivedTaskIds?.includes(id)) || (unavailable && !moved)) continue;
        const piece = resolveDemoDrTask(state, [task], id)?.task;
        if (piece && (traffic || moved || piece.status === "Concluída")) ads.push(piece);
      }
      continue;
    }
    if (task.taskType === "creative_batch") continue;
    const moved = state.drTaskDetails?.[task.id]?.readyAdMovedAt;
    if ((!includeArchived && state.drArchivedTaskIds?.includes(task.id)) || (deleted && !moved)) continue;
    if (traffic ? task.creative || task.taskType === "operational"
      : moved || (task.status === "Concluída" && isDemoVideoAd(state, task))) {
      ads.push(task);
    }
  }
  return ads.map(task => {
    const details = state.drTaskDetails?.[task.id];
    const video = task.pipeline === "video";
    const created = details?.activity?.find(entry => entry.text === "Criou a subtarefa.")?.createdAt;
    const arrival = video ? details?.readyAdMovedAt ?? demoDrDoneAt(state, task.id) : created ?? demoDrStatusHistorySeeds[task.id]?.[0]?.at;
    const status = video ? details?.readyAdStatus ?? "A fazer" : task.status;
    return {
      ...task,
      createdAt: arrival ?? task.createdAt,
      status: statuses && !statuses.some(entry => entry.id === status) ? "A fazer" as const : status,
    };
  });
}
