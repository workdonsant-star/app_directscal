"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { useAppRuntime } from "@/components/app-runtime";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { OfferDecisionCard, OfferPeopleTable, OfferField, OfferMetric, type DecisionChange } from "@/components/offer-details";
import { demoDrBoardIdentity, demoDrHref } from "@/lib/data/demo/demo-dr-operations";
import {
  buildDemoDrLeadTimeSeries, buildDemoDrOfferSummary, buildDemoDrStatusChange, buildDemoDrStatusFlow, buildDemoDrAllocation, demoDrResolvedTasks, type DemoDrOfferDecision,
} from "@/lib/data/demo/demo-dr-offer-summary";
import { demoDrPipelineSettings, type DemoState } from "@/lib/data/demo/demo-state";
import { DemoDrBoardViewProvider } from "./demo-dr-board-settings";
import { useDemoDrNow } from "./demo-dr-lead-time";
import { demoDrOfferMetrics } from "./demo-dr-offer-metrics";
import { saveDemoDrOffer, useDemoDrOffers } from "./demo-dr-offer-picker";
import { DemoHeaderControls } from "./demo-shell";
import { DemoDrAvatar } from "./demo-dr-person";
import { demoDrOfferChartClass, demoDrStatusViews } from "./demo-dr-statuses";
import { resolveDemoDrTask } from "./demo-dr-subtasks";
import { DemoDrCommentText } from "./demo-dr-task-comments";
import { DemoDrLeadTimeChart } from "./demo-dr-lead-time-chart";
import { DemoDrStatusFlowChart } from "./demo-dr-status-flow-chart";
import { DemoDrTaskDialog } from "./demo-dr-task-dialog";
import { useDemo } from "./demo-store";

// Breadcrumb dentro da capa, acima do título, como as páginas sem topbar.
function OfferBreadcrumb({ kickoffHref, name }: { kickoffHref: string; name: string }) {
  const runtime = useAppRuntime();
  return (
    <Breadcrumb className="mb-3">
      <BreadcrumbList>
        <BreadcrumbItem><BreadcrumbLink render={<Link href={runtime.href(kickoffHref)} />}>Ofertas</BreadcrumbLink></BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem><BreadcrumbPage>{name}</BreadcrumbPage></BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function OfferDecisions({ decisions, state, changesOf, onOpen }: {
  decisions: DemoDrOfferDecision[];
  state: DemoState;
  changesOf: (at: string) => DecisionChange[] | null;
  onOpen: (id: string, trigger: HTMLButtonElement) => void;
}) {
  if (!decisions.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Ainda não há decisões nesta oferta. Líderes registram decisões nos comentários das tarefas vinculadas a ela.
      </p>
    );
  }
  return (
    <ol className="space-y-4" aria-label="Decisões da oferta">
      {decisions.map((decision) => {
        const origin = `${decision.taskTitle}${decision.pipeline ? ` · ${demoDrBoardIdentity(decision.pipeline, state.drBoardViews).name}` : ""}`;
        return (
          // O card inteiro abre a tarefa: um botão cobre o card e o conteúdo fica por baixo, sem elementos interativos aninhados.
          <li key={decision.id}>
          <OfferDecisionCard author={decision.author} avatar={<DemoDrAvatar name={decision.author} />}
            createdAt={decision.createdAt} origin={origin} label={`Abrir a tarefa ${decision.taskTitle}`}
            onOpen={trigger => onOpen(decision.taskId, trigger)} changes={changesOf(decision.createdAt)}>
            <DemoDrCommentText text={decision.text} />
          </OfferDecisionCard>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Página da oferta, aberta pelo portfólio de ofertas: operação da oferta (tarefas, pessoas, lead time e custo
 * administrativo), comportamento nas esteiras (tempo por fase), funis de iniciativas e criativos, tarefas e lead time
 * por pessoa e o histórico de decisões. Os números vêm de
 * `buildDemoDrOfferSummary`; a página só apresenta. Tarefas e o próprio cartão abrem na mesma modal das esteiras.
 */
export function DemoDrOfferPage({ offerId }: { offerId: string }) {
  const { state } = useDemo();
  const now = useDemoDrNow();
  const offers = useDemoDrOffers();
  const offer = offers.find(({ id }) => id === offerId);
  const [selectedTaskId, setSelectedTaskId] = useState<string>();
  const [taskOpen, setTaskOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const kickoffHref = demoDrHref("esteiras", undefined, undefined, "kickoff");

  if (!offer) {
    return (
      <>

        <AppPage>
          <AppPageHeader variant="cover" className="bg-linear-to-b from-muted/75 to-background"
            leading={<><DemoHeaderControls /><OfferBreadcrumb kickoffHref={kickoffHref} name="Oferta indisponível" /></>}
            title="Oferta indisponível" description="Esta oferta não existe nesta demonstração." />
        </AppPage>
      </>
    );
  }

  // Sem relógio (servidor e hidratação), mede até o início do dia para não divergir do cliente.
  const timestamp = now ?? 0;
  const allocation = buildDemoDrAllocation(state, timestamp);
  const summary = buildDemoDrOfferSummary(state, offer.id, timestamp, allocation);
  const allTasks = demoDrResolvedTasks(state);
  const selected = selectedTaskId ? resolveDemoDrTask(state, allTasks, selectedTaskId) : undefined;
  // O gráfico de fases cobre só a produção criativa: Copywriting e Vídeo (edição).
  const creativePipelines = summary.pipelines.filter(({ pipeline }) => pipeline === "copywriting" || pipeline === "video");
  // Antes e depois de cada decisão: criativos (Tráfego) e tarefas de produção (Copywriting e Vídeo), de quando ela foi
  // registrada até agora. Sem relógio (servidor e hidratação), não calcula.
  const statusNames = (pipeline: "trafego" | "copywriting") =>
    new Map(demoDrStatusViews(demoDrPipelineSettings(state, pipeline)).map(({ id, name }) =>
      [id, { name, colorClass: demoDrOfferChartClass(pipeline === "trafego" ? "creative" : "production", id) }]));
  const creativeIds = summary.tasks.filter(({ pipeline }) => pipeline === "trafego").map(({ id }) => id);
  const productionIds = summary.tasks.filter(({ pipeline }) => pipeline === "copywriting" || pipeline === "video").map(({ id }) => id);
  const changesOf = (at: string): DecisionChange[] | null => {
    if (now === null) return null;
    const from = new Date(at).getTime();
    const groups = [
      { ids: creativeIds, names: statusNames("trafego"), unit: ["criativo", "criativos"] as [string, string] },
      { ids: productionIds, names: statusNames("copywriting"), unit: ["tarefa", "tarefas"] as [string, string] },
    ];
    return groups.flatMap(({ ids, names, unit }) =>
      Object.entries(buildDemoDrStatusChange(state, ids, from, now)).map(([status, delta]) => ({
        key: `${unit[0]}-${status}`, delta: delta!, unit, status: names.get(status as never)?.name ?? status,
        colorClass: names.get(status as never)?.colorClass ?? "text-muted-foreground",
      })))
      .sort((a, b) => Number(b.delta > 0) - Number(a.delta > 0) || Math.abs(b.delta) - Math.abs(a.delta));
  };

  function openTask(id: string, trigger: HTMLButtonElement) {
    opener.current = trigger;
    setSelectedTaskId(id);
    setTaskOpen(true);
  }

  return (
    <>

      <AppPage className="min-w-0 gap-8">
        <AppPageHeader
          variant="cover"
          className="bg-linear-to-b from-muted/75 to-background pb-0"
          leading={<><DemoHeaderControls /><OfferBreadcrumb kickoffHref={kickoffHref} name={offer.name} /></>}
          title={<OfferField field="title" value={offer.name} maxLength={60} save={name => saveDemoDrOffer(offer.id, { name })} />}
          description={<OfferField field="description" value={offer.description ?? ""} maxLength={400} save={description => saveDemoDrOffer(offer.id, { description })} />}
        />

        {/* Indicadores compactos na largura toda (acima do painel Decisões), com o custo da oferta. */}
        <section aria-label="Indicadores da oferta">
          <p className="mb-2 text-xs text-muted-foreground">Custos e horas estimados · {now === null ? "—" : summary.costMonth.split("-").reverse().join("/")}
            {now !== null && summary.capacityShare !== null && ` · ${summary.capacityShare.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })} da capacidade mensal da equipe`}
          </p>
          <div className="flex flex-wrap gap-3">
            {demoDrOfferMetrics(summary, now).map(({ label, value }) => <OfferMetric key={label} label={label} value={value} />)}
          </div>
        </section>

        <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0">
          <div className="min-w-0 space-y-10">
            <div className="grid min-w-0 gap-10 lg:grid-cols-2">
            <section aria-labelledby="offer-pipelines" className="min-w-0 space-y-4">
              <h2 id="offer-pipelines" className="font-heading text-ui-title">Comportamento nas esteiras</h2>
              {creativePipelines.length ? (
                <DemoDrStatusFlowChart
                  series={now === null ? [] : buildDemoDrStatusFlow(state, summary.tasks.filter(({ pipeline }) => pipeline === "copywriting" || pipeline === "video").map(({ id }) => id), now)}
                  statuses={demoDrStatusViews(demoDrPipelineSettings(state, "copywriting")).filter(({ deleted }) => !deleted)
                    .map(({ id, name }) => ({ id, name, colorClass: demoDrOfferChartClass("production", id) }))} />
              ) : (
                <p className="py-4 text-sm text-muted-foreground">Nenhuma tarefa desta oferta em Copywriting ou Vídeo.</p>
              )}
            </section>

              <section aria-labelledby="offer-lead-time" className="min-w-0 space-y-4">
                <h2 id="offer-lead-time" className="font-heading text-ui-title">Lead time ao longo dos dias</h2>
                <DemoDrLeadTimeChart series={now === null ? [] : buildDemoDrLeadTimeSeries(summary.tasks, now)}
                  people={summary.persons.filter(({ measuredCount }) => measuredCount > 0).map(({ name }) => name)} />
              </section>
            </div>

            <section aria-labelledby="offer-creatives" className="space-y-4">
              <h2 id="offer-creatives" className="font-heading text-ui-title">Criativos ao longo dos dias</h2>
              <DemoDrStatusFlowChart variant="bars" axisLabel="Criativos" caption="Criativos da oferta em cada fase do Tráfego no fim de cada dia"
                series={now === null ? [] : buildDemoDrStatusFlow(state, summary.tasks.filter(({ pipeline }) => pipeline === "trafego").map(({ id }) => id), now)}
                statuses={demoDrStatusViews(demoDrPipelineSettings(state, "trafego")).filter(({ deleted }) => !deleted)
                  .map(({ id, name }) => ({ id, name, colorClass: demoDrOfferChartClass("creative", id) }))} />
            </section>

            <section aria-labelledby="offer-people" className="space-y-3">
              <h2 id="offer-people" className="font-heading text-ui-title">Pessoas na oferta</h2>
              {summary.persons.length
                ? <div className="overflow-x-auto"><OfferPeopleTable persons={summary.persons} now={now} avatar={name => <DemoDrAvatar name={name} />} /></div>
                : <p className="text-sm text-muted-foreground">Nenhuma tarefa atribuída nesta oferta.</p>}
              {summary.people.length > summary.persons.length && (
                <p className="text-xs text-muted-foreground">
                  Também atuam pelas propriedades Pessoa: {summary.people.filter((name) => !summary.persons.some((person) => person.name === name)).join(", ")}.
                </p>
              )}
            </section>

          </div>

          </div>

          <aside aria-labelledby="offer-decisions" className="min-w-0 self-start rounded-lg bg-muted/60 p-4 xl:sticky xl:top-4">
            <div className="mb-3 flex items-baseline gap-2">
              <h2 id="offer-decisions" className="font-heading text-ui-title">Decisões</h2>
              <span className="text-sm text-muted-foreground tabular-nums">{summary.decisions.length}</span>
            </div>
            <OfferDecisions decisions={summary.decisions} state={state} changesOf={changesOf} onOpen={openTask} />
          </aside>
        </div>
      </AppPage>

      {selected && (
        <DemoDrBoardViewProvider scope={selected.task.pipeline}>
          <DemoDrTaskDialog now={now} key={(selected.parent ?? selected.task).id} task={selected.task} parent={selected.parent}
            onOpenTask={setSelectedTaskId} open={taskOpen} onOpenChange={setTaskOpen}
            onClosed={() => setSelectedTaskId(undefined)}
            finalFocus={() => opener.current?.isConnected ? opener.current : null} />
        </DemoDrBoardViewProvider>
      )}
    </>
  );
}
