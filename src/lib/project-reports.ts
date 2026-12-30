import type { PersonalReports } from "@/lib/contracts/project-reports";

type Period = PersonalReports["periods"][number];
export type PersonalTask = PersonalReports["tasks"][number];

export function periodLabel(period: Period) {
  const format = (date: string) => date.split("-").reverse().join("/");
  return (period.kind === "week" ? "Semana" : "Mês") + " de " + format(period.start) + " a " + format(period.end);
}

export function punctuality(task: PersonalTask) {
  if (!task.deliveredAt) return "Sem conclusão";
  if (!task.dueAt) return "Sem prazo";
  return Date.parse(task.deliveredAt) <= Date.parse(task.dueAt) ? "No prazo" : "Após o prazo";
}

export function reportMetrics(tasks: PersonalTask[]) {
  const delivered = tasks.filter(t => t.deliveredAt);
  const measured = delivered.filter(t => t.dueAt);
  return {
    sample: tasks.length, deliveries: delivered.length, measured: measured.length,
    onTime: measured.filter(t => punctuality(t) === "No prazo").length,
    adjustments: tasks.reduce((total, t) => total + t.adjustments, 0),
    reworked: delivered.filter(t => t.reworked).length,
  };
}

export function reportSummary(data: PersonalReports) {
  const period = data.periods.find(p => p.id === data.selected);
  if (!period) return "Aguardando a primeira apuração.";
  const current = reportMetrics(data.tasks.filter(t => !t.previous));
  const previous = reportMetrics(data.tasks.filter(t => t.previous));
  const label = periodLabel(period) + ". ";
  if (!current.sample) return label + "Sem entregas ou ajustes acessíveis neste período.";
  const volume = current.deliveries === 1 ? "1 entrega." : current.deliveries + " entregas.";
  const deadlines = !current.deliveries ? "Falta uma conclusão para avaliar os prazos." :
    !current.measured ? "Faltam prazos nas entregas para avaliar a pontualidade." :
    "No prazo, " + current.onTime + " de " + current.measured + " com data combinada.";
  const comparison = !previous.sample ? "Faltam registros no período anterior para comparar." :
    "No período anterior, " + previous.deliveries + (previous.deliveries === 1 ? " entrega" : " entregas") +
    " e " + previous.reworked + " com retrabalho.";
  return label + volume + " " + deadlines + " " + current.adjustments +
    (current.adjustments === 1 ? " ajuste solicitado. " : " ajustes solicitados. ") +
    current.reworked + (current.reworked === 1 ? " entrega com retrabalho. " : " entregas com retrabalho. ") + comparison;
}
