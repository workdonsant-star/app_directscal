import { adPerformance, formatAdValue } from "@/lib/ad-performance";
import { adResultKey, demoAdPerformance, publicationResults } from "@/lib/data/demo/demo-meta";
import { expect, it } from "vitest";
import { createDemoState, loadDemoState } from "@/lib/data/demo/demo-state";
import { destinations, initialMeta, metaMetrics, planMeta } from "@/lib/data/demo/demo-meta";

const pieces = ["a", "b"].map(creative => ({ creative, title: "Anúncio", offer: "Atlas", offerId: "atlas" }));
const targets = destinations(initialMeta);
const plan = planMeta(initialMeta, pieces, targets, "Teste");

it("deduplica destinos compartilhados por criativo e campanha e mantém o histórico", () => {
  expect(targets).toHaveLength(9);
  expect(plan).toHaveLength(16);
  const publications = plan.map((p, i) => ({ ...p, id: String(i), author: "Demo", created: new Date().toISOString(), active: false, started: false }));
  const metaAds = { ...initialMeta, publications };
  expect(planMeta(metaAds, pieces, targets, "Teste")).toEqual([]);
  expect(planMeta(metaAds, pieces, targets, "Remarketing")).toHaveLength(16);
  expect(loadDemoState(JSON.stringify({ ...createDemoState(), metaAds })).state.metaAds).toEqual(metaAds);
  expect(metaMetrics(publications).spend).toBe(0);
  const totals = metaMetrics(publications.map(p => ({ ...p, started: true })));
  expect(totals.spend).toBeGreaterThan(0);
  expect(totals.roas).toBe(totals.revenue / totals.spend);
  expect(totals.cpa).toBe(totals.spend / totals.orders);
});

it("ignora destinos sem autorização e mantém a outra conexão", () => {
  const [first, second] = initialMeta.profiles;
  const meta = { ...initialMeta, profiles: [{ ...first, connected: false }, second] };
  expect(planMeta(meta, pieces, targets, "Teste")).toHaveLength(10);
  expect(planMeta({ ...meta, profiles: [{ ...second, publish: false }] }, pieces, targets, "Teste")).toEqual([]);
});

it("agrega mídia por peça e distingue zero de dados indisponíveis", () => {
  const rows = plan.slice(0, 3).map((p, i) => ({ ...p, id: String(i), author: "Teste", created: new Date().toISOString(), active: false, started: i !== 1 }));
  const metrics = demoAdPerformance({ ...initialMeta, publications: rows });
  expect(metrics.size).toBe(1);
  expect(metrics.get(adResultKey("a","atlas"))?.adSpend).toBe(metaMetrics(rows).spend / 100);
  expect(metrics.get(adResultKey("a","atlas"))?.adRoi).toBeUndefined();
  expect(formatAdValue("adRoi", adPerformance(10, 0, "BRL"))).toBe("-100%");
  expect(formatAdValue("adRoi", adPerformance(0, 10, "BRL"))).toBe("—");
  expect(formatAdValue("adRoas", adPerformance(10, undefined, "BRL"))).toBe("—");
  expect(formatAdValue("adRevenue")).toBe("—");
  const drReadyAdsView = { columnOrder: ["status", "adSpend", "adRevenue", "adRoas", "adRoi"], sort: { field: "adRoi", direction: "desc" } };
  expect(loadDemoState(JSON.stringify({ ...createDemoState(), drReadyAdsView })).state.drReadyAdsView).toEqual(drReadyAdsView);
});

it("separa ofertas homônimas e não soma o mesmo anúncio duas vezes", () => {
  const first = { ...plan[0], id: "pub1", author: "Teste", created: "2026-12-01T12:00:00Z", active: true, started: true };
  const other = { ...first, id: "pub2", offerId: "outra" };
  const legacy = { ...first, id: "pub3", offerId: undefined };
  const meta = { ...initialMeta, publications: [first, first, other, legacy] };
  const groups = publicationResults(meta);
  expect(groups).toHaveLength(3);
  expect(groups[0].metrics).toEqual(metaMetrics([first]));
  expect(demoAdPerformance(meta).size).toBe(2);
});

it("retira mídia da origem desconectada sem apagar as vendas nem exigir permissão de publicação", () => {
  const publications = [plan[0], plan[2]].map((p,i) => ({ ...p, id: "pub"+i, author: "Teste",
    created: "2026-12-01T12:00:00Z", active: true, started: true }));
  const meta = { ...initialMeta, publications };
  const [profile, other] = initialMeta.profiles;
  const offline = { ...meta, profiles: [{ ...profile, connected: false }, other] };
  expect(publicationResults(offline)[0].metrics).toEqual({ ...metaMetrics(publications),
    spend:null, attributed:null, cpa:null, roas:null });
  const result = demoAdPerformance(offline).get(adResultKey("a","atlas"));
  expect(result?.adSpend).toBeUndefined();
  expect(result?.adRevenue).toBe(metaMetrics(publications).revenue / 100);
  expect(result?.adRoas).toBeUndefined();
  expect(publicationResults({ ...meta, profiles: [{ ...profile, publish:false }, other] })[0].metrics)
    .toEqual(metaMetrics(publications));
});
