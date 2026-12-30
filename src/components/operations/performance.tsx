"use client";

import { useEffect, useState } from "react";
import { PerformancePanel, monthlyTests } from "@/components/performance-panel";
import { demoDrOfferChartClass } from "@/components/offer-chart-colors";
import { useDemoDrNow } from "@/components/demo/demo-dr-lead-time";
import { Button } from "@/components/ui/button";
import type { DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";
import { overviewSchema, portfolioSchema } from "@/lib/contracts/work-overview";
import { costWorkspace } from "@/lib/contracts/monthly-costs";
import { monthlyCosts } from "@/lib/data/monthly-costs";
import { request } from "./client";
import { matchingTemplate, workPath } from "./navigation";
import { dailyStages, productionStages, statusId, trafficStages } from "./stages";

type History = { completed: boolean; at: number; to: DemoDrStatus; archived: boolean }[];

export function changesSince(histories: History[], ads: boolean, at: number, now: number) {
  const changes = new Map<DemoDrStatus, number>();
  for (const history of histories) {
    const before = history.findLast(event=>event.at <= at);
    const after = history.findLast(event=>event.at <= now);
    if (before && !before.archived) changes.set(before.to,(changes.get(before.to) ?? 0)-1);
    if (after && !after.archived) changes.set(after.to,(changes.get(after.to) ?? 0)+1);
  }
  const labels = ads ? trafficStages : productionStages;
  return Array.from(changes,([id,delta])=>({
    delta, label: labels.find(title=>statusId(title,false,ads)===id) ?? id.slice(3),
    unit: ads ? "criativo" : "tarefa",
    color: demoDrOfferChartClass(ads ? "creative" : "production",id),
  })).filter(entry=>entry.delta);
}

export function flow(histories: History[], ads: boolean, now: number, scope: "overview" | "offer" = "overview") {
  const labels = new Map<DemoDrStatus, string>();
  for (const title of ads ? trafficStages : productionStages) labels.set(statusId(title, false, ads), title);
  const series = dailyStages(histories, now, scope);
  for (const point of series) {
    for (const id of Object.keys(point.counts) as DemoDrStatus[]) {
      if (!labels.has(id)) labels.set(id, id.slice(3));
    }
  }
  const statuses = Array.from(labels, ([id, name]) => ({
    id, name, colorClass: demoDrOfferChartClass(ads ? "creative" : "production", id),
  }));
  return { series, statuses };
}

function taskHistories(rows: ReturnType<typeof portfolioSchema.parse>["tasks"] | ReturnType<typeof overviewSchema.parse>["tasks"]) {
  const histories = new Map<string, History>();
  const tasks = rows.flatMap(row => {
    const pipeline = matchingTemplate(row.pipeline)?.id;

    const history = row.events.map(event => ({
      completed:event.completed, at: Date.parse(event.at), to: statusId(event.title, event.completed, pipeline === "trafego"), archived: event.archived,
    }));
    histories.set(row.id, history);
    if (!pipeline) return [];
    return [{ id: row.id, offerId: row.offerId, pipeline, owner: "owner" in row ? row.owner : null, status: history.at(-1)?.to ?? "" }];
  });
  return { histories, tasks };
}

export function MonthlyScore({ offerId }: { offerId: string }) {
  const now = useDemoDrNow();
  const date = new Date(now ?? 0);
  const month = now && [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0")].join("-");
  const [record, set] = useState<{ month: string; data?: ReturnType<typeof overviewSchema.parse> }>();
  useEffect(() => {
    if (!month) return;
    let current = true;
    request("overview?month=" + month).then(value => {
      if (current) set({ month, data: overviewSchema.parse(value) });
    }).catch(() => { if (current) set({ month }); });
    return () => { current = false; };
  }, [month]);
  if (!now || !record || record.month !== month) return <p role="status">Carregando placar…</p>;
  if (!record.data) return <p role="status">Placar indisponível.</p>;
  const { tasks, histories } = taskHistories(record.data.tasks);
  const { offers, tested, validated, rejected } = monthlyTests({
    now,
    traffic: tasks.filter(t => t.pipeline === "trafego" && (!offerId || t.offerId === offerId)),
    history: id => histories.get(id)?.filter(event => !event.archived) ?? [],
  });
  const capacity = offerId ? undefined : record.data.capacity;
  const scores = [
    { label: "Ofertas testadas", value: offers.length, target: capacity?.offers },
    { label: "Criativos testados", value: tested, target: capacity?.creatives },
    { label: "Criativos validados", value: validated, target: validated + rejected },
  ];
  return <section aria-labelledby="month-score">
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <h2 id="month-score" className="text-ui-title">Placar de {date.toLocaleDateString("pt-BR", { month: "long" })}</h2>
      <span className="text-ui-label text-muted-foreground">{offerId ? "Oferta selecionada" : "Resultados do mês"}</span>
    </div>
    <dl className="grid gap-5 border-y py-5 sm:grid-cols-3 sm:gap-10">
      {scores.map(({ label, value, target }, index) => <div key={label}>
        <dt className="text-sm font-medium">{label}</dt>
        <dd className="mt-1 text-2xl font-bold">{value}
          {!!target && <span className="text-sm font-normal text-muted-foreground"> / {target}</span>}
        </dd>
        <dd className="text-ui-label text-muted-foreground">
          {!!target && <progress aria-label={label} className="my-2 block h-1.5 w-full overflow-hidden rounded-sm [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary" value={Math.min(value, target)} max={target} />}
          {index === 2 ? "Entre os criativos com decisão" : offerId ? "No período" : target ? "Capacidade do mês" : "Sem capacidade definida"}
        </dd>
      </div>)}
    </dl>
  </section>;
}

export async function readOverview(month: string, portfolio?: URLSearchParams) {
  const data = portfolio ? { ...portfolioSchema.parse(await request("portfolio?" + portfolio)), revision:0, capacity:{} }
    : { ...overviewSchema.parse(await request("overview?month=" + month)), decisions:[] };
  const { histories, tasks } = taskHistories(data.tasks);
  let sheet: import("@/lib/contracts/monthly-costs").CostSheet | undefined;
  let costs: ReturnType<typeof monthlyCosts> | undefined;
  if (data.owner) {
    try {
      const workspace = costWorkspace.parse(await request("costs?month=" + month));
      sheet = workspace.versions[0]?.sheet;
      if (sheet) costs = monthlyCosts(sheet, workspace.sources);
    } catch { /* O rateio é opcional. */ }
  }
  return { decisions:data.decisions, owner: data.owner, revision: data.revision, capacity: data.capacity, histories, costs, sheet, traffic: tasks.filter(t => t.pipeline === "trafego"),
    production: tasks.filter(t => t.pipeline !== "trafego") };
}

export function WorkPerformance() {
  const now = useDemoDrNow();
  const date = new Date(now ?? 0);
  const month = now && [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0")].join("-");
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ month: string; data?: Awaited<ReturnType<typeof readOverview>> }>();
  useEffect(() => {
    if (!month) return;
    let active = true;
    readOverview(month).then(data => {
      if (active) setResult({ month, data });
    }).catch(() => { if (active) setResult({ month }); });
    return () => { active = false; };
  }, [month, attempt]);
  if (!now || !month || result?.month !== month) return <div role="status" className="h-96 rounded-xl bg-card" aria-label="Carregando indicadores" />;
  const data = result.data;
  if (!data) return <div role="alert">Não foi possível carregar os indicadores.
    <Button variant="ghost" onClick={() => { setResult(undefined); retry(attempt + 1); }}>Recarregar</Button>
  </div>;
  return <PerformancePanel now={now} month={month} production={data.production} traffic={data.traffic}
    capacity={data.capacity} saveCapacity={data.owner ? async capacity => {
      const saved = overviewSchema.parse(await request("overview", "PUT", { month, revision: data.revision, capacity }));
      setResult({ month, data: { ...data, capacity: saved.capacity, revision: saved.revision } });
    } : undefined}
    board={id => workPath + "?quadro=" + id}
    cost={id => data.costs?.complete ? data.costs.byOffer.get(id) : undefined}
    history={id => data.histories.get(id)?.filter(event => !event.archived) ?? []}
    flow={(ids, ads) => flow(ids.map(id => data.histories.get(id) ?? []), ads, now)}
  />;
}
