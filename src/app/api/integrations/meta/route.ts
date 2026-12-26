import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { metaAction, metaCallback, metaGrant } from "@/lib/contracts/meta-ads";
import { getPublicAppUrl, getRequiredServerEnv } from "@/lib/env";
import { metaPath, metaVersion, readMetaAccounts } from "@/lib/integrations/meta-ads";
import { additionalMetaCookie, metaConfigured, metaCookie, metaOwner, nonceCookie, openMeta, sealMeta } from "@/lib/integrations/meta-session";

const callback = () => getPublicAppUrl() + metaPath;
const settings = "/configuracoes";
function attributes(path: string, maxAge: number) {
  return { path, maxAge, httpOnly: true, sameSite: "lax" as const, secure: callback().startsWith("https:") };
}

const localEnabled = () => process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1"].includes(new URL(callback()).hostname);

function finish(result: string, local = false, board = false) {
  const target = local && !board ? "/demo/configuracoes" : settings;
  const response = NextResponse.redirect(getPublicAppUrl() + target + "?secao=meta&meta=" + result, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(nonceCookie, "", attributes(metaPath, 0));
  return response;
}

async function connect(owner: string, token: string, local: boolean, board: boolean) {
  const cookie = local ? additionalMetaCookie : metaCookie;
  const accounts = await readMetaAccounts(token);
  if (!accounts.length) return finish("vazia", local, board);
  const response = finish("conectado", local, board);
  response.cookies.set(cookie, await sealMeta(owner, cookie, token, 3600), attributes(settings, 3600));
  return response;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(getPublicAppUrl()).origin) return new NextResponse(null, { status: 403 });
  const owner = await metaOwner();
  if (!owner) return new NextResponse(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const parsed = metaAction.safeParse({ action: form?.get("action") });
  if (!parsed.success) return finish("invalido");
  const board = parsed.data.action.endsWith("-board");
  const local = board || parsed.data.action.endsWith("-local");
  if (local && !localEnabled()) return new NextResponse(null, { status: 404 });
  try {
    if (parsed.data.action.startsWith("disconnect")) {
      const response = finish("desconectado", local, board);
      response.cookies.set(local ? additionalMetaCookie : metaCookie, "", attributes(settings, 0));
      return response;
    }
    if (!metaConfigured()) return finish("indisponivel", local, board);
    const state = (board ? "board." : local ? "local." : "") + randomBytes(32).toString("base64url");
    const params = new URLSearchParams({
      client_id: getRequiredServerEnv("META_APP_ID"), state, redirect_uri: callback(), response_type: "code",
    });
    if (process.env.META_CONFIG_ID) params.set("config_id", process.env.META_CONFIG_ID);
    else params.set("scope", local ? "ads_read,ads_management,pages_show_list,pages_manage_ads" : "ads_read");
    const response = NextResponse.redirect(`https://www.facebook.com/${metaVersion}/dialog/oauth?${params}`, 303);
    response.cookies.set(nonceCookie, await sealMeta(owner, nonceCookie, state, 600), attributes(metaPath, 600));
    return response;
  } catch {
    return finish("falha", local, board);
  }
}

export async function GET(request: NextRequest) {
  const owner = await metaOwner();
  if (!owner) return new NextResponse(null, { status: 403 });
  let local = false;
  let board = false;
  try {
    const parsed = metaCallback.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    const nonce = await openMeta(owner, nonceCookie, request.cookies.get(nonceCookie)?.value);
    if (!metaConfigured() || !parsed.success || parsed.data.state !== nonce) return finish("expirado");
    board = nonce.startsWith("board.");
    local = board || nonce.startsWith("local.");
    if (local && !localEnabled()) return new NextResponse(null, { status: 404 });
    if (parsed.data.error || !parsed.data.code) return finish("cancelado", local, board);
    const response = await fetch(`https://graph.facebook.com/${metaVersion}/oauth/access_token`, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id: getRequiredServerEnv("META_APP_ID"), client_secret: getRequiredServerEnv("META_APP_SECRET"),
        code: parsed.data.code, redirect_uri: callback(),
      }),
    });
    if (!response.ok) return finish("falha", local, board);
    return await connect(owner, metaGrant.parse(await response.json()).access_token, local, board);
  } catch {
    return finish("falha", local, board);
  }
}
