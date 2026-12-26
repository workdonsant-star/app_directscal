"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Construction } from "lucide-react";
import { OverviewExecutiveCards, type ExecutiveCardMetric } from "@/components/omdx/overview-executive-cards";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { healthMeta } from "@/components/action-points/adherence-ui";
import { cn } from "@/lib/utils";
import { demoComingSoon, demoHomeBands, demoHomeCounts, demoHomeItems, demoHomeOverview, type DemoHomeBand, type DemoHomeItem } from "@/lib/data/demo/demo-home";
import { demoOnTimeBaseline } from "@/lib/data/demo/demo-projects";

// Mesmo sistema de cor da página Rotinas (tokens de status da Maturidade).
const bandColor: Record<DemoHomeBand, { dot: string; bar: string }> = {
  critico: { dot: healthMeta.risco.dot, bar: healthMeta.risco.bar },
  atencao: { dot: healthMeta.atencao.dot, bar: healthMeta.atencao.bar },
  funcionando: { dot: healthMeta.consistente.dot, bar: healthMeta.consistente.bar },
};
const bandLabel = Object.fromEntries(demoHomeBands.map((band) => [band.id, band.title])) as Record<DemoHomeBand, string>;
const bandOrder: Record<DemoHomeBand, number> = { critico: 0, atencao: 1, funcionando: 2 };

const trendCopy = {
  melhorando: { label: "Melhorando", icon: ArrowUpRight },
  estavel: { label: "Estável", icon: ArrowRight },
  piorando: { label: "Piorando", icon: ArrowDownRight },
};

type Filter = "acao" | "funcionando" | "todos";
const areaOptions = [
  { value: "todas", label: "Todas as áreas" },
  ...Array.from(new Set(demoHomeItems.map((item) => item.area))).map((area) => ({ value: area, label: area })),
];

function BandLabel({ band }: { band: DemoHomeBand }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", bandColor[band].dot)} />
      {bandLabel[band]}
    </span>
  );
}

function Owner({ owner }: { owner: DemoHomeItem["owner"] }) {
  if (!owner) return <span className="text-sm text-muted-foreground">Sem responsável</span>;
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2 text-sm">
      <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs text-muted-foreground">{owner.initials}</span>
      <span className="truncate">{owner.name}</span>
    </span>
  );
}

function HomeSummary() {
  const counts = demoHomeCounts();
  const total = counts.critico + counts.atencao + counts.funcionando;
  const { projects, reportedExecution, routineCount } = demoHomeOverview();
  const metrics: ExecutiveCardMetric[] = [
    { title: "Pedem decisão", value: String(counts.critico), classification: "Crítico", description: "Pontos críticos que pedem intervenção hoje.", caption: "WMS e conferência noturna" },
    { title: "Projetos no prazo", value: `${projects.onTimePct}%`, classification: "Atenção", description: "Projetos rodando sem atraso projetado.", caption: `${projects.onTime} de ${projects.running} · ${demoOnTimeBaseline}% no setup` },
    { title: "Execução relatada", value: reportedExecution === null ? "Sem medição" : `${reportedExecution}%`, classification: reportedExecution === null ? "Sem dados" : "Atenção", description: "Mesma medição de Rotinas; relato não equivale a execução verificada.", caption: `${routineCount} rotinas publicadas` },
    { title: "Bloqueios abertos", value: String(projects.blocked), classification: "Crítico", description: "Projetos parados aguardando outra área.", caption: projects.blocked ? `Mais antigo há ${projects.oldestBlockDays} dias` : "Nenhum bloqueio" },
  ];
  return (
    <section aria-label="Resumo da operação" className="space-y-6">
      <OverviewExecutiveCards metrics={metrics} presentation="overview" />
      <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:gap-6">
        <h2 className="text-sm font-medium">Pontos acompanhados</h2>
        <div className="space-y-2">
          <div className="flex h-2 gap-0.5" aria-hidden="true">
            {demoHomeBands.map((band) => counts[band.id] > 0 ? (
              <span key={band.id} className={cn("rounded-[2px]", bandColor[band.id].bar)} style={{ width: `${(counts[band.id] / total) * 100}%` }} />
            ) : null)}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {demoHomeBands.map((band) => (
              <li key={band.id} className="inline-flex items-center gap-2">
                <span aria-hidden="true" className={cn("size-2 rounded-full", bandColor[band.id].dot)} />
                {band.title}
                <span className="font-medium text-foreground tabular-nums">{counts[band.id]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function HomeItemSheet({ item, onClose }: { item: DemoHomeItem | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(item)} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:w-[640px] data-[side=right]:sm:max-w-[min(640px,100vw)]">
        {item ? (
          <>
            <SheetHeader className="shrink-0 gap-3 px-6 pt-[43px] pb-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <BandLabel band={item.band} />
                <span>{item.area}</span>
                <span>Desde {item.since}</span>
              </div>
              <SheetTitle className="max-w-[440px] pr-2 text-ui-section text-balance">{item.title}</SheetTitle>
              <SheetDescription className="max-w-[531px] text-sm leading-5">{item.reason}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[140px_minmax(0,1fr)]">
                <dt className="text-muted-foreground">Responsável</dt>
                <dd><Owner owner={item.owner} /></dd>
                {item.context ? <><dt className="text-muted-foreground">{item.band === "critico" ? "O que o agente fez" : item.band === "atencao" ? "Quando vira crítico" : "Comparação"}</dt><dd>{item.context}</dd></> : null}
                {item.trend ? <><dt className="text-muted-foreground">Tendência</dt><dd>{trendCopy[item.trend].label}</dd></> : null}
              </dl>
              {item.nextStep ? (
                <section aria-labelledby="encaminhamento-title" className="space-y-2">
                  <h3 id="encaminhamento-title" className="text-ui-title">{item.nextStep.label}</h3>
                  <p className="text-sm leading-6 text-muted-foreground">{item.nextStep.guidance}</p>
                </section>
              ) : null}
              {item.history?.length ? (
                <section aria-labelledby="historico-title" className="space-y-3">
                  <h3 id="historico-title" className="text-ui-title">Atualizações do agente</h3>
                  <ol className="space-y-4 border-l border-border pl-4">
                    {item.history.map((entry) => (
                      <li key={entry.when} className="space-y-0.5">
                        <p className="text-xs text-muted-foreground">{entry.when}</p>
                        <p className="text-sm">{entry.text}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
              {item.actions?.length ? (
                <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
                  {item.actions.map((action, index) => (
                    <Button key={action.label} variant={index === 0 ? "default" : "outline"} size="sm" nativeButton={false} render={<Link href={action.href} />}>
                      {action.label}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function DemoHome() {
  const [filter, setFilter] = useState<Filter>("acao");
  const [area, setArea] = useState("todas");
  const [selected, setSelected] = useState<DemoHomeItem | null>(null);
  const counts = demoHomeCounts();
  const total = counts.critico + counts.atencao + counts.funcionando;
  const areaItems = demoHomeItems.filter((item) => area === "todas" || item.area === area);
  const filterCounts: Record<Filter, number> = {
    acao: areaItems.filter((item) => item.band !== "funcionando").length,
    funcionando: areaItems.filter((item) => item.band === "funcionando").length,
    todos: areaItems.length,
  };
  const items = areaItems
    .filter((item) => filter === "todos" || (filter === "acao" ? item.band !== "funcionando" : item.band === "funcionando"))
    .sort((a, b) => bandOrder[a.band] - bandOrder[b.band]);

  return (
    <section aria-labelledby="inicio-title" className="flex w-full flex-col gap-6">
      <header>
        <h1 id="inicio-title" className="text-ui-page">Início</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {total} pontos acompanhados · {counts.critico} {counts.critico === 1 ? "pede" : "pedem"} decisão hoje
        </p>
      </header>

      <HomeSummary />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)} className="min-w-0 max-w-full overflow-x-auto">
          <TabsList variant="selector" aria-label="Filtrar pontos acompanhados">
            {([["acao", "Precisa de ação"], ["funcionando", "Funcionando"], ["todos", "Todos"]] as const).map(([value, label]) => (
              <TabsTrigger key={value} value={value}>
                {label}
                <span className="font-normal text-muted-foreground tabular-nums">{filterCounts[value]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Select value={area} items={areaOptions} onValueChange={(value) => { if (typeof value === "string") setArea(value); }}>
          <SelectTrigger aria-label="Filtrar por área" className="w-full sm:w-auto sm:min-w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            {areaOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <Table variant="operational" aria-label="Pontos acompanhados" className="min-w-[920px] table-fixed">
        <colgroup>
          <col className="w-[39%]" />
          <col className="w-[12%]" />
          <col className="w-[17%]" />
          <col className="w-[13%]" />
          <col className="w-[19%]" />
        </colgroup>
        <TableHeader>
          <TableRow>
            <TableHead>Ponto</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>Responsável</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead className="text-right">Próximo passo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const trend = item.trend ? trendCopy[item.trend] : null;
            return (
              <TableRow key={item.id}>
                <TableCell className="whitespace-normal">
                  <button type="button" onClick={() => setSelected(item)} className="block max-w-full cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="block text-sm font-medium">{item.title}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {trend ? <trend.icon aria-label={trend.label} className="size-3.5 shrink-0" /> : null}
                      <span>{item.summary}</span>
                    </span>
                  </button>
                </TableCell>
                <TableCell className="whitespace-normal text-sm text-muted-foreground">{item.area}</TableCell>
                <TableCell><Owner owner={item.owner} /></TableCell>
                <TableCell><BandLabel band={item.band} /></TableCell>
                <TableCell className="text-right">
                  <Button variant={item.id === "wms-campinas" ? "default" : "outline"} size="sm" onClick={() => setSelected(item)} aria-label={`${item.nextStep?.label ?? "Ver detalhes"}: ${item.title}`}>
                    {item.nextStep?.label ?? "Ver detalhes"}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
          {!items.length ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center whitespace-normal text-muted-foreground">
                Nenhum ponto nesta seleção. Escolha outra área ou veja todos os pontos.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>

      <p className="text-xs text-muted-foreground">Cada ponto abre contexto, histórico do agente e encaminhamento.</p>

      <HomeItemSheet item={selected} onClose={() => setSelected(null)} />
    </section>
  );
}

export function DemoComingSoon({ area }: { area: keyof typeof demoComingSoon }) {
  const copy = demoComingSoon[area];
  return (
    <section aria-labelledby="em-construcao-title" className="flex w-full flex-col gap-6">
      <header className="space-y-1">
        <h1 id="em-construcao-title" className="text-ui-page">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
      </header>
      <div className="flex flex-col items-start gap-4 rounded-[10px] bg-sidebar p-5 dark:bg-card">
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Construction aria-hidden="true" className="size-4" />
          Esta área está em construção no CloudScal.
        </span>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/demo" />}>Voltar ao Início</Button>
      </div>
    </section>
  );
}
