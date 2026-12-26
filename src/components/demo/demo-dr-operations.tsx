"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { AppTopbar } from "@/components/app-topbar";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  demoDrAreas, demoDrHref, resolveDemoDrOffers, demoDrBoardIdentity, demoDrPipelineIds, demoDrAllTasks,
  type DemoDrArea, type DemoDrPipelineId,
} from "@/lib/data/demo/demo-dr-operations";
import { cn } from "@/lib/utils";
import { DemoDrBoard } from "./demo-dr-board";
import { DemoDrBoardViewProvider } from "./demo-dr-board-settings";
import { demoDrPreviewRole, demoDrPipelineSettings } from "@/lib/data/demo/demo-state";
import { demoDrStatusViews } from "./demo-dr-statuses";
import { previewDemoPerson, demoDrCurrentAuthor, useDemo } from "./demo-store";

const descriptions = {
  conversa: "Acompanhe ofertas e produção da operação Direct Response.",
  comercial: "Consulte as ofertas e os produtos e produtores vinculados.",
  ativos: "Consulte os registros usados na pesquisa, na produção e no tráfego.",
  acompanhamento: "Veja a distribuição das tarefas por responsável.",
  setup: "Consulte a estrutura de referência do perfil Direct Response.",
};

const questions = [
  { id: "revisao", label: "O que está em revisão?" },
  { id: "andamento", label: "O que está em produção?" },
] as const;

function OperationsTable({ label, columns, rows, empty }: {
  label: string;
  columns: string[];
  rows: { id: string; cells: string[] }[];
  empty: string;
}) {
  return (
    <Table variant="operational" aria-label={label}>
      <TableHeader>
        <TableRow>{columns.map((column) => <TableHead key={column} scope="col">{column}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ id, cells }) => (
          <TableRow key={id}>
            {cells.map((cell, index) => (
              <TableCell key={index} className={index === 0 ? "font-medium" : "text-muted-foreground tabular-nums"}>
                {cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
        {!rows.length && (
          <TableRow><TableCell colSpan={columns.length} className="whitespace-normal text-muted-foreground">{empty}</TableCell></TableRow>
        )}
      </TableBody>
    </Table>
  );
}

export function DemoDrOperations({ area, pipelineId, offerId, questionId }: {
  area: DemoDrArea;
  pipelineId?: DemoDrPipelineId;
  offerId?: string | string[];
  questionId?: string | string[];
}) {
  const { state } = useDemo();
  const router = useRouter();
  const allOffers = resolveDemoDrOffers(state.drOfferEdits, state.drCreatedOffers);
  const offer = allOffers.find((entry) => entry.id === offerId);
  const question = questions.find((entry) => entry.id === questionId);
  const href = (nextArea: DemoDrArea) => demoDrHref(nextArea, offer?.id, question?.id);
  // Sem a visão consolidada, o endereço de Esteiras sem esteira leva à primeira esteira operacional.
  const firstPipeline = demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).find((id) => id !== "kickoff") ?? "kickoff";
  useEffect(() => {
    if (area === "esteiras" && !pipelineId) router.replace(demoDrHref("esteiras", offer?.id, question?.id, firstPipeline));
  }, [area, pipelineId, firstPipeline, offer?.id, question?.id, router]);
  const offers = offer ? [offer] : allOffers;
  const allTasks = demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).map((task) => {
    const details = state.drTaskDetails?.[task.id];
    return {
      ...task,
      title: details?.title ?? task.title,
      owner: details?.owner ?? task.owner,
      offerId: details?.offerId !== undefined ? details.offerId : task.offerId,
      status: state.drTaskStatuses?.[task.id] ?? task.status,
    };
  });
  const tasks = allTasks.filter((task) => !state.drArchivedTaskIds?.includes(task.id) && (!offer || task.offerId === offer.id));
  const openTasks = tasks.filter((task) => task.status !== "Concluída");
  const areaLabel = demoDrAreas.find((entry) => entry.id === area)?.label;
  const title = pipelineId ? demoDrBoardIdentity(pipelineId, state.drBoardViews).name : area === "conversa" ? "Operações" : areaLabel;
  const owners = Array.from(new Set(openTasks.map((task) => task.owner)));
  const answerStatus = question?.id === "revisao" ? "Em revisão" : "Em produção";
  const answerTasks = tasks.filter((task) => task.status === answerStatus);
  const offerOptions = [{ id: "", name: "Todas as ofertas" }, ...allOffers];

  if (area === "esteiras") {
    if (pipelineId && !demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).includes(pipelineId)) {
      return <AppPage><AppPageHeader title="Esteira indisponível" description="Esta esteira não está salva neste navegador." /></AppPage>;
    }
    // A visão consolidada saiu da navegação: o endereço sem esteira abre a primeira esteira operacional.
    const scope = pipelineId ?? firstPipeline;
    const role = demoDrPreviewRole(state, scope);
    if (role === "excluded" || role === "external") {
      return <AppPage>
        <AppPageHeader variant="cover" title="Acesso negado" description={role === "external"
          ? "Este perfil pertence a outra empresa."
          : demoDrCurrentAuthor(state) + " está fora desta esteira. O vínculo com o Slack não concede acesso."} />
        <button className={buttonVariants({ variant: "outline", className: "self-start" })} onClick={() => previewDemoPerson()}>Voltar ao meu perfil</button>
      </AppPage>;
    }
    return (
      <AppPage className="min-w-0 gap-7">
        {state.previewPersonId && <p role="status" className="text-sm text-muted-foreground">
          Prévia de {demoDrCurrentAuthor(state)} · {role === "leader" ? "Líder" : "Membro"}
          <button className="ml-3 text-foreground underline underline-offset-4" onClick={() => previewDemoPerson()}>Encerrar prévia</button>
        </p>}
        <DemoDrBoardViewProvider key={scope + (state.previewPersonId ?? "")} scope={scope}>
          <DemoDrBoard tasks={allTasks} pipelineId={scope} offerId={offer?.id}
            onOfferChange={(nextOffer) => {
              if (nextOffer !== (offer?.id ?? "")) {
                router.replace(demoDrHref(area, nextOffer, question?.id, scope), { scroll: false });
              }
            }} />
        </DemoDrBoardViewProvider>
      </AppPage>
    );
  }

  const offerNavigation = (
    <nav aria-label="Contexto da oferta" className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="mr-1 text-sm text-muted-foreground">Oferta</span>
      {offerOptions.map((entry) => (
        <Link key={entry.id} href={demoDrHref(area, entry.id, question?.id, pipelineId)}
          aria-current={entry.id === (offer?.id ?? "") ? "true" : undefined}
          className={cn(
            "cursor-pointer rounded-md border px-2.5 py-1 text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring",
            entry.id === (offer?.id ?? "") ? "border-border bg-muted font-medium text-foreground" : "border-transparent text-muted-foreground",
          )}>
          {entry.name}
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      <AppTopbar breadcrumb={area === "conversa" ? undefined : [
        { label: "Operações", href: href("conversa") },
        { label: title ?? "" },
      ]} />
      <AppPage className="min-w-0 gap-7">
        <AppPageHeader title={title ?? "Operações"} description={descriptions[area]} />

        {offerNavigation}

        {area === "conversa" && (
          <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <section aria-labelledby="conversa-dr" className="min-w-0 rounded-xl border bg-card p-5 sm:p-6">
              <h2 id="conversa-dr" className="font-heading text-ui-title">Consulte a operação</h2>
              <p className="mt-1 text-sm text-muted-foreground">Escolha uma pergunta sobre as tarefas do cenário demonstrativo.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {questions.map(({ id, label }) => (
                  <Link key={id} href={demoDrHref("conversa", offer?.id, id)}
                    aria-current={question?.id === id ? "true" : undefined}
                    className={cn(buttonVariants({ variant: question?.id === id ? "secondary" : "ghost" }), "border border-border")}>
                    {label}
                  </Link>
                ))}
              </div>
              {question && (
                <div aria-live="polite" className="mt-5 border-t pt-4 text-sm">
                  {answerTasks.length ? (
                    <ul className="space-y-2 text-muted-foreground">
                      {answerTasks.map((task) => <li key={task.id}>{task.title} · {demoDrBoardIdentity(task.pipeline, state.drBoardViews).name} · {task.owner}</li>)}
                    </ul>
                  ) : <p className="text-muted-foreground">Nenhuma tarefa {answerStatus.toLowerCase()} neste contexto.</p>}
                </div>
              )}
            </section>
            <section aria-labelledby="trabalho-dr" className="min-w-0">
              <h2 id="trabalho-dr" className="font-heading text-ui-title">Tarefas abertas</h2>
              <ul className="mt-2 divide-y">
                {openTasks.map((task) => <li key={task.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{task.title}</p>
                    <p className="mt-0.5 text-muted-foreground">{demoDrBoardIdentity(task.pipeline, state.drBoardViews).name} · {task.owner}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{demoDrStatusViews(demoDrPipelineSettings(state, task.pipeline)).find(({ id }) => id === task.status)?.name ?? task.status}</span>
                </li>)}
              </ul>
              {!openTasks.length && <p className="py-3 text-sm text-muted-foreground">Nenhuma tarefa aberta neste contexto.</p>}
              <Link href={href("esteiras")} className={cn(buttonVariants(), "mt-3")}>
                Abrir esteiras <ArrowRight aria-hidden="true" />
              </Link>
            </section>
          </div>
        )}

        {area === "comercial" && (
          <OperationsTable label="Ofertas" columns={["Oferta", "Produto", "Produtor", "Situação"]}
            rows={offers.map((entry) => ({ id: entry.id, cells: [entry.name, entry.product, entry.producer, entry.status] }))}
            empty="Nenhuma oferta cadastrada." />
        )}
        {area === "ativos" && (
          <OperationsTable label="Registros operacionais" columns={["Registro", "Finalidade", "Itens no cenário"]}
            rows={[
              ["Spy", "Referências de anúncios"],
              ["Ads Prontos", "Criativos concluídos para tráfego"],
              ["Ativos Meta", "Inventário de ativos"],
              ["Estruturas Meta", "Organização das estruturas de mídia"],
              ["Contas Google", "Inventário de contas de anúncios"],
              ["Campanhas Google", "Registro de campanhas"],
            ].map(([name, purpose]) => ({ id: name, cells: [name, purpose, "0"] }))}
            empty="Nenhum registro disponível." />
        )}
        {area === "acompanhamento" && (
          <OperationsTable label="Tarefas por responsável" columns={["Responsável", "Tarefas abertas", "Em revisão"]}
            rows={owners.map((owner) => {
              const ownedTasks = openTasks.filter((task) => task.owner === owner);
              return { id: owner, cells: [owner, String(ownedTasks.length), String(ownedTasks.filter((task) => task.status === "Em revisão").length)] };
            })}
            empty="Nenhuma tarefa atribuída neste contexto." />
        )}
        {area === "setup" && (
          <section aria-labelledby="estrutura-dr" className="space-y-3">
            <h2 id="estrutura-dr" className="font-heading text-ui-title">Estrutura do perfil</h2>
            <dl className="divide-y border-y text-sm">
              {[
                ["Perfil", "Direct Response"],
                ["Setores e esteiras", demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).map((id) => demoDrBoardIdentity(id, state.drBoardViews).name).join(", ")],
                ["Pessoas no cenário", Array.from(new Set(demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).map((task) => task.owner))).join(", ")],
                ["Status de exemplo", "A fazer, Em produção, Em revisão, Ajuste, Backlog e Concluída"],
                ["Configuração prevista", "Permissões, autonomia, taxonomia, modelos, metas e recorrências"],
              ].map(([label, value]) => (
                <div key={label} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr]">
                  <dt className="font-medium">{label}</dt>
                  <dd className="text-muted-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </AppPage>
    </>
  );
}
