"use client";

import { useState, type PointerEvent } from "react";

import type { DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";
import type { DemoDrStatusFlowPoint } from "@/lib/data/demo/demo-dr-offer-summary";
import { cn } from "@/lib/utils";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { demoDrCurve } from "./demo-dr-chart-curve";

export type DemoDrStatusFlowStatus = { id: DemoDrStatus; name: string; colorClass: string };

const dayLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const width = 600;
const height = 240;

/** Escala inteira de tarefas com passos 1, 2, 5, 10… e até quatro divisões. */
function countScale(max: number) {
  const step = [1, 2, 5, 10, 20, 50, 100].find((candidate) => Math.max(max, 1) / candidate <= 4) ?? 100;
  const top = Math.max(Math.ceil(max / step), 1) * step;
  return { max: top, ticks: Array.from({ length: top / step + 1 }, (_, index) => index * step) };
}

/**
 * Fluxo de status ao longo dos dias: áreas empilhadas com quantas tarefas estavam em cada status no fim de cada dia.
 * A ordem do fluxo vai de baixo para cima a partir do último status (Concluída na base), então o que avança engrossa
 * a base. `statuses` vem na ordem do quadro.
 */
export function DemoDrStatusFlowChart({ series, statuses, variant = "area", caption = "Tarefas da oferta em cada status no fim de cada dia", axisLabel = "Tarefas" }: {
  series: DemoDrStatusFlowPoint[];
  statuses: DemoDrStatusFlowStatus[];
  /** Áreas empilhadas ou uma barra empilhada por dia. */
  variant?: "area" | "bars";
  caption?: string;
  axisLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const present = statuses.filter(({ id }) => series.some(({ counts }) => (counts[id] ?? 0) > 0));
  if (!series.length || !present.length) return <p className="text-sm text-muted-foreground">Sem histórico de status nesta oferta.</p>;

  const stack = [...present].reverse();
  const totals = series.map(({ counts }) => present.reduce((sum, { id }) => sum + (counts[id] ?? 0), 0));
  const scale = countScale(Math.max(...totals));
  const xOf = (index: number) => (series.length > 1 ? (index / (series.length - 1)) * width : 0);
  const yOf = (value: number) => height - (value / scale.max) * height;
  // Nas barras, cada dia ocupa uma faixa e a barra fica no centro dela, sem passar das bordas do gráfico.
  const position = (index: number) => variant === "bars"
    ? ((index + 0.5) / series.length) * 100
    : series.length > 1 ? (index / (series.length - 1)) * 100 : 0;
  const xTicks = [...new Set([0, Math.round((series.length - 1) / 2), series.length - 1])];

  // Limites inferior e superior de cada faixa, ponto a ponto.
  const bands = stack.map((status, layer) => {
    const lower = series.map(({ counts }) => stack.slice(0, layer).reduce((sum, { id }) => sum + (counts[id] ?? 0), 0));
    const upper = series.map(({ counts }, index) => lower[index] + (counts[status.id] ?? 0));
    const top = upper.map((value, index): [number, number] => [xOf(index), yOf(value)]);
    const bottom = lower.map((value, index): [number, number] => [xOf(index), yOf(value)]);
    // Bordas em curva suave; a borda de cima de uma faixa é a de baixo da seguinte, então elas se encaixam.
    const edge = demoDrCurve(top);
    return { status, edge, d: `${edge} ${demoDrCurve(bottom, { start: "L", reverse: true })} Z` };
  });
  const point = hover === null ? null : series[hover];

  function track(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(variant === "bars"
      ? Math.min(series.length - 1, Math.floor(ratio * series.length))
      : Math.round(ratio * (series.length - 1)));
  }

  return (
    <figure className="space-y-4 pt-6">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3" aria-hidden="true">
        <div className="relative h-60 w-8">
          <span className="absolute -top-7 left-0 whitespace-nowrap text-xs text-muted-foreground">{axisLabel}</span>
          {scale.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 text-xs text-muted-foreground tabular-nums"
              style={{ bottom: `${(tick / scale.max) * 100}%` }}>
              {tick}
            </span>
          ))}
        </div>
        <div className="relative h-60 touch-none" onPointerMove={track} onPointerLeave={() => setHover(null)}>
          {scale.ticks.map((tick) => (
            <span key={tick} className={cn("absolute inset-x-0 h-px", tick === 0 ? "bg-border/80" : "bg-border/40")}
              style={{ bottom: `${(tick / scale.max) * 100}%` }} />
          ))}
          {variant === "bars" && series.map((entry, index) => (
            // Uma coluna por dia, centrada no ponto; o primeiro status da pilha fica na base.
            <div key={entry.at} className={cn("absolute bottom-0 flex -translate-x-1/2 flex-col-reverse overflow-hidden rounded-t-md rounded-b-xs transition-opacity duration-180",
              hover !== null && hover !== index && "opacity-70")}
              style={{ left: `${position(index)}%`, width: `${Math.min(45 / series.length, 3.5)}%`, height: `${(totals[index] / scale.max) * 100}%` }}>
              {stack.filter(({ id }) => (entry.counts[id] ?? 0) > 0).map((status) => (
                <span key={status.id} className={cn("min-h-0.5 w-full bg-current opacity-70", status.colorClass)}
                  style={{ flexGrow: entry.counts[status.id] ?? 0, flexBasis: 0 }} />
              ))}
            </div>
          ))}
          {variant === "area" && <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {/* Preenchimento translúcido e a borda de cima mais firme, em fio fino e arredondado. */}
            {bands.map(({ status, d }) => (
              <path key={status.id} d={d} fill="currentColor" fillOpacity={0.4} className={status.colorClass} />
            ))}
            {bands.map(({ status, edge }) => (
              <path key={`${status.id}-edge`} d={edge} fill="none" stroke="currentColor" strokeOpacity={0.85} strokeWidth="1.5"
                strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className={status.colorClass} />
            ))}
          </svg>}
          {point && hover !== null && (
            <>
              {variant === "area" && <span className="absolute inset-y-0 w-px bg-foreground/15 transition-[left,translate,margin] duration-150 ease-out motion-reduce:transition-none" style={{ left: `${position(hover)}%` }} />}
              <div className={cn("pointer-events-none absolute top-0 z-10 space-y-0.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs", menuSurfaceClass,
                "transition-[left,translate,margin] duration-150 ease-out motion-reduce:transition-none", position(hover) > 50 ? "-translate-x-full -ml-2" : "ml-2")} style={{ left: `${position(hover)}%` }}>
                <p className="font-medium">{hover === series.length - 1 ? "Hoje" : dayLabel.format(new Date(point.at - 1))}</p>
                {present.map((status) => (
                  <p key={status.id} className="flex items-center gap-1.5 tabular-nums">
                    <span aria-hidden="true" className={cn("size-2 rounded-full bg-current opacity-70", status.colorClass)} />
                    <span className="text-muted-foreground">{status.name}</span>
                    <span className="ml-auto pl-3 font-medium">{point.counts[status.id] ?? 0}</span>
                  </p>
                ))}
                <p className="flex tabular-nums text-muted-foreground">Total<span className="ml-auto pl-3 font-medium text-foreground">{totals[hover]}</span></p>
              </div>
            </>
          )}
        </div>
        <span />
        <div className="relative h-5 pt-1">
          {xTicks.map((index, order) => (
            <span key={index} className={cn("absolute text-xs text-muted-foreground tabular-nums",
              variant === "bars" ? "-translate-x-1/2" : order === 0 ? "" : order === xTicks.length - 1 ? "-translate-x-full" : "-translate-x-1/2")}
              style={{ left: `${position(index)}%` }}>
              {index === series.length - 1 ? "Hoje" : dayLabel.format(new Date(series[index].at - 1))}
            </span>
          ))}
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pl-11 text-xs text-muted-foreground" aria-label="Legenda dos status">
        {present.map((status) => (
          <li key={status.id} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-2 rounded-full bg-current opacity-70", status.colorClass)} />
            {status.name}
          </li>
        ))}
      </ul>

      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr><th scope="col">Dia</th>{present.map((status) => <th key={status.id} scope="col">{status.name}</th>)}</tr>
        </thead>
        <tbody>
          {series.map((entry, index) => (
            <tr key={entry.at}>
              <td>{index === series.length - 1 ? "Hoje" : dayLabel.format(new Date(entry.at - 1))}</td>
              {present.map((status) => <td key={status.id}>{entry.counts[status.id] ?? 0}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
