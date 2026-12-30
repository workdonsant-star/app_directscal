import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { chromium, request } from "@playwright/test";
import jwt from "jsonwebtoken";

const google = "https://accounts.google.com";
const googleCallback = "/api/auth/callback/google";
const slackCallback = "/api/integrations/slack/oauth";
const manual = { maxRedirects: 0 };

async function verifyWorkspace(owner, other, label) {
  const pipelines = "/api/operations/pipelines";
  const items = "/api/operations/items";
  const stages = ["Entrada", "Concluída"].map((title, i) => ({ id: randomUUID(), title, completed: i === 1 }));
  const created = await owner.post(pipelines, { ...manual, data: {
    action: "create", title: "Produção " + label, stages, participants: {},
  } });
  assert.equal(created.status(), 201);
  const { id: pipelineId } = await created.json();
  const offer = { action: "create", pipelineId, stageId: stages[0].id, kind: "offer",
    title: "Oferta " + label, code: "AUR" + label, productId: null };
  const list = items + "?pipelineId=" + pipelineId;
  const saved = await owner.post(items, { ...manual, data: [offer] });
  assert.equal(saved.status(), 201);
  const [item] = await saved.json();
  const workspace = await other.get(pipelines, manual);
  assert.equal(workspace.status(), 200);
  assert.ok(!(await workspace.json()).pipelines.some(p => p.id === pipelineId));
  assert.equal((await other.get(list, manual)).status(), 403);
  assert.equal((await other.post(items, { ...manual, data: [{ ...offer, code: "EXT" + label }] })).status(), 403);
  const current = await owner.get(list, manual);
  assert.equal(current.status(), 200);
  assert.deepEqual((await current.json()).map(row => row.id), [item.id]);
  assert.equal((await owner.get("/api/admin/acquisition", manual)).status(), 403);
  return pipelineId;
}

export function prepareOAuth(db, baseline) {
  assert.equal(db.exec("select current_database()='copia' and current_setting('listen_addresses')=''"), "t");
  const owners = [true, false].map(hasAsset => baseline.find(row => Boolean(row.content) === hasAsset));
  const readMemberships = () => db.query(`select m.id, m.organization_id, m.user_id, m.role, o.name, o.domain
    from public.organization_members m join public.organizations o on o.id=m.organization_id order by m.id`).rows;
  const memberships = readMemberships();
  const client = randomUUID();
  const secret = randomUUID();
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const codes = new Map();
  const subjects = new Map();
  let origin;
  let exchanges = 0;
  let unexpected = 0;

  function checkIdentities() {
    assert.deepEqual(readMemberships(), memberships, "O login precisa preservar as empresas e os papéis de origem.");
    assert.equal(db.exec("select count(*) from next_auth.accounts where provider='google'"), "2");
    assert.equal(db.exec("select count(*) from next_auth.users"), "2");
  }

  async function handle(req, res) {
    const json = payload => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(payload));
    if (req.url === "/google/discovery" && req.method === "GET") return json({
      issuer: google, authorization_endpoint: google + "/o/oauth2/v2/auth",
      token_endpoint: "https://oauth2.googleapis.com/token",
      userinfo_endpoint: "https://www.googleapis.com/oauth2/v3/userinfo",
      code_challenge_methods_supported: ["S256"],
    });
    let input = "";
    for await (const part of req) input += part;
    const params = new URLSearchParams(input);
    const code = params.get("code");
    const grant = codes.get(code);
    if (req.method === "POST" && grant && codes.delete(code) && params.get("redirect_uri") === origin + grant.path) {
      if (req.url === "/google/token" && grant.path === googleCallback) {
        const challenge = createHash("sha256").update(params.get("code_verifier") ?? "").digest("base64url");
        if (challenge === grant.challenge && req.headers.authorization === "Basic " + Buffer.from(client + ":" + secret).toString("base64")) {
          if (!subjects.has(grant.email)) subjects.set(grant.email, randomUUID());
          const id = jwt.sign({ email: grant.email, email_verified: grant.verified, name: "Pessoa de teste" },
            privateKey, { algorithm: "RS256", issuer: google, audience: client, subject: subjects.get(grant.email), expiresIn: 60 });
          return json({ id_token: id, access_token: randomUUID(), token_type: "Bearer", expires_in: 60 });
        }
      }
      if (req.url === "/slack/oauth.v2.access" && grant.path === slackCallback &&
          params.get("client_id") === client && params.get("client_secret") === secret) {
        exchanges++;
        return json({ ok: true, team: { id: grant.team, name: "Aurora" }, bot_user_id: "UBOT",
          access_token: randomUUID(), scope: "chat:write,im:write,users:read" });
      }
    }
    unexpected++;
    res.writeHead(400).end();
  }

  function authorize(target, email, verified) {
    assert.equal(target.origin + target.pathname, google + "/o/oauth2/v2/auth");
    assert.equal(target.searchParams.get("client_id"), client);
    assert.equal(target.searchParams.get("redirect_uri"), origin + googleCallback);
    assert.equal(target.searchParams.get("code_challenge_method"), "S256");
    const code = randomUUID();
    codes.set(code, { path: googleCallback, email, verified, challenge: target.searchParams.get("code_challenge") });
    return code;
  }

  async function login(ctx, email, verified, owner) {
    const providers = await (await ctx.get("/api/auth/providers", manual)).json();
    assert.equal(providers.google.callbackUrl, origin + googleCallback);
    const { csrfToken } = await (await ctx.get("/api/auth/csrf", manual)).json();
    const start = await ctx.post("/api/auth/signin/google", { ...manual, headers: { "X-Auth-Return-Redirect": "1" },
      form: { csrfToken, callbackUrl: origin + "/inicio" } });
    const target = new URL((await start.json()).url);
    const code = authorize(target, email, verified);
    const result = await ctx.get(googleCallback, { ...manual, params: { code } });
    assert.equal(result.status(), 302);
    assert.equal(new URL(result.headers().location).origin, origin);
    const session = await (await ctx.get("/api/auth/session", manual)).json();
    assert.ok(!codes.has(code), "O provedor local precisa consumir o código.");
    if (!owner) {
      assert.ok(!session?.user);
      assert.equal(new URL(result.headers().location).searchParams.get("error"), "AccessDenied");
      return;
    }
    assert.equal(new URL(result.headers().location).pathname, "/inicio");
    assert.equal(session?.user?.id, owner.user_id);
    assert.equal(session.user.email, email);
    assert.equal(session.user.role, "cliente");
  }

  async function browserLogin(page, index, destination) {
    const email = index ? "outra@example.invalid" : "cliente@example.invalid";
    // O redirecionamento simulado usa o PKCE iniciado pelo botão da tela.
    await page.route(google + "/o/oauth2/v2/auth**", route => {
      const code = authorize(new URL(route.request().url()), email, true);
      return route.fulfill({ status: 302, headers: { location: origin + googleCallback + "?code=" + code } });
    }, { times: 1 });
    const [callback] = await Promise.all([
      page.waitForResponse(res => new URL(res.url()).pathname === googleCallback),
      page.getByRole("button", { name: "Entrar com Google" }).click(),
    ]);
    assert.equal(callback.status(), 302);
    assert.equal(callback.headers().location, origin + "/entrar");
    await page.waitForURL(origin + destination);
    const session = await (await page.request.get("/api/auth/session", manual)).json();
    assert.equal(session?.user?.id, owners[index].user_id);
    assert.equal(session.user.role, "cliente");
    assert.equal(session.user.email, email);
    assert.equal(session.user.company, memberships.find(m => m.user_id === owners[index].user_id).name);
  }

  async function checkLogout(page) {
    await page.getByRole("button", { name: "Entrar com Google" }).waitFor();
    const session = await page.request.get("/api/auth/session", manual);
    assert.equal(session.status(), 200);
    assert.ok(!(await session.json())?.user);
    assert.equal((await page.request.get("/api/operations/pipelines", manual)).status(), 401);
  }

  async function install(ctx) {
    const res = await ctx.get("/api/integrations/slack/install", manual);
    assert.equal(res.status(), 307);
    const target = new URL(res.headers().location);
    assert.equal(target.origin + target.pathname, "https://slack.com/oauth/v2/authorize");
    assert.equal(target.searchParams.get("redirect_uri"), origin + slackCallback);
    const state = target.searchParams.get("state");
    assert.ok(state);
    return state;
  }

  async function connect(ctx, state, team, expected) {
    const code = randomUUID();
    codes.set(code, { path: slackCallback, team });
    const result = await ctx.get(slackCallback, { ...manual, params: { state, code } });
    assert.equal(result.status(), 307);
    const location = new URL(result.headers().location);
    assert.equal(location.origin, origin);
    assert.equal(location.searchParams.get("slack"), expected);
    codes.delete(code);
  }

  async function openLogin(browser, url) {
    // NextURL normaliza o loopback no callback. Use o mesmo host desde o CSRF.
    origin = url.replace("127.0.0.1", "localhost");
    const page = await browser.newPage({ baseURL: origin, serviceWorkers: "block" });
    page.setDefaultTimeout(12000);
    await page.route("**/*", route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await page.goto("/entrar");
    return page;
  }

  async function checkOnboarding(page, index) {
    await browserLogin(page, index, "/onboarding");
    await page.getByRole("heading", { name: "Prepare sua empresa para começar" }).waitFor();
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await checkLogout(page);
  }

  async function checkLogins(url) {
    const browser = await chromium.launch();
    try {
      const page = await openLogin(browser, url);
      for (const index of [0, 1]) await checkOnboarding(page, index);
      checkIdentities();
      assert.equal(unexpected, 0);
      assert.equal(exchanges, 0);
    } finally {
      await browser.close();
    }
  }

  async function verify(url) {
    const contexts = [];
    const browser = await chromium.launch();
    try {
      const page = await openLogin(browser, url);
      await checkOnboarding(page, 0);
      console.log("✓ Primeiro vínculo pelo botão do painel, configuração inicial e saída sem sessão");

      for (let i = 0; i < 3; i++) contexts.push(await request.newContext({ baseURL: origin }));
      const [a, b, denied] = contexts;
      await login(denied, "cliente@example.invalid", false);
      await login(denied, "ausente@example.invalid", true);
      await login(a, "cliente@example.invalid", true, owners[0]);
      await login(b, "outra@example.invalid", true, owners[1]);
      checkIdentities();
      console.log("✓ Login OIDC local com PKCE em duas empresas e duas recusas sem sessão");
      assert.equal((await denied.get("/api/operations/pipelines", manual)).status(), 401);
      const ids = [await verifyWorkspace(a, b, "A"), await verifyWorkspace(b, a, "B")];
      console.log("✓ As próprias sessões OAuth criaram ofertas e recusaram acesso cruzado e administração global");

      const state = await install(a);
      await connect(denied, state, "TA", "erro");
      await connect(b, state, "TA", "erro");
      assert.equal(exchanges, 0);
      await connect(a, state, "TA", "conectado");
      await connect(b, await install(b), "TA", "erro");
      await connect(b, await install(b), "TB", "conectado");
      assert.equal(exchanges, 3);
      const installations = db.query(`select team_id, organization_id, installed_by_user_id
        from app_private.slack_installations where revoked_at is null order by team_id`).rows;
      assert.deepEqual(installations, owners.map((owner, i) => ({
        team_id: i ? "TB" : "TA", organization_id: owner.organization_id, installed_by_user_id: owner.user_id,
      })));
      for (const index of [1, 0]) {
        await page.emulateMedia({ colorScheme: index ? "light" : "dark" });
        await browserLogin(page, index, "/inicio");
        await page.getByRole("tablist", { name: "Visão geral" }).waitFor();
        const list = await page.request.get("/api/operations/pipelines", manual);
        assert.equal(list.status(), 200);
        const visible = (await list.json()).pipelines.map(p => p.id);
        assert.ok(visible.includes(ids[index]) && !visible.includes(ids[1 - index]));
        await page.goto("/operacoes/esteiras?esteira=" + ids[index]);
        const own = index ? "B" : "A";
        const other = index ? "A" : "B";
        await page.getByRole("heading", { name: "Produção " + own, exact: true }).waitFor();
        await page.getByText("Oferta " + own, { exact: true }).waitFor();
        assert.equal(await page.getByText("Oferta " + other, { exact: true }).count(), 0);
        assert.equal(await page.getByText("Produção " + other, { exact: true }).count(), 0);
        await page.getByRole("button", { name: /^Abrir menu de / }).click();
        await page.getByRole("menuitem", { name: "Sair", exact: true }).click();
        await checkLogout(page);
      }
      checkIdentities();
      assert.equal(codes.size, 0);
      console.log("✓ Troca de conta na mesma aba, esteiras separadas e saída pelo menu das duas empresas");
      assert.equal(db.exec("select count(*) from app_private.slack_delivery_jobs"), "0");
      assert.equal(db.exec("select count(*) from cron.job where active"), "0");
      assert.equal(unexpected, 0);
      console.log("✓ Slack simulado com retorno por dono, troca de conta recusada, vínculo preservado e filas vazias");
    } finally {
      await browser.close();
      await Promise.all(contexts.map(ctx => ctx.dispose()));
    }
  }

  return { handle, verify, checkLogins, serverEnv: { AUTH_GOOGLE_ID: client, AUTH_GOOGLE_SECRET: secret,
    // A primeira conta tem um papel diferente no cadastro corporativo. Só a segunda depende do vínculo.
    AUTH_ALLOWED_DOMAINS: "example.invalid", AUTH_ALLOWED_EMAILS: "cliente@example.invalid",
    AUTH_ADMIN_EMAILS: "cliente@example.invalid",
    SLACK_CLIENT_ID: client, SLACK_CLIENT_SECRET: secret, SLACK_SIGNING_SECRET: randomUUID() } };
}
