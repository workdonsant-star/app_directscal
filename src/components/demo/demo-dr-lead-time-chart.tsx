"use client";

import { useState, type PointerEvent } from "react";

import { demoDrOwners } from "@/lib/data/demo/demo-dr-operations";
import type { DemoDrLeadTimePoint } from "@/lib/data/demo/demo-dr-offer-summary";
import { cn } from "@/lib/utils";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { demoDrCurve } from "./demo-dr-chart-curve";
import { formatDemoDrDuration } from "./demo-dr-lead-time";
import { DemoDrAvatar } from "./demo-dr-person";

export const demoDrDayMs = 24 * 60 * 60 * 1000;

/** Escala do eixo em dias: o menor passo da lista que cabe em até cinco divisões. */
export function demoDrDayScale(maxMs: number) {
  const days = Math.max(maxMs / demoDrDayMs, 1);
  const step = [1, 2, 5, 10, 20, 50, 100].find((candidate) => days / candidate <= 5) ?? 100;
  const max = Math.ceil(days / step) * step;
  return { max: max * demoDrDayMs, ticks: Array.from({ length: max / step + 1 }, (_, index) => index * step) };
}

// Cor fixa por pessoa, pela posição no cadastro de responsáveis (não pela ordem na oferta), nos tokens de gráfico.
const personColors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
export function demoDrPersonColor(name: string) {
  const index = demoDrOwners.indexOf(name);
  return personColors[(index < 0 ? demoDrOwners.length : index) % personColors.length];
}

const dayLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const width = 600;
const height = 240;

function path(values: (number | null)[], max: number) {
  // Curva suave por trecho contínuo; um dia sem valor interrompe a linha.
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const runs: [number, number][][] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    const point: [number, number] = [index * step, height - (value / max) * height];
    if (index > 0 && values[index - 1] !== null && runs.length) runs[runs.length - 1].push(point);
    else runs.push([point]);
  });
  return runs.map((run) => demoDrCurve(run)).join(" ");
}

/**
 * Lead time médio da oferta ao longo dos dias. As fotos abaixo do eixo escolhem a série: Geral ou uma pessoa. Com uma
 * pessoa escolhida, a linha geral fica tracejada ao fundo para comparação. Passar o mouse mostra o dia.
 */
export function DemoDrLeadTimeChart({ series, people, initialsOnly }: { series: DemoDrLeadTimePoint[]; people: string[]; initialsOnly?: boolean }) {
  const [person, setPerson] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  if (!series.length) return <p className="text-sm text-muted-foreground">Nenhuma tarefa iniciada nesta oferta.</p>;

  const overall = series.map(({ overall }) => overall);
  const selected = person ? series.map(({ byPerson }) => byPerson[person] ?? null) : overall;
  const scale = demoDrDayScale(Math.max(...overall.map((value) => value ?? 0), ...selected.map((value) => value ?? 0)));
  const position = (index: number) => (series.length > 1 ? (index / (series.length - 1)) * 100 : 0);
  const xTicks = [...new Set([0, Math.round((series.length - 1) / 2), series.length - 1])];
  const point = hover === null ? null : series[hover];
  const color = (name: string) => initialsOnly ? personColors[people.indexOf(name) % personColors.length] : demoDrPersonColor(name);
  const lineColor = person ? color(person) : "var(--foreground)";
  // Volume de tarefas em barras atrás da linha, com eixo próprio à direita. As divisões acompanham as do eixo de
  // dias, para as linhas de grade servirem aos dois.
  const volume = series.map((entry) => person ? entry.activeByPerson[person] ?? 0 : entry.active);
  const divisions = scale.ticks.length - 1;
  const volumeStep = Math.max(1, Math.ceil(Math.max(...volume, 1) / divisions));
  const volumeMax = volumeStep * divisions;

  function track(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(ratio * (series.length - 1)));
  }

  return (
    <figure className="space-y-4 pt-6">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3" aria-hidden="true">
        <div className="relative h-60 w-8">
          <span className="absolute -top-7 left-0 whitespace-nowrap text-xs text-muted-foreground">Lead time</span>
          {scale.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 text-xs text-muted-foreground tabular-nums"
              style={{ bottom: `${(tick * demoDrDayMs / scale.max) * 100}%` }}>
              {tick} d
            </span>
          ))}
        </div>
        <div className="relative h-60 touch-none" onPointerMove={track} onPointerLeave={() => setHover(null)}>
          {scale.ticks.map((tick) => (
            <span key={tick} className={cn("absolute inset-x-0 h-px", tick === 0 ? "bg-border/80" : "bg-border/40")}
              style={{ bottom: `${(tick * demoDrDayMs / scale.max) * 100}%` }} />
          ))}
          {volume.map((count, index) => (
            <span key={series[index].at} className="absolute bottom-0 -translate-x-1/2 rounded-t-md rounded-b-xs"
              style={{
                left: `${position(index)}%`, width: `${Math.min(45 / series.length, 3)}%`, height: `${(count / volumeMax) * 100}%`,
                backgroundColor: lineColor, opacity: 0.1,
              }} />
          ))}
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {person && (
              <path d={path(overall, scale.max)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5"
                strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            )}
            <path d={path(selected, scale.max)} fill="none" stroke={lineColor} strokeOpacity={0.85} strokeWidth="1.75"
              strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {point && hover !== null && (
            <>
              <span className="absolute inset-y-0 w-px bg-foreground/15 transition-[left,translate,margin] duration-150 ease-out motion-reduce:transition-none" style={{ left: `${position(hover)}%` }} />
              {selected[hover] !== null && (
                <span className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-background transition-[left,bottom] duration-150 ease-out motion-reduce:transition-none"
                  style={{ backgroundColor: lineColor, left: `${position(hover)}%`, bottom: `${(selected[hover]! / scale.max) * 100}%` }} />
              )}
              <div className={cn("pointer-events-none absolute top-0 z-10 space-y-0.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs", menuSurfaceClass,
                "transition-[left,translate,margin] duration-150 ease-out motion-reduce:transition-none", position(hover) > 50 ? "-translate-x-full -ml-2" : "ml-2")} style={{ left: `${position(hover)}%` }}>
                <p className="font-medium">{dayLabel.format(new Date(point.at - 1))}</p>
                <p className="tabular-nums">
                  {person ? `${person.split(" ")[0]}: ` : "Geral: "}
                  {selected[hover] === null ? "sem tarefa iniciada" : formatDemoDrDuration(selected[hover]!)}
                </p>
                {person && point.overall !== null && <p className="tabular-nums text-muted-foreground">Geral: {formatDemoDrDuration(point.overall)}</p>}
                <p className="tabular-nums text-muted-foreground">{volume[hover] === 1 ? "1 tarefa em andamento" : `${volume[hover]} tarefas em andamento`}</p>
              </div>
            </>
          )}
        </div>
        <div className="relative h-60 w-6">
          <span className="absolute -top-7 right-0 whitespace-nowrap text-xs text-muted-foreground">Tarefas</span>
          {scale.ticks.map((_, index) => (
            <span key={index} className="absolute left-0 translate-y-1/2 text-xs text-muted-foreground tabular-nums"
              style={{ bottom: `${(index / divisions) * 100}%` }}>
              {index * volumeStep}
            </span>
          ))}
        </div>
        <span />
        <div className="relative h-5 pt-1">
          {xTicks.map((index, order) => (
            <span key={index} className={cn("absolute text-xs text-muted-foreground tabular-nums",
              order === 0 ? "" : order === xTicks.length - 1 ? "-translate-x-full" : "-translate-x-1/2")}
              style={{ left: `${position(index)}%` }}>
              {index === series.length - 1 ? "Hoje" : dayLabel.format(new Date(series[index].at - 1))}
            </span>
          ))}
        </div>
        <span />
      </div>

      <div className="flex flex-wrap items-center gap-3 pl-11" role="group" aria-label="Escolher a série do lead time">
        <button type="button" aria-pressed={person === null} onClick={() => setPerson(null)}
          className={cn("h-8 cursor-pointer rounded-full px-3 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
            person === null ? "bg-action-neutral-hover text-foreground" : "text-muted-foreground hover:text-foreground")}>
          Geral
        </button>
        {people.map((name) => (
          <button key={name} type="button" aria-pressed={person === name} aria-label={`Lead time de ${name}`} title={name}
            onClick={() => setPerson(person === name ? null : name)}
            style={{ boxShadow: person === name
              ? `0 0 0 2px var(--background), 0 0 0 4px ${color(name)}`
              : `0 0 0 2px ${color(name)}` }}
            className={cn("cursor-pointer rounded-full outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4",
              person && person !== name ? "opacity-50 hover:opacity-100" : "hover:opacity-80")}>
            {initialsOnly ? <span className="grid size-6 place-items-center rounded-full bg-muted text-xs">{name.slice(0,2).toUpperCase()}</span> : <DemoDrAvatar name={name} />}
          </button>
        ))}
      </div>

      <table className="sr-only">
        <caption>{person ? `Lead time médio de ${person} por dia` : "Lead time médio da oferta por dia"}</caption>
        <thead><tr><th scope="col">Dia</th><th scope="col">Lead time médio</th><th scope="col">Tarefas em andamento</th></tr></thead>
        <tbody>
          {series.map((entry, index) => (
            <tr key={entry.at}>
              <td>{dayLabel.format(new Date(entry.at - 1))}</td>
              <td>{selected[index] === null ? "Sem tarefa iniciada" : formatDemoDrDuration(selected[index]!)}</td>
              <td>{volume[index]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
