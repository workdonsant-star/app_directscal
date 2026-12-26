import { adStatus } from "@/lib/contracts/work-items";
import type { DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";

export const productionStages = ["A fazer", "Em produção", "Em revisão", "Ajuste", "Backlog", "Concluída"] as const;
export const trafficStages: string[] = adStatus.options;
const trafficIds = ["A fazer", "Em produção", "Em revisão", "Concluída", "Ajuste", "Backlog"] as const;
const offers = ["Não iniciada", "Em produção", "Backlog", "Em teste", "Escalada", "Pausada"];

export function initialStages(name = "") {
  const matches = (title: string) => name.localeCompare(title, "pt-BR", { sensitivity: "base" }) === 0;
  const stages = matches("Ofertas") ? offers : matches("Tráfego") ? trafficStages : productionStages;
  return stages.map(title => ({
    id: crypto.randomUUID(), title, completed: ["Escalada", "Validado", "Concluída"].includes(title),
  }));
}

export function statusId(title: string, completed: boolean, traffic: boolean): DemoDrStatus {
  const index = traffic ? trafficStages.indexOf(title) : -1;
  if (index >= 0) return trafficIds[index];
  if (completed) return "Concluída";
  return productionStages.find(stage => stage === title) ?? `st-${title}`;
}

type StatusEvent = { at: number; to: DemoDrStatus; archived: boolean };

export function dailyStages(histories: StatusEvent[][], now: number, scope: "overview" | "offer") {
  const first = histories.reduce((start, events) => Math.min(start, events[0]?.at ?? Infinity), Infinity);
  if (!Number.isFinite(first) || !Number.isFinite(now) || first > now) return [];
  const start = new Date(first);
  if (scope === "overview") {
    const cutoff = new Date(now - 1);
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - 13);
    if (start < cutoff) start.setTime(cutoff.getTime());
  }

  // Cada evento substitui o estado anterior da mesma tarefa, inclusive ao arquivar ou restaurar.
  const events = histories.flatMap((history, task) => history.map(event => ({ ...event, task })))
    .sort((a, b) => a.at - b.at);
  const current = new Map<number, DemoDrStatus>();
  const counts: Partial<Record<DemoDrStatus, number>> = {};
  const series = [];
  let cursor = 0;
  for (const day = start; ; day.setDate(day.getDate() + 1)) {
    const at = Math.min(new Date(day).setHours(24, 0, 0, 0), now);
    while (cursor < events.length && events[cursor].at <= at) {
      const { task, to, archived } = events[cursor++];
      const previous = current.get(task);
      if (previous) {
        const remaining = (counts[previous] ?? 0) - 1;
        if (remaining > 0) counts[previous] = remaining;
        else delete counts[previous];
      }
      if (archived) current.delete(task);
      else {
        current.set(task, to);
        counts[to] = (counts[to] ?? 0) + 1;
      }
    }
    series.push({ at, counts: { ...counts } });
    if (at === now) return series;
  }
}
