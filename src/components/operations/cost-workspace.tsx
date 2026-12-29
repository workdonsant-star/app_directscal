"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight, SquarePen } from "lucide-react";
import { useAppRuntime } from "@/components/app-runtime";
import { AppPageHeader } from "@/components/app-page-header";
import { PeriodPicker } from "@/components/evolution-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { costSheet, costWorkspace, costWrite, type CostSheet, type CostWrite, type CostSources, type CostWorkspace as Workspace } from "@/lib/contracts/monthly-costs";
import { monthlyCosts } from "@/lib/data/monthly-costs";
import { Choice } from "./controls";
import { CostEntries, money, number } from "./cost-entries";
import { Productivity } from "./cost-productivity";

const blank = (month: string): CostSheet => ({ month, capacityHours: 0, expenses: [], options: [], intervals: [], productivity: null });
const currentMonth = () => new Date(Date.now() - 10800000).toISOString().slice(0, 7);
const monthName = (month: string) => new Date(month + "-01T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

function MonthPicker({ month, busy, load }: { month: string; busy: boolean; load: (month: string) => void }) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState(month);
  function move(offset: number) {
    const date = new Date(month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + offset);
    load(date.toISOString().slice(0, 7));
  }
  return <div className="flex items-center gap-1" role="group" aria-label="Mês de referência">
    <Button variant="ghost" size="icon" aria-label="Mês anterior" disabled={busy || month === "2000-01"} onClick={() => move(-1)}><ChevronLeft /></Button>
    <Popover open={open} onOpenChange={next => { if (next) select(month); setOpen(next); }}>
      <PopoverPrimitive.Trigger render={<Button variant="ghost" disabled={busy} className="gap-2 px-2 text-base" />}>
        <CalendarDays className="text-muted-foreground" aria-hidden /><span className="first-letter:uppercase">{monthName(month)}</span>
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" aria-label="Escolher mês" className="grid w-fit gap-3">
        <PeriodPicker label="referência" value={selected} change={select} />
        <Button disabled={busy} onClick={() => { setOpen(false); load(selected); }}>{selected === month ? "Recarregar mês" : "Abrir mês"}</Button>
      </PopoverContent>
    </Popover>
    <Button variant="ghost" size="icon" aria-label="Próximo mês" disabled={busy || month === "2099-12"} onClick={() => move(1)}><ChevronRight /></Button>
  </div>;
}

function MonthMetric({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return <Card className="gap-1 px-4 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:py-3">
    <p className="text-muted-foreground">{label}</p>
    <div className="flex min-h-8 items-center gap-2 text-xl font-semibold tracking-tight max-sm:col-start-2 max-sm:row-span-2 sm:text-2xl">{children}</div>
    <p className="text-muted-foreground max-sm:text-xs">{hint}</p>
  </Card>;
}

async function access(request: ReturnType<typeof useAppRuntime>["request"], month: string, write?: CostWrite) {
  const response = await request("/api/operations/costs" + (write ? "" : "?month=" + month), {
    method: write ? "PUT" : "GET", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(write),
  });
  if (response.status === 401 || response.status === 403) throw new Error("acesso");
  if (response.status === 409) throw new Error("conflito");
  if (response.status === 400) throw new Error("vínculos");
  if (!response.ok) throw new Error("indisponível");
  return costWorkspace.parse(await response.json());
}

export function CostWorkspace({ demo = false }: { demo?: boolean }) {
  const { request } = useAppRuntime();
  const [data, setData] = useState<Workspace>();
  const [sheet, setSheet] = useState<CostSheet>();
  const [history, setHistory] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [dialog, setDialog] = useState<"capacity" | "save">();
  const [tab, setTab] = useState("expenses");

  const receive = useCallback((result: Workspace, month: string, saved: boolean) => {
    const latest = result.versions[0];
    setData(result);
    setSheet(latest?.sheet ?? blank(month));
    setHistory("");
    setDialog(undefined);
    if (!saved) setTab(latest && (!demo || latest.sheet.intervals.length > 0) ? "allocation" : "expenses");
  }, [demo]);

  useEffect(() => {
    let active = true;
    const month = currentMonth();
    access(request, month).then(result => {
      if (active) receive(result, month, false);
    }).catch(() => {
      if (active) setError("Custos indisponíveis. Confira o acesso de dono.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [request, receive]);

  const previous = data?.versions.find(v => String(v.version) === history);
  const latest = data?.versions[0];
  const dirty = !!sheet && JSON.stringify(sheet) !== JSON.stringify(latest?.sheet ?? blank(sheet.month));
  const view = previous?.sheet ?? sheet;
  const sources = previous?.sources ?? data?.sources;
  const result = view && sources && monthlyCosts(view, sources);

  async function update(month: string, write?: CostWrite) {
    if (!write && dirty && !window.confirm("Descartar as alterações não salvas e abrir " + monthName(month) + "?")) return;
    setBusy(true);
    setError("");
    setReceipt("");
    try {
      const response = await access(request, month, write);
      receive(response, month, !!write);
      if (write) setReceipt("Mês salvo · versão " + response.versions[0].version);
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      if (code === "acesso") {
        setSheet(undefined);
        setData(undefined);
        setDialog(undefined);
        setError("Acesso indisponível. Apenas o dono pode consultar os custos.");
      } else if (code === "conflito") {
        setError("A versão mudou. Recarregue o mês pelo calendário para conferir a última versão.");
      } else if (code === "vínculos") {
        setError("Confira se os colaboradores, produtos e tarefas ainda estão disponíveis.");
      } else {
        setError(write ? "Não foi possível confirmar o salvamento. Tente novamente." : "Não foi possível abrir " + monthName(month) + ". Tente novamente.");
      }
    } finally { setBusy(false); }
  }

  function change(next: CostSheet) {
    setError("");
    setReceipt("");
    setSheet(next);
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sheet || previous || busy) return;
    const form = new FormData(event.currentTarget);
    const capacityHours = Number(form.get("capacity"));
    if (!costSheet.shape.capacityHours.safeParse(capacityHours).success) {
      return setError("Informe mais de zero e até 1.000.000 de horas disponíveis.");
    }
    const next = { ...sheet, capacityHours };
    if (dialog === "capacity") {
      change(next);
      setDialog(undefined);
      return;
    }
    const reason = String(form.get("reason")).trim();
    if (!reason) return setError("Descreva o motivo para identificar esta versão no histórico.");
    const write = costWrite.safeParse({ sheet: next, revision: latest?.version ?? 0, reason });
    if (!write.success) return setError("Revise os lançamentos do mês antes de salvar.");
    void update(next.month, write.data);
  }

  const locked = !!previous;
  const shared = { locked, change, primary: !dirty };
  const editCapacity = () => { setError(""); setDialog("capacity"); };
  return <>
    <AppPageHeader variant="cover" title="Custos e produtividade"
      description={demo ? "Simulação local. Use somente valores fictícios." : "Valores mensais restritos ao dono da empresa."}
      actions={view && !locked && <Button disabled={busy || (!dirty && !latest)} variant={dirty ? "default" : "outline"}
        onClick={() => { setError(""); setDialog("save"); }}>Salvar mês</Button>} />
    {error && !dialog && <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <p className="text-destructive">{error}</p>
      <Button variant="outline" disabled={busy} onClick={() => update(sheet?.month ?? currentMonth())}>Recarregar mês</Button>
    </div>}
    {!view && busy && <div role="status" className="space-y-4 py-3"><span className="sr-only">Carregando custos</span>
      <Skeleton className="h-8 w-56" /><Skeleton className="h-28 w-full" /><Skeleton className="h-8 w-1/2" /></div>}
    {view && data && sources && result && <div className="min-w-0 space-y-5 pt-2 text-sm tabular-nums" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthPicker month={view.month} busy={busy} load={update} />
        <div className="flex flex-wrap items-center gap-3">
          <span role="status" className="text-muted-foreground">
            {busy ? (dialog ? "Salvando…" : "Carregando mês…") : previous ? "Somente leitura" : dirty ? "Alterações não salvas" : receipt || (latest ? "Versão " + latest.version + " salva" : "Novo mês")}
          </span>
          {latest && <Choice disabled={busy} label="Histórico" value={history} change={setHistory}
            items={[{ id: "", title: "Histórico" }, ...data.versions.map(v => ({ id: String(v.version), title: "Versão " + v.version }))]} />}
          {previous && <Button disabled={busy} variant="outline" onClick={() => setHistory("")}>Voltar à edição</Button>}
        </div>
      </div>
      {previous && <p className="rounded-lg bg-muted px-4 py-3 wrap-anywhere">
        {new Date(previous.recordedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {previous.reason}
      </p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <MonthMetric label={result.complete ? "Custo administrativo" : "Subtotal parcial"}
          hint={!result.complete ? "Bônus pendente de apuração" : view.expenses.length === 1 ? "1 lançamento" : view.expenses.length + " lançamentos"}>
          {money(result.total)}
        </MonthMetric>
        <MonthMetric label="Horas trabalhadas" hint={!view.capacityHours ? "Tempo registrado nas tarefas"
          : result.used > view.capacityHours ? number(result.used - view.capacityHours) + " h acima da capacidade" : number(100 * result.used / view.capacityHours) + "% da capacidade"}>
          {number(result.used)} h
        </MonthMetric>
        <MonthMetric label="Capacidade da equipe" hint="Total de horas disponíveis no mês">
          {!!view.capacityHours && <span>{number(view.capacityHours)} h</span>}
          {!locked && (view.capacityHours
            ? <Button disabled={busy} variant="ghost" size="icon-sm" aria-label="Editar capacidade" onClick={editCapacity}><SquarePen /></Button>
            : <Button disabled={busy} variant="outline" size="sm" onClick={editCapacity}>Definir horas</Button>)}
        </MonthMetric>
      </div>
      <div inert={busy}>
        <Tabs value={tab} onValueChange={value => setTab(String(value))} className="min-w-0 gap-5">
          <TabsList variant="selector" aria-label="Custos e produtividade"
            className="max-w-full flex-wrap justify-start gap-y-1 group-data-horizontal/tabs:h-auto max-sm:gap-1 max-sm:[&>button]:px-1 [&>button[data-active]]:text-foreground">
            <TabsTrigger value="expenses">Custos</TabsTrigger>
            <TabsTrigger value="intervals">Horas</TabsTrigger>
            <TabsTrigger value="options">Produtos</TabsTrigger>
            <TabsTrigger value="allocation">Rateio</TabsTrigger>
            <TabsTrigger value="metrics">Produtividade</TabsTrigger>
          </TabsList>
          {(["expenses", "intervals", "options"] as const).map(kind => <TabsContent key={kind} value={kind}>
            <CostEntries {...shared} kind={kind} sheet={view} sources={sources} commercial={result.commercial} />
          </TabsContent>)}
          <TabsContent value="allocation">
            <Allocation sheet={view} sources={sources} result={result} locked={locked} editCapacity={editCapacity} showCosts={() => setTab("expenses")} />
          </TabsContent>
          <TabsContent value="metrics">
            <Productivity {...shared} sheet={view} editorial={sources.editorial} stats={result.productivity} />
          </TabsContent>
        </Tabs>
      </div>
      {dialog && !locked && <Dialog open onOpenChange={open => { if (!open && !busy) { setDialog(undefined); setError(""); } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto text-sm">
          <DialogHeader>
            <DialogTitle>{dialog === "save" ? "Salvar " + monthName(view.month) : "Capacidade da equipe"}</DialogTitle>
            <DialogDescription>{dialog === "save" ? "Confira as horas disponíveis e identifique esta versão no histórico." :
              "Some as horas disponíveis de toda a equipe em " + monthName(view.month) + ". Duas pessoas com 160 horas cada somam 320 horas."}</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={apply} onChange={() => setError("")}>
            <label className="grid gap-1.5 font-medium">Capacidade da equipe (h)
              <Input disabled={busy} type="number" step="any" name="capacity" defaultValue={view.capacityHours || ""} placeholder="Ex. 320" />
            </label>
            {dialog === "save" && <label className="grid gap-1.5 font-medium">Motivo do registro
              <Input disabled={busy} name="reason" maxLength={400} placeholder="Ex. Fechamento da folha" />
            </label>}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" disabled={busy} variant="outline" onClick={() => { setDialog(undefined); setError(""); }}>Cancelar</Button>
              <Button disabled={busy} type="submit">{busy ? "Salvando…" : dialog === "save" ? "Confirmar e salvar" : "Aplicar"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}
    </div>}
  </>;
}

function Allocation({ sheet, sources, result, locked, editCapacity, showCosts }: {
  sheet: CostSheet; sources: CostSources; result: ReturnType<typeof monthlyCosts>; locked: boolean;
  editCapacity: () => void; showCosts: () => void;
}) {
  if (!result.complete || !sheet.capacityHours) {
    return <div className="space-y-3 border-t py-6">
      <h2 className="font-heading text-lg font-bold">Rateio pendente</h2>
      <p>{result.complete ? "Defina a capacidade da equipe para distribuir os custos pelas horas trabalhadas." : "Falta o valor de um ou mais bônus para distribuir os custos."}</p>
      {!locked && <Button variant="outline" onClick={result.complete ? editCapacity : showCosts}>{result.complete ? "Informar capacidade" : "Revisar custos"}</Button>}
    </div>;
  }
  return <div className="space-y-4">
    <div>
      <h2 className="font-heading text-lg font-bold">Distribuição dos custos</h2>
      <p className="mt-1 text-muted-foreground">{number(result.used)} h utilizadas de {number(sheet.capacityHours)} h · Excedente {number(Math.max(0, result.used - sheet.capacityHours))} h</p>
    </div>
    <Table variant="operational" aria-label="Rateio por oferta">
      <TableHeader><TableRow><TableHead>Destino</TableHead><TableHead>Por venda, fora do rateio</TableHead><TableHead className="text-right">Custo alocado</TableHead></TableRow></TableHeader>
      <TableBody>
        {sources.offers.map(offer => <TableRow key={offer.id}>
          <TableCell className="whitespace-normal">{offer.name}</TableCell>
          <TableCell className="text-muted-foreground">{result.commercial.filter(o => o.product === offer.product).map(o =>
            <p key={o.level + ":" + o.units}>{o.level} · {o.units} un. · {o.profile === "afiliado" ? "CPA" : "Custo direto"} por venda · {o.perSale === null ? "Desconhecido" : money(o.perSale)}</p>)}</TableCell>
          <TableCell className="text-right">{money(result.byOffer.get(offer.id) ?? 0)}</TableCell>
        </TableRow>)}
        <TableRow><TableCell colSpan={2}>Trabalho sem oferta</TableCell><TableCell className="text-right">{money(result.byOffer.get(null) ?? 0)}</TableCell></TableRow>
        <TableRow><TableCell colSpan={2}>Saldo não atribuído</TableCell><TableCell className="text-right">{money(result.remaining ?? 0)}</TableCell></TableRow>
      </TableBody>
    </Table>
    <p className="font-medium">{money(result.allocated)} distribuídos + {money(result.remaining ?? 0)} de saldo = {money(result.total)}</p>
    <p className="text-muted-foreground">O tempo simultâneo da mesma pessoa é dividido entre as tarefas.</p>
  </div>;
}
