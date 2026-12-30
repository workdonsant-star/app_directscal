import Link from "next/link";
import type { ReactNode } from "react";

import { AppPageHeader } from "@/components/app-page-header";
import { ActionPointsPeopleView, RoutineExecutionSummary } from "@/components/action-points/action-points-people-view";
import { ProcessRanking, ProcessUsageSummary, WeeklyQuestionsChart } from "@/components/omdx/process-usage-section";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AdherenceBoard } from "@/lib/data/action-points-adherence-example";
import type { ProcessUsageAnalytics } from "@/lib/data/process-usage-analytics";

function EmptySummary({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl bg-card p-5">
      <h2 className="text-ui-title">{title}</h2>
      <p className="text-sm text-muted-foreground">{children}</p>
    </section>
  );
}

export function OperationsOverview({
  board, usage, greeting, routinesHref, illustrative, children, people, today,
}: {
  today?: { date: string; label?: string; panel: ReactNode };
  people?: ReactNode;
  board: AdherenceBoard | null;
  usage: ProcessUsageAnalytics | null;
  greeting: ReactNode;
  routinesHref: string;
  illustrative?: boolean;
  children?: ReactNode;
}) {
  const management = (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="grid items-stretch gap-x-4 gap-y-6 sm:gap-y-8 xl:grid-cols-2">
        {board?.categories.length ? <RoutineExecutionSummary board={board} /> : (
          <EmptySummary title="Execução das rotinas">
            {board ? "Nenhuma rotina disponível para esta empresa." : "Não foi possível carregar as rotinas."}
          </EmptySummary>
        )}
        {usage ? <ProcessUsageSummary analytics={usage} compact /> : (
          <EmptySummary title="Consultas aos ativos">Indicadores de consulta indisponíveis.</EmptySummary>
        )}

        {usage && (<>
          <section className="min-w-0 space-y-5 rounded-xl bg-card p-5" aria-labelledby="overview-assets-title">
            <div className="min-h-12 space-y-1">
              <h2 id="overview-assets-title" className="text-base font-semibold">Ativos mais consultados</h2>
              <p className="text-xs text-muted-foreground">Ativos citados nas respostas do agente</p>
            </div>
            <ProcessRanking processes={usage.processes} periodDays={usage.periodDays} />
          </section>

          <section className="min-w-0 space-y-5 rounded-xl bg-card p-5" aria-labelledby="overview-questions-title">
            <div className="min-h-12 space-y-1">
              <h2 id="overview-questions-title" className="text-base font-semibold">Perguntas ao longo do tempo</h2>
              <p className="text-xs text-muted-foreground">Últimas {usage.weekly.length} semanas</p>
            </div>
            <WeeklyQuestionsChart weeks={usage.weekly} compact />
          </section>
        </>)}
      </div>

      {board?.categories.length ? <section className="min-w-0 space-y-5" aria-labelledby="overview-leaders-title">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 id="overview-leaders-title" className="text-ui-title">Acompanhamento por liderança</h2>
          <Link href={routinesHref} className="rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">Ver rotinas</Link>
        </div>
        <ActionPointsPeopleView board={board} overview compact manual={!illustrative && !board.source} />
      </section> : null}

    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-6 sm:gap-8">
      <AppPageHeader
        title={today ? "Hoje" : greeting}
        variant="cover"
        description={today?.date ?? (children ? "Acompanhe o desempenho da operação e veja onde a equipe precisa agir." : "Acompanhe a execução das rotinas e o uso dos documentos da empresa.")}
      />

      {children ? (
        <Tabs defaultValue={today ? "today" : "operation"} className="min-w-0 gap-6">
          <TabsList variant="selector" aria-label="Visão geral" className="max-w-full justify-start overflow-x-auto max-sm:gap-2">
            {today && <TabsTrigger value="today">{today.label ?? "Combinados"}</TabsTrigger>}
            <TabsTrigger value="operation">Operação</TabsTrigger>
            {people && <TabsTrigger value="people">Pessoas</TabsTrigger>}
            <TabsTrigger value="management">
              {today ? <span>Rotinas e ativos<span className="max-sm:sr-only"> de gestão</span></span> : "Rotinas e ativos de gestão"}
            </TabsTrigger>
          </TabsList>
          {today && <TabsContent value="today" className="min-w-0">{today.panel}</TabsContent>}
          <TabsContent value="operation" className="min-w-0">{children}</TabsContent>
          {people && <TabsContent value="people" className="min-w-0">{people}</TabsContent>}
          <TabsContent value="management" className="min-w-0">{management}</TabsContent>
        </Tabs>
      ) : management}
      {illustrative && <p className="text-xs leading-5 text-muted-foreground">Dados ilustrativos da demo.</p>}
    </div>
  );
}
