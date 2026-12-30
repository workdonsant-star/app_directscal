"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProjectScope } from "@/components/operations/project-conversation";
import { personalReports, type PersonalReports } from "@/lib/contracts/project-reports";
import { periodLabel, punctuality, reportMetrics, type PersonalTask } from "@/lib/project-reports";
import { taskLink } from "@/lib/project-team";

const endpoint = "/api/operations/agents/reports";

export function ProfileReports() {
  const scope = useProjectScope();
  const params = useSearchParams();
  const selected = params.get("relatorio");
  return scope ? <ReportViewer key={scope + selected} scope={scope} id={selected} /> : null;
}

function choose(id?: string) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("relatorio", id);
  else url.searchParams.delete("relatorio");
  window.history.replaceState(null, "", url);
}

function ReportViewer({ scope, id }: { scope: string; id: string | null }) {
  const [data, setData] = useState<PersonalReports>();
  const region = useRef<HTMLElement>(null);
  const positioned = useRef(false);
  const [attempt, retry] = useState(0);
  const [error, warn] = useState("");
  useEffect(() => {
    let controller: AbortController;
    async function refresh() {
      controller?.abort();
      if (document.hidden) return;
      controller = new AbortController();
      const { signal } = controller;
      try {
        const response = await fetch(endpoint + (id === null ? "" : "?id=" + encodeURIComponent(id)), {
          headers: { "X-Agent-Scope": scope }, cache: "no-store", signal,
        });
        if (signal.aborted) return;
        if ([400, 401, 403, 409].includes(response.status)) {
          setData(undefined);
          warn("Relatório indisponível para esta conta. Confira a empresa e a sessão.");
          return;
        }
        if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
        const next = personalReports.parse(await response.json());
        if (signal.aborted) return;
        if (id !== null && next.selected !== id.toLowerCase()) throw new Error();
        setData(next);
        warn("");
      } catch {
        if (signal.aborted) return;
        setData(undefined);
        warn("Não foi possível consultar seus relatórios.");
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [scope, id, attempt]);

  useEffect(() => {
    if (id === null || positioned.current || (!data && !error)) return;
    const frame = requestAnimationFrame(() => {
      const target = region.current?.querySelector<HTMLElement>('[role="combobox"], [role="alert"] button');
      const focus = document.activeElement;
      if (focus === document.body || focus === null || region.current?.contains(focus)) {
        target?.focus({ preventScroll: true });
        region.current?.scrollIntoView({ block: "start" });
      }
      positioned.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [data, error, id]);

  const options = data?.periods.map(period => ({ value: period.id, label: periodLabel(period) })) ?? [];
  const active = data?.periods.find(period => period.id === data.selected);
  return <Card className="min-w-0">
    <CardContent>
      <section ref={region} aria-label="Meus relatórios" className="scroll-m-6 space-y-5 text-sm tabular-nums">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-ui-title">Meus relatórios</h2>
            <p className="mt-1 text-muted-foreground">Só você pode consultar seus resultados.</p>
          </div>
          {active && <Select items={options} value={active.id} onValueChange={value => { if (value) choose(value); }}>
            <SelectTrigger aria-label="Período do relatório" className="max-w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{options.map(option =>
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
          </Select>}
        </div>
        {error ? <div className="space-y-2" role="alert">
          <p>{error}</p>
          <Button variant="secondary" size="sm" onClick={() => { warn(""); retry(n => n + 1); }}>Tentar novamente</Button>
          {id !== null && <Button size="sm" variant="ghost" onClick={() => choose()}>Ver meus relatórios</Button>}
        </div> : !data ? <p role="status">Consultando períodos…</p> : !active ?
          <p>Aguardando a primeira apuração semanal e mensal.</p> :
          <Results data={data} period={active} />}
      </section>
    </CardContent>
  </Card>;
}

function Results({ data, period }: { data: PersonalReports; period: PersonalReports["periods"][number] }) {
  const current = data.tasks.filter(task => !task.previous);
  const prior = data.tasks.filter(task => task.previous);
  const metrics = reportMetrics(current);
  const previous = reportMetrics(prior);
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: period.timeZone, dateStyle: "short" });
  const reference = period.kind === "week" ? "semana anterior" : "mês anterior";
  const indicators = [
    ["Entregas", metrics.deliveries, previous.deliveries],
    ["No prazo", metrics.measured ? metrics.onTime + " de " + metrics.measured : "—", previous.measured ? previous.onTime + " de " + previous.measured : "—"],
    ["Ajustes", metrics.adjustments, previous.adjustments],
    ["Com retrabalho", metrics.reworked, previous.reworked],
  ];
  function sources(tasks: PersonalTask[], label: string) {
    return tasks.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer rounded-sm font-medium focus-visible:ring-2 focus-visible:ring-ring">
        {label} ({tasks.length})
      </summary>
      <ul className="mt-3 grid gap-3">
        {tasks.map(task => <li key={task.id} className="flex flex-wrap justify-between gap-x-3">
          <Link prefetch={false} href={taskLink(task)} className="rounded-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            {task.title}
          </Link>
          <span className="text-muted-foreground">
            {task.deliveredAt && date.format(new Date(task.deliveredAt)) + " · "}{punctuality(task)}
            {task.adjustments > 0 && " · " + task.adjustments + (task.adjustments === 1 ? " ajuste" : " ajustes")}
          </span>
        </li>)}
      </ul>
    </details>;
  }
  return <>
    {!metrics.sample ? <p>Sem entregas ou ajustes acessíveis neste período.</p> : <>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {indicators.map(([label, value, old]) => <div key={label} className="space-y-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-xl font-medium">{value}</dd>
          {previous.sample > 0 && <dd className="text-xs text-muted-foreground">{old} · {reference}</dd>}
        </div>)}
      </dl>
      <div className="max-w-prose space-y-1 text-muted-foreground">
        <p>Amostra de {metrics.sample} {metrics.sample === 1 ? "tarefa" : "tarefas"}. Cada entrega conta uma vez.
          {" "}O retrabalho considera as entregas concluídas após um ajuste no mesmo período.</p>
        {!metrics.measured && <p>Faltam entregas com prazo para avaliar a pontualidade.</p>}
        {!previous.sample && <p>Faltam registros no período anterior para comparar.</p>}
      </div>
    </>}
    {sources(current, "Tarefas do período")}
    {sources(prior, "Tarefas do período anterior")}
  </>;
}
