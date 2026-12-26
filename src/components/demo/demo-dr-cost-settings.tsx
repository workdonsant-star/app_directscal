"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { costMonthSchema, monthlyStructureSchema } from "@/lib/contracts/administrative-cost";
import { demoDrStructure } from "@/lib/data/demo/demo-dr-costs";
import type { buildDemoDrAllocation } from "@/lib/data/demo/demo-dr-offer-summary";
import { updateDemo, useDemo } from "./demo-store";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const hours = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function DemoDrCostSettings({ allocation }: { allocation: ReturnType<typeof buildDemoDrAllocation> }) {
  const { state } = useDemo();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(allocation.month);
  const [error, setError] = useState("");
  const structure = demoDrStructure(state, month);
  const shared = allocation.byOffer.get(null)?.cents ?? 0;
  return (
    <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 text-sm tabular-nums">
      <Dialog open={open} onOpenChange={value => {
        setMonth(allocation.month);
        setError("");
        setOpen(value);
      }}>
        <DialogTrigger render={<Button variant="outline" size="sm" />}>
          <Calculator aria-hidden="true" /> Rateio mensal · {allocation.month.split("-").reverse().join("/")}
        </DialogTrigger>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rateio mensal</DialogTitle>
            <DialogDescription>Use somente dados fictícios. A demonstração salva os valores neste navegador. Não informe salários nem dados pessoais.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const amount = String(data.get("total")).trim().replace(",", ".");
            const capacity = String(data.get("hours")).trim().replace(",", ".");
            const parsed = monthlyStructureSchema.safeParse({
              totalCents: Math.round(Number(amount) * 100),
              capacityHours: Number(capacity),
            });
            if (!costMonthSchema.safeParse(month).success || !/^\d+([.]\d{1,2})?$/.test(amount) || !/^\d+([.]\d{1,2})?$/.test(capacity) || !parsed.success) {
              setError("Confira o mês, o custo em reais e a capacidade maior que zero.");
              return;
            }
            updateDemo(current => ({
              ...current,
              drCosts: {
                selectedMonth: month,
                months: { ...current.drCosts?.months, [month]: parsed.data },
              },
            }));
            setOpen(false);
          }}>
            <label className="grid gap-1.5 text-sm">Mês de referência
              <Input type="month" required min="2000-01" max="2099-12" value={month} onChange={event => { setMonth(event.target.value); setError(""); }} />
            </label>
            <div key={month} className="grid gap-4">
              <label className="grid gap-1.5 text-sm">Custo total da operação (R$)
                <Input name="total" inputMode="decimal" required placeholder="120000,00"
                  defaultValue={structure ? (structure.totalCents / 100).toFixed(2).replace(".", ",") : ""} />
                <span className="text-xs text-muted-foreground">Some equipe, fornecedores, ferramentas, infraestrutura e outras despesas administrativas.</span>
              </label>
              <label className="grid gap-1.5 text-sm">Capacidade produtiva da equipe (horas)
                <Input name="hours" inputMode="decimal" required placeholder="360" defaultValue={structure?.capacityHours} />
                <span className="text-xs text-muted-foreground">Some as horas disponíveis para entregas no mês, descontando ausências e reuniões.</span>
              </label>
            </div>
            <p className="text-sm text-muted-foreground">O rateio estima horas em produção, revisão e ajuste. Tarefas simultâneas da mesma pessoa dividem o tempo. Em Tráfego, só a análise entra no cálculo. O saldo sem atividade registrada fica sem atribuição.</p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit">Aplicar rateio</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {allocation.structure ? <>
        <span>Nas ofertas <strong className="font-medium">{money.format((allocation.allocated - shared) / 100)}</strong></span>
        <span>Sem oferta {money.format(shared / 100)}</span>
        <span>Não atribuído {money.format((allocation.remaining ?? 0) / 100)}</span>
        <span className="text-muted-foreground">{hours.format(allocation.used)} de {hours.format(allocation.structure.capacityHours)} h estimadas</span>
        {allocation.used > allocation.structure.capacityHours && <span>Capacidade excedida. Rateio limitado ao custo mensal.</span>}
      </> : <span className="text-muted-foreground">Informe o custo e a capacidade do mês para calcular as estimativas.</span>}
    </div>
  );
}
