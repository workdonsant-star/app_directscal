import { GET as boardAds } from "@/app/(app)/configuracoes/meta-ads/route";
import { GET as localAds, POST as publish } from "@/app/(app)/configuracoes/meta-local/route";
import { additionalMetaCookie, sealMeta } from "@/lib/integrations/meta-session";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/integrations/meta/route";
import { MetaSettings } from "@/app/(app)/configuracoes/meta-settings";
import { metaCookie, nonceCookie, openMeta } from "@/lib/integrations/meta-session";

const stub = vi.hoisted(() => ({ cookie: "", owner: true }));
vi.mock("next/headers", () => ({ cookies: () => ({ get: () => ({ value: stub.cookie }) }) }));
vi.mock("@/lib/auth/authorization", () => ({ getCurrentAppAccessContext: () => stub.owner ? {
  session: { token: "authjs:u", user: { id: "u", role: "cliente" } }, access: { primaryOrganizationId: "org" },
} : null }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => {
  const query = { select: () => query, eq: () => query, maybeSingle: () => ({ data: { role: "cliente" } }) };
  return { from: () => query };
} }));

const origin = "http://localhost:3000";
const url = origin + "/api/integrations/meta";
const token = "token-ficticio-para-teste";
const account = { account_id: "123", name: "Operação Brasil", business: { id: "456", name: "BM Brasil" }, account_status: 1, currency: "BRL" };
const post = (action: string, source = origin) => POST(new NextRequest(url, {
  method: "POST", headers: { origin: source }, body: new URLSearchParams({ action }),
}));
beforeEach(() => {
  stub.owner = true;
  stub.cookie = "";
  vi.stubEnv("PUBLIC_APP_URL", origin);
  vi.stubEnv("AUTH_SECRET", "segredo-ficticio-para-teste");
  vi.stubEnv("META_APP_ID", "123");
  vi.stubEnv("META_APP_SECRET", "teste");
  vi.stubEnv("META_CONFIG_ID", "");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("bloqueia outra origem e sessão ausente", async () => {
  expect((await post("connect", "https://example.org")).status).toBe(403);
  stub.owner = false;
  expect((await post("connect")).status).toBe(403);
  expect((await GET(new NextRequest(url))).status).toBe(403);
});

async function authorize(action = "connect") {
  const start = await post(action);
  const query = new URL(start.headers.get("location")!).searchParams;
  expect(query.get("redirect_uri")).toBe(url);
  const cookie = nonceCookie + "=" + start.cookies.get(nonceCookie)!.value;
  const complete = (state: string) => GET(new NextRequest(url + "?code=test&state=" + state, { headers: { cookie } }));
  return { complete, state: query.get("state")!, query };
}

it("valida o estado OAuth antes de trocar o código", async () => {
  const { complete, state, query } = await authorize();
  expect(query.get("scope")).toBe("ads_read");
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ access_token: token })).mockResolvedValueOnce(Response.json({ data: [account] }));
  vi.stubGlobal("fetch", fetcher);
  expect((await complete("x".repeat(42))).headers.get("location")).toContain("meta=expirado");
  expect(fetcher).not.toHaveBeenCalled();
  expect((await complete(state)).headers.get("location")).toContain("meta=conectado");
});

it("não salva token rejeitado ou sem contas", async () => {
  const { complete, state } = await authorize();
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ access_token: token }))
    .mockResolvedValueOnce(Response.json({ data: [] })));
  expect((await complete(state)).cookies.has(metaCookie)).toBe(false);
  expect((await complete(state)).headers.get("location")).toContain("meta=vazia");
});

it("pagina por cursor, protege o acesso por empresa e remove a conexão", async () => {
  const { complete, state } = await authorize();
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: token }))
    .mockImplementationOnce(async () => Response.json({ data: [account], paging: { next: "https://example.org", cursors: { after: "abc" } } }))
    .mockImplementation(async () => Response.json({ data: [account, account] }));
  vi.stubGlobal("fetch", fetcher);
  const response = await complete(state);
  expect(fetcher.mock.calls[2][0]).toMatch(/^https:\/\/graph.facebook.com\/.*after=abc/);
  expect(response.headers.get("set-cookie")).not.toContain(token);
  const cookie = response.cookies.get(metaCookie)!;
  expect(cookie.httpOnly).toBe(true);
  expect(await openMeta("outra", metaCookie, cookie.value)).toBeNull();
  stub.cookie = cookie.value;
  const html = renderToStaticMarkup(await MetaSettings({}));
  expect(html).toContain("BM Brasil");
  expect(html).toContain("Contas de anúncios (1)");
  expect(html).not.toContain(token);
  expect((await post("disconnect")).cookies.get(metaCookie)?.maxAge).toBe(0);
});

it("oferece somente o login da Meta e rejeita entrada manual", async () => {
  const html = renderToStaticMarkup(await MetaSettings({}));
  expect(html).toContain("Conectar com a Meta");
  expect(html).not.toMatch(/token|ads_read|META_APP|Graph API/i);
  expect((await post("token")).headers.get("location")).toContain("meta=invalido");
});

it("não pede configuração técnica ao cliente quando a integração está indisponível", async () => {
  vi.stubEnv("META_APP_ID", "");
  const html = renderToStaticMarkup(await MetaSettings({}));
  expect(html).toContain("equipe da DirectScal");
  expect(html).not.toMatch(/<form|token|ads_read|META_APP|Graph API/i);
});

it("só lê anúncios da conta autorizada e evita duplicar o valor de compras", async () => {
  const { complete, state } = await authorize();
  const stats = { account_currency: "BRL", spend: "50.00", action_values: [
    { action_type: "purchase", value: "150" }, { action_type: "omni_purchase", value: "150" },
  ] };
  const ad = { id: "543", name: "Peça A", effective_status: "ACTIVE", insights: { data: [stats] } };
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes("access_token")) return Response.json({ access_token: token });
    if (url.includes("adaccounts")) return Response.json({ data: [account] });
    return Response.json({ data: [ad, ad] });
  });
  vi.stubGlobal("fetch", fetcher);
  stub.cookie = (await complete(state)).cookies.get(metaCookie)!.value;
  expect(renderToStaticMarkup(await MetaSettings({ accountId: "456" }))).toContain("Conta indisponível");
  expect(fetcher.mock.calls.some(([url]) => url.includes("/ads?"))).toBe(false);
  const html = renderToStaticMarkup(await MetaSettings({ accountId: "123" }));
  expect(fetcher.mock.calls.at(-1)?.[0]).toContain("act_123/ads?");
  expect(html.match(/Peça A/g)).toHaveLength(1);
  expect(html).toContain("3,00x");
  expect(html).toContain("200%");
  expect(html).not.toContain(token);
});

function localRequest(search = "", site = "same-origin") {
  return localAds(new NextRequest(origin + "/configuracoes/meta-local" + search, { headers: {
    host: "localhost:3000", "sec-fetch-site": site, cookie: metaCookie + "=" + stub.cookie,
  } }));
}

it("limita a leitura da demo ao desenvolvimento local com sessão do dono", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await localRequest()).status).toBe(404);
  vi.stubEnv("NODE_ENV", "development");
  expect((await localRequest("", "cross-site")).status).toBe(404);
  expect((await localRequest("?conta=abc")).status).toBe(400);
  expect((await localRequest("?conta=1&conta=2")).status).toBe(400);
  expect((await localRequest()).status).toBe(409);
  stub.owner = false;
  expect((await localRequest()).status).toBe(401);
});

it("seleciona a única conta, pede escolha entre várias e não expõe credenciais", async () => {
  vi.stubEnv("NODE_ENV", "development");
  stub.cookie = await sealMeta(JSON.stringify(["org", "u"]), metaCookie, token, 3600);
  const accounts = [account];
  const fetcher = vi.fn(async (url: string) => url.includes("adaccounts")
    ? Response.json({ data: accounts })
    : Response.json({ data: [{ id: "9", name: "Anúncio real de teste", effective_status: "ACTIVE",
      insights: { data: [{ spend: "30", account_currency: "BRL" }] } }] }));
  vi.stubGlobal("fetch", fetcher);
  const single = await localRequest();
  expect(single.headers.get("cache-control")).toContain("no-store");
  const body = await single.json();
  expect(body.selected).toBe("123");
  expect(body.rows[0].metrics.adSpend).toBe(30);
  expect(JSON.stringify(body)).not.toContain(token);
  accounts.push({ ...account, account_id: "321" });
  expect((await (await localRequest()).json()).selected).toBeNull();
  expect((await localRequest("?conta=456")).status).toBe(403);
  expect(fetcher.mock.calls.filter(([url]) => url.includes("/ads?"))).toHaveLength(1);
  expect((await (await localRequest("?conta=321")).json()).selected).toBe("321");
});

it("isola a autorização adicional no ambiente local e reúne as contas sem duplicar", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await post("connect-local")).status).toBe(404);
  vi.stubEnv("NODE_ENV", "development");
  const { complete, state, query } = await authorize("connect-local");
  expect(query.get("scope")).toContain("ads_management");
  const second = { ...account, account_id: "456" };
  vi.stubGlobal("fetch", vi.fn(async (url: string, opts) => url.includes("oauth/access_token")
    ? Response.json({ access_token: token })
    : Response.json({ data: opts.headers.Authorization === "Bearer " + token ? [account, second] : [account] })));
  const response = await complete(state);
  expect(response.headers.get("location")).toContain("/demo/configuracoes?secao=meta&meta=conectado");
  expect(response.cookies.has(metaCookie)).toBe(false);
  const extra = response.cookies.get(additionalMetaCookie)!;
  expect(extra.httpOnly).toBe(true);
  stub.cookie = await sealMeta(JSON.stringify(["org", "u"]), metaCookie, "principal", 3600) + "; " + additionalMetaCookie + "=" + extra.value;
  const list = await (await localRequest("?lista=contas")).json();
  expect(list.accounts.map((a: typeof account) => a.account_id)).toEqual(["123", "456"]);
  expect(list.additional).toBe(true);
  expect((await post("disconnect-local")).cookies.get(additionalMetaCookie)?.maxAge).toBe(0);
});

async function sendTestAd(fields: Record<string, string>, image?: File, source = origin) {
  const body = new FormData();
  for (const [key, value] of Object.entries({ mode: "creative", name: "Teste", conta: "123", adset: "78", creative: "45", ...fields })) body.set(key, value);
  if (image) body.set("image", image);
  return publish(new NextRequest(origin + "/configuracoes/meta-local", { method: "POST", body, headers: {
    host: "localhost:3000", origin: source, "sec-fetch-site": "same-origin", cookie: metaCookie + "=" + stub.cookie,
  } }));
}

it("valida destino, inclui peças sem veiculação e só cria anúncios pausados", async () => {
  vi.stubEnv("NODE_ENV", "development");
  stub.cookie = await sealMeta(JSON.stringify(["org", "u"]), metaCookie, token, 3600);
  const writes: { url: string; body: URLSearchParams | FormData }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, options) => {
    if (options.method === "POST") {
      writes.push({ url, body: options.body });
      if (url.endsWith("/adimages")) return Response.json({ images: { a: { hash: "abc" } } });
      return Response.json({ id: url.endsWith("/adcreatives") ? "1234" : "987" });
    }
    if (url.includes("/adaccounts")) return Response.json({ data: [account] });
    if (url.includes("/adsets")) return Response.json({ data: [{ id: "78", name: "Exemplo" }] });
    return Response.json({ data: [{ id: "9", name: "Pausado", effective_status: "PAUSED" }] });
  }));
  expect((await (await localRequest()).json()).rows[0].metrics).toEqual({ currency: "BRL" });
  expect((await sendTestAd({}, undefined, "https://example.org")).status).toBe(404);
  expect((await sendTestAd({ conta: "999" })).status).toBe(403);
  expect((await sendTestAd({ adset: "99" })).status).toBe(403);
  expect((await sendTestAd({ mode: "image" })).status).toBe(400);
  expect(writes).toHaveLength(0);
  expect((await sendTestAd({ status: "ACTIVE" })).status).toBe(201);
  expect(writes[0].body.get("status")).toBe("PAUSED");
  const image = new File(["ficticio"], "foto.png", { type: "image/png" });
  const response = await sendTestAd({ mode: "image", page: "12", message: "Olá", link: "https://example.org" }, image);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ id: "987" });
  expect(writes.map(w => w.url.split("/").pop())).toEqual(["ads", "adimages", "adcreatives", "ads"]);
  expect(writes[2].body.get("object_story_spec")).toContain('"image_hash":"abc"');
  expect(writes[3].body.get("status")).toBe("PAUSED");
  expect(writes[3].body.get("creative")).toContain("1234");
});

it("Ads prontos autenticado valida o dono, consulta somente a conta autorizada e filtra a resposta",async()=>{
  const read=(query="")=>boardAds(new NextRequest(origin+"/configuracoes/meta-ads"+query,{
    headers:{cookie:metaCookie+"="+stub.cookie},
  }));
  const graph=vi.fn(async (url:string)=>url.includes("/me/adaccounts") ?
    Response.json({data:[account]}) : Response.json({data:[
      {id:"42",name:"Teste",effective_status:"ACTIVE",insights:{data:[{spend:"10",account_currency:"BRL",action_values:[{action_type:"purchase",value:"30"}]}]}},
      {id:"43",name:"Pausa",effective_status:"PAUSED"},
    ]}));
  vi.stubGlobal("fetch",graph);
  expect((await read()).status).toBe(409);
  stub.cookie=await sealMeta(JSON.stringify(["org","u"]),metaCookie,token,3600);
  stub.owner=false;
  expect((await read()).status).toBe(403);
  stub.owner=true;
  expect((await read("?conta=123&conta=123")).status).toBe(400);
  expect((await read("?lista=destinos")).status).toBe(400);
  expect(graph).not.toHaveBeenCalled();
  expect((await read("?conta=321")).status).toBe(403);
  expect(graph).toHaveBeenCalledTimes(1);
  const response=await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  const data=await response.json();
  expect(data.accounts).toEqual([{account_id:"123",name:account.name}]);
  expect(data.selected).toBe("123");
  expect(data.rows[0].metrics).toMatchObject({adSpend:10,adRevenue:30,adRoas:3,adRoi:2});
  expect(data.rows[1].metrics).toEqual({currency:"BRL"});
  expect(JSON.stringify(data)).not.toContain(token);
  graph.mockRejectedValueOnce(new Error("indisponível"));
  expect((await read()).status).toBe(502);
});

it("a conexão adicional das esteiras volta às Configurações autenticadas e exige loopback em desenvolvimento",async()=>{
  vi.stubEnv("NODE_ENV","production");
  expect((await post("connect-board")).status).toBe(404);
  expect((await post("disconnect-board")).status).toBe(404);
  vi.stubEnv("NODE_ENV","development");
  const {complete,state,query}=await authorize("connect-board");
  expect(query.get("scope")).toContain("ads_management");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({access_token:token}))
    .mockResolvedValueOnce(Response.json({data:[account]})));
  const response=await complete(state);
  expect(response.headers.get("location")).toBe(origin+"/configuracoes?secao=meta&meta=conectado");
  expect(response.cookies.get(additionalMetaCookie)?.path).toBe("/configuracoes");
  expect(response.cookies.get(metaCookie)).toBeUndefined();
  const disconnect=await post("disconnect-board");
  expect(disconnect.cookies.get(additionalMetaCookie)?.maxAge).toBe(0);
  expect(disconnect.cookies.get(metaCookie)).toBeUndefined();
});
