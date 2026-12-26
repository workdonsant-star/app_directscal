"use client";

import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const reference = z.uuid();
const order = z.strictObject({
  id: z.string().min(1),
  ref: reference.nullable(),
  amount: z.int().positive(),
  state: z.enum(["Confirmado", "Estornado", "Cancelado"]),
});
type Order = z.infer<typeof order>;
const campaigns = ["conta-1", "conta-2"].map((account, index) => ({
  organization: "vertex",
  creative: "c1",
  offer: "o1",
  publication: "p" + index,
  account,
  spend: index ? 6000 : 4000,
  purchases: index ? 2 : 1,
  currency: "BRL",
  period: "2026-12",
  zone: "America/Sao_Paulo",
}));
const money = (amount: number) =>
  (amount / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function checkoutSample() {
  const ads = campaigns.map((campaign) => ({ ...campaign, ref: crypto.randomUUID() }));
  const foreign = { ...ads[0], organization: "outra", ref: crypto.randomUUID() };
  return {
    ads,
    foreign,
    orders: [] as Order[],
    notice: "",
    revoked: false,
    zero: false,
    syncedAt: new Date().toISOString(),
  };
}
type Sample = ReturnType<typeof checkoutSample>;

function record(sample: Sample, raw: Order) {
  const event = order.parse(raw);
  const original = sample.orders.find((o) => o.id === event.id);
  const publication = [...sample.ads, sample.foreign].find((a) => a.ref === event.ref);
  if (publication && publication.organization !== "vertex")
    return { ...sample, notice: "Referência de outra empresa recusada." };
  if (
    original &&
    (original.state !== "Confirmado" ||
      event.state === "Confirmado" ||
      event.ref !== original.ref ||
      event.amount !== original.amount)
  )
    return { ...sample, notice: "Pedido já processado. Saldo preservado." };
  if (!original && event.state !== "Confirmado") return { ...sample, notice: "Pedido de origem ausente." };
  const orders = original
    ? sample.orders.map((o) => o.id === event.id ? event : o)
    : [...sample.orders, event];
  return {
    ...sample,
    orders,
    notice: !publication && event.state === "Confirmado"
      ? "Venda sem atribuição. Fora dos resultados do criativo."
      : event.state + " · " + event.id,
  };
}

export function DemoCheckout() {
  const [sample, setSample] = useState<Sample>();
  if (!sample)
    return (
      <Button className="mt-4" variant="outline" onClick={() => setSample(checkoutSample())}>
        Simular conciliação de vendas
      </Button>
    );
  const { orders, ads, revoked, zero } = sample;
  const period = ads[0];
  const accounts = new Map(
    ads
      .filter(
        (ad) =>
          ad.organization === period.organization &&
          ad.offer === period.offer &&
          ad.creative === period.creative &&
          ad.currency === period.currency &&
          ad.zone === period.zone &&
          ad.period === period.period &&
          (!revoked || ad.account !== "conta-2"),
      )
      .map((ad) => [JSON.stringify([ad.account, ad.publication]), ad]),
  );
  const visible = Array.from(accounts.values());
  const complete = visible.length === campaigns.length;
  const spend = !complete ? null : zero ? 0 : visible.reduce((sum, ad) => sum + ad.spend, 0);
  const metaPurchases = complete ? visible.reduce((sum, ad) => sum + ad.purchases, 0) : null;
  const confirmed = orders.filter((o) => o.state === "Confirmado");
  const attributed = confirmed.filter((o) => ads.some((a) => a.ref === o.ref));
  const revenue = attributed.reduce((sum, o) => sum + o.amount, 0);
  const unassigned = confirmed.reduce((sum, o) => sum + o.amount, 0) - revenue;
  const cpa = spend !== null && attributed.length ? money(spend / attributed.length) : "—";
  const roas = spend
    ? (revenue / spend).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "x"
    : "—";
  const purchase = (i: number): Order => ({
    id: "Pedido " + (i + 1),
    state: "Confirmado",
    amount: 15000,
    ref: ads[i].ref,
  });
  const send = (event: Order) => setSample((current) => current && record(current, event));
  return (
    <section aria-label="Checkout fictício" className="mt-6 space-y-4 border-t pt-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">Checkout fictício · Criativo 01</h3>
        <Button variant="ghost" size="sm" onClick={() => setSample(checkoutSample())}>
          Reiniciar exemplo
        </Button>
      </div>
      <p className="text-muted-foreground">
        Exemplo independente · Oferta 01 · Duas contas · Dezembro de 2026 · Brasília. A página de vendas
        precisa repassar a referência ao checkout.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {ads.map((ad, i) => (
          <div key={ad.ref} className="grid gap-2 rounded-lg border p-3">
            <p className="font-medium">
              Conta {i + 1} · Publicação {i + 1}
            </p>
            <code className="break-all text-xs">?ref={ad.ref}</code>
            <Button variant="outline" size="sm" onClick={() => send(purchase(i))}>
              Confirmar pedido {i + 1}
            </Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => send({ ...purchase(0), id: "Pedido 3", ref: null })}
        >
          Simular referência perdida
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => send({ ...purchase(0), id: "Pedido 4", ref: sample.foreign.ref })}
        >
          Testar outra empresa
        </Button>
      </div>
      <p role="status">{sample.notice}</p>
      <p className="font-medium tabular-nums">
        Vendas vinculadas · {attributed.length} · {money(revenue)} · Sem atribuição ·{" "}
        {confirmed.length - attributed.length} · {money(unassigned)}
      </p>
      {orders.length > 0 && (
        <Table variant="operational" aria-label="Pedidos do checkout fictício">
          <TableHeader>
            <TableRow>
              <TableHead>Pedido</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Valor original</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((entry) => {
              const source = ads.findIndex((ad) => ad.ref === entry.ref);
              return (
                <TableRow key={entry.id} className="tabular-nums">
                  <TableCell>{entry.id}</TableCell>
                  <TableCell>{source < 0 ? "Sem atribuição" : "Publicação " + (source + 1)}</TableCell>
                  <TableCell>{money(entry.amount)}</TableCell>
                  <TableCell>{entry.state}</TableCell>
                  <TableCell className="text-right">
                    {entry.state === "Confirmado" ? (
                      <>
                        <Button variant="ghost" size="sm" aria-label={"Estornar " + entry.id.toLowerCase()}
                          onClick={() => send({ ...entry, state: "Estornado" })}>
                          Estornar
                        </Button>
                        <Button variant="ghost" size="sm" aria-label={"Cancelar " + entry.id.toLowerCase()}
                          onClick={() => send({ ...entry, state: "Cancelado" })}>
                          Cancelar
                        </Button>
                      </>
                    ) : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            setSample({
              ...sample,
              ads: ads.map((ad, i) => ({ ...ad, ...campaigns[i] })),
              syncedAt: new Date().toISOString(),
              notice: "Dados de mídia atualizados sem duplicar vendas.",
            })
          }
        >
          Sincronizar exemplo
        </Button>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={zero}
            onChange={() => setSample({ ...sample, zero: !zero, notice: "" })}
          />
          Gasto zero
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={revoked}
            onChange={() => setSample({ ...sample, revoked: !revoked, notice: "" })}
          />
          Revogar conta 2
        </label>
      </div>
      <dl className="grid grid-cols-2 gap-4 rounded-lg bg-muted/50 p-4 sm:grid-cols-4">
        {[
          ["Gasto de mídia", spend === null ? "—" : money(spend)],
          ["Compras na Meta", metaPurchases ?? "—"],
          ["CPA", cpa],
          ["ROAS", roas],
        ].map(([key, value]) => (
          <div key={key}>
            <dt className="text-xs text-muted-foreground">{key}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!complete && <p role="alert">Mídia incompleta. Os pedidos do checkout continuam disponíveis.</p>}
      <p className="text-xs text-muted-foreground">
        Meta e checkout simulados · Mídia atualizada em{" "}
        {new Date(sample.syncedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília). CPA
        e ROAS consideram apenas pedidos vinculados e confirmados. Compras da Meta ficam separadas.
      </p>
    </section>
  );
}
