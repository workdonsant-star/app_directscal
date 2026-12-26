"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { Ban, Check, Circle, CircleDot } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { healthMeta } from "@/components/action-points/adherence-ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OverviewExecutiveCards, type ExecutiveCardMetric } from "@/components/omdx/overview-executive-cards";
import { cn } from "@/lib/utils";

type Band = "critico" | "atencao" | "funcionando" | "indefinido";

export type ProjectStep = { name: string; status: "feito" | "atual" | "bloqueado" | "pendente" };

export type Project = {
  id: string;
  name: string;
  statusLabel?: string;
  area: string;
  status: "rodando" | "concluido";
  band: Band;
  owner: { name: string; initials: string };
  objective: string;
  start: string;
  due: string;
  /** Dias de atraso projetados em relação ao prazo combinado; 0 = no prazo. */
  delayDays: number;
  nextStep: string;
  steps: ProjectStep[];
  blocker?: { reason: string; dependsOn?: string; sinceDays?: number };
  milestones: { date: string; label: string }[];
  history?: { when: string; text: string }[];
};

type Actions = (project: Project) => ReactNode;

const bandMeta: Record<Band, { label: string; dot: string; bar: string }> = {
  indefinido: { label: "Sem prazo", dot: "bg-muted-foreground", bar: "bg-muted-foreground" },
  critico: { label: "Crítico", dot: healthMeta.risco.dot, bar: healthMeta.risco.bar },
  atencao: { label: "Atenção", dot: healthMeta.atencao.dot, bar: healthMeta.atencao.bar },
  funcionando: { label: "Funcionando", dot: healthMeta.consistente.dot, bar: healthMeta.consistente.bar },
};
const bandOrder: Record<Band, number> = { critico: 0, atencao: 1, funcionando: 2, indefinido: 3 };

// Datas ISO (YYYY-MM-DD) tratadas em UTC para não deslocar o dia.
const toDay = (iso: string) =>
  Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000;
const formatDate = (iso: string) => (!iso ? "A definir" : `${iso.slice(8, 10)}/${iso.slice(5, 7)}`);
const weekday = (iso: string) =>
  ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(`${iso}T12:00:00Z`).getUTCDay()];

const periodOptions = [
  { value: "14", label: "Próximos 14 dias" },
  { value: "30", label: "Próximos 30 dias" },
];

type Filter = "rodando" | "acao" | "concluidos";
type View = "lista" | "linha";

function progress(project: Project) {
  return {
    done: project.steps.filter((step) => step.status === "feito").length,
    total: project.steps.length,
  };
}

function BandLabel({ project }: { project: Project }) {
  const meta = bandMeta[project.band];
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
      {project.status === "concluido" ? "Concluído" : (project.statusLabel ?? meta.label)}
      {project.blocker ? <span className="text-muted-foreground">· bloqueado</span> : null}
    </span>
  );
}

function Owner({ owner }: { owner: Project["owner"] }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs text-muted-foreground"
      >
        {owner.initials}
      </span>
      <span className="truncate">{owner.name}</span>
    </span>
  );
}

function ProgressCell({ project }: { project: Project }) {
  const { done, total } = progress(project);
  if (!total)
    return (
      <span className="text-muted-foreground" aria-label="Sem etapas registradas">
        —
      </span>
    );
  return (
    <div className="space-y-1.5">
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div
          className="h-full rounded-full bg-muted-foreground"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {done} de {total} etapas
      </p>
    </div>
  );
}

function DueCell({ project }: { project: Project }) {
  return (
    <div>
      <p className="text-sm tabular-nums">{formatDate(project.due)}</p>
      <p
        className={cn(
          "text-xs tabular-nums",
          project.delayDays > 0 && project.status === "rodando"
            ? "text-destructive"
            : "text-muted-foreground",
        )}
      >
        {project.status === "concluido"
          ? "Entregue"
          : !project.due
            ? ""
            : project.delayDays > 0
              ? `+${project.delayDays} ${project.delayDays === 1 ? "dia" : "dias"}`
              : "No prazo"}
      </p>
    </div>
  );
}

const isoFromDay = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

// Linha do tempo horizontal: um ponto por marco, posicionado pela data e
// colorido pela situação do projeto. Marcos no mesmo dia empilham.
function UpcomingMilestones({
  items: source,
  today,
  days,
  onSelect,
}: {
  items: Project[];
  today: string;
  days: number;
  onSelect: (project: Project) => void;
}) {
  const start = toDay(today);
  const items = source
    .filter((project) => project.status === "rodando")
    .flatMap((project) => project.milestones.map((milestone) => ({ project, ...milestone })))
    .filter((item) => toDay(item.date) >= start && toDay(item.date) <= start + days)
    .sort((a, b) => a.date.localeCompare(b.date));
  const stackByDate = new Map<string, number>();
  const placed = items.map((item) => {
    const row = stackByDate.get(item.date) ?? 0;
    stackByDate.set(item.date, row + 1);
    return { ...item, row, left: ((toDay(item.date) - start) / days) * 100 };
  });
  const rows = Math.max(1, ...Array.from(stackByDate.values()));
  const tickStep = days <= 14 ? 2 : 7;
  const ticks = Array.from({ length: Math.floor(days / tickStep) + 1 }, (_, index) => index * tickStep);
  return (
    <section aria-labelledby="marcos-title" className="rounded-[10px] bg-sidebar p-5 dark:bg-card">
      <h2 id="marcos-title" className="text-sm font-medium">
        Próximos marcos
      </h2>
      <div className="relative mt-4 px-1">
        <div className="relative h-5 border-b border-border">
          {ticks.map((offset) => (
            <span
              key={offset}
              className="absolute top-0 -translate-x-1/2 text-xs whitespace-nowrap text-muted-foreground tabular-nums first:translate-x-0"
              style={{ left: `${(offset / days) * 100}%` }}
            >
              {offset === 0
                ? "hoje"
                : `${weekday(isoFromDay(start + offset))} ${formatDate(isoFromDay(start + offset))}`}
            </span>
          ))}
        </div>
        <ul className="relative" style={{ height: `${rows * 20 + 12}px` }} aria-label="Marcos no período">
          {placed.map((item) => (
            <li
              key={`${item.project.id}-${item.date}`}
              className="absolute -translate-x-1/2"
              style={{ left: `${item.left}%`, top: `${8 + item.row * 20}px` }}
            >
              <button
                type="button"
                onClick={() => onSelect(item.project)}
                title={`${weekday(item.date)} ${formatDate(item.date)} · ${item.label} · ${item.project.name}`}
                aria-label={`${formatDate(item.date)}: ${item.label}, ${item.project.name}, ${bandMeta[item.project.band].label}`}
                className="flex size-4 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden="true"
                  className={cn("size-2.5 rounded-full", bandMeta[item.project.band].dot)}
                />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Cada ponto é um marco; a cor segue a situação do projeto. Passe o mouse ou clique para ver.
      </p>
    </section>
  );
}

function OwnerLoad({ items }: { items: Project[] }) {
  const running = items.filter((project) => project.status === "rodando" && project.owner.initials);
  const owners = Array.from(new Map(running.map((project) => [project.owner.name, project.owner])).values())
    .map((owner) => {
      const projects = running.filter((project) => project.owner.name === owner.name);
      const worst = projects.reduce<Band>(
        (band, project) => (bandOrder[project.band] < bandOrder[band] ? project.band : band),
        "indefinido",
      );
      return { owner, count: projects.length, worst };
    })
    .sort((a, b) => b.count - a.count);
  const max = Math.max(...owners.map((item) => item.count));
  return (
    <section aria-labelledby="carga-title" className="rounded-[10px] bg-sidebar p-5 dark:bg-card">
      <h2 id="carga-title" className="text-sm font-medium">
        Carga por responsável
      </h2>
      <ul className="mt-4 space-y-2.5">
        {owners.map(({ owner, count, worst }) => (
          <li
            key={owner.name}
            className="grid grid-cols-[88px_minmax(0,1fr)_24px] items-center gap-3 text-sm"
          >
            <span className="truncate text-muted-foreground">{owner.name.split(" ")[0]}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span
                className={cn("block h-full rounded-full", bandMeta[worst].bar)}
                style={{ width: `${(count / max) * 100}%` }}
              />
            </span>
            <span
              className="text-right tabular-nums"
              aria-label={`${count} ${count === 1 ? "projeto" : "projetos"}`}
            >
              {count}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Timeline({
  projects,
  reference,
  onSelect,
}: {
  reference: string;
  projects: Project[];
  onSelect: (project: Project) => void;
}) {
  const dates = projects.filter((p) => p.due);
  const first = Math.min(toDay(reference), ...dates.map((p) => toDay(p.start || p.due)));
  const last = Math.max(toDay(reference), ...dates.map((p) => toDay(p.due) + p.delayDays));
  const span = Math.max(1, last - first);
  const pct = (day: number) => ((day - first) / span) * 100;
  const today = pct(toDay(reference));
  return (
    <div className="space-y-1" role="list" aria-label="Linha do tempo dos projetos">
      {projects.map((project) => {
        const left = pct(toDay(project.start || project.due || reference));
        const width = pct(toDay(project.due || reference)) - left;
        const delay =
          project.delayDays > 0 && project.status === "rodando"
            ? pct(toDay(project.due) + project.delayDays) - pct(toDay(project.due))
            : 0;
        return (
          <div
            key={project.id}
            role="listitem"
            className="grid grid-cols-[minmax(0,240px)_minmax(0,1fr)] items-center gap-4 border-b border-border py-3 last:border-b-0"
          >
            <button
              type="button"
              onClick={() => onSelect(project)}
              className="min-w-0 cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block truncate text-sm font-medium">{project.name}</span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {project.start ? `${formatDate(project.start)} → ` : ""}
                {formatDate(project.due)}
              </span>
            </button>
            <div className="relative h-5">
              <span
                aria-hidden="true"
                className="absolute inset-y-[-12px] w-px bg-foreground/40"
                style={{ left: `${today}%` }}
              />
              {project.due && (
                <span
                  className={cn(
                    "absolute top-1.5 h-2 rounded-full",
                    !project.start && "w-2 -translate-x-1/2",
                    bandMeta[project.band].bar,
                  )}
                  style={{ left: `${left}%`, width: project.start ? `${width}%` : undefined }}
                />
              )}
              {delay > 0 ? (
                <span
                  className="absolute top-1.5 h-2 rounded-r-full bg-destructive/40"
                  style={{ left: `${left + width}%`, width: `${delay}%` }}
                />
              ) : null}
            </div>
          </div>
        );
      })}
      <p className="pt-2 text-xs text-muted-foreground">
        A linha vertical marca hoje ({formatDate(reference)}).{" "}
        {projects.some((p) => p.start)
          ? "O trecho claro após a barra é o atraso projetado."
          : "O ponto indica o prazo e o trecho claro mostra os dias de atraso."}
      </p>
    </div>
  );
}

const stepIcon = { feito: Check, atual: CircleDot, bloqueado: Ban, pendente: Circle };
const stepLabel = { feito: "Feito", atual: "Em andamento", bloqueado: "Bloqueado", pendente: "Pendente" };

function ProjectSheet({
  project,
  actions,
  onClose,
}: {
  actions: Actions;
  project: Project | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={Boolean(project)} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:w-[640px] data-[side=right]:sm:max-w-[min(640px,100vw)]">
        {project ? (
          <>
            <SheetHeader className="shrink-0 gap-3 px-6 pt-[43px] pb-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <BandLabel project={project} />
                <span>{project.area}</span>
                <span className="tabular-nums">
                  Prazo {formatDate(project.due)}
                  {project.delayDays > 0 && project.status === "rodando"
                    ? ` (+${project.delayDays} ${project.delayDays === 1 ? "dia" : "dias"})`
                    : ""}
                </span>
              </div>
              <SheetTitle className="max-w-[440px] pr-2 text-ui-section text-balance">
                {project.name}
              </SheetTitle>
              <SheetDescription className="max-w-[531px] text-sm leading-5">
                {project.objective}
              </SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[140px_minmax(0,1fr)]">
                <dt className="text-muted-foreground">Responsável</dt>
                <dd>
                  <Owner owner={project.owner} />
                </dd>
                <dt className="text-muted-foreground">Próxima etapa</dt>
                <dd>{project.nextStep}</dd>
              </dl>
              {project.blocker ? (
                <section aria-labelledby="bloqueio-title" className="space-y-1">
                  <h3 id="bloqueio-title" className="text-ui-title">
                    Bloqueio
                  </h3>
                  <p className="text-sm">{project.blocker.reason}</p>
                  {project.blocker.dependsOn && project.blocker.sinceDays !== undefined && (
                    <p className="text-xs text-muted-foreground">
                      Depende de {project.blocker.dependsOn} · há {project.blocker.sinceDays} dias
                    </p>
                  )}
                </section>
              ) : null}
              <section aria-labelledby="etapas-title" className="space-y-3">
                <h3 id="etapas-title" className="text-ui-title">
                  Etapas
                </h3>
                {!project.steps.length && (
                  <p className="text-sm text-muted-foreground">Sem etapas registradas.</p>
                )}
                <ol className="space-y-2">
                  {project.steps.map((step, index) => {
                    const Icon = stepIcon[step.status];
                    return (
                      <li key={index} className="flex items-center gap-3 text-sm">
                        <Icon
                          aria-hidden="true"
                          className={cn(
                            "size-4 shrink-0",
                            step.status === "bloqueado"
                              ? "text-destructive"
                              : step.status === "pendente"
                                ? "text-muted-foreground"
                                : "text-foreground",
                          )}
                        />
                        <span className={cn(step.status === "pendente" && "text-muted-foreground")}>
                          {step.name}
                        </span>
                        <span className="sr-only">{stepLabel[step.status]}</span>
                        {step.status === "atual" || step.status === "bloqueado" ? (
                          <span className="text-xs text-muted-foreground">{stepLabel[step.status]}</span>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </section>
              {project.history?.length ? (
                <section aria-labelledby="projeto-historico-title" className="space-y-3">
                  <h3 id="projeto-historico-title" className="text-ui-title">
                    Atualizações do agente
                  </h3>
                  <ol className="space-y-4 border-l border-border pl-4">
                    {project.history.map((entry) => (
                      <li key={entry.when} className="space-y-0.5">
                        <p className="text-xs text-muted-foreground">{entry.when}</p>
                        <p className="text-sm">{entry.text}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
              {actions(project)}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function ProjectOverview({
  items,
  today,
  metrics,
  actions,
  empty,
}: {
  items: Project[];
  today: string;
  metrics: ExecutiveCardMetric[];
  actions: Actions;
  empty?: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>("rodando");
  const [view, setView] = useState<View>("lista");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const setSelected = (item: Project) => setSelectedId(item.id);
  const [period, setPeriod] = useState("14");
  const running = items.filter((p) => p.status === "rodando");
  const needsAction = (p: Project) => p.band === "critico" || p.band === "atencao";
  const filterCounts = {
    rodando: running.length,
    acao: running.filter(needsAction).length,
    concluidos: items.length - running.length,
  };
  const projects = items
    .filter((project) =>
      filter === "concluidos"
        ? project.status === "concluido"
        : project.status === "rodando" && (filter === "rodando" || needsAction(project)),
    )
    .sort((a, b) => bandOrder[a.band] - bandOrder[b.band] || a.due.localeCompare(b.due));

  return (
    <section aria-labelledby="projetos-title" className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="projetos-title" className="w-fit text-ui-page">
            Projetos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {filterCounts.rodando} {filterCounts.rodando === 1 ? "projeto" : "projetos"} rodando · {filterCounts.acao}{" "}
            {filterCounts.acao === 1 ? "precisa" : "precisam"} de ação
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="projetos-periodo" className="text-xs font-medium text-muted-foreground">
            Período
          </label>
          <Select
            value={period}
            items={periodOptions}
            onValueChange={(next) => {
              if (typeof next === "string") setPeriod(next);
            }}
          >
            <SelectTrigger
              id="projetos-periodo"
              className="h-8 w-auto min-w-[18ch] gap-4 rounded-[5px] border-0 bg-sidebar-accent px-3 shadow-none"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {periodOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      <OverviewExecutiveCards metrics={metrics} presentation="overview" />

      <div className="grid gap-4 lg:min-h-[186px] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <UpcomingMilestones items={items} today={today} days={Number(period)} onSelect={setSelected} />
        <OwnerLoad items={items} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
          <TabsList variant="selector" aria-label="Filtrar projetos">
            {(
              [
                ["rodando", "Rodando"],
                ["acao", "Precisa de ação"],
                ["concluidos", "Concluídos"],
              ] as const
            ).map(([value, label]) => (
              <TabsTrigger key={value} value={value}>
                {label}
                <span className="font-normal text-muted-foreground tabular-nums">{filterCounts[value]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Tabs value={view} onValueChange={(value) => setView(value as View)}>
          <TabsList variant="selector" aria-label="Forma de visualização">
            <TabsTrigger value="lista">Lista</TabsTrigger>
            <TabsTrigger value="linha">Linha do tempo</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {!projects.length && (
        <div className="text-center text-sm text-muted-foreground">
          {!items.length && empty ? empty : "Nenhum projeto nesta aba."}
        </div>
      )}
      {view === "linha" ? (
        <Timeline reference={today} projects={projects} onSelect={setSelected} />
      ) : (
        <Table variant="operational" aria-label="Projetos" className="table-fixed">
          <colgroup>
            <col className="w-[32%]" />
            <col className="w-[18%]" />
            <col className="w-[18%]" />
            <col className="w-[12%]" />
            <col className="w-[20%]" />
          </colgroup>
          <TableHeader>
            <TableRow>
              <TableHead>Projeto</TableHead>
              <TableHead>Responsável</TableHead>
              <TableHead>Progresso</TableHead>
              <TableHead>Prazo</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.map((project) => (
              <TableRow key={project.id}>
                <TableCell className="whitespace-normal">
                  <button
                    type="button"
                    onClick={() => setSelected(project)}
                    className="block max-w-full cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="block truncate text-sm font-medium">{project.name}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {project.status === "concluido" || !project.steps.length
                        ? project.area
                        : `Próxima: ${project.nextStep}`}
                    </span>
                  </button>
                </TableCell>
                <TableCell>
                  <Owner owner={project.owner} />
                </TableCell>
                <TableCell>
                  <ProgressCell project={project} />
                </TableCell>
                <TableCell>
                  <DueCell project={project} />
                </TableCell>
                <TableCell>
                  <BandLabel project={project} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <ProjectSheet actions={actions} project={selected} onClose={() => setSelectedId(null)} />
    </section>
  );
}
