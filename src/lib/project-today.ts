import type { ProjectToday } from "@/lib/contracts/project-today";
import { completionPlan } from "@/lib/project-plan";

type Work = ProjectToday["offers"][number];
type Task = Work["tasks"][number];
type Source = { id: string; version: number; title: string; href: string; detail: string };

const states: Record<string, string> = {
  planejada: "Planejada", em_andamento: "Em andamento", concluida: "Concluída", pausada: "Pausada",
};

export function todaySummary(data: ProjectToday, selected: string) {
  const clock = new Intl.DateTimeFormat("sv-SE", {
    timeZone: data.timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(new Date(data.readAt));
  function delayed(deadline: string | null, time?: string | null) {
    return !!deadline && deadline + " " + (time ?? "23:59") < clock;
  }
  function measure(task: Task) {
    const late = !task.done && delayed(task.deadline, task.dueTime);
    const blocked = task.forecast.reason === "dependency";
    return { ...task, late, blocked, detail: task.pipeline + " · " + task.stage };
  }
  const sources = new Map<string, Source>();
  const tasks = new Map<string, ReturnType<typeof measure>>();
  const projects = new Map<string, Source>();
  const first = !Object.keys(data.seen).length;
  const rows = data.offers.filter(row => !selected || row.offer.id === selected).map(work => {
    const { offer, commitments, transfers } = work;
    const href = "/operacoes/esteiras?" + (offer.pipeline.toLowerCase() === "ofertas"
      ? "quadro=kickoff&oferta=" + offer.id : "esteira=" + offer.pipelineId);
    const source = { ...offer, href, detail: "Fase · " + (offer.phase ?? "Sem registro") };
    sources.set(offer.id, source);
    const linked = new Set(transfers.flatMap(t => [t.sourceId, t.videoId]));
    const items = work.tasks.filter(task => task.inOffer || linked.has(task.id)).map(measure);
    for (const task of items) {
      sources.set(task.id, task);
      tasks.set(task.id, task);
    }
    const agreements = commitments.map(c => {
      const state = states[c.status] ?? "Sem situação";
      const project = { ...c, href: "/iniciativas/compartilhado-" + c.id, detail: state,
        late: c.status !== "concluida" && delayed(c.deadline) };
      sources.set(c.id, project);
      projects.set(c.id, project);
      return project;
    });
    const stages = new Map<string, typeof items>();
    for (const task of items) {
      const key = task.pipelineId + "/" + task.stageId;
      if (!stages.has(key)) stages.set(key, []);
      stages.get(key)!.push(task);
    }
    const completed = items.filter(t => t.done).length;
    const { estimate } = completionPlan(items);
    return { source, items, agreements, stages: Array.from(stages.values()), completed, estimate,
      blocked: items.some(t => t.blocked),
      late: items.some(t => t.late) || agreements.some(c => c.late) || (completed < items.length && delayed(offer.deadline)) };
  });
  const all = Array.from(tasks.values());
  const metrics = [
    { title: "Ofertas", entries: rows.map(r => r.source) },
    { title: "Combinados", entries: Array.from(projects.values()) },
    { title: "Tarefas atrasadas", entries: all.filter(t => t.late) },
    { title: "Tarefas bloqueadas", entries: all.filter(t => t.blocked) },
  ];
  const next = all.filter(t => !t.done && !t.late && t.deadline)
    .sort((a, b) => (a.deadline! + (a.dueTime ?? "23:59")).localeCompare(b.deadline! + (b.dueTime ?? "23:59")))[0];
  const actions = data.actions.flatMap(action => {
    const task = tasks.get(action.id);
    return task ? [{ kind: action.kind, task }] : [];
  });
  const entries = Array.from(sources.values());
  const changes = first ? [] : entries.filter(item => item.version > (data.seen[item.id] ?? 0)).map(item => {
    if (!data.seen[item.id]) return { ...item, detail: "Novo neste acompanhamento · " + item.detail };
    const task = tasks.get(item.id);
    const fields = data.differences[item.id]?.map(field => {
      if (field === "deadline" && task) return task.deadline
        ? "Novo prazo em " + task.deadline.split("-").reverse().join("/") + (task.dueTime ? " às " + task.dueTime : "")
        : "Prazo removido";
      return { deadline: "Prazo alterado", stage: "Etapa alterada", assignee: "Responsável alterado", title: "Título alterado" }[field];
    });
    return { ...item, detail: (fields?.join(" · ") || "Atualização") + " · " + item.detail };
  });
  return { rows, metrics, next, actions, changes, first, versions: entries.map(({ id, version }) => ({ id, version })) };
}

export type TodaySummary = ReturnType<typeof todaySummary>;
