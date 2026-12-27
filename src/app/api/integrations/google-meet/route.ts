import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { meetAccount, meetAction, meetGrant } from "@/lib/contracts/google-meet";
import { profileScopeSchema } from "@/lib/contracts/profile";
import { profileScope } from "@/lib/data/profile-scope";
import { getPublicAppUrl, getRequiredServerEnv } from "@/lib/env";
import { googleJson } from "@/lib/integrations/google-meet";
import { googleToken, meetConfigured, meetDb, meetOwner, open, seal, syncMeet } from "@/lib/integrations/meet-store";

const path = "/api/integrations/google-meet";
const cookie = "symbach-meet";
const stateSchema = z.object({ nonce: z.string(), verifier: z.string(), automatic: z.boolean(), ai_notes: z.boolean(), expires: z.number() });
const permissions = (automatic: boolean) => [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/calendar.events.owned.readonly",
  "https://www.googleapis.com/auth/meetings.space.readonly",
  ...(automatic ? ["https://www.googleapis.com/auth/meetings.space.settings"] : []),
];

function finish(result: string) {
  const response = NextResponse.redirect(`${getPublicAppUrl()}/configuracoes?secao=meet&meet=${result}`, 303);
  response.cookies.set(cookie, "", { path, maxAge: 0 });
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(getPublicAppUrl()).origin) return new Response(null, { status: 403 });
  const actor = await meetOwner();
  if (!actor) return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const action = meetAction.safeParse(form?.get("action"));
  if (!action.success) return new Response(null, { status: 400 });
  const scope = profileScopeSchema.safeParse(form?.get("profileScope"));
  if (!scope.success || scope.data !== profileScope({ id: actor.owner.user_id, role: "cliente" }, actor.owner.organization_id)) {
    // Não apagar a autorização em andamento da conta que assumiu esta sessão.
    return NextResponse.redirect(`${getPublicAppUrl()}/configuracoes?secao=meet&meet=sessao`, 303);
  }
  try {
    if (action.data === "disconnect") {
      const result = await meetDb().from("meet_connections").delete().match(actor.owner);
      if (result.error) throw result.error;
      return finish("desconectado");
    }
    if (!meetConfigured()) return finish("indisponivel");
    if (action.data === "sync") {
      await syncMeet(actor.owner);
      return finish("atualizado");
    }
    const ai_notes = form?.get("ai_notes") === "on" && Boolean(process.env.GROQ_API_KEY);
    const automatic = action.data === "automatic";
    const nonce = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const params = new URLSearchParams({
      client_id: getRequiredServerEnv("AUTH_GOOGLE_ID"), redirect_uri: getPublicAppUrl() + path,
      response_type: "code", access_type: "offline", prompt: "consent", login_hint: actor.email,
      state: nonce, scope: permissions(automatic).join(" "),
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    });
    const response = NextResponse.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params, 303);
    const state = JSON.stringify({ nonce, verifier, automatic, ai_notes, expires: Date.now() + 600000 });
    response.cookies.set(cookie, seal(state, actor.owner, "state"), {
      httpOnly: true, sameSite: "lax", secure: getPublicAppUrl().startsWith("https:"), path, maxAge: 600,
    });
    return response;
  } catch {
    return finish("falha");
  }
}

export async function GET(request: NextRequest) {
  const actor = await meetOwner();
  if (!actor) return new Response(null, { status: 403 });
  const query = request.nextUrl.searchParams;
  try {
    const saved = request.cookies.get(cookie)?.value ?? "";
    const state = stateSchema.parse(JSON.parse(open(saved, actor.owner, "state")));
    if (state.expires < Date.now() || query.get("state") !== state.nonce) return finish("falha");
    const code = query.get("code");
    if (!code) return finish("cancelado");
    const grant = meetGrant.parse(await googleToken({
      code, code_verifier: state.verifier, redirect_uri: getPublicAppUrl() + path, grant_type: "authorization_code",
    }));
    if (!permissions(state.automatic).every(scope => grant.scope.split(" ").includes(scope))) return finish("permissao");
    const account = meetAccount.parse(await googleJson("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: "Bearer " + grant.access_token },
    }));
    if (account.email.toLowerCase() !== actor.email.toLowerCase()) return finish("conta");
    const result = await meetDb().from("meet_connections").upsert({
      ...actor.owner, credential: seal(grant.refresh_token, actor.owner, "grant"),
      automatic: state.automatic, ai_notes: state.ai_notes, connected_at: new Date().toISOString(),
      last_success: null, last_attempt: null, failed: false,
    });
    if (result.error) throw result.error;
    return finish("conectado");
  } catch {
    return finish("falha");
  }
}
