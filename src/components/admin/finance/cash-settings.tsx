import { useId, useState, type FormEvent } from "react";
import { Download, Upload } from "lucide-react";

import { amountInput, CashError, CashField, countLabel, dateLabel, money, type SaveCash } from "@/components/admin/finance/cash-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BACKUP_FILE_LIMIT, cashDataSchema, cashSettings, parseCents, type CashData } from "@/lib/finance/model";
import type { CashFlow } from "@/lib/finance/cash-flow";

function CashReconciliation({ settings, flow, today, saving, save }: {
  settings: CashData["settings"]; flow: CashFlow; today: string; saving: boolean; save: SaveCash;
}) {
  const id = useId();
  const [date, setDate] = useState(settings.balance?.date ?? "");
  const [amount, setAmount] = useState(settings.balance ? amountInput(settings.balance.amount) : "");
  const [reserve, setReserve] = useState(amountInput(settings.reserve));
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = cashSettings.safeParse({
      balance: date || amount.trim() ? { date, amount: parseCents(amount) } : null,
      reserve: parseCents(reserve),
    });
    if (!result.success || date > today) {
      setError("Informe a data e o valor do saldo juntos e use uma reserva mínima igual ou maior que zero.");
      return;
    }
    setError("");
    await save((current) => {
      if (JSON.stringify(current.settings) !== JSON.stringify(settings)) {
        throw new Error("Os ajustes foram atualizados em outra aba. Recarregue a página antes de salvar.");
      }
      return { ...current, settings: result.data };
    }, "Ajustes salvos.", setError);
  }

  return (
    <Card className="border">
      <CardHeader>
        <CardTitle>Conciliação de saldo</CardTitle>
        <CardDescription>Informe o saldo de fechamento de uma data que você conferiu no banco. O caixa calcula os demais saldos quando há cobertura contínua de extratos.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <CashField id={`${id}-date`} label="Data do saldo">
              <Input id={`${id}-date`} type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} />
            </CashField>
            <CashField id={`${id}-amount`} label="Saldo ao fim do dia (R$)">
              <Input id={`${id}-amount`} placeholder="0,00" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
            </CashField>
            <CashField id={`${id}-reserve`} label="Reserva mínima (R$)">
              <Input id={`${id}-reserve`} inputMode="decimal" required value={reserve} onChange={(event) => setReserve(event.target.value)} />
            </CashField>
          </div>
          {flow.referenceDate && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {flow.referenceBalance === null
                ? `Saldo em ${dateLabel(flow.referenceDate)} indisponível. Confira a data conciliada e a cobertura dos extratos.`
                : `Saldo de referência em ${dateLabel(flow.referenceDate)} é de ${money(flow.referenceBalance)}.`}
            </p>
          )}
          <CashError>{error}</CashError>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={saving}>Salvar ajustes</Button>
            {(date || amount) && <Button type="button" variant="ghost" disabled={saving} onClick={() => { setDate(""); setAmount(""); }}>Limpar saldo informado</Button>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function CashBackup({ data, today, saving, save }: { data: CashData; today: string; saving: boolean; save: SaveCash }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [backup, setBackup] = useState<CashData | null>(null);
  const [error, setError] = useState("");

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `cloudscal-caixa-${today}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  function toggle(value: boolean) {
    if (saving || reading) return;
    setOpen(value);
    if (!value) { setBackup(null); setError(""); }
  }

  async function read(file?: File) {
    setError("");
    setBackup(null);
    if (!file) return;
    if (file.size > BACKUP_FILE_LIMIT || !/\.json$/i.test(file.name)) {
      setError("Escolha um backup JSON de até 100 MB.");
      return;
    }
    setReading(true);
    try {
      const result = cashDataSchema.parse(JSON.parse(await file.text()));
      if (result.statements.some(({ period }) => period.through > today) || (result.settings.balance?.date ?? "") > today) {
        throw new Error();
      }
      setBackup(result);
    } catch {
      setError("O arquivo não é um backup válido do Caixa da DSC.");
    } finally {
      setReading(false);
    }
  }

  async function restore(event: FormEvent) {
    event.preventDefault();
    if (!backup || saving || reading) return;
    if (await save((current) => {
      if (JSON.stringify(current) !== JSON.stringify(data)) {
        throw new Error("O caixa mudou em outra aba. Recarregue a página antes de restaurar o backup.");
      }
      return backup;
    }, "Backup restaurado.", setError)) {
      setOpen(false);
      setBackup(null);
    }
  }

  return (
    <Card className="border">
      <CardHeader>
        <CardTitle>Backup do caixa</CardTitle>
        <CardDescription>Os dados ficam neste perfil de navegador. Exporte um backup antes de limpar os dados do navegador ou mudar de dispositivo.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" type="button" onClick={download}><Download data-icon="inline-start" aria-hidden /> Exportar backup</Button>
        <Dialog open={open} onOpenChange={toggle}>
          <DialogTrigger render={<Button variant="outline" />}><Upload data-icon="inline-start" aria-hidden /> Restaurar backup</DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Restaurar backup</DialogTitle>
              <DialogDescription>Restaurar substitui integralmente o caixa deste navegador pelo arquivo selecionado.</DialogDescription></DialogHeader>
            <form className="grid gap-4" onSubmit={restore}>
              <CashField id={`${id}-backup`} label="Arquivo de backup">
                <Input id={`${id}-backup`} type="file" accept=".json,application/json" disabled={saving || reading}
                  onChange={(event) => void read(event.target.files?.[0])} />
              </CashField>
              {backup && <p className="text-sm text-muted-foreground tabular-nums">{countLabel(backup.transactions.length, "movimentação", "movimentações")} · {countLabel(backup.statements.length, "extrato", "extratos")} · {countLabel(backup.plans.length, "previsão", "previsões")}</p>}
              {reading && <p role="status" className="text-sm text-muted-foreground">Lendo backup…</p>}
              <CashError>{error}</CashError>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" disabled={saving || reading} />}>Cancelar</DialogClose>
                <Button type="submit" variant={data.statements.length || data.plans.length || data.settings.balance ? "destructive" : "default"}
                  disabled={!backup || saving || reading}>Confirmar restauração</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

export function CashSettings({ data, flow, today, saving, save }: {
  data: CashData; flow: CashFlow; today: string; saving: boolean; save: SaveCash;
}) {
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <CashReconciliation key={JSON.stringify(data.settings)} settings={data.settings} flow={flow} today={today} saving={saving} save={save} />
      <CashBackup data={data} today={today} saving={saving} save={save} />
    </div>
  );
}
