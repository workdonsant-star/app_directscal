import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const publicOrigin = "https://beta.example.invalid";
const address = "recuperar@example.invalid";
const sender = "teste@example.invalid";

export async function prepareAccounts(db, baseline, issue) {
  const { organization_id: org, user_id: owner } = baseline.find(row => row.content);
  const company = "Empresa fictícia";
  const key = randomUUID();
  const admins = [];
  for (const i of [1, 2]) {
    const id = randomUUID();
    const name = "Equipe " + i;
    const email = "equipe" + i + "@example.invalid";
    db.exec(`insert into next_auth.users(id,name,email) values('${id}','${name}','${email}');
      insert into public.organization_members(organization_id,user_id,role) values('${org}','${id}','superadmin');`);
    admins.push(await issue({ sub: id, id, userId: id, name, email, role: "superadmin", company, organizationId: org }));
  }
  db.exec(`
    update next_auth.users set name='Dona' where id='${owner}';
    insert into public.acquisition_campaigns(id,module_id,name,source,token,public_path)
      values('test','module_omdx','Teste Beta','Anúncio fictício','beta-teste','/a/beta-teste');
    insert into public.acquisition_campaign_fields(campaign_id,id,label,type,required,order_index)
      values ('test','nome','Nome','text',true,1),('test','email','E-mail','email',true,2),('test','cnpj','CNPJ','text',true,3);
  `);
  const inbox = [];
  return {
    serverEnv: {
      PUBLIC_APP_URL: publicOrigin, RESEND_API_KEY: key, RESEND_FROM_EMAIL: sender,
      FEATURE_ACQUISITION: "true", SYMBACH_BETA_CAMPAIGN_SLUG: "beta-teste",
    },
    testEnv: {
      DIRECTSCAL_E2E_BETA: "true", DIRECTSCAL_E2E_FIRST_ACCESS: "true",
      DIRECTSCAL_E2E_SUPERADMIN_STATE: admins[0], DIRECTSCAL_E2E_REVIEWER_STATE: admins[1],
      DIRECTSCAL_E2E_OWNER_STATE: await issue({ sub: owner, id: owner, userId: owner, name: "Dona",
        email: "cliente@example.invalid", role: "cliente", company, organizationId: org }),
    },
    async handle(req, res) {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/registro/12345678000195" && req.method === "GET") {
        res.end(JSON.stringify({ cnpj: "12345678000195", razao_social: "Empresa Fictícia" }));
        return;
      }
      if (req.url !== "/test-mail" || req.method !== "POST" || req.headers.authorization !== "Bearer " + key) {
        res.writeHead(403).end();
        return;
      }
      let raw = "";
      for await (const part of req) raw += part;
      const { to, from, html, text } = JSON.parse(raw);
      assert.deepEqual(to, [address]);
      assert.equal(from, sender);
      const link = new URL(text.split("\n").find(line => line.startsWith(publicOrigin + "/")));
      assert.ok(link.pathname === "/recuperar-senha" && !link.search && link.hash.startsWith("#codigo="));
      assert.ok(html.includes('href="' + link.href + '"'));
      inbox.push({ link, receipt: req.headers["idempotency-key"] });
      res.end(JSON.stringify({ id: randomUUID() }));
    },
    async verify(url, outputDir, calls) {
      const counts = () => db.exec(`select count(*), count(distinct a.user_id), count(distinct a.organization_id)
        from app_private.acquisition_account_setups a
        join public.acquisition_leads l on l.id=a.lead_id and l.user_id=a.user_id and l.organization_id=a.organization_id
        join public.organization_members m on m.user_id=a.user_id and m.organization_id=a.organization_id
        where l.campaign_id='test' and m.role='cliente';`);
      assert.equal(counts(), "4|4|4");
      assert.equal(inbox.length, 0);
      await checkRecovery(db, url, outputDir, inbox);
      assert.equal(counts(), "5|5|5");
      for (const name of ["complete_acquisition_account", "start_customer_password_reset",
        "claim_password_reset_delivery", "finish_password_reset_delivery", "complete_customer_password_reset"]) {
        assert.ok([...calls].some(call => call.startsWith("/rpc/" + name + " 2")), name);
      }
    },
  };
}

async function checkRecovery(db, server, outputDir, inbox) {
  assert.match(server, /^http:\/\/127\.0\.0\.1:\d+$/);
  // NextURL usa localhost no retorno de signOut. Mantenha a mesma origem desde o login.
  const baseURL = "http://localhost:" + new URL(server).port;
  const browser = await chromium.launch();
  try {
    const open = async (width = 1440) => {
      const page = await browser.newPage({ baseURL, viewport: { width, height: 900 },
        serviceWorkers: "block", colorScheme: width === 375 ? "dark" : "light" });
      await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
      return page;
    };
    const login = async (page, password) => {
      if (page.url() !== baseURL + "/entrar") await page.goto("/entrar");
      await page.getByLabel("E-mail", { exact: true }).fill(address);
      await page.getByLabel("Senha", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await page.waitForURL("**/onboarding");
      const session = await page.request.get("/api/auth/session");
      assert.equal((await session.json()).user.email, address);
    };
    const desktop = await open();
    const mobile = await open(375);
    const password = randomUUID();
    const values = { nome: "Teste Recuperação", email: address, cnpj: "12345678000195",
      foco_beta: "Copy e Vídeo", periodo_preferido: "Tarde" };
    const register = () => desktop.request.post("/api/acquisition/register",
      { data: { slug: "beta-teste", password, values } });
    const responses = await Promise.all([register(), register()]);
    assert.deepEqual(responses.map(response => response.status()).sort(), [201, 409]);
    await login(desktop, password);
    await login(mobile, password);
    const protectedPage = "/api/operations/pipelines";
    for (const page of [desktop, mobile]) assert.equal((await page.request.get(protectedPage)).status(), 200);
    console.log("✓ Inscrição simultânea cria uma conta e duas sessões independentes entram pelo formulário");

    const reset = await open(375);
    await reset.goto("/recuperar-senha");
    await reset.getByLabel("E-mail", { exact: true }).fill(address);
    const request = reset.waitForResponse(response => response.url().endsWith("/api/auth/reset-password"));
    await reset.getByRole("button", { name: "Solicitar recuperação" }).click();
    const answer = await request;
    assert.equal(answer.status(), 200);
    assert.equal(answer.headers()["cache-control"], "no-store");
    for (const email of [address, "inexistente@example.invalid", "cliente@example.invalid", "equipe1@example.invalid"]) {
      const result = await reset.request.post("/api/auth/reset-password", { data: { email } });
      assert.equal(result.status(), 200);
      assert.deepEqual(await result.json(), await answer.json());
    }
    const delivered = () => db.exec("select count(*) from app_private.password_reset_deliveries where status='enviado' and attempts=1;");
    for (let n=0; n<80 && (!inbox.length || delivered() !== "1"); n++) await delay(100);
    assert.equal(inbox.length, 1);
    const { link, receipt } = inbox[0];
    const token = new URLSearchParams(link.hash.slice(1)).get("codigo");
    assert.ok(token && receipt === "password-reset-" + token.split(".")[0]);
    assert.equal(delivered(), "1");
    const next = randomUUID();
    await reset.goto(link.pathname + link.hash);
    const field = reset.getByLabel("Nova senha", { exact: true });
    await field.waitFor();
    assert.ok(reset.url() === baseURL + "/recuperar-senha");
    await field.fill(next);
    await reset.getByLabel("Confirme a nova senha").fill(next);
    await reset.getByRole("button", { name: "Salvar nova senha" }).click();
    await reset.getByText(/Senha alterada/).waitFor();
    await reset.getByRole("heading", { name: "Acesso recuperado" }).waitFor();
    await reset.screenshot({ path: join(outputDir,"senha-alterada.png") });
    const replay = await reset.request.post("/api/auth/reset-password/complete",
      { data: { token, password, confirmation: password } });
    assert.equal(replay.status(), 400);
    assert.equal(replay.headers()["cache-control"], "no-store");
    for (const page of [desktop, mobile, reset]) {
      assert.equal((await page.request.get(protectedPage)).status(), 401);
    }
    const signOut = reset.waitForResponse(response => response.url().endsWith("/api/auth/signout"));
    await reset.getByRole("button", { name: "Entrar com a nova senha" }).click();
    assert.equal((await signOut).status(), 200);
    await reset.waitForURL(baseURL + "/entrar");
    await login(reset, next);
    assert.equal((await reset.request.get(protectedPage)).status(), 200);
    assert.equal(inbox.length, 1);
    console.log("✓ Uma mensagem local, resposta pública uniforme, link de uso único, sessões antigas encerradas e nova entrada");
  } finally {
    await browser.close();
  }
}
