import { ArrowDownLeft, ArrowUpRight, CalendarDays, Wallet } from "lucide-react";

import { CashEmpty, dateLabel, dayLabel, money, monthLabel, monthShort } from "@/components/admin/finance/cash-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, addMonths, endOfMonth, type CashData } from "@/lib/finance/model";
import type { CashFlow } from "@/lib/finance/cash-flow";

function CashMetrics({ flow, month, onSettings }: { flow: CashFlow; month: string; onSettings: () => void }) {
  const { actual, balance, isForecast, hasStatement } = flow.month(month);
  const values = [
    {
      label: "Saldo de referência", amount: flow.referenceBalance, icon: Wallet,
      note: flow.referenceDate && flow.referenceBalance !== null ? `Em ${dateLabel(flow.referenceDate)}` : null,
    },
    { label: "Entradas realizadas", amount: hasStatement ? actual.incoming : null, icon: ArrowDownLeft, note: monthLabel(month) },
    { label: "Saídas realizadas", amount: hasStatement ? actual.outgoing : null, icon: ArrowUpRight, note: monthLabel(month) },
    {
      label: isForecast ? "Saldo previsto no mês" : "Saldo de fechamento", amount: balance, icon: CalendarDays,
      note: balance === null ? "Saldo indisponível" : `Em ${dateLabel(endOfMonth(month))}`,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {values.map(({ label, amount, note, icon: Icon }) => (
        <Card key={label} className="gap-2 border py-4">
          <CardContent className="flex h-full flex-col gap-2 px-4 sm:px-5">
            <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              {label}<Icon className="size-4 shrink-0" aria-hidden />
            </span>
            <p className="break-words font-heading text-ui-kpi tabular-nums xl:text-[length:clamp(1.5rem,2.6vw,2.5rem)]">{money(amount)}</p>
            {note ? <p className="text-xs text-muted-foreground">{note}</p> : (
              <button className="w-fit rounded text-xs text-muted-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring" type="button" onClick={onSettings}>Conferir saldo em Ajustes</button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function CashBalanceChart({ flow, month, onMonth }: { flow: CashFlow; month: string; onMonth: (month: string) => void }) {
  const values = Array.from({ length: 6 }, (_, index) => {
    const key = addMonths(`${month}-01`, index - 2).slice(0, 7);
    return { key, ...flow.month(key) };
  });
  const amounts = values.flatMap(({ balance }) => balance === null ? [] : [balance]);
  const low = Math.min(0, ...amounts);
  const high = Math.max(low === 0 ? 1 : 0, ...amounts);
  const scale = high - low;
  const zero = high / scale * 100;

  return (
    <Card className="min-w-0 border">
      <CardHeader className="px-5">
        <CardTitle><h2>Saldo por mês</h2></CardTitle>
        <CardDescription>Fechamento realizado e projeção de caixa</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 px-5">
        {amounts.length ? (
          <>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
              <div className="relative h-44 w-20 text-right text-xs text-muted-foreground tabular-nums sm:w-24">
                <span className="absolute top-0 right-0">{money(high)}</span>
                {low < 0 && high > 0 && <span className="absolute right-0 -translate-y-1/2" style={{ top: `${zero}%` }}>R$ 0</span>}
                <span className="absolute right-0 bottom-0">{money(low)}</span>
              </div>
              <div className="relative grid grid-cols-6">
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-44 border-y">
                  {low < 0 && high > 0 && <span className="absolute inset-x-0 border-b" style={{ top: `${zero}%` }} />}
                </div>
                {values.map(({ key, balance, isForecast }) => {
                  const height = balance === null ? 0 : Math.abs(balance) / scale * 100;
                  const fullLabel = `${monthLabel(key)}, ${balance === null ? "saldo indisponível" : `${money(balance)}, ${isForecast ? "previsto" : "realizado"}`}`;
                  return (
                    <button key={key} type="button" title={fullLabel} aria-label={fullLabel} aria-pressed={key === month}
                      onClick={() => onMonth(key)}
                      className="relative flex min-w-0 flex-col items-center gap-2 rounded text-xs text-muted-foreground outline-none aria-pressed:font-semibold aria-pressed:text-foreground hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
                      <span aria-hidden className="relative flex h-44 w-full justify-center">
                        {balance !== null ? (
                          <span className={`absolute w-2/5 rounded-sm ${isForecast ? "border border-dashed border-primary bg-primary/15" : "bg-foreground/75"}`}
                            style={{ top: `${balance === 0 ? Math.min(zero, 99) : balance > 0 ? zero - height : zero}%`, height: `max(2px, ${height}%)` }} />
                        ) : <span className="absolute top-1/2">—</span>}
                      </span>
                      <span aria-hidden>{monthShort(key)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-foreground/75" /> Realizado</span>
              <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm border border-dashed border-primary bg-primary/15" /> Previsto</span>
            </div>
          </>
        ) : <p className="grid min-h-44 place-items-center text-center text-sm text-muted-foreground">O histórico de saldo aparece após a conciliação.</p>}
      </CardContent>
    </Card>
  );
}

function CashCategories({ flow, month }: { flow: CashFlow; month: string }) {
  const totals = new Map<string, number>();
  for (const item of flow.realized(`${month}-01`, endOfMonth(month))) {
    if (item.amount < 0) totals.set(item.category, (totals.get(item.category) ?? 0) - item.amount);
  }
  const rows = [...totals].sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((sum, [, value]) => sum + value, 0);
  const visible = rows.slice(0, 5);
  if (rows.length > 5) visible.push(["Demais categorias", rows.slice(5).reduce((sum, [, value]) => sum + value, 0)]);

  return (
    <Card className="min-w-0 border">
      <CardHeader className="px-5">
        <CardTitle><h2>Saídas por categoria</h2></CardTitle>
        <CardDescription className="first-letter:uppercase">{monthLabel(month)}</CardDescription>
      </CardHeader>
      <CardContent className="px-5">
        {visible.length ? (
          <ul className="grid gap-3">
            {visible.map(([category, value], index) => (
              <li key={index} className="grid gap-1.5">
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="break-all text-muted-foreground">{category}</span><span className="tabular-nums">{money(value)}</span>
                </div>
                <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-foreground/55" style={{ width: `${value / total * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="grid min-h-44 place-items-center text-center text-sm text-muted-foreground">Nenhuma saída importada neste mês.</p>}
      </CardContent>
    </Card>
  );
}

export function CashOverview({ data, flow, month, today, onMonth, onTab }: {
  data: CashData; flow: CashFlow; month: string; today: string;
  onMonth: (month: string) => void; onTab: (tab: "planning" | "settings") => void;
}) {
  const next = flow.projected(today, addDays(today, 29));
  const selected = flow.month(month);
  const latestDate = flow.latest && flow.latest < today ? dateLabel(flow.latest) : null;

  return (
    <div className="grid gap-6">
      <CashMetrics flow={flow} month={month} onSettings={() => onTab("settings")} />
      {(latestDate || !selected.completeStatement) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {latestDate && <p>Último extrato cobre até {latestDate}.</p>}
          {!selected.completeStatement && (
            <p>{selected.hasStatement ? "Cobertura parcial no mês selecionado." : "Nenhum extrato cobre o mês selecionado."}</p>
          )}
        </div>
      )}
      {selected.balance !== null && selected.balance < data.settings.reserve && (
        <p className="text-sm text-destructive">O saldo de fechamento está abaixo da reserva mínima de {money(data.settings.reserve)}.</p>
      )}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <CashBalanceChart flow={flow} month={month} onMonth={onMonth} />
        <CashCategories flow={flow} month={month} />
      </div>
      <section className="grid gap-3" aria-labelledby="cash-next-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="cash-next-title" className="font-heading text-ui-title">Próximos compromissos</h2>
            <p className="text-sm text-muted-foreground">Previsões dos próximos 30 dias</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => onTab("planning")}>Ver planejamento</Button>
        </div>
        {next.length ? (
          <Table variant="operational">
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead>Categoria</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
            <TableBody>
              {next.slice(0, 6).map((item) => (
                <TableRow key={`${item.id}:${item.date}`}><TableCell className="tabular-nums">{dayLabel(item.date)}</TableCell>
                  <TableCell className="whitespace-normal">{item.description}</TableCell><TableCell>{item.category}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(item.amount, true)}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
        ) : <CashEmpty title="Nenhuma previsão no período" />}
      </section>
    </div>
  );
}
