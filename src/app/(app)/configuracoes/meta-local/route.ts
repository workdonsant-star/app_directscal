import type { NextRequest } from "next/server";
import { localMetaQuery, localMetaResult, metaTestAd, type MetaAccount } from "@/lib/contracts/meta-ads";
import { getPublicAppUrl } from "@/lib/env";
import { createPausedMetaAd, readMetaAccounts, readMetaAds, readMetaSets } from "@/lib/integrations/meta-ads";
import { additionalMetaCookie, metaCookie, metaOwner, openMeta } from "@/lib/integrations/meta-session";

const headers = { "Cache-Control": "private, no-store", "Cross-Origin-Resource-Policy": "same-origin" };
const error = (status: number) => new Response(null, { status, headers });

function allowed(request: NextRequest) {
  const origin = new URL(getPublicAppUrl());
  return process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1"].includes(origin.hostname) &&
    request.headers.get("host") === origin.host && request.headers.get("sec-fetch-site") === "same-origin" &&
    (request.method !== "POST" || request.headers.get("origin") === origin.origin);
}

async function access(request: NextRequest) {
  const owner = await metaOwner();
  if (!owner) return error(401);
  const sessions = await Promise.all([metaCookie, additionalMetaCookie].map(async cookie => {
    const token = await openMeta(owner, cookie, request.cookies.get(cookie)?.value);
    if (!token) return null;
    const accounts = await readMetaAccounts(token).catch(() => null);
    return { token, accounts, additional: cookie === additionalMetaCookie };
  }));
  if (!sessions.some(Boolean)) return error(409);
  if (!sessions.some(s => s?.accounts)) return error(502);
  const byId = new Map<string, { token: string; account: MetaAccount }>();
  for (const session of sessions) {
    if (!session?.accounts) continue;
    for (const account of session.accounts) byId.set(account.account_id, { token: session.token, account });
  }
  return { byId, additional: sessions.some(s => s?.additional) };
}

export async function GET(request: NextRequest) {
  try {
    if (!allowed(request)) return error(404);
    const params = request.nextUrl.searchParams;
    const query = localMetaQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.getAll("conta").length > 1 || params.getAll("lista").length > 1) return error(400);
    const auth = await access(request);
    if (auth instanceof Response) return auth;
    const { conta, lista } = query.data;
    const { byId, additional } = auth;
    const accounts = Array.from(byId.values(), entry => entry.account);
    const entry = conta ? byId.get(conta) : accounts.length === 1 ? byId.get(accounts[0].account_id) : undefined;
    if (conta && !entry) return error(403);
    if (lista === "destinos") {
      if (!entry || !conta) return error(400);
      return Response.json({ sets: await readMetaSets(entry.token, conta) }, { headers });
    }
    const rows = entry && !lista ? await readMetaAds(entry.token, entry.account, true) : [];
    return Response.json(localMetaResult.parse({ accounts, additional, selected: entry?.account.account_id ?? null, rows }), { headers });
  } catch {
    return error(502);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!allowed(request)) return error(404);
    const auth = await access(request);
    if (auth instanceof Response) return auth;
    const limit = 5 * 1024 * 1024;
    if (Number(request.headers.get("content-length")) > limit + 32768) return error(413);
    const form = await request.formData().catch(() => null);
    if (!form) return error(400);
    const parsed = metaTestAd.safeParse(Object.fromEntries(form));
    if (!parsed.success) return error(400);
    const input = parsed.data;
    const entry = auth.byId.get(input.conta);
    if (!entry || (entry.account.account_status != null && entry.account.account_status !== 1)) return error(403);
    const image = form.get("image");
    if (input.mode === "image") {
      if (!(image instanceof File) || !image.size || !["image/png", "image/jpeg"].includes(image.type)) return error(400);
      if (image.size > limit) return error(413);
    }
    const sets = await readMetaSets(entry.token, input.conta);
    if (!sets.some(set => set.id === input.adset)) return error(403);
    const result = await createPausedMetaAd(entry.token, input, image instanceof File ? image : undefined);
    return Response.json(result, { status: 201, headers });
  } catch (reason) {
    if (reason instanceof Error && ["adimages", "adcreatives", "ads"].includes(reason.message)) {
      return Response.json({ stage: reason.message }, { status: 422, headers });
    }
    return error(502);
  }
}
