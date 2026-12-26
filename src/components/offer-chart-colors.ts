import type { DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";

/** Gráficos da oferta: cor própria por estado, independente da cor escolhida para o status na esteira. */
const offerChartClass = {
  todo: "text-[var(--offer-chart-todo)]", inProgress: "text-[var(--offer-chart-in-progress)]",
  review: "text-[var(--offer-chart-review)]", adjust: "text-[var(--offer-chart-adjust)]",
  backlog: "text-[var(--offer-chart-backlog)]", done: "text-[var(--offer-chart-done)]",
  testing: "text-[var(--offer-chart-testing)]", analysis: "text-[var(--offer-chart-analysis)]",
  rejected: "text-[var(--offer-chart-rejected)]", other: "text-[var(--offer-chart-other)]",
};
const productionChart: Partial<Record<DemoDrStatus, string>> = {
  "A fazer": offerChartClass.todo, "Em produção": offerChartClass.inProgress, "Em revisão": offerChartClass.review,
  Ajuste: offerChartClass.adjust, Backlog: offerChartClass.backlog, Concluída: offerChartClass.done,
};
// Fases do Tráfego: Aguardando teste, Em teste, Em análise, Validado e Rejeitado. Vizinhas na pilha nunca se confundem.
const creativeChart: Partial<Record<DemoDrStatus, string>> = {
  "A fazer": offerChartClass.todo, "Em produção": offerChartClass.testing, "Em revisão": offerChartClass.analysis,
  Concluída: offerChartClass.done, Ajuste: offerChartClass.rejected,
};

/** Classe de cor do estado nos gráficos da oferta; status criados na esteira usam a cor de Outros. */
export function demoDrOfferChartClass(kind: "production" | "creative", status: DemoDrStatus) {
  return (kind === "creative" ? creativeChart : productionChart)[status] ?? offerChartClass.other;
}

