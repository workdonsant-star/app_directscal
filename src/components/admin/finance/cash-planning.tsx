import { useId, useState, type FormEvent } from "react";
import { Plus, SquarePen, Trash2 } from "lucide-react";

import { amountInput, CashEmpty, CashError, CashField, CashPagination, CategoryOptions, dateLabel, money, type SaveCash } from "@/components/admin/finance/cash-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { simulateCashPlan, type CashFlow } from "@/lib/finance/cash-flow";
import { cashPlan, parseCents, UNCATEGORIZED, type CashData, type CashPlan } from "@/lib/finance/model";

const scheduleLabels = { once: "Avulso", recurring: "Recorrente", installments: "Parcelado" };
type Schedule = keyof typeof scheduleLabels;

function scheduleOf(plan: CashPlan): Schedule {
  if (plan.occurrences === 1) return "once";
  return plan.occurrences === null ? "recurring" : "installments";
}

function scheduleLabel(plan: CashPlan) {
  const type = scheduleOf(plan);
  if (type === "installments") return `${plan.occurrences} parcelas`;
  if (type === "recurring" && plan.interval > 1) return `A cada ${plan.interval} meses`;
  return type === "recurring" ? "Mensal" : "Avulso";
}

function PlanEditor({ plan, data, today, saving, save, onClose }: {
  plan: CashPlan | null; data: CashData; today: string; saving: boolean; save: SaveCash; onClose: () => void;
}) {
  const id = useId();
  const [schedule, setSchedule] = useState<Schedule>(plan ? scheduleOf(plan) : "once");
  const [direction, setDirection] = useState(plan && plan.amount > 0 ? "incoming" : "outgoing");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    const value = parseCents(String(input.get("amount")));
    const result = cashPlan.safeParse({
      id: plan?.id ?? crypto.randomUUID(),
      description: input.get("description"),
      category: String(input.get("category")).trim() || UNCATEGORIZED,
      amount: value !== null && value > 0 ? value * (direction === "incoming" ? 1 : -1) : null,
      firstDate: input.get("firstDate"),
      interval: schedule === "recurring" ? Number(input.get("interval")) : 1,
      occurrences: schedule === "once" ? 1 : schedule === "installments" ? Number(input.get("occurrences")) : null,
      endDate: schedule === "recurring" ? input.get("endDate") || null : null,
    });
    if (!result.success) {
      setError("Confira o valor positivo e as datas da previsão. O término deve ser igual ou posterior ao início.");
      return;
    }
    setError("");
    const saved = await save((current) => {
      if (plan && !current.plans.some((item) => item.id === plan.id)) throw new Error("A previsão foi removida.");
      return { ...current, plans: [...current.plans.filter((item) => item.id !== result.data.id), result.data] };
    }, plan ? "Previsão atualizada." : "Previsão cadastrada.", setError);
    if (saved) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90svh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{plan ? "Editar previsão" : "Nova previsão"}</DialogTitle>
          <DialogDescription>Previsões entram no fluxo após a data de referência do caixa.</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <CashField id={`${id}-description`} label="Descrição">
            <Input name="description" id={`${id}-description`} required maxLength={120} defaultValue={plan?.description} />
          </CashField>
          <div className="grid gap-3 sm:grid-cols-2">
            <CashField id={`${id}-direction`} label="Movimentação">
              <Select value={direction} onValueChange={(value) => { if (value) setDirection(value); }}>
                <SelectTrigger id={`${id}-direction`}><SelectValue>{direction === "incoming" ? "Entrada" : "Saída"}</SelectValue></SelectTrigger>
                <SelectContent><SelectItem value="incoming">Entrada</SelectItem><SelectItem value="outgoing">Saída</SelectItem></SelectContent>
              </Select>
            </CashField>
            <CashField id={`${id}-schedule`} label="Frequência">
              <Select value={schedule} onValueChange={(value) => { if (value) setSchedule(value); }}>
                <SelectTrigger id={`${id}-schedule`}><SelectValue>{scheduleLabels[schedule]}</SelectValue></SelectTrigger>
                <SelectContent>
                  {(["once", "recurring", "installments"] as const).map((value) => <SelectItem key={value} value={value}>{scheduleLabels[value]}</SelectItem>)}
                </SelectContent>
              </Select>
            </CashField>
            <CashField id={`${id}-amount`} label={schedule === "installments" ? "Valor por parcela (R$)" : "Valor (R$)"}>
              <Input id={`${id}-amount`} name="amount" inputMode="decimal" required placeholder="0,00" defaultValue={plan ? amountInput(Math.abs(plan.amount)) : ""} />
            </CashField>
            <CashField id={`${id}-date`} label={schedule === "once" ? "Data" : "Primeiro vencimento"}>
              <Input id={`${id}-date`} name="firstDate" type="date" required defaultValue={plan?.firstDate ?? today} />
            </CashField>
            {schedule === "installments" && (
              <CashField id={`${id}-occurrences`} label="Número de parcelas">
                <Input id={`${id}-occurrences`} name="occurrences" type="number" min={2} max={360} step={1} required defaultValue={plan?.occurrences && plan.occurrences > 1 ? plan.occurrences : 2} />
              </CashField>
            )}
            {schedule === "recurring" && (
              <>
                <CashField id={`${id}-interval`} label="Intervalo em meses">
                  <Input id={`${id}-interval`} name="interval" type="number" min={1} max={12} step={1} required defaultValue={plan?.interval ?? 1} />
                </CashField>
                <CashField id={`${id}-end`} label="Encerramento opcional">
                  <Input id={`${id}-end`} name="endDate" type="date" defaultValue={plan?.endDate ?? ""} />
                </CashField>
              </>
            )}
          </div>
          <CashField id={`${id}-category`} label="Categoria">
            <Input id={`${id}-category`} name="category" list={`${id}-categories`} maxLength={60} defaultValue={plan?.category ?? ""} placeholder={UNCATEGORIZED} />
            <CategoryOptions id={`${id}-categories`} data={data} />
          </CashField>
          <CashError>{error}</CashError>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" disabled={saving} />}>Cancelar</DialogClose>
            <Button type="submit" disabled={saving}>Salvar previsão</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PlanSimulation({ data, today, start }: { data: CashData; today: string; start: string }) {
  const earliest = start > today ? start : today;
  const id = useId();
  const [scenario, setScenario] = useState<CashPlan | null>(null);
  const [error, setError] = useState("");
  const result = scenario ? simulateCashPlan(data, scenario, today) : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    const amount = parseCents(String(input.get("amount")));
    const firstDate = String(input.get("firstDate"));
    const plan = cashPlan.safeParse({
      id: "simulation",
      description: "Cenário",
      amount: amount !== null && amount > 0 ? -amount : null,
      category: UNCATEGORIZED,
      firstDate,
      interval: 1,
      occurrences: Number(input.get("count")),
      endDate: null,
    });
    if (!plan.success || firstDate < earliest) {
      setError("Informe um valor positivo, o número de parcelas e uma data futura válida.");
      setScenario(null);
      return;
    }
    setError("");
    setScenario(plan.data);
  }

  return (
    <Dialog onOpenChange={(open) => { if (!open) { setScenario(null); setError(""); } }}>
      <DialogTrigger render={<Button variant="outline" />}>Simular despesa</DialogTrigger>
      <DialogContent className="max-h-[90svh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>Simular despesa</DialogTitle><DialogDescription>Compare o saldo previsto com uma nova saída parcelada.</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={submit} onChange={() => { setScenario(null); setError(""); }}>
          <div className="grid gap-3 sm:grid-cols-3">
            <CashField id={`${id}-amount`} label="Valor da parcela (R$)">
              <Input id={`${id}-amount`} name="amount" inputMode="decimal" placeholder="0,00" required />
            </CashField>
            <CashField id={`${id}-count`} label="Parcelas">
              <Input id={`${id}-count`} name="count" type="number" min={1} max={36} defaultValue={1} required />
            </CashField>
            <CashField id={`${id}-first`} label="Primeiro vencimento">
              <Input id={`${id}-first`} name="firstDate" type="date" min={earliest} defaultValue={earliest} required />
            </CashField>
          </div>
          <CashError>{error}</CashError>
          {result && (
            <div aria-live="polite" className="grid gap-2 rounded-lg border bg-muted/40 p-4 text-sm">
              <p>Última parcela em <span className="tabular-nums">{dateLabel(result.last)}</span>.</p>
              {result.lowest ? (
                <>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 tabular-nums">
                    <dt className="text-muted-foreground">Saldo base na data final</dt><dd>{money(result.baseline)}</dd>
                    <dt className="text-muted-foreground">Saldo com a despesa</dt><dd>{money(result.closing)}</dd>
                    <dt className="text-muted-foreground">Menor saldo em {dateLabel(result.lowest.date)}</dt><dd>{money(result.lowest.amount)}</dd>
                  </dl>
                  <p className={result.lowest.amount < data.settings.reserve ? "text-destructive" : "text-muted-foreground"}>
                    {result.lowest.amount < data.settings.reserve ? "Abaixo" : "Dentro"} da reserva mínima de {money(data.settings.reserve)}.
                  </p>
                </>
              ) : <p className="text-muted-foreground">Informe um saldo conciliado em Ajustes para estimar o impacto no caixa.</p>}
            </div>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>Fechar</DialogClose>
            <Button type="submit">Calcular cenário</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const PAGE_SIZE = 15;

export function CashPlanning({ data, flow, today, saving, save }: {
  data: CashData; flow: CashFlow; today: string; saving: boolean; save: SaveCash;
}) {
  const [editing, setEditing] = useState<CashPlan | "new" | null>(null);
  const [removalError, setRemovalError] = useState("");
  const [removing, setRemoving] = useState<CashPlan | null>(null);
  const [page, setPage] = useState(0);
  const plans = [...data.plans].sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.description.localeCompare(b.description));
  const safePage = Math.min(page, Math.max(0, Math.ceil(plans.length / PAGE_SIZE) - 1));

  return (
    <section className="grid gap-5" aria-labelledby="cash-plan-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="cash-plan-title" className="font-heading text-ui-title">Contas e previsões</h2>
          <p className="text-sm text-muted-foreground">Cadastre entradas, saídas recorrentes e parcelas.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PlanSimulation data={data} today={today} start={flow.forecastStart} />
          <Button variant="outline" onClick={() => setEditing("new")}><Plus data-icon="inline-start" aria-hidden /> Nova previsão</Button>
        </div>
      </div>
      <Card className="border">
        <CardHeader><CardTitle>Início da projeção</CardTitle><CardDescription className="tabular-nums">{dateLabel(flow.forecastStart)}</CardDescription></CardHeader>
        <CardContent className="text-muted-foreground">Ao importar um extrato mais recente, as movimentações do banco passam a compor o realizado e o início da projeção avança.</CardContent>
      </Card>
      {plans.length ? (
        <>
          <Table variant="operational" className="min-w-[680px]">
            <TableHeader><TableRow>
              <TableHead>Descrição</TableHead><TableHead>Categoria</TableHead><TableHead>Início</TableHead><TableHead>Frequência</TableHead>
              <TableHead className="text-right">Valor</TableHead><TableHead className="w-24"><span className="sr-only">Ações</span></TableHead>
            </TableRow></TableHeader>
            <TableBody>{plans.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map((item) => (
              <TableRow key={item.id}>
                <TableCell className="max-w-md whitespace-normal break-words font-medium">{item.description}</TableCell>
                <TableCell className="text-muted-foreground">{item.category}</TableCell>
                <TableCell className="tabular-nums">{dateLabel(item.firstDate)}</TableCell>
                <TableCell>{scheduleLabel(item)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(item.amount, true)}</TableCell>
                <TableCell><div className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Editar ${item.description}`} onClick={() => setEditing(item)}><SquarePen aria-hidden /></Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${item.description}`} onClick={() => { setRemovalError(""); setRemoving(item); }}><Trash2 aria-hidden /></Button>
                </div></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
          <CashPagination count={plans.length} size={PAGE_SIZE} page={safePage} onChange={setPage} />
        </>
      ) : <CashEmpty title="Nenhuma previsão cadastrada">Adicione um compromisso para projetar o caixa.</CashEmpty>}
      {editing && <PlanEditor key={editing === "new" ? "new" : editing.id} plan={editing === "new" ? null : editing}
        data={data} today={flow.forecastStart > today ? flow.forecastStart : today} saving={saving} save={save} onClose={() => setEditing(null)} />}
      <Dialog open={Boolean(removing)} onOpenChange={(open) => { if (!open && !saving) setRemoving(null); }}>
        {removing && (
          <DialogContent>
            <DialogHeader><DialogTitle>Remover previsão</DialogTitle><DialogDescription className="break-words">Remover {removing.description} e seus vencimentos da projeção?</DialogDescription></DialogHeader>
            <CashError>{removalError}</CashError>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" type="button" disabled={saving} />}>Cancelar</DialogClose>
              <Button type="button" variant="destructive" disabled={saving} onClick={async () => {
                if (await save((current) => ({ ...current, plans: current.plans.filter((item) => item.id !== removing.id) }), "Previsão removida.", setRemovalError)) setRemoving(null);
              }}>Remover previsão</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
