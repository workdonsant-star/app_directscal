import "server-only";
import {
  projectPortfolio, projectPortfolioSources, projectWorkResult, projectWorkSources,
  type ProjectWorkQuery, type ProjectWorkSources, type ProjectWorkResult,
} from "@/lib/contracts/project-work";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type Task = ProjectWorkSources["tasks"][number];

function forecast(task: Task, readAt: string, blocked: boolean) {
  if (task.done) return { at: null, reason: "completed", explanation: "Tarefa concluída." };
  if (blocked) return { at: null, reason: "dependency", explanation: "Há uma tarefa relacionada em aberto." };
  if (!task.enteredAt || task.samples < 3 || !task.median) return {
    at: null, reason: "insufficient_history", explanation: "Falta histórico comparável para prever a conclusão.",
  };
  const estimated = Date.parse(task.enteredAt) + task.median * 1000;
  if (estimated <= Date.parse(readAt)) return {
    at: null, reason: "elapsed", explanation: "A tarefa já ultrapassou a duração mediana. Falta uma nova previsão.",
  };
  return { at: new Date(estimated).toISOString(), reason: "median",
    explanation: `Estimativa pela duração mediana de ${task.samples} tarefas desde esta etapa. O prazo combinado permanece igual.` };
}

export function resolveProjectWork(input: ProjectWorkQuery, sources: ProjectWorkSources): ProjectWorkResult {
  const { readAt, offers, tasks, transfers, commitments } = sources;
  const unavailable = { status: "unavailable" as const, readAt, message: "Não encontrei essa referência nas esteiras disponíveis." };
  if (!offers.length) return unavailable;
  if (offers.length > 1) return { status: "clarify", readAt, message: "Qual dessas ofertas você quer consultar?", choices: offers };

  const byId = new Map(tasks.map(task => [task.id, task]));
  const primary = tasks.filter(task => task.inOffer);
  const matching = primary.filter(task => !input.batch || task.batch === input.batch);
  const selected = new Set(matching.map(task => task.id));
  for (const task of matching) {
    if (task.parentId && byId.get(task.parentId)?.kind === "creative_batch") selected.add(task.parentId);
  }
  for (const task of primary) {
    if (task.parentId && selected.has(task.parentId)) selected.add(task.id);
  }
  if (input.batch && !selected.size) return unavailable;
  if (input.itemId) {
    const linked = transfers.find(pair => pair.videoId === input.itemId || pair.sourceId === input.itemId);
    if (!selected.has(input.itemId) && !(linked && (selected.has(linked.sourceId) || selected.has(linked.videoId))))
      return unavailable;
    const focus = linked?.sourceId ?? input.itemId;
    selected.clear();
    selected.add(focus);
    const parent = byId.get(focus)?.parentId;
    if (parent) selected.add(parent);
    for (const task of primary) if (task.parentId === focus) selected.add(task.id);
  }
  for (const pair of transfers) {
    if (selected.has(pair.sourceId) || selected.has(pair.videoId)) {
      selected.add(pair.sourceId);
      selected.add(pair.videoId);
    }
  }
  const passages = transfers.filter(pair => selected.has(pair.sourceId) && selected.has(pair.videoId));
  const video = new Map(passages.map(pair => [pair.sourceId, pair]));
  const copies = new Set(passages.map(pair => pair.videoId));
  const pieces = primary.filter(task => selected.has(task.id) && task.kind === "creative" && !copies.has(task.id));
  const completed = pieces.filter(task => {
    const pair = video.get(task.id);
    return task.done && (!pair || (!pair.returned && byId.get(pair.videoId)?.done));
  });
  const visible = new Set(selected);
  for (const id of selected) {
    for (const target of byId.get(id)?.dependencies ?? []) if (byId.has(target)) visible.add(target);
  }
  const rows = tasks.filter(task => visible.has(task.id)).map(task => {
    const dependencies = task.dependencies.filter(id => visible.has(id));
    const { median: medianSeconds, ...row } = task;
    return {
      ...row, medianSeconds, dependencies, parentId: row.parentId && visible.has(row.parentId) ? row.parentId : null,
      href: "/operacoes/esteiras?esteira=" + row.pipelineId + "&tarefa=" + row.id,
      forecast: forecast(task, readAt, dependencies.some(id => !byId.get(id)?.done)),
    };
  });
  return projectWorkResult.parse({
    status: "found", readAt, offer: offers[0], tasks: rows, transfers: passages,
    commitments: commitments.map(c => ({ ...c, itemIds: c.itemIds.filter(id => selected.has(id)) })).filter(c => c.itemIds.length),
    progress: { pieces: pieces.length, completed: completed.length },
  });
}

export async function readProjectWork(context: Awaited<ReturnType<typeof getWorkContext>>, input: ProjectWorkQuery) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_work", { ...context, p_input: input });
  checkWorkError(error);
  return resolveProjectWork(input, projectWorkSources.parse(data));
}

export function resolveProjectPortfolio(data: unknown) {
  const { offers, tasks, ...sources } = projectPortfolioSources.parse(data);
  const rows = offers.map(offer => {
    const { id, title, pipelineId, pipeline, code, version } = offer;
    const result = resolveProjectWork({ offerId: id }, {
      ...sources, offers: [{ id, title, pipelineId, pipeline, code, version }],
      tasks: tasks.map(({ offerId, ...task }) => ({ ...task, inOffer: offerId === id })),
    });
    return { ...result, offer };
  });
  return projectPortfolio.parse({ readAt: sources.readAt, offers: rows });
}

export async function readProjectPortfolio(context: Awaited<ReturnType<typeof getWorkContext>>) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_work", { ...context, p_input: { portfolio: true } });
  checkWorkError(error);
  return resolveProjectPortfolio(data);
}
