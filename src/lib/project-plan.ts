import type { ProjectPortfolio } from "@/lib/contracts/project-work";

type Task = ProjectPortfolio["offers"][number]["tasks"][number];

export function completionPlan(tasks: Task[]) {
  const open = new Map(tasks.filter(task => !task.done).map(task => [task.id, task]));
  const waiting = new Map<string, Task[]>();
  const next = new Map<string, string[]>();
  const remaining = new Map<string, number>();
  const ready: string[] = [];
  for (const task of open.values()) {
    const dependencies = task.dependencies.flatMap(id => open.get(id) ?? []);
    waiting.set(task.id, dependencies);
    remaining.set(task.id, dependencies.length);
    if (!dependencies.length) ready.push(task.id);
    for (const dependency of dependencies) {
      if (!next.has(dependency.id)) next.set(dependency.id, []);
      next.get(dependency.id)!.push(task.id);
    }
  }
  const levels = new Map<string, number>();
  for (let index = 0; index < ready.length; index++) {
    const id = ready[index];
    const level = levels.get(id) ?? 1;
    levels.set(id, level);
    for (const target of next.get(id) ?? []) {
      remaining.set(target, remaining.get(target)! - 1);
      levels.set(target, Math.max(levels.get(target) ?? 0, level + 1));
      if (!remaining.get(target)) ready.push(target);
    }
  }
  const steps = Array.from(open.values(), task => ({
    task, waiting: waiting.get(task.id)!, level: remaining.get(task.id) ? null : levels.get(task.id)!,
    question: !task.assigneeId && !task.deadline ? "Quem assume e qual é o prazo?"
      : !task.assigneeId ? "Quem assume esta tarefa?" : !task.deadline ? "Qual é o prazo combinado?" : null,
  })).sort((a, b) => (a.level ?? Infinity) - (b.level ?? Infinity)
    || (a.task.deadline ?? "9999").localeCompare(b.task.deadline ?? "9999")
    || a.task.title.localeCompare(b.task.title, "pt-BR", { numeric: true }));
  const forecasts = steps.flatMap(({ task }) => task.forecast.at ?? []);
  return { steps, estimate: forecasts.length === steps.length ? forecasts.sort().at(-1) ?? null : null };
}
