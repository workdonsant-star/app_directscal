import { useState } from "react";

import { dayLabel, money, dateLabel, CashEmpty } from "@/components/admin/finance/cash-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CashFlow } from "@/lib/finance/cash-flow";

export function CashDaily({ flow, month }: { flow: CashFlow; month: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const days = flow.days(month);
  const { forecast } = flow.month(month);
  const detail = days.find((day) => day.date === selected);

  return (
    <section className="grid gap-3" aria-labelledby="cash-daily-title">
      <div>
        <h2 id="cash-daily-title" className="font-heading text-ui-title">Fluxo diário</h2>
        <p className="text-sm text-muted-foreground">Abra uma data para ver as movimentações do dia.</p>
      </div>
      {(forecast.incoming !== 0 || forecast.outgoing !== 0) && (
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground tabular-nums">
          <span>Entradas previstas {money(forecast.incoming)}</span>
          <span>Saídas previstas {money(forecast.outgoing)}</span>
        </p>
      )}
      <Table variant="operational" className="min-w-[560px]">
        <TableHeader><TableRow>
          <TableHead>Data</TableHead><TableHead>Origem</TableHead><TableHead className="text-right">Entradas</TableHead>
          <TableHead className="text-right">Saídas</TableHead><TableHead className="text-right">Saldo</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {days.map((day) => (
            <TableRow key={day.date}>
              <TableCell>
                <Button type="button" variant="link" className="h-auto p-0 tabular-nums" onClick={() => setSelected(day.date)}
                  aria-label={`Ver dia ${dateLabel(day.date)}`}>{dayLabel(day.date)}</Button>
              </TableCell>
              <TableCell><Badge variant={day.status === "Realizado" ? "secondary" : "outline"}>{day.status}</Badge></TableCell>
              <TableCell className="text-right tabular-nums">{money(day.status === "Sem extrato" ? null : day.incoming)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(day.status === "Sem extrato" ? null : day.outgoing)}</TableCell>
              <TableCell className="text-right font-medium tabular-nums">{money(day.balance)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog open={Boolean(detail)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        {detail && (
          <DialogContent className="max-h-[85svh] max-w-2xl overflow-y-auto">
            <DialogHeader><DialogTitle>{dateLabel(detail.date)}</DialogTitle><DialogDescription>{detail.status}</DialogDescription></DialogHeader>
            {detail.items.length ? (
              <Table variant="operational">
                <TableHeader><TableRow><TableHead>Descrição</TableHead><TableHead>Categoria</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
                <TableBody>{detail.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-normal">{item.description}</TableCell><TableCell>{item.category}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(item.amount, true)}</TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            ) : <CashEmpty title="Nenhuma movimentação registrada" />}
            <DialogFooter><DialogClose render={<Button variant="outline" />}>Fechar</DialogClose></DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
