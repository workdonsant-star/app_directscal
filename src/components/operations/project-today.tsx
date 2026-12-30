"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { MonthlyScore } from "./performance";
import { ProjectGuidance } from "@/components/operations/project-guidance";
import { TeamToday } from "@/components/operations/project-team";
import { SymbachLogo } from "@/components/symbach-logo";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { projectToday, todayRecorded, type ProjectToday } from "@/lib/contracts/project-today";
import { todaySummary, type TodaySummary } from "@/lib/project-today";
import { cn } from "@/lib/utils";

const endpoint = "/api/operations/overview";
const focus = "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const link = focus + " underline-offset-4 hover:underline";
const date = (value: string | null) => value ? value.split("-").reverse().join("/") : "Sem prazo";

async function load(scope: string, signal: AbortSignal, items?: TodaySummary["versions"]) {
  const response = await fetch(endpoint + (items ? "" : "?today=1"), {
    method: items ? "POST" : "GET", signal, cache: "no-store",
    headers: { "X-Agent-Scope": scope, ...(items && { "Content-Type": "application/json" }) },
    body: items && JSON.stringify({ action: "seen", items }),
  });
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
  return response.json();
}

function Sources({ entries }: { entries: TodaySummary["changes"] }) {
  return (
    <ul className="space-y-2 text-sm">
      {entries.map(entry => (
        <li key={entry.id} className="[overflow-wrap:anywhere]">
          <Link prefetch={false} className={cn(link, "font-medium")} href={entry.href}>{entry.title}</Link>
          <span className="text-muted-foreground"> · {entry.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function OfferRow({ row, format }: { row: TodaySummary["rows"][number]; format: Intl.DateTimeFormat }) {
  const [open, expand] = useState(false);
  const { items, stages, agreements, source, completed } = row;
  const id = "today-" + source.id;
  return (
    <Fragment>
      <TableRow aria-expanded={open}>
        <TableCell className="max-w-72 min-w-36 whitespace-normal">
          <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => expand(!open)}
            className={cn(focus, "flex min-h-8 cursor-pointer items-center gap-2 text-left font-medium [overflow-wrap:anywhere]")}>
            <ChevronRight aria-hidden className={cn("size-4 shrink-0", open && "rotate-90")} />{source.title}
          </button>
        </TableCell>
        <TableCell>
          <Link className={cn(link, "inline-flex min-h-8 items-center")} prefetch={false} href={source.href}>
            {source.phase ?? "Sem registro"}<span className="sr-only"> · Oferta {source.title}</span>
          </Link>
        </TableCell>
        <TableCell>
          <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => expand(!open)}
            className={cn(link, "min-h-8 cursor-pointer text-left")}>
            {items.length ? completed + " de " + items.length + (items.length === 1 ? " tarefa" : " tarefas") : "Sem tarefas"}
            {!!items.length && <progress aria-label={"Execução de " + source.title} value={completed} max={items.length}
              className="my-1 block h-1.5 w-full min-w-24 overflow-hidden rounded-sm [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary" />}
            {row.late && <span className="block text-xs text-destructive">Em atraso</span>}
            {row.blocked && <span className="block text-xs">Com bloqueio</span>}
            <span className="sr-only"> · Execução de {source.title}</span>
          </button>
        </TableCell>
        <TableCell>{date(source.deadline)}</TableCell>
        <TableCell>{items.length && completed === items.length ? "Tarefas concluídas"
          : row.estimate ? format.format(new Date(row.estimate)) : "Dados insuficientes"}</TableCell>
      </TableRow>
      {open && <TableRow id={id}>
        <TableCell colSpan={5} className="whitespace-normal">
          <div className="grid gap-5 py-2 pl-6 max-md:w-[calc(100vw-6rem)] md:grid-cols-[1fr_2fr]">
            <div className="space-y-2">
              <h3 className="font-semibold">Combinados de {source.title}</h3>
              {!agreements.length && <p className="text-muted-foreground">Nenhum combinado vinculado visível.</p>}
              {agreements.map(c => (
                <div key={c.id}>
                  <Link prefetch={false} className={link} href={c.href}>{c.title}</Link>
                  <p className="text-xs text-muted-foreground">{c.detail} · {date(c.deadline)}{c.late && " · Em atraso"}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {!stages.length && <p>Sem tarefas disponíveis para calcular a previsão.</p>}
              {stages.map(tasks => (
                <details key={tasks[0].pipelineId + tasks[0].stageId}>
                  <summary className={cn(focus, "cursor-pointer py-1 font-medium")}>{tasks[0].detail} · {tasks.length}</summary>
                  {tasks.some(t => t.forecast.reason === "insufficient_history") &&
                    <p className="pl-4 text-xs text-muted-foreground">Falta histórico comparável para prever algumas entregas.</p>}
                  <ul className="space-y-2 py-2 pl-4">
                    {tasks.map(task => (
                      <li key={task.id}>
                        <Link className={link} prefetch={false} href={task.href}>{task.title}</Link>
                        <p className="text-xs text-muted-foreground">{task.assignee ?? "Sem responsável"} · {date(task.deadline)} {task.dueTime}
                          {task.late && " · Em atraso"}{task.blocked && " · Bloqueada por dependência"}</p>
                        {(task.forecast.at || task.forecast.reason === "elapsed") && <p className="text-xs text-muted-foreground">
                          {task.forecast.at ? "Previsão · " + format.format(new Date(task.forecast.at)) : task.forecast.explanation}
                        </p>}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </div>
        </TableCell>
      </TableRow>}
    </Fragment>
  );
}

function TodayPanel({ data, scope, selected, firstName }: {
  firstName: string; data: ProjectToday; scope: string; selected: string;
}) {
  const [detail, select] = useState<string>();
  const summary = useMemo(() => todaySummary(data, selected), [data, selected]);
  const { rows, metrics, next, changes, first, actions, versions } = summary;
  const [failed, setFailed] = useState(false);
  const metric = metrics.find(m => m.title === detail);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(data.readAt));
  const format = new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  useEffect(() => {
    if (document.visibilityState !== "visible") return;
    const controller = new AbortController();
    const { signal } = controller;
    async function acknowledge() {
      for (let start = 0; start < versions.length; start += 1000) {
        if (document.visibilityState !== "visible" || signal.aborted) return;
        todayRecorded.parse(await load(scope, signal, versions.slice(start, start + 1000)));
      }
    }
    const frame = requestAnimationFrame(() => {
      acknowledge().catch(() => { if (!signal.aborted) setFailed(true); });
    });
    const stop = () => { cancelAnimationFrame(frame); controller.abort(); };
    document.addEventListener("visibilitychange", stop, { once: true });
    return () => { stop(); document.removeEventListener("visibilitychange", stop); };
  }, [scope, versions]);

  return (
    <div className="min-w-0 space-y-7 tabular-nums">
      <article aria-label="Mensagem do Symbach" className="flex max-w-3xl items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-background invert [&_img]:h-4" aria-hidden><SymbachLogo compact /></span>
          <div aria-live="polite" className="min-w-0 space-y-1.5 rounded-2xl rounded-tl-sm bg-muted/50 px-4 py-3 text-base text-pretty wrap-anywhere">
            <p className="text-sm font-bold">Symbach <time className="ml-1 text-ui-label font-normal text-muted-foreground" dateTime={data.readAt}>{time.replace(":", "h")}</time></p>
            <p>{!selected && firstName && <>Olá, {firstName}. </>}{next ? <>Próxima entrega · <Link className={cn(link, "font-medium")} href={next.href}>{next.title}</Link> em {date(next.deadline)}
              {next.dueTime && " às " + next.dueTime}{next.blocked && ". Há uma dependência em aberto"}.</>
              : "Nenhuma entrega com prazo futuro neste recorte."}</p>
            <p>{first ? "Esta é a primeira consulta." : changes.length ? "Há novidades desde sua última visita." : "Nenhuma mudança desde sua última visita."}</p>
          </div>
      </article>
      <section aria-labelledby="today-offers">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-ui-title" id="today-offers">Combinados</h2>
          <span className="text-ui-label text-muted-foreground">{rows.length} em acompanhamento</span>
        </div>
        {!rows.length ? <p className="text-sm text-muted-foreground">Nenhuma oferta disponível para acompanhar.</p> :
          <Table variant="operational" aria-label="Ofertas e combinados">
            <TableHeader><TableRow>{["Oferta", "Fase da oferta", "Execução", "Prazo da oferta", "Previsão"].map(title =>
              <TableHead key={title}>{title}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{rows.map(row => <OfferRow key={row.source.id} row={row} format={format} />)}</TableBody>
          </Table>}
      </section>
      <MonthlyScore offerId={selected} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section aria-labelledby="today-changes" className="space-y-3">
          <h2 className="text-ui-title" id="today-changes">Desde sua última visita</h2>
          {failed && <p role="alert">Não foi possível registrar esta visita. As novidades podem aparecer novamente.</p>}
          {changes.length ? <Sources entries={changes} /> :
            <p className="text-sm text-muted-foreground">{first ? "As alterações aparecerão após esta consulta." : "Nenhuma alteração visível."}</p>}
        </section>
        <section aria-labelledby="today-actions" className="space-y-3">
          <h2 className="text-ui-title" id="today-actions">Providências do Gestor</h2>
          <ul className="space-y-2 text-sm">
            {actions.map(({ task, kind }) => <li key={task.id + kind}>
              {kind === "created" ? "Criou a leva" : "Registrou uma atualização confirmada"} · <Link className={link} prefetch={false} href={task.href}>{task.title}</Link>
            </li>)}
          </ul>
          {!actions.length && <p className="text-sm text-muted-foreground">Nenhuma providência registrada neste recorte.</p>}
        </section>
      </div>
      <section aria-label="Indicadores" className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metrics.map(({ title, entries }) => (
            <button key={title} type="button" className={cn(focus, "group/metric cursor-pointer rounded-xl bg-card px-4 py-3 text-left hover:bg-muted")}
              aria-expanded={detail === title} onClick={() => select(detail === title ? undefined : title)}>
              <span className="block text-sm text-muted-foreground group-hover/metric:text-foreground">{title}</span>
              <span className="mt-1 block text-2xl font-semibold">{entries.length}</span>
            </button>
          ))}
        </div>
        {metric && <div className="space-y-2">
          <h3 className="font-medium">{metric.title}</h3>
          {metric.entries.length ? <Sources entries={metric.entries} /> : <p className="text-sm">Nenhum registro neste recorte.</p>}
        </div>}
      </section>
    </div>
  );
}

export function LeaderToday({ scope, initial, date, firstName }: { firstName: string; scope: string; initial: ProjectToday; date: string }) {
  const [data, setData] = useState<ProjectToday | null>(initial);
  const [selected, filter] = useState("");
  const [personal, showPersonal] = useState(false);
  useEffect(() => {
    let pending: AbortController | undefined;
    const refresh = () => {
      pending?.abort();
      if (document.visibilityState !== "visible") return;
      pending = new AbortController();
      const { signal } = pending;
      load(scope, signal).then(body => {
        if (!signal.aborted) setData(projectToday.parse(body));
      }).catch(() => { if (!signal.aborted) setData(null); });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("symbach:project-pilot", refresh);
    return () => {
      pending?.abort();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("symbach:project-pilot", refresh);
    };
  }, [scope]);
  if (!data) return <><AppPageHeader title="Hoje" /><p role="alert">Não foi possível atualizar Hoje. Confira seu acesso e recarregue a página.</p></>;
  const id = data.offers.some(row => row.offer.id === selected) ? selected : "";
  const options = [{ value: "", label: "Todas as ofertas" }, ...data.offers.map(({ offer }) => ({
    value: offer.id, label: offer.title + (offer.code ? " · " + offer.code : " · " + offer.pipeline),
  }))];
  return <div className="min-w-0 space-y-6">
    <AppPageHeader title="Hoje" description={<time className="text-ui-label">{date}</time>} actions={
        <Select value={id} items={options} onValueChange={value => { if (value !== null) filter(value); }}>
          <SelectTrigger aria-label="Filtrar por oferta" className="max-w-full sm:max-w-72"><SelectValue /></SelectTrigger>
          <SelectContent>{options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
    } />
    <TodayPanel firstName={firstName} data={data} scope={scope} selected={id} />
    <ProjectGuidance scope={scope} />
    <details onToggle={event => showPersonal(event.currentTarget.open)}>
      <summary className={cn(focus, "w-fit cursor-pointer py-2 text-sm font-medium")}>Minhas tarefas</summary>
      {personal && <TeamToday scope={scope} />}
    </details>
  </div>;
}
