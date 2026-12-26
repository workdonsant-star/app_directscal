"use client";

import { TableCell } from "@/components/ui/table";
import { type buildDemoDrAllocation, buildDemoDrOfferSummary, type DemoDrOfferSummary } from "@/lib/data/demo/demo-dr-offer-summary";
import { formatDemoDrDuration, useDemoDrNow } from "./demo-dr-lead-time";
import { useDemo } from "./demo-store";

const hours = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Os cinco indicadores da oferta, na mesma ordem na página da oferta e no cartão de Ofertas. Sem relógio, só Tarefas. */
export function demoDrOfferMetrics(summary: DemoDrOfferSummary, now: number | null) {
  const measured = now !== null && summary.measuredCount > 0;
  return [
    { label: "Tarefas", value: String(summary.taskCount) },
    { label: "Lead time médio", value: measured ? formatDemoDrDuration(summary.leadTimeMs / summary.measuredCount) : "—" },
    { label: "Custo administrativo", value: now === null || !summary.costCount ? "—" : money.format(summary.cost) },
    { label: "Horas estimadas", value: now === null ? "—" : `${hours.format(summary.businessHours)} h` },
    { label: "Custo médio por tarefa", value: now !== null && summary.costCount ? money.format(summary.cost / summary.costCount) : "—" },
  ];
}

/** Indicadores compactos no cartão de oferta. */
export function DemoDrOfferCardMetrics({ offerId }: { offerId: string }) {
  const { state } = useDemo();
  const now = useDemoDrNow();
  const summary = buildDemoDrOfferSummary(state, offerId, now ?? new Date(new Date().toDateString()).getTime());
  return (
    <dl className="space-y-1">
      {demoDrOfferMetrics(summary, now).map(({ label, value }) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="min-w-0">{label}</dt>
          <dd className="shrink-0 font-medium text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const demoDrOfferMetricLabels = ["Tarefas", "Lead time médio", "Custo administrativo", "Horas estimadas", "Custo médio por tarefa"];

/** As cinco células de indicadores de uma oferta na tabela de Ofertas. Sem oferta, travessões. */
export function DemoDrOfferMetricCells({ offerId, now, allocation }: {
  offerId?: string;
  now: number | null;
  allocation: ReturnType<typeof buildDemoDrAllocation> | null;
}) {
  const { state } = useDemo();
  const metrics = offerId && now !== null && allocation
    ? demoDrOfferMetrics(buildDemoDrOfferSummary(state, offerId, now, allocation), now)
    : demoDrOfferMetricLabels.map((label) => ({ label, value: "—" }));
  return metrics.map(({ label, value }) => (
    <TableCell key={label} className="text-right tabular-nums">{value}</TableCell>
  ));
}
