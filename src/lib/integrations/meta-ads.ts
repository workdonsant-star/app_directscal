import { adPerformance } from "@/lib/ad-performance";
import { metaCreated, metaDestinations, metaImage, type MetaTestAd, metaAccountPage, metaAdsPage, type MetaAccount } from "@/lib/contracts/meta-ads";

export const metaVersion = "v25.0";
export const metaPath = "/api/integrations/meta";

async function* graphPages(token: string, url: URL) {
  url.searchParams.set("limit", "100");
  const signal = AbortSignal.timeout(15000);
  for (let page = 0; page < 50; page++) {
    const response = await fetch(url.toString(), {
      headers: { Authorization: "Bearer " + token },
      signal, cache: "no-store", redirect: "error",
    });
    if (!response.ok) throw new Error("Meta indisponível");
    const body: unknown = await response.json();
    const { paging } = metaAccountPage.pick({ paging: true }).parse(body);
    yield body;
    if (!paging?.next) return;
    // A URL de paginação pode conter credenciais. Reutilize apenas o cursor.
    const after = paging.cursors?.after;
    if (!after || after === url.searchParams.get("after")) break;
    url.searchParams.set("after", after);
  }
  throw new Error("Listagem incompleta");
}

export async function readMetaAccounts(token: string) {
  const accounts = new Map<string, MetaAccount>();
  const url = new URL(`https://graph.facebook.com/${metaVersion}/me/adaccounts`);
  url.searchParams.set("fields", "account_id,name,currency,account_status,business{id,name}");
  for await (const page of graphPages(token, url)) {
    for (const account of metaAccountPage.parse(page).data) accounts.set(account.account_id, account);
  }
  return [...accounts.values()];
}

export async function readMetaAds(token: string, account: MetaAccount, includeUnserved = false) {
  const url = new URL(`https://graph.facebook.com/${metaVersion}/act_${account.account_id}/ads`);
  url.searchParams.set("fields", "id,name,effective_status,insights.date_preset(last_30d){spend,account_currency,action_values}");
  const rows = new Map<string, { id: string; name: string; status: string; metrics: ReturnType<typeof adPerformance> | { currency: string; adSpend?: undefined } }>();
  for await (const page of graphPages(token, url)) {
    for (const ad of metaAdsPage.parse(page).data) {
      const stats = ad.insights?.data[0];
      if (!stats) {
        if (includeUnserved && !rows.has(ad.id)) rows.set(ad.id, {
          id: ad.id, name: ad.name, status: ad.effective_status, metrics: { currency: account.currency ?? "XXX" },
        });
        continue;
      }
      // As categorias de compra se sobrepõem. Não some o total com as origens.
      const revenue = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"]
        .map(type => stats.action_values?.find(action => action.action_type === type)?.value)
        .find(value => value !== undefined);
      rows.set(ad.id, { id: ad.id, name: ad.name, status: ad.effective_status,
        metrics: adPerformance(stats.spend, revenue, stats.account_currency) });
    }
  }
  return [...rows.values()].sort((a, b) => (b.metrics.adSpend ?? -1) - (a.metrics.adSpend ?? -1));
}

export async function readMetaSets(token: string, accountId: string) {
  const url = new URL(`https://graph.facebook.com/${metaVersion}/act_${accountId}/adsets`);
  url.searchParams.set("fields", "id,name,campaign{name}");
  url.searchParams.set("effective_status", JSON.stringify(["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED"]));
  const sets = [];
  for await (const page of graphPages(token, url)) {
    const data = metaDestinations.shape.sets.parse((page as { data?: unknown }).data);
    sets.push(...data);
  }
  return sets;
}

export async function createPausedMetaAd(token: string, input: MetaTestAd, image?: File) {
  const base = `https://graph.facebook.com/${metaVersion}/act_${input.conta}/`;
  async function send(edge: string, body: FormData | URLSearchParams) {
    const response = await fetch(base + edge, {
      method: "POST", headers: { Authorization: "Bearer " + token }, body,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000),
    });
    if (response.status >= 500 || response.status === 408) throw new Error("uncertain");
    if (!response.ok) throw new Error(edge);
    return response.json();
  }
  let creativeId;
  if (input.mode === "image") {
    if (!image) throw new Error("image");
    const form = new FormData();
    form.set("filename", image, image.type === "image/png" ? "image.png" : "image.jpg");
    const images = metaImage.parse(await send("adimages", form)).images;
    const hash = Object.values(images)[0]?.hash;
    if (!hash) throw new Error("adimages");
    const story = { page_id: input.page, link_data: { image_hash: hash, link: input.link, message: input.message } };
    creativeId = metaCreated.parse(await send("adcreatives", new URLSearchParams({
      name: input.name, object_story_spec: JSON.stringify(story),
    }))).id;
  } else creativeId = input.creative;
  return metaCreated.parse(await send("ads", new URLSearchParams({
    name: input.name, adset_id: input.adset, creative: JSON.stringify({ creative_id: creativeId }), status: "PAUSED",
  })));
}
