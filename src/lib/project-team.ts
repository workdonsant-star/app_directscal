import type { TeamTask, TeamWork } from "@/lib/contracts/project-team";

export const teamFilters = ["Todas", "Atrasadas", "Próximas", "Sem prazo", "Bloqueadas"] as const;
export type TeamFilter = typeof teamFilters[number];
const rank = { Urgente: 0, Alta: 1, Normal: 2, Baixa: 3 };

export function taskLink(task: Pick<TeamTask, "pipelineId" | "id">) {
  return "/operacoes/esteiras?esteira=" + task.pipelineId + "&tarefa=" + task.id;
}

export function teamQueue(data: TeamWork, filter: TeamFilter) {
  const now = new Intl.DateTimeFormat("sv-SE", {
    timeZone: data.timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(new Date(data.readAt));
  return data.tasks.filter(t => t.mine && !t.done).map(task => {
    const due = task.deadline ? task.deadline + " " + (task.dueTime ?? "23:59") : null;
    const late = !!due && due < now;
    return { task, due, late, group: !due ? "Sem prazo" : late ? "Atrasadas" : "Próximas" };
  }).filter(row => filter === "Todas" || (filter === "Bloqueadas" ? row.task.blocked : row.group === filter))
    .sort((a, b) => Number(b.late) - Number(a.late)
      || rank[a.task.priority ?? "Normal"] - rank[b.task.priority ?? "Normal"]
      || (a.due ?? "z").localeCompare(b.due ?? "z") || a.task.id.localeCompare(b.task.id));
}

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function taskCode(task: TeamTask) {
  return task.code || (task.ad ? "AD" + String(task.ad).padStart(2, "0") + (task.hook ? " H" + String(task.hook).padStart(2, "0") : "")
    : task.batch ? "Leva " + task.batch : task.id.slice(0, 8));
}

export function findTasks(tasks: TeamTask[], query: string) {
  const key = normalize(query);
  if (!key) return [];
  return tasks.filter(t => [t.title, t.id, taskCode(t)].some(value => normalize(value).includes(key)));
}
