import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/integrations/google-meet/route";
import { profileScope } from "@/lib/data/profile-scope";

vi.mock("server-only", () => ({}));
const { save, actor } = vi.hoisted(() => ({
  save: vi.fn(async () => ({ error: null })),
  actor: vi.fn(async () => ({ owner: { user_id: "u", organization_id: "o" }, email: "ana@example.org" })),
}));
vi.mock("@/lib/auth/authorization", () => ({}));
vi.mock("@/lib/integrations/meet-store", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/integrations/meet-store")>(),
  meetOwner: actor, meetDb: () => ({ from: () => ({ upsert: save }) }),
}));
const origin = "http://localhost:3000";
const url = origin + "/api/integrations/google-meet";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("exige origem, PKCE, estado e e-mail verificado da sessão e limita o escopo", async () => {
  vi.stubEnv("PUBLIC_APP_URL", origin);
  vi.stubEnv("AUTH_GOOGLE_ID", "test");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "test");
  vi.stubEnv("MEET_ENCRYPTION_KEY", "a1".repeat(32));
  expect((await POST(new NextRequest(url, { method: "POST" }))).status).toBe(403);
  const scope = profileScope({ id: "u", role: "cliente" }, "o");
  const start = await POST(new NextRequest(url, { method: "POST", headers: { origin }, body: new URLSearchParams({ action: "connect", profileScope: scope }) }));
  const query = new URL(start.headers.get("location")!).searchParams;
  expect(query.get("scope")).not.toContain("meetings.space.settings");
  expect(query.get("code_challenge_method")).toBe("S256");
  const cookie = start.headers.get("set-cookie")!.split(";")[0];
  const complete = (state: string) => GET(new NextRequest(url + "?code=test&state=" + state, { headers: { cookie } }));
  const grant = { access_token: "access", refresh_token: "secret", scope: query.get("scope") };
  const responses = [grant, { email: "outra@example.org", email_verified: true }, grant, { email: "ana@example.org", email_verified: true }];
  const fetcher = vi.fn(async () => Response.json(responses.shift()));
  vi.stubGlobal("fetch", fetcher);
  expect((await complete("bad")).headers.get("location")).toContain("meet=falha");
  expect(fetcher).not.toHaveBeenCalled();
  expect((await complete(query.get("state")!)).headers.get("location")).toContain("meet=conta");
  expect(save).not.toHaveBeenCalled();
  expect((await complete(query.get("state")!)).headers.get("location")).toContain("meet=conectado");
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    user_id: "u", organization_id: "o", credential: expect.not.stringContaining("secret"), automatic: false, ai_notes: false,
  }));
});

it.each(["connect", "automatic", "disconnect", "sync"])("recusa %s de uma tela aberta em outra conta ou empresa", async action => {
  vi.stubEnv("PUBLIC_APP_URL", origin);
  vi.stubEnv("AUTH_GOOGLE_ID", "test");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "test");
  vi.stubEnv("MEET_ENCRYPTION_KEY", "a1".repeat(32));
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const scope of [null, "invalido", profileScope({ id: "outra", role: "cliente" }, "o"),
    profileScope({ id: "u", role: "cliente" }, "outra")]) {
    const body = new URLSearchParams({ action });
    if (scope) body.set("profileScope", scope);
    const result = await POST(new NextRequest(url, { method: "POST", headers: { origin }, body }));
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe(origin + "/configuracoes?secao=meet&meet=sessao");
    expect(result.headers.has("set-cookie")).toBe(false);
  }
  expect(save).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
