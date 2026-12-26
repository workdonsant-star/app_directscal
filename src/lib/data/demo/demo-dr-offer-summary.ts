import {
  demoDrAllTasks, demoDrCommentSeeds, demoDrStatusHistorySeeds, demoDrTaskComments, demoDrSubtasks, demoDrTaskSeeds, type DemoDrPipelineId, type DemoDrStatus, type DemoDrTask, type DemoDrTaskFields,
} from "./demo-dr-operations";
import type { DemoState } from "./demo-state";

import { allocateDemoDrCosts, demoDrCostMonth, demoDrStructure, type WorkInterval } from "./demo-dr-costs";
export { demoDrBusinessHours } from "./demo-dr-costs";

function at(date: string, time: string | null, fallback: string) {
  return new Date(`${date}T${time ?? fallback}:00`).getTime();
}

export type DemoDrLeadTimeInput = {
  startOn: string | null;
  startTime: string | null;
  dueOn: string | null;
  dueTime: string | null;
  done: boolean;
  doneAt: string | null;
};

/**
 * Janela do lead time: do início da tarefa (data e horário) até agora ou até a conclusão. A conclusão vem da
 * linha de Atividade que moveu para Concluída; sem ela, usa o fim do prazo. Sem início, retorna "sem-inicio";
 * com início no futuro, "nao-iniciada".
 */
export function demoDrLeadTimeWindow(input: DemoDrLeadTimeInput, now: number):
  { kind: "sem-inicio" } | { kind: "nao-iniciada" } | { kind: "ok"; start: number; end: number } {
  if (!input.startOn) return { kind: "sem-inicio" };
  const start = at(input.startOn, input.startTime, "09:00");
  const end = input.done
    ? (input.doneAt ? new Date(input.doneAt).getTime() : input.dueOn ? at(input.dueOn, input.dueTime, "18:00") : now)
    : now;
  return start > end ? { kind: "nao-iniciada" } : { kind: "ok", start, end };
}

/**
 * Entradas da tarefa em cada status, em ordem: o histórico fictício da semente seguido das movimentações
 * registradas na Atividade (`move`). Tarefas sem nenhuma das duas fontes retornam lista vazia.
 */
export function demoDrStatusHistory(state: DemoState, taskId: string): { to: DemoDrStatus; at: number }[] {
  const moves = (state.drTaskDetails?.[taskId]?.activity ?? []).flatMap((entry) => entry.move ? [{ to: entry.move.to, at: entry.createdAt }] : []);
  return [...(demoDrStatusHistorySeeds[taskId] ?? []), ...moves]
    .map(({ to, at }) => ({ to, at: new Date(at).getTime() }))
    .sort((a, b) => a.at - b.at);
}

export function demoDrDoneAt(state: DemoState, taskId: string) {
  const fromActivity = [...(state.drTaskDetails?.[taskId]?.activity ?? [])].reverse()
    .find(({ text, move }) => move ? move.to === "Concluída" : text.endsWith("para Concluída."))?.createdAt;
  if (fromActivity) return fromActivity;
  const seeded = [...(demoDrStatusHistorySeeds[taskId] ?? [])].reverse().find(({ to }) => to === "Concluída");
  return seeded?.at ?? null;
}

// Status em que a tarefa encerra o fluxo e deixa de acumular tempo: Concluída em qualquer esteira e, no
// Tráfego, também o criativo rejeitado.
export function demoDrIsTerminalStatus(pipeline: DemoDrPipelineId, status: DemoDrStatus) {
  return status === "Concluída" || (pipeline === "trafego" && status === "Ajuste");
}
const waitingStatuses: DemoDrStatus[] = ["A fazer", "Backlog"];

function fieldOf<K extends keyof DemoDrTaskFields>(state: DemoState, taskId: string, key: K): DemoDrTaskFields[K] | null {
  const saved = state.drTaskDetails?.[taskId]?.[key];
  if (saved !== undefined) return saved as DemoDrTaskFields[K];
  return (demoDrTaskSeeds[taskId]?.[key] ?? null) as DemoDrTaskFields[K] | null;
}

/** Tarefas principais com as edições locais aplicadas (título, responsável, oferta e status). */
export function demoDrResolvedTasks(state: DemoState): DemoDrTask[] {
  return demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).map((task) => {
    const details = state.drTaskDetails?.[task.id];
    return {
      ...task,
      title: details?.title ?? task.title,
      owner: details?.owner ?? task.owner,
      offerId: details?.offerId !== undefined ? details.offerId : task.offerId,
      status: state.drTaskStatuses?.[task.id] ?? task.status,
    };
  });
}

export function demoDrTaskMetrics(state: DemoState, task: Pick<DemoDrTask, "id" | "status">, now: number) {
  const window = demoDrLeadTimeWindow({
    startOn: fieldOf(state, task.id, "startOn"),
    startTime: fieldOf(state, task.id, "startTime"),
    dueOn: fieldOf(state, task.id, "dueOn"),
    dueTime: fieldOf(state, task.id, "dueTime"),
    done: task.status === "Concluída",
    doneAt: demoDrDoneAt(state, task.id),
  }, now);
  return { window };
}

export function buildDemoDrAllocation(state: DemoState, now: number, month = demoDrCostMonth(state, now)) {
  const [year, index] = month.split("-").map(Number);
  const start = new Date(year, index - 1, 1).getTime();
  const end = Math.min(now, new Date(year, index, 1).getTime());
  const intervals: WorkInterval[] = [];
  const archived = new Set(state.drArchivedTaskIds);
  const parents = new Map<string, string>();
  const offers = new Map<string, string | null>();

  function collect(task: Pick<DemoDrTask, "id" | "owner" | "pipeline">, parentId = task.id) {
    const scopes = parentId === task.id ? [parentId] : [parentId, task.id];
    const timelines = scopes.map(id => {
      const noun = id === parentId ? "tarefa" : "subtarefa";
      return (state.drTaskDetails?.[id]?.activity ?? []).flatMap(entry =>
        entry.text === `Arquivou a ${noun}.` || entry.text === `Restaurou a ${noun}.`
          ? [{ time: Date.parse(entry.createdAt), paused: entry.text === `Arquivou a ${noun}.` }] : []);
    });
    if (scopes.some((id, index) => archived.has(id) && !timelines[index].length)) return;
    const archiveEvents = timelines.flat();
    const source = state.drTaskDetails?.[task.id]?.owner ? task.id : parentId;
    const owners = (state.drTaskDetails?.[source]?.activity ?? []).flatMap(entry =>
      entry.previousOwner ? [{ time: Date.parse(entry.createdAt), before: entry.previousOwner }] : []);
    const history = demoDrStatusHistory(state, task.id);
    const startOn = fieldOf(state, task.id, "startOn");
    const earliest = startOn ? at(startOn, fieldOf(state, task.id, "startTime"), "09:00") : start;
    for (const [i, event] of history.entries()) {
      if (event.to !== "Em produção" && event.to !== "Em revisão" && event.to !== "Ajuste") continue;
      // Em Tráfego, "Em produção" significa que o anúncio está rodando.
      if (task.pipeline === "trafego" && event.to !== "Em revisão") continue;
      const from = Math.max(start, earliest, event.at);
      const until = Math.min(end, history[i + 1]?.at ?? end);
      if (until <= from) continue;
      const changes = [...owners, ...archiveEvents].map(change => change.time)
        .filter(time => time > from && time < until).sort((a, b) => a - b);
      let cursor = from;
      for (const limit of [...changes, until]) {
        const paused = timelines.some(events => events.filter(event => event.time <= cursor).at(-1)?.paused);
        const owner = owners.find(change => change.time > cursor)?.before ?? task.owner;
        if (!paused) intervals.push({ id: task.id, owner, start: cursor, end: limit });
        cursor = limit;
      }
    }
  }

  for (const task of demoDrResolvedTasks(state)) {
    if (task.pipeline === "kickoff") continue;
    offers.set(task.id, task.offerId ?? null);
    collect(task);
    for (const item of state.drTaskDetails?.[task.id]?.subtasks ?? demoDrSubtasks[task.id] ?? []) {
      const id = `${task.id}~${item.id}`;
      const details = state.drTaskDetails?.[id];
      const offerId = details?.offerId === undefined ? task.offerId : details.offerId;
      if (offerId === task.offerId) parents.set(id, task.id);
      else offers.set(id, offerId ?? null);
      collect({ pipeline: task.pipeline, id, owner: details?.owner ?? task.owner }, task.id);
    }
  }

  const structure = demoDrStructure(state, month);
  const result = allocateDemoDrCosts(intervals, structure);
  // A tarefa mãe inclui suas subtarefas da mesma oferta. Cada parcela entra só uma vez no total.
  for (const [id, parent] of parents) {
    for (const values of [result.hours, result.cents]) {
      const value = values.get(id);
      if (value !== undefined) values.set(parent, (values.get(parent) ?? 0) + value);
    }
  }
  const byOffer = new Map<string | null, { cents: number; hours: number; count: number }>();
  for (const [id, offer] of offers) {
    const hours = result.hours.get(id);
    if (hours === undefined) continue;
    const row = byOffer.get(offer) ?? { cents: 0, hours: 0, count: 0 };
    row.cents += result.cents.get(id) ?? 0;
    row.hours += hours;
    row.count++;
    byOffer.set(offer, row);
  }
  return { ...result, byOffer, structure, month };
}

export type DemoDrOfferTaskCost = {
  id: string;
  title: string;
  pipeline: DemoDrPipelineId;
  status: DemoDrStatus;
  owner: string;
  leadTimeMs: number | null;
  /** Janela do lead time (início e fim, ou agora); nula sem início ou com início no futuro. */
  leadWindow: { start: number; end: number } | null;
  businessHours: number;
  cost: number;
};

export type DemoDrOfferDecision = {
  id: string;
  text: string;
  author: string;
  createdAt: string;
  taskId: string;
  taskTitle: string;
  pipeline: DemoDrPipelineId | null;
  /** Respostas da thread, em ordem de envio (apagadas ficam fora). */
  replies: { id: string; author: string; text: string; createdAt: string }[];
};

export type DemoDrOfferPhase = { status: DemoDrStatus; ms: number; current: number };
export type DemoDrOfferPipeline = {
  pipeline: DemoDrPipelineId;
  taskCount: number;
  doneCount: number;
  /** Do primeiro registro de uma tarefa da oferta na esteira até agora, ou até o fim da última, se todas encerraram. */
  spanMs: number;
  /** Soma do tempo das tarefas em cada fase; trabalho em paralelo soma. */
  totalMs: number;
  phases: DemoDrOfferPhase[];
  withoutHistoryCount: number;
};
export type DemoDrOfferPerson = {
  name: string;
  taskCount: number;
  activeCount: number;
  doneCount: number;
  leadTimeMs: number;
  measuredCount: number;
};

export type DemoDrOfferSummary = {
  initiatives: { made: number; taken: number; executed: number };
  creatives: { made: number; inTest: number; tested: number; validated: number; rejected: number };
  pipelines: DemoDrOfferPipeline[];
  persons: DemoDrOfferPerson[];
  taskCount: number;
  doneCount: number;
  people: string[];
  leadTimeMs: number;
  measuredCount: number;
  withoutStartCount: number;
  businessHours: number;
  cost: number;
  costCount: number;
  costMonth: string;
  capacityShare: number | null;
  tasks: DemoDrOfferTaskCost[];
  decisions: DemoDrOfferDecision[];
};

/**
 * Leitura operacional de uma oferta em Ofertas. Considera as tarefas principais ativas vinculadas à oferta,
 * fora do quadro de Ofertas. O rateio mensal considera a operação inteira antes de selecionar a oferta. Decisões são os
 * comentários de decisão registrados com essa oferta, em qualquer tarefa ou subtarefa.
 */
export function buildDemoDrOfferSummary(state: DemoState, offerId: string, now: number, allocation = buildDemoDrAllocation(state, now)): DemoDrOfferSummary {
  const expense = allocation.byOffer.get(offerId);
  const all = demoDrResolvedTasks(state);
  const archived = new Set(state.drArchivedTaskIds ?? []);
  const linked = all.filter((task) => task.offerId === offerId && task.pipeline !== "kickoff" && !archived.has(task.id));

  const people = new Set<string>();
  const tasks: DemoDrOfferTaskCost[] = linked.map((task) => {
    people.add(task.owner);
    for (const names of Object.values(fieldOf(state, task.id, "people") ?? {})) names.forEach((name) => people.add(name));
    const { window } = demoDrTaskMetrics(state, task, now);
    return {
      id: task.id,
      title: task.title,
      pipeline: task.pipeline,
      status: task.status,
      owner: task.owner,
      leadTimeMs: window.kind === "ok" ? window.end - window.start : window.kind === "nao-iniciada" ? 0 : null,
      leadWindow: window.kind === "ok" ? { start: window.start, end: window.end } : null,
      businessHours: allocation.hours.get(task.id) ?? 0,
      cost: (allocation.cents.get(task.id) ?? 0) / 100,
    };
  });

  const decisions: DemoDrOfferDecision[] = [];
  const commentTaskIds = new Set([...Object.keys(state.drTaskDetails ?? {}), ...Object.keys(demoDrCommentSeeds)]);
  for (const taskId of commentTaskIds) {
    const details = state.drTaskDetails?.[taskId] ?? {};
    const comments = demoDrTaskComments(state.drTaskDetails?.[taskId], taskId);
    for (const comment of comments) {
      if (comment.decision?.offerId !== offerId || comment.deletedAt) continue;
      const [parentId, itemId] = taskId.split("~");
      const parent = all.find(({ id }) => id === parentId);
      if (!parent) continue;
      const subtask = itemId
        ? (state.drTaskDetails?.[parentId]?.subtasks ?? demoDrSubtasks[parentId] ?? []).find(({ id }) => id === itemId)
        : undefined;
      if (itemId && !subtask) continue;
      decisions.push({
        id: comment.id,
        text: comment.text,
        author: comment.author,
        createdAt: comment.createdAt,
        taskId,
        taskTitle: itemId ? details.title ?? subtask!.title : parent.title,
        pipeline: parent.pipeline,
        replies: comments.filter(({ parentId: root, deletedAt }) => root === comment.id && !deletedAt)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map(({ id, author, text, createdAt }) => ({ id, author, text, createdAt })),
      });
    }
  }
  decisions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const measured = tasks.filter(({ leadTimeMs }) => leadTimeMs !== null);

  const pipelineMap = new Map<DemoDrPipelineId, DemoDrOfferPipeline & { first: number; last: number; open: boolean }>();
  for (const task of linked) {
    const entry = pipelineMap.get(task.pipeline) ?? {
      pipeline: task.pipeline, taskCount: 0, doneCount: 0, spanMs: 0, totalMs: 0, phases: [], withoutHistoryCount: 0,
      first: Infinity, last: 0, open: false,
    };
    pipelineMap.set(task.pipeline, entry);
    entry.taskCount += 1;
    const terminal = demoDrIsTerminalStatus(task.pipeline, task.status);
    if (task.status === "Concluída") entry.doneCount += 1;
    const phaseOf = (status: DemoDrStatus) => {
      let phase = entry.phases.find((item) => item.status === status);
      if (!phase) { phase = { status, ms: 0, current: 0 }; entry.phases.push(phase); }
      return phase;
    };
    phaseOf(task.status).current += 1;
    const history = demoDrStatusHistory(state, task.id);
    if (!history.length) { entry.withoutHistoryCount += 1; entry.open = entry.open || !terminal; continue; }
    history.forEach((step, index) => {
      const next = history[index + 1];
      const end = next ? next.at : demoDrIsTerminalStatus(task.pipeline, step.to) ? step.at : now;
      phaseOf(step.to).ms += Math.max(0, end - step.at);
    });
    entry.first = Math.min(entry.first, history[0].at);
    entry.last = Math.max(entry.last, history.at(-1)!.at);
    if (!terminal) entry.open = true;
  }
  const pipelines = [...pipelineMap.values()].map(({ first, last, open, ...entry }) => ({
    ...entry,
    spanMs: Number.isFinite(first) ? Math.max(0, (open ? now : last) - first) : 0,
    totalMs: entry.phases.reduce((sum, { ms }) => sum + ms, 0),
  }));

  const personMap = new Map<string, DemoDrOfferPerson>();
  for (const task of tasks) {
    const person = personMap.get(task.owner) ?? { name: task.owner, taskCount: 0, activeCount: 0, doneCount: 0, leadTimeMs: 0, measuredCount: 0 };
    personMap.set(task.owner, person);
    person.taskCount += 1;
    if (task.status === "Concluída") person.doneCount += 1;
    else if (!waitingStatuses.includes(task.status) && !demoDrIsTerminalStatus(task.pipeline, task.status)) person.activeCount += 1;
    if (task.leadTimeMs !== null) { person.leadTimeMs += task.leadTimeMs; person.measuredCount += 1; }
  }

  const creatives = linked.filter(({ pipeline }) => pipeline === "trafego");
  return {
    initiatives: {
      made: linked.length,
      taken: linked.filter(({ status }) => !waitingStatuses.includes(status)).length,
      executed: linked.filter(({ pipeline, status }) => demoDrIsTerminalStatus(pipeline, status)).length,
    },
    creatives: {
      made: creatives.length,
      inTest: creatives.filter(({ status }) => status === "Em produção" || status === "Em revisão").length,
      tested: creatives.filter(({ status }) => !waitingStatuses.includes(status)).length,
      validated: creatives.filter(({ status }) => status === "Concluída").length,
      rejected: creatives.filter(({ status }) => status === "Ajuste").length,
    },
    pipelines,
    persons: [...personMap.values()].sort((a, b) => b.taskCount - a.taskCount || a.name.localeCompare(b.name, "pt-BR")),
    taskCount: linked.length,
    doneCount: linked.filter(({ status }) => status === "Concluída").length,
    people: [...people].sort((a, b) => a.localeCompare(b, "pt-BR")),
    leadTimeMs: measured.reduce((sum, { leadTimeMs }) => sum + (leadTimeMs ?? 0), 0),
    measuredCount: measured.length,
    withoutStartCount: tasks.length - measured.length,
    businessHours: expense?.hours ?? 0,
    cost: (expense?.cents ?? 0) / 100,
    costCount: allocation.structure ? expense?.count ?? 0 : 0,
    costMonth: allocation.month,
    capacityShare: allocation.structure ? (expense?.hours ?? 0) / allocation.structure.capacityHours : null,
    tasks,
    decisions,
  };
}

export type DemoDrLeadTimePoint = {
  at: number;
  overall: number | null;
  byPerson: Record<string, number | null>;
  /** Tarefas em andamento em algum momento do dia: iniciadas até o fim do dia e não encerradas antes do início dele. */
  active: number;
  activeByPerson: Record<string, number>;
};

/**
 * Lead time médio ao longo dos dias: em cada ponto (fim de cada dia, desde o primeiro início, e agora), a média
 * da idade das tarefas já iniciadas, contando até o ponto ou até a conclusão, o que vier antes. A mesma conta,
 * separada pelo responsável, dá a linha de cada pessoa; dia sem tarefa iniciada da pessoa fica nulo. O volume do
 * dia conta as tarefas em andamento em algum momento dele, geral e por pessoa.
 */
export function buildDemoDrLeadTimeSeries(tasks: DemoDrOfferTaskCost[], now: number): DemoDrLeadTimePoint[] {
  const measured = tasks.filter((task): task is DemoDrOfferTaskCost & { leadWindow: { start: number; end: number } } => !!task.leadWindow);
  if (!measured.length) return [];
  const first = new Date(Math.min(...measured.map(({ leadWindow }) => leadWindow.start)));
  first.setHours(0, 0, 0, 0);
  const points: number[] = [];
  for (const day = new Date(first); ; day.setDate(day.getDate() + 1)) {
    const end = new Date(day).setHours(24, 0, 0, 0);
    if (end >= now) break;
    points.push(end);
  }
  points.push(now);
  const average = (list: typeof measured, at: number) => {
    const ages = list.filter(({ leadWindow }) => leadWindow.start <= at).map(({ leadWindow }) => Math.min(at, leadWindow.end) - leadWindow.start);
    return ages.length ? ages.reduce((sum, age) => sum + age, 0) / ages.length : null;
  };
  const owners = [...new Set(measured.map(({ owner }) => owner))];
  const activeIn = (list: typeof measured, at: number) => {
    const dayStart = new Date(at - 1).setHours(0, 0, 0, 0);
    return list.filter(({ leadWindow }) => leadWindow.start <= at && leadWindow.end >= dayStart).length;
  };
  return points.map((at) => ({
    at,
    active: activeIn(measured, at),
    activeByPerson: Object.fromEntries(owners.map((owner) => [owner, activeIn(measured.filter((task) => task.owner === owner), at)])),
    overall: average(measured, at),
    byPerson: Object.fromEntries(owners.map((owner) => [owner, average(measured.filter((task) => task.owner === owner), at)])),
  }));
}

export type DemoDrStatusFlowPoint = { at: number; counts: Partial<Record<DemoDrStatus, number>> };

/**
 * Quantas tarefas estavam em cada status no fim de cada dia (e agora), pelo histórico de fases. A tarefa entra a
 * partir do primeiro registro do histórico; tarefas sem histórico ficam fora, para não presumir em que status estavam.
 */
export function buildDemoDrStatusFlow(state: DemoState, taskIds: string[], now: number): DemoDrStatusFlowPoint[] {
  const histories = taskIds.map((id) => demoDrStatusHistory(state, id)).filter((history) => history.length > 0);
  if (!histories.length) return [];
  const first = new Date(Math.min(...histories.map((history) => history[0].at)));
  first.setHours(0, 0, 0, 0);
  const points: number[] = [];
  for (const day = new Date(first); ; day.setDate(day.getDate() + 1)) {
    const end = new Date(day).setHours(24, 0, 0, 0);
    if (end >= now) break;
    points.push(end);
  }
  points.push(now);
  return points.map((at) => {
    const counts: Partial<Record<DemoDrStatus, number>> = {};
    for (const history of histories) {
      const current = history.findLast((entry) => entry.at <= at);
      if (current) counts[current.to] = (counts[current.to] ?? 0) + 1;
    }
    return { at, counts };
  });
}

/**
 * Quanto mudou a contagem de tarefas em cada status entre dois momentos (por exemplo, de uma decisão até agora),
 * pelo `demoDrStatusHistory`. Tarefa que ainda não existia no início conta só no fim. Só devolve status que mudaram.
 * É uma comparação de antes e depois, não prova de que a decisão causou a mudança.
 */
export function buildDemoDrStatusChange(state: DemoState, taskIds: string[], from: number, to: number): Partial<Record<DemoDrStatus, number>> {
  const change: Partial<Record<DemoDrStatus, number>> = {};
  for (const id of taskIds) {
    const history = demoDrStatusHistory(state, id);
    const before = history.findLast((entry) => entry.at <= from)?.to;
    const after = history.findLast((entry) => entry.at <= to)?.to;
    if (before === after) continue;
    if (before) change[before] = (change[before] ?? 0) - 1;
    if (after) change[after] = (change[after] ?? 0) + 1;
  }
  for (const status of Object.keys(change) as DemoDrStatus[]) if (!change[status]) delete change[status];
  return change;
}
