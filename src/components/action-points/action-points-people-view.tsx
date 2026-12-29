"use client";

import { Fragment, useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion, type Variants } from "motion/react";
import { AppPageHeader } from "@/components/app-page-header";
import { MetricSummary } from "@/components/metric-summary";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  AdherenceActionPoint,
  AdherenceBoard,
  AdherenceDistribution,
  AdherenceHealth,
} from "@/lib/data/action-points-adherence-example";
import {
  ADHERENCE_TARGET,
  adherenceHealthLabels,
  adherenceLeaderPhotos,
  averageAdherence,
  checkInAgeHours,
  countActionPoints,
  rollupHealth,
} from "@/lib/data/action-points-adherence-example";
import { cn } from "@/lib/utils";
import { AdherenceSheet, type AdherenceSelection } from "./adherence-sheet";
import { DistributionDots, healthMeta } from "./adherence-ui";

const AnimatedTableBody = motion.create(TableBody);

// Mesma faixa usada em Maturidade: meta para consistente, metade para atenção.
function healthFromAverage(average: number): AdherenceHealth {
  if (average >= ADHERENCE_TARGET) return "consistente";
  if (average >= 50) return "atencao";
  return "risco";
}

function latestCheckIn(points: AdherenceActionPoint[]) {
  const real = points.filter(point => point.lastCheckInAt).sort((a, b) => Date.parse(b.lastCheckInAt!) - Date.parse(a.lastCheckInAt!))[0];
  if (real) return real.lastCheckIn;
  let latest: { label: string; age: number } | null = null;
  for (const point of points) {
    const age = checkInAgeHours(point.lastCheckIn);
    if (age !== null && (latest === null || age < latest.age)) {
      latest = { label: point.lastCheckIn, age };
    }
  }
  return latest?.label ?? "Sem relato";
}

// Barra de aderência com a meta marcada; o número carrega o valor.
function AdherenceBar({ value, health, showTarget = true }: { value: number | null; health: AdherenceHealth; showTarget?: boolean }) {
  if (value === null) {
    return <span className="text-sm text-muted-foreground">Sem medição</span>;
  }
  return (
    <span className="flex items-center gap-3">
      <span className="relative h-1.5 flex-1 rounded-full bg-muted" aria-hidden="true">
        <span
          className={cn("absolute inset-y-0 left-0 rounded-full", healthMeta[health].bar)}
          style={{ width: `${value}%` }}
        />
        {showTarget ? <span
          className="absolute -inset-y-1 border-l border-dashed border-muted-foreground/60"
          style={{ left: `${ADHERENCE_TARGET}%` }}
        /> : null}
      </span>
      <span className="w-10 text-right text-sm font-medium tabular-nums">{value}%</span>
    </span>
  );
}

// Ciclos do período: um quadrado por ocorrência esperada, preenchido quando cumprida.
function CycleCell({ ap, overview = false }: { ap: AdherenceActionPoint; overview?: boolean }) {
  if (ap.actualCounts) return <span className="text-sm text-muted-foreground tabular-nums">{ap.actualCounts.eligible ? `${ap.actualCounts.reported} de ${ap.actualCounts.eligible} relatadas · ${ap.actualCounts.validated} validadas` : "Sem oportunidades vencidas"}</span>;
  if (ap.health === "aguardando") return <span className="text-sm text-muted-foreground">Aguardando resposta</span>;
  if (ap.health === "parado") return <span className="text-sm text-muted-foreground">Sem responsável</span>;
  if (ap.mode !== "periodica" || !ap.cycleTotal) {
    return <span className="text-sm text-muted-foreground">{ap.eventLabel ?? "Por ocorrência"}</span>;
  }
  const done = Math.min(ap.cycleDone ?? 0, ap.cycleTotal);
  if (overview) return <span className="text-sm text-muted-foreground tabular-nums">{done} de {ap.cycleTotal} execuções relatadas</span>;
  return (
    <span className="flex items-center gap-3">
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: ap.cycleTotal }, (_, index) => (
          <span
            key={index}
            className={cn(
              "size-2.5 rounded-[2px]",
              index < done ? healthMeta[ap.health].bar : "border border-border",
            )}
          />
        ))}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">{done} de {ap.cycleTotal}</span>
    </span>
  );
}

function HealthLabel({ health }: { health: AdherenceHealth }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", healthMeta[health].text)}>
      <span className={cn("size-2 shrink-0 rounded-full", healthMeta[health].dot)} aria-hidden="true" />
      {adherenceHealthLabels[health]}
    </span>
  );
}

function CascadingCell({ children, first = false, last, frame, content }: {
  children: ReactNode;
  first?: boolean;
  last: boolean;
  frame: Variants;
  content: Variants;
}) {
  return (
    <TableCell className="!h-auto !border-b-0 !p-0 !whitespace-normal">
      <motion.div variants={frame} className="overflow-hidden">
        <motion.div variants={content} className={cn(
          "flex min-h-12 items-center py-2.5 pr-4",
          first ? "pl-[88px]" : "pl-4",
          !last && "border-b-[0.5px] border-border",
        )}>
          {children}
        </motion.div>
      </motion.div>
    </TableCell>
  );
}

function CascadingActionPoints({ id, items, onSelect, reducedMotion, manual = false, overview = false, compact = false }: {
  id: string;
  items: AdherenceSelection[];
  onSelect: (selection: AdherenceSelection) => void;
  reducedMotion: boolean;
  manual?: boolean;
  overview?: boolean;
  compact?: boolean;
}) {
  const isPresent = useIsPresent();
  const step = reducedMotion ? 0 : 0.04;
  const duration = reducedMotion ? 0 : 0.18;
  const easing = [0.22, 1, 0.36, 1] as const;
  return (
    <AnimatedTableBody id={id} data-person-actions="" initial="closed" animate="open" exit="closed" aria-hidden={!isPresent} inert={!isPresent}>
      {items.map((selection, index) => {
        const { category, actionPoint: ap } = selection;
        const last = index === items.length - 1;
        const enter = index * step;
        const leave = (items.length - index - 1) * step;
        const frame: Variants = {
          closed: { height: 0, transition: { duration, delay: leave, ease: easing } },
          open: { height: "auto", transition: { duration, delay: enter, ease: easing } },
        };
        const content: Variants = {
          closed: { opacity: 0, y: reducedMotion ? 0 : -4, transition: { duration, delay: leave, ease: easing } },
          open: { opacity: 1, y: 0, transition: { duration, delay: enter, ease: easing } },
        };
        return (
          <TableRow key={`${category.id}-${ap.id}`}>
            <CascadingCell first last={last} frame={frame} content={content}>
              <button type="button" onClick={() => onSelect(selection)} className="w-fit rounded-sm text-left text-sm leading-5 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="block">{ap.name}</span>
                {overview ? <span className="mt-1 block text-xs text-muted-foreground">{ap.frequency}</span> : null}
              </button>
            </CascadingCell>
            <CascadingCell last={last} frame={frame} content={content}>{manual ? <span className="text-sm text-muted-foreground tabular-nums">{ap.actualCounts?.eligible ? `${ap.actualCounts.reported} de ${ap.actualCounts.eligible} execuções relatadas${ap.actualCounts.partial ? ` · ${ap.actualCounts.partial} parciais` : ""}` : "Sem base de acompanhamento"}</span> : <CycleCell ap={ap} overview={overview} />}</CascadingCell>
            <CascadingCell last={last} frame={frame} content={content}>{manual ? <span className={cn("text-sm", ap.eventLabel === "Não respondido" ? "text-destructive" : ap.eventLabel === "Validado" ? "text-ap-positive-foreground" : "text-muted-foreground")}>{ap.checkIns.length ? ap.eventLabel : "Não iniciado"}</span> : <HealthLabel health={ap.health} />}</CascadingCell>
            {!compact ? <CascadingCell last={last} frame={frame} content={content}>
              <span className="text-sm text-muted-foreground">{manual || ap.lastCheckInAt || checkInAgeHours(ap.lastCheckIn) !== null ? ap.lastCheckIn : "—"}</span>
            </CascadingCell> : null}
          </TableRow>
        );
      })}
      <TableRow aria-hidden="true"><TableCell colSpan={compact ? 3 : 4} className="!h-auto !border-b-0 !p-0">
        <motion.div variants={{ closed: { height: 0 }, open: { height: 16 } }} transition={{ duration, ease: easing }} className="overflow-hidden">
          <div className="h-4 border-b-[0.5px] border-border" />
        </motion.div>
      </TableCell></TableRow>
    </AnimatedTableBody>
  );
}

const distributionOrder: Array<{ key: keyof AdherenceDistribution; health: AdherenceHealth }> = [
  { key: "consistente", health: "consistente" },
  { key: "atencao", health: "atencao" },
  { key: "risco", health: "risco" },
  { key: "aguardando", health: "aguardando" },
  { key: "parado", health: "parado" },
];

function AdherenceSummary({ average, dist, total, measured = true, operational = false, compact = false, leaderCount = 0 }: {
  operational?: boolean;
  measured?: boolean;
  average: number | null;
  dist: AdherenceDistribution;
  total: number;
  compact?: boolean;
  leaderCount?: number;
}) {
  const visual = <div className="flex h-2 gap-0.5" aria-hidden="true">
    {distributionOrder.map(({ key, health }) => dist[key] > 0 ? (
      <span key={key} className={cn("rounded-[2px]", healthMeta[health].bar)} style={{ width: `${(dist[key] / total) * 100}%` }} />
    ) : null)}
  </div>;
  const legend = <ul className={cn("flex flex-wrap", compact ? "gap-x-4 gap-y-2 text-xs text-muted-foreground" : "gap-x-5 gap-y-1")}>
    {distributionOrder.map(({ key, health }) => <li key={key} className="inline-flex items-center gap-1.5">
      <span className={cn("size-2 rounded-full", healthMeta[health].dot)} aria-hidden="true" />
      {health === "parado" ? "Sem responsável" : adherenceHealthLabels[health]}
      <span className="font-medium text-foreground tabular-nums">{dist[key]}</span>
    </li>)}
  </ul>;

  if (compact) return <section aria-label="Execução das rotinas" className="flex h-full min-w-0 flex-col gap-5 rounded-xl bg-card p-5">
    <h2 className="text-ui-title">Execução das rotinas</h2>
    <div className="space-y-1">
      <p className="flex flex-wrap items-baseline gap-3"><span className="text-ui-kpi tabular-nums">{average === null ? "—" : `${average}%`}</span><span className="text-sm text-muted-foreground">execução relatada</span></p>
      <p className="text-xs text-muted-foreground">{total} {total === 1 ? "rotina" : "rotinas"} · {leaderCount} {leaderCount === 1 ? "liderança" : "lideranças"}</p>
    </div>
    <div className="mt-auto space-y-3">{visual}{legend}</div>
  </section>;

  return <MetricSummary
    label={operational ? "Execução relatada" : "Aderência geral"}
    value={average === null ? "—" : `${average}%`}
    note={operational && average !== null ? null : operational ? "Sem oportunidades vencidas" : measured ? `Meta de ${ADHERENCE_TARGET}%` : "Sem medição recorrente"}
    visual={visual}
  >{legend}</MetricSummary>;
}

export function RoutineExecutionSummary({ board }: { board: AdherenceBoard }) {
  const points = board.categories.flatMap(category => category.actionPoints);
  const leaders = new Set(board.categories.flatMap(category => category.leader ? [category.leader.id ?? category.leader.name] : []));
  return <AdherenceSummary average={averageAdherence(points)} dist={countActionPoints(points)} total={points.length} compact leaderCount={leaders.size} />;
}

export function ActionPointsPeopleView({ board, nested = false, manual = false, overview = false, title = "Rotinas", actions, compact = false }: { board: AdherenceBoard; actions?: ReactNode; nested?: boolean; manual?: boolean; overview?: boolean; title?: ReactNode; compact?: boolean }) {
  const tableId = useId();
  const reducedMotion = Boolean(useReducedMotion());
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const [selection, setSelection] = useState<AdherenceSelection | null>(null);

  const allPoints = board.categories.flatMap(c => c.actionPoints);
  const totalDist = countActionPoints(allPoints);
  const groups = Array.from(new Set(board.categories.map(c => c.leader?.id ?? c.leader?.name ?? "Sem responsável")))
    .map(name => {
      const categories = board.categories.filter(c => (c.leader?.id ?? c.leader?.name ?? "Sem responsável") === name);
      const points = categories.flatMap(c => c.actionPoints);
      const average = averageAdherence(points);
      const health: AdherenceHealth = board.source ? rollupHealth(points) : average === null ? (categories[0].leader ? "aguardando" : "parado") : healthFromAverage(average);
      return { key: name, name: categories[0].leader?.name ?? "Sem responsável", categories, points, average, health, dist: countActionPoints(points), leader: categories[0].leader, lastCheckIn: latestCheckIn(points) };
    })
    // Quem precisa de conversa primeiro; sem medida e sem responsável ao fim.
    .sort((a, b) => (a.average ?? Infinity) - (b.average ?? Infinity));

  const leaderCount = groups.filter(group => group.leader).length;

  const lowest = groups.find(group => group.leader && group.dist.risco > 0);
  const headline = `${totalDist.consistente} de ${allPoints.length} rotinas em dia.${lowest ? ` ${lowest.name} concentra os itens em risco.` : ""}`;
  const description = overview
    ? `${allPoints.length} ${allPoints.length === 1 ? "rotina acompanhada" : "rotinas acompanhadas"} · ${leaderCount} ${leaderCount === 1 ? "liderança" : "lideranças"}`
    : manual
      ? `${allPoints.length} ${allPoints.length === 1 ? "rotina" : "rotinas"} · ${allPoints.some(point => point.checkIns.length) ? "Acompanhamentos disponíveis" : "Acompanhamento ainda não iniciado"}`
      : board.source
        ? `${allPoints.length} ${allPoints.length === 1 ? "rotina publicada" : "rotinas publicadas"} · ${board.source.name}`
        : headline;

  function toggle(name: string) {
    setOpened(current => { const next = new Set(current); if (!next.delete(name)) next.add(name); return next; });
  }

  return (
    <div className="flex min-w-0 flex-col gap-8">
      {!compact && (nested ? (
        <div>
          <h2 className="text-ui-section">Da entrega publicada</h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
      ) : <AppPageHeader title={title} description={description} actions={actions} />)}

      {!compact && (manual ? (
        <MetricSummary
          label="Execução relatada"
          value={averageAdherence(allPoints) === null ? "—" : `${averageAdherence(allPoints)}%`}
          note={averageAdherence(allPoints) === null ? "Sem base de acompanhamento" : "Últimos 30 dias"}
        >
          <p>{averageAdherence(allPoints) === null ? "As perguntas recentes ainda aguardam resposta." : <><span className="font-medium tabular-nums text-foreground">{allPoints.reduce((sum, point) => sum + (point.actualCounts?.reported ?? 0), 0)} de {allPoints.reduce((sum, point) => sum + (point.actualCounts?.eligible ?? 0), 0)}</span> ocorrências com execução relatada e confirmada</>}</p>
        </MetricSummary>
      ) : <AdherenceSummary average={averageAdherence(allPoints)} dist={totalDist} total={allPoints.length} measured={!board.source} operational={Boolean(board.source)} />)}

      <section className="min-w-0 space-y-5" aria-label="Acompanhamento por liderança">
      {overview && !compact ? <div className="space-y-1"><h2 className="text-ui-section">Acompanhamento por liderança</h2><p className="text-sm text-muted-foreground">Abra uma rotina para consultar o histórico.</p></div> : null}
      <Table variant="operational" aria-label={manual || overview ? "Rotinas por liderança" : "Aderência por liderança"} className={cn("table-fixed [&_tbody_tr:has([aria-expanded])]:bg-transparent", compact ? "min-w-[480px]" : overview && "min-w-[900px]")}>
        <colgroup><col className={compact ? "w-[43%]" : overview ? "w-[38%]" : "w-[40%]"} /><col className={compact ? "w-[26%]" : overview ? "w-[25%]" : "w-[26%]"} /><col className={compact ? "w-[31%]" : overview ? "w-[23%]" : "w-[18%]"} />{!compact ? <col className={overview ? "w-[14%]" : "w-[16%]"} /> : null}</colgroup>
        <TableHeader><TableRow><TableHead>{overview && !compact ? "Liderança / rotina" : "Liderança"}</TableHead><TableHead className={compact ? "whitespace-normal" : undefined}>{manual || board.source ? "Execução relatada" : "Aderência"}</TableHead><TableHead>Situação</TableHead>{!compact ? <TableHead>Último relato</TableHead> : null}</TableRow></TableHeader>
        {groups.map((group, index) => {
          const expanded = opened.has(group.key);
          const actionsId = `${tableId}-person-${index}`;
          return <Fragment key={group.key}>
            <TableBody className="[&:has(+tbody[data-person-actions])>tr>td]:!border-b-0">
              <TableRow className={cn(expanded ? "[&>td]:!border-b-0" : "[&>td]:!border-b-[0.5px]")}>
                <TableCell>
                  <button type="button" aria-expanded={expanded} aria-controls={expanded ? actionsId : undefined} onClick={() => toggle(group.key)} className="flex min-w-0 max-w-full items-center gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-[180ms]", expanded && "rotate-90")} aria-hidden="true" />
                    <Avatar className="size-8 shrink-0"><AvatarImage src={group.leader?.avatarUrl ?? (board.source || manual ? undefined : adherenceLeaderPhotos[group.name])} alt="" /><AvatarFallback>{group.leader ? group.name.split(" ").map(n => n[0]).join("") : "?"}</AvatarFallback></Avatar>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{group.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{group.leader?.sector ?? "Atribuição pendente"} · {group.points.length} {group.points.length === 1 ? "rotina" : "rotinas"}</span>
                    </span>
                  </button>
                </TableCell>
                <TableCell><AdherenceBar value={group.average} health={group.health} showTarget={!board.source && !manual} /></TableCell>
                <TableCell>{manual && group.points.every(point => point.checkIns.length === 0) ? <span className="text-sm text-muted-foreground">Não iniciado</span> : compact ? <span className="inline-flex items-center gap-1.5 whitespace-normal text-sm"><span className={cn("size-2 shrink-0 rounded-full", healthMeta[group.health].dot)} aria-hidden="true" />{group.dist[group.health]} {group.health === "parado" ? "sem responsável" : group.health === "atencao" ? "em atenção" : group.health === "consistente" ? "em dia" : adherenceHealthLabels[group.health].toLocaleLowerCase("pt-BR")}</span> : <DistributionDots dist={group.dist} showLabels={overview} />}</TableCell>
                {!compact ? <TableCell><span className="text-sm text-muted-foreground">{group.lastCheckIn}</span></TableCell> : null}
              </TableRow>
            </TableBody>
            <AnimatePresence initial={false}>
              {expanded && <CascadingActionPoints
                key={group.key}
                id={actionsId}
                items={group.categories.flatMap(category => category.actionPoints.map(actionPoint => ({ category, actionPoint })))}
                onSelect={setSelection}
                reducedMotion={reducedMotion}
                manual={manual}
                overview={overview}
                compact={compact}
              />}
            </AnimatePresence>
          </Fragment>;
        })}
      </Table>
      {groups.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma rotina disponível.</p> : null}
      </section>

      {overview && !compact ? <p className="text-xs leading-5 text-muted-foreground">Os indicadores representam relatos de execução, não uma verificação automática. Nesta demo, os dados e as conversas são ilustrativos.</p> : null}

      <AdherenceSheet selection={selection} onClose={() => setSelection(null)} />
    </div>
  );
}
