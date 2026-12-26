"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Ellipsis } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { OfferDecisionCard, OfferPeopleTable, OfferField, OfferMetric } from "@/components/offer-details";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CommentText } from "./conversation";
import { statusId } from "./stages";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Table, TableHeader, TableRow, TableBody, TableHead, TableCell } from "@/components/ui/table";
import { DemoDrStatusFlowChart } from "@/components/demo/demo-dr-status-flow-chart";
import { formatDemoDrDuration as duration, useDemoDrNow } from "@/components/demo/demo-dr-lead-time";
import { DemoDrLeadTimeChart } from "@/components/demo/demo-dr-lead-time-chart";
import { itemDates } from "./dates";
import { demoDrLeadTimeWindow, buildDemoDrLeadTimeSeries, type DemoDrOfferTaskCost } from "@/lib/data/demo/demo-dr-offer-summary";
import type { WorkItem } from "@/lib/contracts/mappers";
import { allocateAdministrativeCosts } from "@/lib/data/cost-allocation";
import { workConversation, type WorkConversation } from "@/lib/contracts/work-comments";
import { request } from "./client";
import { Choice, editCommand, nameOf, priorities, type Person, type Pipeline } from "./controls";
import { changesSince, flow, readOverview } from "./performance";
import { matchingTemplate, workPath } from "./navigation";

const labels = [
  "Tarefas",
  "Lead time médio",
  "Custo administrativo",
  "Horas estimadas",
  "Custo médio por tarefa",
];
const money = (value: number) =>
  (value / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const back = workPath + "?quadro=kickoff";
type Overview = Awaited<ReturnType<typeof readOverview>>;
type Props = {
  decisionRevision: number;
  board: Pipeline;
  pipelines: Pipeline[];
  people: Person[];
  rows: WorkItem[];
  all: WorkItem[];
  busy: boolean;
  open: (item: WorkItem) => void;
  change: (commands: object[]) => void;
  detail: string | null;
};

function statistics(tasks: WorkItem[], people: Person[], now: number, data?: Overview) {
  const windows = tasks.flatMap((task): DemoDrOfferTaskCost[] => {
    const history = data?.histories.get(task.id);
    const event = history?.at(-1);
    if (!history || !event) return [];
    const completion = event.completed && history.findLast((entry, index) =>
      entry.completed && (!history[index - 1]?.completed || history[index - 1].to !== entry.to));
    const window = demoDrLeadTimeWindow({
      ...itemDates(task), done: event.completed,
      doneAt: task.completedAt ?? (completion ? new Date(completion.at).toISOString() : null),
    }, now);
    return [
      {
        id: task.id,
        title: task.title,
        owner: nameOf(people, task.assigneeId),
        leadWindow: window.kind === "ok" ? { start: window.start, end: window.end } : null,
        leadTimeMs: window.kind === "ok" ? window.end - window.start : window.kind === "nao-iniciada" ? 0 : null,
        pipeline: `est-${task.pipelineId.replaceAll("-", "")}`,
        status: event.completed ? "Concluída" : event.to,
        businessHours: 0,
        cost: 0,
      },
    ];
  });
  const elapsed = windows.reduce((sum, w) => sum + (w.leadTimeMs ?? 0), 0);
  return { windows, elapsed, measuredCount: windows.filter(w => w.leadTimeMs !== null).length };
}

function avatar(name: string) {
  return <Avatar size="sm" className="after:border-0" aria-hidden="true">
    <AvatarFallback className="font-medium text-foreground">
      {name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
    </AvatarFallback>
  </Avatar>;
}

export function Portfolio({ decisionRevision, pipelines, board, people, rows, all, open, change, busy, detail }: Props) {
  const now = useDemoDrNow();
  const month =
    now &&
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
    }).format(now);
  const [result, setResult] = useState<{ month: string; data?: Overview }>();
  useEffect(() => {
    if (!month || !board.id) return;
    let active = true;
    readOverview(month, new URLSearchParams({ pipelineId: board.id, ...(detail ? { offerId: detail } : {}) }))
      .then((data) => {
        if (active) setResult({ month, data });
      })
      .catch(() => {
        if (active) setResult({ month });
      });
    return () => {
      active = false;
    };
  }, [month, board.id, detail, decisionRevision, all]);
  const overview = result?.month === month ? result?.data : undefined;
  const intervals = overview?.sheet?.intervals.map((r) => ({
    id: r.task,
    owner: r.person,
    start: Date.parse(r.start + "Z"),
    end: Date.parse(r.end + "Z"),
  }));
  const hours =
    intervals && allocateAdministrativeCosts(intervals, undefined, (a, b) => (b - a) / 3600000).hours;
  const tasks = new Map<string, WorkItem[]>();
  for (const task of all) {
    if (!task.offerId || task.archived || task.kind !== "task" || task.pipelineId === board.id) continue;
    const group = tasks.get(task.offerId) ?? [];
    group.push(task);
    tasks.set(task.offerId, group);
  }
  function summary(offer: WorkItem) {
    const linked = tasks.get(offer.id) ?? [];
    const { windows, elapsed, measuredCount } = statistics(linked, people, now ?? 0, overview);
    const expense = overview?.costs?.complete ? overview.costs.byOffer.get(offer.id) : undefined;
    const measured = linked.filter((t) => hours?.has(t.id));
    const time = measured.reduce((sum, t) => sum + (hours?.get(t.id) ?? 0), 0);
    const metrics = [
      String(linked.length),
      measuredCount ? duration(elapsed / measuredCount) : "—",
      expense === undefined ? "—" : money(expense),
      hours ? time.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " h" : "—",
      expense === undefined || !measured.length ? "—" : money(expense / measured.length),
    ];
    const capacity = overview?.sheet?.capacityHours;
    return { metrics, linked, windows, share: capacity ? time / capacity : null };
  }
  const persons = [
    { id: "", title: "Sem responsável" },
    ...people.filter((p) => p.owner || board.participants[p.id]).map((p) => ({ id: p.id, title: p.name })),
  ];
  const offer = all.find(
    (o) => o.id === detail && o.pipelineId === board.id && o.kind === "offer" && !o.archived,
  );
  if (detail && !offer)
    return (
      <p>
        Oferta indisponível. <Link href={back}>Voltar para Ofertas</Link>
      </p>
    );
  if (offer) {
    const { metrics, linked, windows, share } = summary(offer);
    const sources = new Map(pipelines.map(pipeline => [pipeline.id, pipeline]));
    const byPerson = new Map<string, WorkItem[]>();
    const extraPeople = new Set<string>();
    for (const task of linked) {
      const id = task.assigneeId ?? "";
      const group = byPerson.get(id) ?? [];
      group.push(task);
      byPerson.set(id, group);
      for (const field of sources.get(task.pipelineId)?.properties ?? []) {
        if (field.type !== "person") continue;
        for (const person of task.properties[field.id] ?? []) extraPeople.add(person);
      }
    }
    const contributors = people.filter(person => extraPeople.has(person.id) && !byPerson.has(person.id));
    const persons = Array.from(byPerson, ([id, group]) => {
      const { elapsed, measuredCount } = statistics(group, people, now ?? 0, overview);
      let activeCount = 0, doneCount = 0;
      for (const task of group) {
        const source = sources.get(task.pipelineId);
        const stage = source?.stages.find(s => s.id === task.stageId);
        if (!stage) continue;
        const traffic = matchingTemplate(source?.title)?.id === "trafego";
        const status = statusId(stage.title, !!stage.completed, traffic);
        if (status === "Concluída") doneCount++;
        else if (status !== "A fazer" && status !== "Backlog" && !(traffic && status === "Ajuste")) activeCount++;
      }
      return { id, name: nameOf(people, id), taskCount: group.length, activeCount, doneCount,
        measuredCount, leadTimeMs: elapsed };
    }).sort((a,b) => b.taskCount - a.taskCount || a.name.localeCompare(b.name, "pt-BR"));
    const ids = new Set(linked.map(t=>t.id));
    const histories = (ads:boolean) => (ads ? overview?.traffic : overview?.production)
      ?.filter(t => ids.has(t.id) && (ads || ["copywriting","video"].includes(t.pipeline)))
      .map(t => overview?.histories.get(t.id) ?? []) ?? [];
    const media = histories(true);
    const production = histories(false);
    const series = (ads:boolean) => flow(ads ? media : production,ads,now ?? 0,"offer");
    const changes = (date:string) => !overview || !now ? null : [
      ...changesSince(media,true,Date.parse(date),now),
      ...changesSince(production,false,Date.parse(date),now),
    ].sort((a,b)=> Number(b.delta>0)-Number(a.delta>0) || Math.abs(b.delta)-Math.abs(a.delta));
    return (
      <div className="min-w-0 space-y-8">
        <AppPageHeader
          variant="cover"
          className="bg-linear-to-b from-muted/75 to-background pb-0"
          leading={
            <>
              <SidebarTrigger className="md:hidden" />
              <Breadcrumb className="mb-3">
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink render={<Link href={back} />}>Ofertas</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{offer.title}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </>
          }
          title={<OfferField field="title" value={offer.title} maxLength={200} disabled={busy}
            save={title => change([{ ...editCommand(offer), title }])} />}
          description={<OfferField field="description" value={offer.description} maxLength={20000} disabled={busy}
            save={description => change([{ ...editCommand(offer), description }])} />}
        />
        <section aria-label="Indicadores da oferta">
          <p className="mb-2 text-xs text-muted-foreground">
            Custos e horas estimados · {month ? month.split("-").reverse().join("/") : "—"}
            {share !== null && ` · ${share.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })} da capacidade mensal da equipe`}
          </p>
          <div className="flex flex-wrap gap-3">
            {labels.map((label, i) => <OfferMetric key={label} label={label} value={metrics[i]} />)}
          </div>
        </section>
        <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-10">
            {result && !overview && <p role="alert">Histórico indisponível. Atualize a página.</p>}
            <div className="grid gap-10 lg:grid-cols-2">
              <section aria-labelledby="offer-pipelines" className="min-w-0 space-y-4">
                <h2 id="offer-pipelines" className="font-heading text-ui-title">Comportamento nas esteiras</h2>
                {production.length ? <DemoDrStatusFlowChart {...series(false)} /> :
                  <p className="py-4 text-sm text-muted-foreground">Nenhuma tarefa desta oferta em Copywriting ou Vídeo.</p>}
              </section>
              <section aria-labelledby="offer-lead-time" className="min-w-0 space-y-4">
                <h2 id="offer-lead-time" className="font-heading text-ui-title">Lead time ao longo dos dias</h2>
                <DemoDrLeadTimeChart
                  initialsOnly
                  series={buildDemoDrLeadTimeSeries(windows, now ?? 0)}
                  people={[...new Set(persons.filter(p => p.measuredCount > 0).map(p => p.name))]}
                />
              </section>
            </div>
            <section aria-labelledby="offer-creatives" className="space-y-4">
              <h2 id="offer-creatives" className="font-heading text-ui-title">Criativos ao longo dos dias</h2>
              <DemoDrStatusFlowChart {...series(true)} variant="bars" axisLabel="Criativos"
                caption="Criativos da oferta em cada fase do Tráfego no fim de cada dia" />
            </section>
            <section aria-labelledby="offer-people" className="space-y-4">
              <h2 id="offer-people" className="font-heading text-ui-title">Pessoas na oferta</h2>
              {persons.length ? <div className="overflow-x-auto">
                <OfferPeopleTable persons={persons} now={now} avatar={avatar} />
              </div> : <p className="text-sm text-muted-foreground">Nenhuma tarefa atribuída nesta oferta.</p>}
              {contributors.length > 0 && <p className="text-xs text-muted-foreground">
                Também atuam pelas propriedades Pessoa: {contributors.map(p => p.name).join(", ")}.
              </p>}
            </section>
            <section className="space-y-2">
              <h2 className="font-heading text-ui-title">Tarefas</h2>
              {linked.map((task) => (
                <button
                  key={task.id}
                  className="block text-sm hover:underline"
                  disabled={busy}
                  onClick={() => open(task)}
                >
                  {task.title}
                </button>
              ))}
            </section>
          </div>
          <aside aria-labelledby="offer-decisions" className="min-w-0 space-y-4 self-start xl:sticky xl:top-4">
            <Button variant="outline" disabled={busy} onClick={() => open(offer)}>
              Editar oferta
            </Button>
            <Decisions
              key={decisionRevision}
              offer={offer}
              canDecide={board.role !== "member"}
              changes={changes}
              sources={sources}
              loading={busy}
              tasks={all}
              people={people}
              related={overview?.decisions ?? []}
              open={(id) => {
                const task = all.find((t) => t.id === id);
                if (task) open(task);
              }}
            />
          </aside>
        </div>
      </div>
    );
  }
  return (
    <>
      {result && !overview && <p role="alert">Histórico indisponível. Atualize a esteira.</p>}
      <Table
        variant="operational"
        aria-label="Ofertas"
        className="[&_thead_th]:h-11 [&_thead_th]:px-2 [&_tbody_td]:h-11 [&_tbody_td]:px-2 [&_tbody_td]:py-1"
      >
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-36 md:sticky md:left-0 md:z-20">Oferta</TableHead>
            <TableHead>Etapa</TableHead>
            <TableHead>Responsável</TableHead>
            <TableHead>Prioridade</TableHead>
            {labels.map((label) => (
              <TableHead key={label} className="max-w-32 text-right leading-tight whitespace-normal">
                {label}
              </TableHead>
            ))}
            <TableHead>
              <span className="sr-only">Ações</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((item) => {
            const patch = (fields: object) => change([{ ...editCommand(item), ...fields }]);
            return (
              <TableRow key={item.id}>
                <TableCell className="min-w-36 bg-background font-medium md:sticky md:left-0 md:z-20">
                  {item.kind === "offer" ? (
                    <Link className="hover:underline" href={back + "&oferta=" + item.id}>
                      {item.title}
                    </Link>
                  ) : (
                    <button onClick={() => open(item)}>{item.title}</button>
                  )}
                </TableCell>
                <TableCell>
                  <Choice
                    disabled={busy}
                    label={"Etapa de " + item.title}
                    items={board.stages}
                    value={item.stageId}
                    change={(stageId) => patch({ stageId })}
                  />
                </TableCell>
                <TableCell>
                  <Choice
                    disabled={busy}
                    label={"Responsável de " + item.title}
                    items={persons}
                    value={item.assigneeId ?? ""}
                    change={(id) => patch({ assigneeId: id || null })}
                  />
                </TableCell>
                <TableCell>
                  <Choice
                    disabled={busy}
                    label={"Prioridade de " + item.title}
                    items={[
                      { id: "", title: "Sem prioridade" },
                      ...priorities.map((title) => ({ id: title, title })),
                    ]}
                    value={item.priority ?? ""}
                    change={(v) => patch({ priority: v || null })}
                  />
                </TableCell>
                {summary(item).metrics.map((v, i) => (
                  <TableCell key={labels[i]} className="text-right tabular-nums">
                    {item.kind === "offer" ? v : "—"}
                  </TableCell>
                ))}
                <TableCell className="bg-background md:sticky md:right-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={"Editar " + item.title}
                    disabled={busy}
                    onClick={() => open(item)}
                  >
                    <Ellipsis />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={10}>Nenhuma oferta disponível.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </>
  );
}

function Decisions({
  tasks, canDecide, changes, sources, loading,
  offer,
  people,
  related,
  open,
}: {
  offer: WorkItem;
  people: Person[];
  changes: (date:string) => ReturnType<typeof changesSince> | null;
  tasks: WorkItem[];
  sources: Map<string, Pipeline>;
  loading: boolean;
  canDecide: boolean;
  related: Overview["decisions"];
  open: (id: string) => void;
}) {
  const [thread, setThread] = useState<WorkConversation>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const path = "comments?itemId=" + offer.id;
  useEffect(() => {
    let active = true;
    request(path)
      .then((result) => {
        if (active) setThread(workConversation.parse(result));
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [path]);
  const decisions =
    thread &&
    [...thread.comments.filter((c) => !c.deletedAt && c.body?.startsWith("[Decisão] ")), ...related].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  return (
    <section className="space-y-3 rounded-lg bg-muted/60 p-4">
      <div className="flex items-baseline gap-2">
        <h2 id="offer-decisions" className="font-heading text-ui-title">Decisões</h2>
        {decisions && <span className="text-sm text-muted-foreground tabular-nums">{decisions.length}</span>}
      </div>
      {canDecide && thread && (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const body = String(new FormData(form).get("body")).trim();
            if (!body || busy) return;
            setBusy(true);
            setError(false);
            try {
              setThread(
                workConversation.parse(
                  await request(path, "POST", { action: "create", body: "[Decisão] " + body }),
                ),
              );
              form.reset();
            } catch {
              setError(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <textarea
            className="w-full rounded-md border p-3 text-sm"
            aria-label="Decisão"
            name="body"
            placeholder="Registrar uma decisão"
            maxLength={4980}
            required
          />
          <Button disabled={busy} type="submit">
            Registrar decisão
          </Button>
        </form>
      )}
      {error && <p role="alert">Confira a conversa da oferta antes de tentar novamente.</p>}
      {decisions?.length === 0 && (
        <p className="text-sm text-muted-foreground">Nenhuma decisão registrada.</p>
      )}
      {!!decisions?.length && <ol className="space-y-4" aria-label="Decisões da oferta">
        {decisions.map(c => {
          const item = "itemId" in c ? tasks.find(task => task.id === c.itemId) : offer;
          const source = item && sources.get(item.pipelineId);
          const author = nameOf(people, c.authorId);
          const origin = item ? [item.title, source?.title].filter(Boolean).join(" · ") : "Tarefa indisponível";
          const participants = people.filter(p => p.owner || source?.participants[p.id]);
          return <li key={c.id}>
            <OfferDecisionCard author={author} avatar={avatar(author)} createdAt={c.createdAt} origin={origin}
              label={item === offer ? "Abrir oferta · " + offer.title : "Abrir tarefa · " + (item?.title ?? "indisponível")}
              disabled={!item || busy || loading} onOpen={() => item && open(item.id)}
              changes={changes(c.createdAt)?.map(({delta, label, unit, color}) => ({
                key: unit + label, delta, status: label, unit: [unit, unit + "s"], colorClass: color,
              })) ?? null}>
              <p className="mt-1 break-words whitespace-pre-wrap">
                <CommentText text={c.body?.slice(10)} participants={participants} />
              </p>
            </OfferDecisionCard>
          </li>;
        })}
      </ol>}
    </section>
  );
}
