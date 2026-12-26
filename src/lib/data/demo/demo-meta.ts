import { demoMetaSchema, type DemoMeta, type MetaPublication } from "@/lib/contracts/demo-meta";

export function metaProfile(name: string, index: number) {
  return {
    name, connected: true, publish: true,
    businesses: [1, 2].map(offset => {
      const n = index * 2 + offset;
      return { name: `BM ${n}`, accounts: [`Conta ${n * 2 - 1}`, `Conta ${n * 2}`] };
    }),
  };
}

const second = metaProfile("Vertex Logistics 2", 1);
second.businesses.push({ name: "BM 1", accounts: ["Conta 1"] });
export const initialMeta = demoMetaSchema.parse({
  profiles: [metaProfile("Vertex Logistics 1", 0), second], publications: [],
});

export function destinations(meta: DemoMeta) {
  return meta.profiles.filter(p => p.connected && p.publish).flatMap(p =>
    p.businesses.flatMap(b => b.accounts.map(account => ({ profile: p.name, business: b.name, account }))));
}

type Destination = ReturnType<typeof destinations>[number];
type Piece = Pick<MetaPublication, "creative" | "title" | "offer" | "offerId">;
export function planMeta(meta: DemoMeta, pieces: Piece[], selected: Destination[], model: MetaPublication["model"]) {
  const available = destinations(meta);
  const seen = new Set(meta.publications.filter(p => p.model === model).map(p => JSON.stringify([p.creative, p.account])));
  return selected.flatMap(d => {
    if (!available.some(a => a.profile === d.profile && a.business === d.business && a.account === d.account)) return [];
    return pieces.flatMap(piece => {
      const key = JSON.stringify([piece.creative, d.account]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...piece, ...d, model }];
    });
  });
}

// Um pedido fictício por venda, em centavos. A atribuição da Meta é independente.
export function metaMetrics(rows: MetaPublication[]) {
  let spend = 0, revenue = 0, orders = 0, attributed = 0;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.started) continue;
    const key = JSON.stringify([row.account, row.id]);
    if (seen.has(key)) continue;
    seen.add(key);
    const seed = Array.from(row.id).reduce((n, c) => (31 * n + c.charCodeAt(0)) >>> 0, 0);
    spend += 8400 + seed % 22000;
    orders += seed % 9;
    revenue += (seed % 9) * 14900;
    attributed += seed % 9 + seed % 3;
  }
  return { spend, revenue, orders, attributed, cpa: orders ? spend / orders : null, roas: spend ? revenue / spend : null };
}

export function publicationResults(meta: DemoMeta) {
  const groups = new Map<string, MetaPublication[]>();
  const readable = new Set(meta.profiles.filter(profile => profile.connected).flatMap(profile =>
    profile.businesses.flatMap(b => b.accounts.map(account => JSON.stringify([profile.name, b.name, account])))));
  for (const row of meta.publications) {
    // Publicações legadas sem ID da oferta não podem ser unidas pelo nome.
    const key = JSON.stringify([row.creative, row.offerId, row.offerId === undefined ? row.id : null]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups, ([key, items]) => {
    const complete = items.every(row => readable.has(JSON.stringify([row.profile, row.business, row.account])));
    const metrics = metaMetrics(items);
    const updated = items.reduce((latest, row) => {
      const at = row.history?.find(event => event.result !== "Resposta incerta")?.at ?? row.created;
      return at > latest ? at : latest;
    }, "");
    return { key, items, updated, complete, metrics: complete ? metrics :
      { ...metrics, spend: null, attributed: null, cpa: null, roas: null } };
  });
}

export function adResultKey(creative: string, offerId: string | null) {
  return JSON.stringify([creative, offerId]);
}

export function demoAdPerformance(meta: DemoMeta) {
  const result = new Map<string, {
    currency: string; adRevenue: number; adSpend?: number; adRoas?: number; adRoi?: number;
  }>();
  for (const { items, metrics } of publicationResults(meta)) {
    const row = items[0];
    if (row.offerId === undefined || !items.some(item => item.started)) continue;
    result.set(adResultKey(row.creative, row.offerId), {
      currency: "BRL", adRevenue: metrics.revenue / 100,
      adSpend: metrics.spend === null ? undefined : metrics.spend / 100,
      adRoas: metrics.roas ?? undefined,
    });
  }
  return result;
}
