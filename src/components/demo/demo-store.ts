"use client";

import { useSyncExternalStore } from "react";
import { creativeOverrides, createDemoState, DEMO_STORAGE_KEY, demoDrPipelineMembership, demoDrPipelinePeople, loadDemoState, type DemoState } from "@/lib/data/demo/demo-state";
import { demoDrAllTasks, demoDrTaskFieldsSchema, type DemoDrPipelineId, type DemoDrTask, type DemoDrStatus, type DemoDrStatusMove, type DemoDrTaskFields } from "@/lib/data/demo/demo-dr-operations";
import { resolveVideoProducts } from "@/lib/data/demo/demo-dr-vsl";
import { clearDemoFiles } from "./demo-file-store";
import { demoUser } from "@/lib/data/demo/demo-workspaces";

const viewKey = "symbach:demo:method-admin";
let localAdmin = false;

export function rememberDemoView(admin: boolean) {
  localAdmin = admin;
  try {
    if (admin) sessionStorage.setItem(viewKey, "1");
    else sessionStorage.removeItem(viewKey);
  } catch { /* Sem armazenamento, a escolha dura até recarregar. */ }
}

export function canOpenDemoMethods() {
  try { return sessionStorage.getItem(viewKey) === "1"; }
  catch { return localAdmin; }
}

const previewKey = "symbach:demo:preview-person";

export function previewDemoPerson(id?: string) {
  if (id) sessionStorage.setItem(previewKey, id);
  else sessionStorage.removeItem(previewKey);
  snapshot = { ...readSnapshot(), previewPersonId: id };
  listeners.forEach(listener => listener());
}

const initialState = createDemoState();
let snapshot = initialState;
let initialized = false;
let persistent = true;
const listeners = new Set<() => void>();

let pendingMigration: string | null = null;

function readSnapshot() {
  if (!initialized) {
    initialized = true;
    try {
      const raw = localStorage.getItem(DEMO_STORAGE_KEY);
      const loaded = loadDemoState(raw);
      const resolved = resolveVideoProducts(loaded.state);
      const person = sessionStorage.getItem(previewKey);
      snapshot = person ? { ...resolved, previewPersonId: person } : resolved;
      persistent = loaded.status !== "unreadable";
      pendingMigration = loaded.status === "migrated" || resolved !== loaded.state ? raw : null;
    } catch {
      persistent = false;
    }
  }
  return snapshot;
}

function persistSnapshot() {
  pendingMigration = null;
  if (!persistent) return;
  try { localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ ...snapshot, previewPersonId: undefined })); }
  catch { persistent = false; }
}

// Grava após a montagem, fora do render, sem substituir uma alteração de outra aba.
function commitMigration() {
  readSnapshot();
  if (pendingMigration === null) return;
  try {
    if (localStorage.getItem(DEMO_STORAGE_KEY) === pendingMigration) persistSnapshot();
    else {
      initialized = false;
      readSnapshot();
    }
  } catch { persistent = false; }
}

export function refreshDemoState() {
  if (persistent) initialized = false;
  const current = readSnapshot();
  listeners.forEach(notify => notify());
  return current;
}

function onStorage(event: StorageEvent) {
  if (event.key !== DEMO_STORAGE_KEY && event.key !== null) return;
  initialized = false;
  commitMigration();
  listeners.forEach(notify => notify());
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener("storage", onStorage);
    commitMigration();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}
export function updateDemo(update: (state: DemoState) => DemoState) {
  snapshot = update(readSnapshot());
  persistSnapshot();
  listeners.forEach(listener => listener());
}
// O evento storage pode ainda estar na fila quando outra aba solta o bloqueio.
export async function updateDemoPublication(update: (state: DemoState) => DemoState) {
  const apply = () => {
    if (persistent) initialized = false;
    updateDemo(update);
  };
  if (navigator.locks) await navigator.locks.request(DEMO_STORAGE_KEY + ":publications", apply);
  else apply();
}

export function resetDemo() {
  void clearDemoFiles().catch(() => {});
  const previous = readSnapshot();
  pendingMigration = null;
  persistent = true;
  for (const token of previous.responseTokens) {
    try {
      localStorage.removeItem(`directscal:omdx-response:${token}`);
      localStorage.removeItem(`directscal:omdx-submission:${token}`);
    } catch { persistent = false; }
  }
  snapshot = createDemoState();
  try {
    sessionStorage.removeItem(previewKey);
    localStorage.removeItem(DEMO_STORAGE_KEY);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("symbach:agents:demo:") || key.startsWith("symbach:subtask-columns:demo:")) localStorage.removeItem(key);
    }
    window.dispatchEvent(new Event("symbach:agents"));
  }
  catch { persistent = false; }
  listeners.forEach(listener => listener());
}
export function useDemo() {
  const state = useSyncExternalStore(subscribe, readSnapshot, () => initialState);
  return { state, persistent };
}

export function getDemoState() {
  return readSnapshot();
}

// Autor das entradas da tarefa: o perfil local da demo. Só quem escreveu edita ou apaga o próprio comentário.
export function demoDrCurrentAuthor(state: DemoState) {
  if (state.previewPersonId) return demoDrPipelinePeople.find(person => person.id === state.previewPersonId)?.name ?? "Visitante";
  return state.profile?.name.trim() || demoUser.name;
}

// A identidade do perfil é estável mesmo quando o nome visível é alterado.
export function demoDrIsLeader(state: DemoState, pipeline: DemoDrPipelineId) {
  return demoDrPipelineMembership(state, pipeline)[state.previewPersonId ?? demoUser.id] === "leader";
}

export function createDemoDrTaskEntry(state: DemoState, text: string) {
  return { id: crypto.randomUUID(), author: demoDrCurrentAuthor(state), text, createdAt: new Date().toISOString() };
}

export function withDemoDrActivity(state: DemoState, taskId: string, text: string, move?: DemoDrStatusMove): DemoState & Required<Pick<DemoState, "drTaskDetails">> {
  const details = state.drTaskDetails?.[taskId];
  const entry = { ...createDemoDrTaskEntry(state, text), ...(move ? { move } : {}) };
  return {
    ...state,
    drTaskDetails: {
      ...state.drTaskDetails,
      [taskId]: { ...details, activity: [...(details?.activity ?? []), entry] },
    },
  };
}

const taskFieldsPatchSchema = demoDrTaskFieldsSchema.partial();

export function saveDemoDrTaskFields(taskId: string, fields: Partial<DemoDrTaskFields>, message: string) {
  return saveDemoDrTaskBatch([{ taskId, fields }], message);
}

export function saveDemoDrTaskBatch(changes: { taskId: string; fields: Partial<DemoDrTaskFields> }[], message: string) {
  const patches = changes.map(({ taskId, fields }) => ({ taskId, result: taskFieldsPatchSchema.safeParse(fields) }));
  if (patches.some(({ result }) => !result.success)) return false;
  updateDemo((current) => {
    const details = { ...current.drTaskDetails };
    const tasks = patches.some(({ result }) => result.data?.owner)
      ? demoDrAllTasks(current.drCreatedTasks, current.drDeletedTaskIds) : [];
    for (const { taskId, result } of patches) {
      const previous = details[taskId];
      const [parentId] = taskId.split("~");
      const owner = previous?.owner ?? current.drTaskDetails?.[parentId]?.owner ?? tasks.find(task => task.id === parentId)?.owner;
      const entry = createDemoDrTaskEntry(current, message);
      const activity = result.data?.owner && owner && result.data.owner !== owner ? { ...entry, previousOwner: owner } : entry;
      details[taskId] = {
        ...previous, ...creativeOverrides(current, taskId, result.data ?? {}),
        activity: [...(previous?.activity ?? []), activity],
      };
    }
    return { ...current, drTaskDetails: details };
  });
  return true;
}

// O teste de um vídeo não altera a conclusão nem o histórico de produção.
export function withReadyAdStatus(state: DemoState, task: DemoDrTask, status: DemoDrStatus, name: string) {
  if (task.status === status) return state;
  if (task.pipeline === "trafego") {
    return withDemoDrActivity({ ...state, drTaskStatuses: { ...state.drTaskStatuses, [task.id]: status } },
      task.id, `Alterou o status em Ads prontos para ${name}.`, { from: task.status, to: status });
  }
  if (task.pipeline !== "video") return state;
  return withDemoDrActivity({
    ...state,
    drTaskDetails: { ...state.drTaskDetails, [task.id]: { ...state.drTaskDetails?.[task.id], readyAdStatus: status } },
  }, task.id, `Alterou o status em Ads prontos para ${name}.`);
}
