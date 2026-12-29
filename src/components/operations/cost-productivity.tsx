import { useState, type FormEvent } from "react";
import { Plus, SquarePen } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { costSheet, type CostSheet, type CostSources } from "@/lib/contracts/monthly-costs";
import type { monthlyCosts } from "@/lib/data/monthly-costs";
import { cents, money, number } from "./cost-entries";

const measures = [
  ["Entregas aceitas", "previousAccepted", "accepted"],
  ["Horas trabalhadas", "previousHours", "hours"],
  ["Coordenação do gestor (h)", "previousManager", "manager"],
  ["Coordenação da equipe (h)", "previousTeam", "team"],
] as const;
const costs = {
  ai: "IA (R$)", reviewCost: "Revisão humana (R$)", cash: "Saída de caixa (R$)", savings: "Economia realizada (R$)",
};

export function Productivity({ sheet, editorial, stats, change, locked, primary }: {
  sheet: CostSheet; editorial: CostSources["editorial"]; stats: ReturnType<typeof monthlyCosts>["productivity"];
  change: (sheet: CostSheet) => void; locked: boolean; primary: boolean;
}) {
  const p = sheet.productivity;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = costSheet.shape.productivity.safeParse({
      unit: form.get("unit"), limits: form.get("limits"), consultant: Number(form.get("consultant")),
      ...Object.fromEntries(measures.flatMap(([, before, now]) => [before, now].map(key => [key, Number(form.get(key))]))),
      ...Object.fromEntries(Object.keys(costs).map(key => [key, cents(form.get(key))])),
    });
    if (!parsed.success) return setError("Informe a unidade, os limites da comparação e horas trabalhadas maiores que zero nos dois períodos.");
    change({ ...sheet, productivity: parsed.data });
    setOpen(false);
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-heading text-lg font-bold">{!stats ? "Produtividade por hora" : stats.current < stats.previous ? "Queda de produtividade" : stats.current === stats.previous ? "Produtividade estável" : "Aumento de produtividade"}</h2>
        <p className="mt-1 text-muted-foreground">{p && stats
          ? <>{p.unit} · {p.previousAccepted} em {p.previousHours} h → {p.accepted} em {p.hours} h · {number(stats.previous)} → {number(stats.current)} por hora</>
          : locked ? "Esta versão não inclui uma comparação." : "Compare períodos com entregas equivalentes e a mesma regra de aceite."}</p>
      </div>
      {!locked && <Button variant={primary ? "default" : "outline"} className="gap-1.5" onClick={() => { setError(""); setOpen(true); }}>
        {p ? <><SquarePen />Editar comparação</> : <><Plus />Comparar períodos</>}
      </Button>}
    </div>
    {p && stats && <div className="grid gap-3 sm:grid-cols-2">
      <p>Coordenação da gestão e equipe · {number(p.previousManager + p.previousTeam)} → {number(p.manager + p.team)} h</p>
      <p>{stats.coordination >= 0 ? "Capacidade liberada" : "Esforço adicional"} · {number(Math.abs(stats.coordination))} h</p>
      <p>Consultoria com revisão registrada · {number(stats.consulting)} h{editorial.reviews < editorial.drafts && " · parcial"}</p>
      <p>IA · {money(p.ai)} · Revisão humana · {money(p.reviewCost)}</p>
      <p>Saída de caixa · {money(p.cash)} · Economia realizada informada · {money(p.savings)}</p>
      <p className="wrap-anywhere">Limites · {p.limits}</p>
    </div>}
    <div className="space-y-1 border-t pt-5">
      <h3 className="font-semibold">Ativos gerados no mês pela DirectScal</h3>
      <p className="text-muted-foreground">{editorial.drafts} documentos · {editorial.generationMs} ms de geração · {editorial.reviews} revisados · {editorial.reviewMinutes} min de revisão · {editorial.corrections} correções</p>
    </div>
    {!locked && open && <Dialog open onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto text-sm">
        <DialogHeader>
          <DialogTitle>Comparar produtividade</DialogTitle>
          <DialogDescription>Use a mesma unidade de entrega nos dois períodos. Os valores financeiros ficam fora do rateio.</DialogDescription>
        </DialogHeader>
        <form className="grid min-w-0 gap-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1.5" onSubmit={submit}>
          <label>Unidade comparável<Input required name="unit" maxLength={100} placeholder="Ex. Peças aprovadas" defaultValue={p?.unit} /></label>
          <div className="grid grid-cols-[1.5fr_1fr_1fr] items-center gap-2">
            <span /><span className="font-medium">Antes</span><span className="font-medium">Agora</span>
            {measures.map(([name, before, now]) => <div key={now} className="contents">
              <span>{name}</span>
              {[before, now].map(key => <Input key={key} name={key} aria-label={name + (key === before ? " antes" : " agora")}
                type="number" required min="0" max={now === "accepted" ? undefined : 1000000}
                step={now === "accepted" ? 1 : "any"} defaultValue={p?.[key]} />)}
            </div>)}
          </div>
          <label>Consultoria sem revisão (h)<Input name="consultant" type="number" min="0" max="1000000" step="any" required defaultValue={p?.consultant} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(costs) as (keyof typeof costs)[]).map(key => <label key={key}>{costs[key]}
              <Input name={key} min="0" max="1000000000" required type="number" step="0.01" defaultValue={p ? p[key] / 100 : undefined} /></label>)}
          </div>
          <label>Períodos, fontes e limites<Input required name="limits" maxLength={500} defaultValue={p?.limits} /></label>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit">Aplicar comparação</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>}
  </div>;
}
