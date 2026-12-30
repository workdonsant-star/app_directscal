"use client";

import { useRef, useState } from "react";
import { performanceAlerts } from "./performance-alert";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { ArrowUpRight, Clock3, Gauge, FilePenLine, ListChecks, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { testCapacitySchema, type Capacity } from "@/lib/contracts/work-overview";
import type { DemoDrStatusFlowPoint } from "@/lib/data/demo/demo-dr-offer-summary";
import { DemoDrStatusFlowChart, type DemoDrStatusFlowStatus } from "./demo/demo-dr-status-flow-chart";

type Assignment = { id: string; offerId?: string | null; owner?: string | null; status: string; pipeline: string };
type Props = {
  now: number;
  month: string;
  capacity: Capacity;
  saveCapacity?: (value: Capacity) => void | Promise<void>;
  production: Assignment[];
  traffic: Assignment[];
  history: (id: string) => { at: number; to: string }[];
  cost: (id: string) => number | undefined;
  board?: (id: "kickoff" | "copywriting" | "trafego") => string;
  flow: (ids: string[], ads: boolean) => { series: DemoDrStatusFlowPoint[]; statuses: DemoDrStatusFlowStatus[] };
};

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const day = 86_400_000;

function CapacitySettings({ month, capacity, save }: { month: string; capacity: Capacity; save: (value: Capacity) => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const popup = useRef<HTMLDivElement>(null);
  const [initialCapacity, setInitialCapacity] = useState(capacity);
  const [error, setError] = useState("");
  return (
    <Dialog open={open} onOpenChange={next => {
      if (busy) return;
      if (next) setInitialCapacity(capacity);
      setOpen(next);
      setError("");
    }}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Gauge aria-hidden /> Capacidade de teste
      </DialogTrigger>
      <DialogContent ref={popup} className="max-w-md" initialFocus={source => {
        const panel = popup.current;
        if (!panel) return true;
        // O foco agendado para o próximo quadro pode deslocar a digitação de Criativos para Ofertas.
        if (!panel.contains(document.activeElement)) {
          const target = source === "touch" ? panel : panel.querySelector("input");
          target?.focus({ preventScroll: true });
        }
        return false;
      }}>
        <DialogHeader>
          <DialogTitle>Capacidade de teste</DialogTitle>
          <DialogDescription>
            Quantas ofertas e quantos criativos a equipe consegue começar a testar em {monthLabel.format(new Date(month + "-01T12:00:00"))}?
            Cada item conta uma vez, no primeiro teste.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const parsed = testCapacitySchema.safeParse({
            offers: data.get("offers") ? Number(data.get("offers")) : undefined,
            creatives: data.get("creatives") ? Number(data.get("creatives")) : undefined,
          });
          if (!parsed.success) {
            setError("Use números inteiros maiores que zero ou deixe o campo vazio.");
            return;
          }
          if (busy) return;
          setBusy(true);
          try { await save(parsed.data); setOpen(false); }
          catch (e) { setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Não foi possível salvar a capacidade."); }
          finally { setBusy(false); }
        }}>
          <div className="grid grid-cols-2 gap-3">
            {(["offers", "creatives"] as const).map(key => (
              <label key={key} className="space-y-2 text-sm font-medium">
                <span>{key === "offers" ? "Ofertas" : "Criativos"}</span>
                <Input disabled={busy} type="number" min={1} step={1} name={key} defaultValue={initialCapacity[key]} placeholder="Sem plano" />
              </label>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            O ritmo considera os dias corridos já encerrados, com arredondamento para baixo. Deixe em branco para acompanhar só o volume.
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter><Button disabled={busy} type="submit">Salvar capacidade</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function capacityHint(count: number, limit: number, date: Date) {
  const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const expected = Math.floor(limit * (date.getDate() - 1) / days);
  const percent = count / limit * 100;
  const pace = count > limit ? "Acima do plano" : count === limit ? "Plano atingido"
    : count < expected ? "Abaixo do ritmo" : count > expected ? "Adiantado" : "No ritmo";
  return (
    <span className="grid gap-1.5">
      <span aria-hidden className="h-1 overflow-hidden rounded-full bg-foreground/10">
        <span className="block h-full rounded-full bg-foreground/70" style={{ width: Math.min(percent, 100) + "%" }} />
      </span>
      <span>{decimal.format(percent)}% da capacidade · {pace}</span>
    </span>
  );
}

export function monthlyTests({ now, traffic, history: events }: Pick<Props, "now" | "traffic" | "history">) {
  const date = new Date(now);
  const start = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  const firstTests = new Map<string, number>();
  let tested = 0;
  let validated = 0;
  let rejected = 0;
  for (const task of traffic) {
    const history = events(task.id).filter(event => event.at <= now);
    const test = history.find(event => event.to === "Em produção");
    if (test) {
      if (test.at >= start) tested++;
      if (task.offerId) firstTests.set(task.offerId, Math.min(firstTests.get(task.offerId) ?? Infinity, test.at));
    }
    const last = history.at(-1);
    if (last && last.at >= start) {
      if (last.to === "Concluída") validated++;
      if (last.to === "Ajuste") rejected++;
    }
  }
  const offers = [...firstTests].filter(([, at]) => at >= start);
  return { offers, tested, validated, rejected };
}

function Metric({ href, className, children }: { href?: string; className: string; children: React.ReactNode }) {
  return href ? <Link href={href} className={className}>{children}</Link>
    : <div className={className}>{children}</div>;
}

export function PerformancePanel({ now, month, capacity, saveCapacity, production, traffic, history: events, cost, board, flow }: Props) {
  const date = new Date(now);
  const { offers, tested, validated, rejected } = monthlyTests({ now, traffic, history: events });
  const durations = offers.flatMap(([id, at]) => {
    const entered = production.filter(task => task.offerId === id)
      .flatMap(task => events(task.id).slice(0, 1).map(event => event.at));
    const first = Math.min(...entered);
    return first <= at ? [(at - first) / day] : [];
  }).sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  const median = durations.length ? (durations[mid] + durations[Math.floor((durations.length - 1) / 2)]) / 2 : null;
  const costs = offers.map(([id]) => cost(id));
  const average = costs.length && costs.every(value => value !== undefined)
    ? costs.reduce<number>((sum, value) => sum + (value ?? 0), 0) / 100 / costs.length : null;
  const decisions = validated + rejected;
  const metrics = [
    { label: "Ofertas testadas", value: offers.length, limit: capacity.offers,
      hint: capacity.offers ? capacityHint(offers.length, capacity.offers, date) : "Sem capacidade definida", pipeline: "kickoff" },
    { label: "Criativos testados", value: tested, limit: capacity.creatives,
      hint: capacity.creatives ? capacityHint(tested, capacity.creatives, date) : "Sem capacidade definida", pipeline: "trafego" },
    { label: "Taxa de validação", value: decisions ? decimal.format(100 * validated / decisions) + "%" : "—",
      hint: decisions ? validated + " de " + decisions + " com decisão" : "Sem decisões", pipeline: "trafego" },
    { label: "Tempo até o primeiro teste", value: median === null ? "—" : decimal.format(median) + " dias",
      hint: "Mediana desde a 1ª tarefa", pipeline: "kickoff" },
    { label: "Custo por oferta testada", value: average === null ? "—" : money.format(average),
      hint: average === null ? "Sem rateio completo" : "Média do rateio mensal", pipeline: "kickoff" },
  ] as const;
  const actions = {
    analise: { icon: ListChecks, action: "Revise os resultados e registre a decisão." },
    fila: { icon: Clock3, action: "Defina a ordem dos próximos testes." },
    ajustes: { icon: FilePenLine, action: "Confira as correções antes da edição." },
  };
  const alerts = performanceAlerts.map(alert => ({
    ...alert, ...actions[alert.id],
    items: (alert.pipeline === "trafego" ? traffic : production)
      .filter(task => task.pipeline === alert.pipeline && task.status === alert.status),
  })).filter(alert => alert.items.length);
  return (
    <section className="min-w-0 space-y-6 tabular-nums" aria-label="Desempenho da operação">
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-ui-title">Desempenho da operação</h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground first-letter:uppercase">{monthLabel.format(now)}</span>
            {saveCapacity && <CapacitySettings key={month} month={month} capacity={capacity} save={saveCapacity} />}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {metrics.map(metric => (
            <Metric key={metric.label} href={board?.(metric.pipeline)}
              className={cn("row-span-3 grid grid-rows-subgrid gap-1 rounded-xl bg-card p-4", board && "group outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring")}>
              <span className="flex items-start justify-between gap-1 text-sm font-medium">
                {metric.label}{board && <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />}
              </span>
              <strong className="pt-2 font-heading text-2xl font-semibold tracking-tight">
                {metric.value}
                {"limit" in metric && metric.limit && (
                  <span className="text-base font-medium text-muted-foreground"> de {metric.limit}</span>
                )}
              </strong>
              <span className="text-xs text-muted-foreground">{metric.hint}</span>
            </Metric>
          ))}
        </div>
      </div>
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
        <Tabs defaultValue="traffic" className="min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-ui-title">Evolução nas esteiras</h2>
            <TabsList variant="selector" aria-label="Etapa da operação">
              <TabsTrigger value="traffic">Tráfego</TabsTrigger>
              <TabsTrigger value="production">Produção</TabsTrigger>
            </TabsList>
          </div>
          {(["traffic", "production"] as const).map(key => {
            const ads = key === "traffic";
            const ids = (ads ? traffic : production).map(task => task.id);
            const { series, statuses } = flow(ids, ads);
            return (
              <TabsContent key={key} value={key} className="min-w-0">
                {series.length ? <DemoDrStatusFlowChart variant={ads ? "bars" : "area"}
                  axisLabel={ads ? "Criativos" : "Tarefas"} series={series}
                  caption={ads ? "Criativos por fase do Tráfego a cada dia" : "Tarefas de Copywriting e Vídeo por fase a cada dia"}
                  statuses={statuses} /> : <p className="text-muted-foreground">Sem histórico nesta etapa.</p>}
              </TabsContent>
            );
          })}
        </Tabs>
        <section className="min-w-0 rounded-xl bg-card p-5">
          <h2 className="flex items-center gap-2 font-heading text-ui-title"><Sparkles aria-hidden className="size-4" />Pontos de atenção</h2>
          {!alerts.length && <p className="mt-4 text-sm text-muted-foreground">Sem pendências nas filas monitoradas.</p>}
          <div className="mt-2 divide-y">
            {alerts.map(({ id, title, items, icon: Icon, action, pipeline }) => (
              <Metric href={board && board(pipeline) + (board(pipeline).includes("?") ? "&" : "?") + "alerta=" + id} key={title} className={cn("flex items-start gap-3 py-4 text-sm last:pb-0", board && "group outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium group-hover:underline">{title} · {items.length}</p>
                  <p className="mt-1 text-muted-foreground">{action}</p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {[...new Set(items.map(item => item.owner || "Sem responsável"))].join(", ")}</p>
                </div>
                {board && <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
              </Metric>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
