import { test, expect } from "@playwright/test";

test.skip(process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true" || process.env.DIRECTSCAL_E2E_BETA !== "true",
  "Somente campanha descartável com consulta de CNPJ isolada e dados fictícios.");

const cases = [375, 1440].flatMap(width => [false, true].map(manual => ({ width, manual })));
const firstAccess = process.env.DIRECTSCAL_E2E_FIRST_ACCESS === "true";
for (const { width, manual } of cases) test(`inscrição no Beta com entrada ${manual ? "manual após falha" : "automática"} em ${width}`, async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  await page.emulateMedia({ colorScheme: width === 375 ? "light" : "dark" });
  const slug = "beta-teste";
  const email = "beta-" + width + "-" + Date.now() + "@example.invalid";
  const password = crypto.randomUUID();
  const values = { nome: "Teste Beta", email, cnpj: "12345678000195", foco_beta: "Copy e Vídeo", periodo_preferido: "Tarde" };
  const url = "/api/acquisition/register";
  const invalid = await page.request.post(url, { data: { slug, password, values: { ...values, periodo_preferido: "indefinido" } } });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).message).toContain("preferência");
  await page.goto("/a/" + slug + "?utm_source=simulacao&utm_campaign=beta-teste");
  await expect(page.getByText("Participe do Beta do Symbach")).toBeVisible();
  await page.screenshot({ path: info.outputPath("entrada.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Continuar com e-mail" }).click();
  await page.getByLabel(/^Nome/).fill(values.nome);
  await page.getByLabel(/^E-mail/).fill(email);
  const cnpj = page.getByLabel(/^CNPJ/);
  await cnpj.fill("11111111111111");
  await cnpj.blur();
  await expect(page.getByText(/CNPJ válido/)).toBeVisible();
  await cnpj.fill(values.cnpj);
  await cnpj.blur();
  const select = async (label: RegExp, name: string) => {
    await page.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name, exact: true }).click();
  };
  await select(/Qual fluxo/, values.foco_beta);
  await page.screenshot({ path: info.outputPath("preferencia.png"), animations: "disabled" });
  await select(/Preferência para/, values.periodo_preferido);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  const confirm = page.getByLabel("Confirmar senha", { exact: true });
  await confirm.fill(password);
  let interrupted = false;
  if (manual) {
    await page.route(target => target.pathname === "/api/auth/callback/credentials", async route => {
      interrupted = true;
      await route.abort("failed");
    }, { times: 1 });
  }
  const response = page.waitForResponse(r => r.url().endsWith(url));
  await confirm.blur();
  expect((await response).status()).toBe(201);
  await expect(page.getByText("Inscrição recebida")).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Preferência de horário · Tarde")).toBeVisible();
  expect(interrupted).toBe(manual);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({ path: info.outputPath(manual ? "entrada-manual-" + width + ".png" : "confirmacao.png"), animations: "disabled" });
  if (manual) {
    const session = await page.request.get("/api/auth/session");
    expect((await session.json())?.user).toBeUndefined();
    await page.getByRole("link", { name: "Entrar com a conta criada" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
  } else {
    const link = page.getByRole("link", { name: "Acessar Maturidade" });
    await expect(link).toBeVisible();
    if (firstAccess) await link.click();
  }
  if (firstAccess) {
    await expect(page).toHaveURL(/\/onboarding$/, { timeout: 25000 });
    await expect(page.getByRole("heading", { name: "Prepare sua empresa para começar" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Conectar Slack" })).toBeDisabled();
    await expect(page.getByRole("status")).toContainText("A conexão com o Slack precisa ser habilitada");
    expect((await page.request.post("/api/settings/onboarding")).status()).toBe(409);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath("primeiro-acesso-" + width + ".png"), fullPage: true });
  } else if (manual) {
    await expect(page).toHaveURL(/\/inicio/, { timeout: 25000 });
    await expect(page.getByRole("heading", { level: 1, name: "Hoje", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Analytics", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Tráfego", exact: true })).toBeVisible();
    const management = page.getByRole("tab", { name: "Rotinas e ativos de gestão" });
    await management.click();
    await expect(management).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Nenhuma rotina disponível para esta empresa.")).toBeVisible();
    await expect(page.getByText("Indicadores de consulta indisponíveis.")).toHaveCount(0);
  }
  const session = await page.request.get("/api/auth/session");
  expect((await session.json()).user).toMatchObject({ email, role: "cliente" });
  const duplicate = await page.request.post(url, { data: { slug, password, values } });
  expect(duplicate.status()).toBe(409);
  const variant = await page.request.post(url, {
    data: { slug, password, values: { ...values, email: "  " + email.toUpperCase() + "  " } },
  });
  expect(variant.status()).toBe(409);
  // Libera o formulário e o cliente de desenvolvimento, mantendo a sessão para testar acesso por URL.
  await page.goto("about:blank");
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  try {
    await admin.goto("/admin/leads", { waitUntil: "networkidle" });
    const row = admin.getByRole("row").filter({ hasText:email });
    await expect(row).toHaveCount(1);
    for (const value of ["Teste Beta","Anúncio fictício","Conta criada"]) await expect(row).toContainText(value);
    const link = row.getByRole("link");
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^\/admin\/leads\/[a-f0-9-]+$/);
    // Verifique a leitura direta e compile a rota antes da navegação cliente no servidor de desenvolvimento.
    const direct = await admin.request.get(href!);
    expect(direct.status()).toBe(200);
    expect(await direct.text()).toContain(values.periodo_preferido);
    await link.click();
    await expect(admin).toHaveURL(new URL(href!,admin.url()).href);
    await expect(admin.getByText(values.foco_beta, {exact:true})).toBeVisible();
    await expect(admin.getByText(values.periodo_preferido, {exact:true})).toBeVisible();
    const detail = admin.url();
    await admin.reload();
    await expect(admin.getByText(values.periodo_preferido, {exact:true})).toBeVisible();
    // A confirmação pode recarregar no servidor de desenvolvimento. Preserve a sessão em outra aba.
    const customer = await page.context().newPage();
    try {
      await customer.goto(detail);
      await expect(customer).not.toHaveURL(detail);
      await expect(customer.getByText("Anúncio fictício")).toHaveCount(0);
    } finally {
      await customer.close();
    }
  } finally {
    await admin.close();
  }
});

test("campanha compartilhada preserva rascunho em conflito e segue a demo", async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  const viewport = { width: 1440, height: 1000 };
  const editor = await browser.newPage({
    baseURL,
    viewport,
    storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE,
  });
  const reviewer = await browser.newPage({
    baseURL,
    viewport,
    storageState: process.env.DIRECTSCAL_E2E_REVIEWER_STATE,
  });
  const demo = await browser.newPage({ baseURL, viewport });
  const owner = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const url = "/api/admin/campaigns";
  try {
    expect((await owner.request.post(url, { data: {} })).status()).toBe(403);
    const positions = [];
    for (const page of [editor, demo]) {
      await page.goto((page === demo ? "/demo" : "") + "/admin/campanhas");
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Criar campanha" }).click();
      await expect(page.locator("#campaign-name")).toBeVisible();
      const dialog = page.getByRole("dialog");
      await dialog.locator("#campaign-name").fill("Ciclo de janeiro");
      await dialog.locator("#campaign-slug").fill("ciclo-janeiro");
      await page.evaluate(() => document.fonts.ready.then(() => true));
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({
          path: info.outputPath(
            "s12-campanha-" + (page === demo ? "demo-" : "painel-") + colorScheme + ".png",
          ),
          animations: "disabled",
        });
      }
      positions.push(
        await dialog
          .locator("#campaign-name, #campaign-source, #campaign-slug")
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON())),
      );
      await dialog.getByRole("button", { name: "Criar campanha" }).click();
      await expect(page.getByRole("row").filter({ hasText: "Ciclo de janeiro" })).toBeVisible();
    }
    expect(positions[0]).toEqual(positions[1]);
    const snapshot = async () =>
      (await (await reviewer.request.get("/api/admin/acquisition")).json()).campaigns.find(
        (item: { slug: string }) => item.slug === "ciclo-janeiro",
      );
    const initial = await snapshot();
    expect(initial.name).toBe("Ciclo de janeiro");
    expect((await reviewer.request.post(url, { data: initial })).status()).toBe(409);
    expect((await reviewer.request.post(url, { data: { ...initial, id: "outra" } })).status()).toBe(409);
    expect((await reviewer.request.put(url, { data: { ...initial, id: "ausente" } })).status()).toBe(404);
    expect((await reviewer.request.put(url, { data: { ...initial, moduleId: "ausente" } })).status()).toBe(
      400,
    );
    await reviewer.goto("/admin/campanhas", { waitUntil: "networkidle" });
    for (const page of [editor, reviewer]) {
      await page
        .getByRole("row")
        .filter({ hasText: initial.name })
        .getByRole("button", { name: "Configurar campanha" })
        .click();
      await page.locator("#campaign-name").fill(page === editor ? "Meu rascunho" : "Ciclo revisado");
    }
    await reviewer.locator("#nome-label").fill("Nome de contato");
    await reviewer.getByRole("button", { name: "Salvar configuração" }).click();
    await expect(reviewer.getByRole("row").filter({ hasText: "Ciclo revisado" })).toBeVisible();
    await editor.getByRole("button", { name: "Salvar configuração" }).click();
    await expect(editor.getByText(/A campanha mudou/)).toBeVisible();
    await expect(editor.locator("#campaign-name")).toHaveValue("Meu rascunho");
    await editor.getByRole("button", { name: "Cancelar" }).click();
    await editor
      .getByRole("row")
      .filter({ hasText: "Ciclo revisado" })
      .getByRole("button", { name: "Configurar campanha" })
      .click();
    await expect(editor.locator("#nome-label")).toHaveValue("Nome de contato");
    expect((await snapshot()).name).toBe("Ciclo revisado");
  } finally {
    await Promise.all([editor, reviewer, demo, owner].map((page) => page.close()));
  }
});
