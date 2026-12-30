import { chromium, expect, test, type Page } from "@playwright/test";

test.skip(process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true", "Somente laboratório descartável.");

for (const width of [375, 1440])
  for (const colorScheme of ["light", "dark"] as const) {
    test("Recuperação e resposta pública em " + width + " " + colorScheme, async ({ page }, info) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const calls: string[] = [];
      await page.route("**/api/auth/reset-password", async (route) => {
        calls.push(route.request().method());
        await route.fulfill({ status: 200, json: { message: "Solicitação recebida." } });
      });
      const fits = async () =>
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const baseline = [];
      for (const prefix of ["/demo", ""]) {
        await page.goto(prefix + "/recuperar-senha");
        const submit = page.getByRole("button", { name: "Solicitar recuperação" });
        await expect(submit).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await fits();
        baseline.push(
          await page.locator("form").evaluate((form) =>
            Array.from(form.querySelectorAll("input,button,a,label")).map((el) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              const { fontSize, fontWeight, color, borderRadius, backgroundColor } = getComputedStyle(el);
              return {
                x,
                y: y - form.getBoundingClientRect().top,
                width,
                height,
                fontSize,
                fontWeight,
                color,
                borderRadius,
                backgroundColor,
              };
            }),
          ),
        );
        await page.screenshot({
          path: info.outputPath(
            "recuperacao-" + (prefix ? "demo" : "app") + "-" + width + "-" + colorScheme + ".png",
          ),
          caret: "initial",
          animations: "disabled",
        });
        await page.getByLabel("E-mail", { exact: true }).fill("teste@example.invalid");
        await submit.press("Enter");
        await expect(page.locator("form [role=status]")).toContainText(
          prefix ? "Nenhuma mensagem" : "Solicitação recebida",
        );
        expect(calls).toEqual(prefix ? [] : ["POST"]);
        await expect(page.getByRole("link", { name: "Voltar para entrar" })).toHaveAttribute(
          "href",
          prefix + "/entrar",
        );
      }
      expect(baseline[0]).toEqual(baseline[1]);
      await page.goto("/r/teste-invalido");
      await expect(page.getByText("Link inválido", { exact: true })).toBeVisible();
      await fits();
      await page.goto("/demo/responder");
      await expect(page.getByText("Resposta anônima", { exact: true })).toBeVisible();
      await fits();
      await page.screenshot({
        path: info.outputPath("resposta-" + width + "-" + colorScheme + ".png"),
        caret: "initial",
        animations: "disabled",
      });
    });
  }

for (const company of ["A", "B"]) {
  test("Coleta e links públicos da empresa " + company, async ({ page, browser, baseURL }, info) => {
    test.setTimeout(120000);
    const other = company === "A" ? "B" : "A";
    const mobile = company === "A";
    await page.setViewportSize({ width: mobile ? 375 : 1440, height: mobile ? 812 : 900 });
    await page.emulateMedia({ colorScheme: mobile ? "light" : "dark", reducedMotion: "reduce" });
    await page.goto("/r/coleta-" + company + "-operacao-expirada");
    await expect(page.getByText("Link expirado", { exact: true })).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
    for (const group of ["fundador", "lideranca", "operacao"]) {
      const path = "/r/coleta-" + company + "-" + group;
      await page.goto(path);
      await page.getByRole("button", { name: "Começar" }).click();
      await expect(page.getByRole("heading", { name: "Pesquisa " + company, exact: true })).toBeVisible();
      await expect(page.getByText("Pesquisa " + other, { exact: true })).toHaveCount(0);
      const answers = page.locator('input[type=radio][value="4"]');
      await expect(answers).toHaveCount(30);
      if (group !== "operacao") continue;
      await page.screenshot({ path: info.outputPath("coleta-" + company + ".png"), animations: "disabled" });
      for (const option of await answers.all()) await option.press("Space");
      const response = page.waitForResponse((r) => r.url().endsWith("/api/omdx/responses"));
      await page.getByRole("button", { name: "Enviar resposta" }).click();
      expect((await response).status()).toBe(201);
      await expect(page).toHaveURL(new URL(path + "/obrigado", baseURL).href);
      await page.goto(path);
      await expect(page).toHaveURL(new URL(path + "/obrigado", baseURL).href);
    }
    const owner = await browser.newPage({
      baseURL,
      storageState: mobile
        ? process.env.DIRECTSCAL_E2E_OWNER_STATE
        : process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
    });
    try {
      await owner.goto("/omdx/diagnosticos");
      await expect(owner.getByText("Pesquisa " + company, { exact: true }).first()).toBeVisible();
      await expect(owner.getByText("Pesquisa " + other, { exact: true })).toHaveCount(0);
    } finally {
      await owner.close();
    }
  });
}

test("Fila de entregas restringe diagnósticos à empresa escolhida e mantém o destino da demo", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  const ids = JSON.parse(process.env.DIRECTSCAL_E2E_REPORTS ?? "[]") as string[];
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const customer = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  try {
    await customer.goto("/admin/operacao");
    await expect(customer).not.toHaveURL(/\/admin\/operacao/);
    await expect(customer.getByText("Diagnóstico final B")).toHaveCount(0);
    const sizes = [];
    for (const surface of [admin, page]) {
      const prefix = surface === page ? "/demo" : "";
      await surface.setViewportSize({ width: 1440, height: 1000 });
      await surface.goto(prefix + "/admin/operacao", { waitUntil: "networkidle" });
      const create = surface.getByRole("button", { name: "Criar relatório" });
      await expect(create).toBeEnabled();
      await create.click();
      const dialog = surface.getByRole("dialog");
      const company = dialog.locator("#report-company");
      const diagnostic = dialog.locator("#report-diagnostic");
      await expect(company).toBeVisible();
      if (surface === admin) {
        for (const tag of ["A", "B"]) {
          const row = surface.locator("tr").filter({ hasText: "Diagnóstico final " + tag });
          await expect(row).toContainText(tag === "A" ? "Atribuir especialista" : "Especialista Teste");
          await expect(row.locator("a").first()).toHaveAttribute(
            "href",
            "/admin/entregas/" + ids[tag === "A" ? 0 : 1],
          );
        }
        for (const name of ["Empresa Teste", "Empresa B"]) {
          await company.click();
          await surface.getByRole("option", { name, exact: true }).click();
          await expect(diagnostic).toHaveText(
            name === "Empresa Teste" ? "Diagnóstico final A" : "Diagnóstico final B",
          );
          await diagnostic.click();
          await expect(surface.getByRole("option")).toHaveCount(1);
          await surface.keyboard.press("Escape");
        }
      }
      for (const theme of ["light", "dark"] as const) {
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await surface.screenshot({
          path: info.outputPath("s12-fila-" + (surface === admin ? "painel-" : "demo-") + theme + ".png"),
          animations: "disabled",
        });
      }
      sizes.push(await company.boundingBox());
      await dialog.getByRole("button", { name: "Continuar" }).click();
      if (surface === admin) {
        await expect(surface).toHaveURL(
          new URL("/admin/entregas/" + ids[1] + "/relatorio", surface.url()).href,
        );
      } else {
        await expect(surface).toHaveURL(/\/demo\/admin\/entregas\/[^/]+(?:\/relatorio)?$/);
      }
    }
    expect(sizes[0]).toEqual(sizes[1]);
    await expect(admin.locator("#report-executiveSummary")).toBeVisible();
  } finally {
    await admin.close();
    await customer.close();
  }
});

test("Monitoramento da empresa preserva a fila e exige nova concessão", async ({ browser, baseURL }, info) => {
  test.setTimeout(120000);
  const [a, b] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES ?? "[]") as string[];
  const endpoint = (org: string) => "/api/admin/companies/company_" + org + "/slack-deliveries";
  const admin = await browser.newPage({ baseURL, hasTouch: true, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const owner = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const surface = admin.getByRole("region", { name: "Monitoramento da empresa" });
  try {
    const data = { revision: 0, event: "recipient" };
    expect((await owner.request.patch(endpoint(b), { data })).status()).toBe(403);
    expect((await owner.request.get(endpoint(a) + "?monitor=1")).status()).toBe(403);
    await admin.goto("/admin/empresas/company_" + b + "/operacao", { waitUntil: "networkidle" });
    await admin.route("**/slack-deliveries?monitor=1", route => route.abort(), { times: 1 });
    await surface.getByText("Consultar indicadores").click();
    await expect(surface.getByRole("alert")).toContainText("Não foi possível");
    let resume!: () => void;
    const pending = new Promise<void>(resolve => { resume = resolve; });
    await admin.route("**/slack-deliveries?monitor=1", async route => { await pending; await route.continue(); }, { times: 1 });
    await surface.getByText("Consultar indicadores").click();
    await expect(surface.getByText("Verificando…")).toBeVisible();
    resume();
    await expect(surface.getByText("Fila vazia")).toBeVisible();
    for (const width of [1440,375]) {
      const colorScheme = width === 375 ? "dark" : "light";
      await admin.setViewportSize({ width, height: width === 375 ? 812 : 960 });
      await admin.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await surface.scrollIntoViewIfNeeded();
      expect(await surface.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await surface.screenshot({ path: info.outputPath("monitor-" + colorScheme + ".png"), animations: "disabled" });
      if (width === 1440) {
        await surface.getByRole("button", { name: "Interromper operação" }).press("Enter");
        const dialog = admin.getByRole("dialog");
        const submit = dialog.getByText("Confirmar interrupção");
        await expect(submit).toBeDisabled();
        await dialog.getByRole("radio", { name: "Envio à pessoa errada" }).press("Space");
        await submit.press("Enter");
        await expect(surface.getByRole("status")).toContainText("Interrupção em vigor");
        expect((await admin.request.patch(endpoint(b), { data })).status()).toBe(409);
        expect(await (await admin.request.get(endpoint(a) + "?monitor=1")).json()).toMatchObject({ revision: 0, event: null });
        await admin.reload();
        await surface.getByText("Consultar indicadores").click();
        await expect(surface.getByRole("status")).toContainText("pessoa errada");
      } else {
        await surface.getByText("Revisar interrupção").tap();
        await admin.getByRole("dialog").getByText("Fila conferida, encerrar").tap();
        await expect(surface.getByRole("status")).toContainText("Incidente encerrado");
        const policy = await admin.request.get("/api/admin/companies/company_" + b + "/agent-operations");
        expect(await policy.json()).toMatchObject({ granted: [] });
      }
    }
  } finally {
    await Promise.all([owner.close(), admin.close()]);
  }
});

test("Atribuição por empresa mantém versão, seleção e controles da demo", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  const [a, b] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES ?? "[]") as string[];
  const company = (id: string) => "/admin/empresas/company_" + id + "/operacao";
  const endpoint = "/api/admin/companies/company_" + a;
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const owner = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const input = { specialistId: "especialista-teste", expectedUpdatedAt: null };
  const dimensions = [];
  try {
    expect((await owner.request.patch(endpoint, { data: input })).status()).toBe(403);
    expect(
      (await admin.request.patch(endpoint, { data: { ...input, specialistId: "ausente" } })).status(),
    ).toBe(400);
    for (const surface of [admin, page]) {
      const demo = surface === page;
      await surface.setViewportSize({ width: 1440, height: 1000 });
      await surface.goto(demo ? "/demo/admin/empresas/demo-vertex/operacao" : company(b), {
        waitUntil: "networkidle",
      });
      const specialist = surface.locator("#company-specialist");
      const save = surface.getByRole("button", { name: "Salvar atribuição" });
      const name = demo ? "Clara Mendes" : "Especialista Teste";
      await expect(specialist).toHaveText(name);
      await expect(save).toBeDisabled();
      await surface.getByRole("button", { name: "Consultar entregas" }).click();
      await expect(surface.getByText("Nenhuma entrega registrada para esta empresa.")).toBeVisible();
      for (const theme of ["light", "dark"] as const) {
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await surface.screenshot({
          path: info.outputPath("s12-atribuicao-" + (demo ? "demo-" : "painel-") + theme + ".png"),
          animations: "disabled",
        });
      }
      dimensions.push([await specialist.boundingBox(), await save.boundingBox()]);
      if (!demo) {
        await expect(surface.getByText("Diagnóstico final B")).toBeVisible();
        await expect(surface.getByText("Diagnóstico final A")).toHaveCount(0);
        await surface.goto(company(a), { waitUntil: "networkidle" });
        await expect(specialist).toHaveText("Sem especialista");
        await expect(surface.getByText("Diagnóstico final A")).toBeVisible();
        await expect(surface.getByText("Diagnóstico final B")).toHaveCount(0);
        await specialist.click();
        await surface.getByRole("option", { name, exact: true }).click();
        const remote = await admin.request.patch(endpoint, { data: input });
        expect(remote.status()).toBe(200);
        const version = (await remote.json()).assignment.updatedAt;
        await save.click();
        await expect(surface.getByRole("alert").filter({ hasText: "A atribuição mudou" })).toBeVisible();
        await expect(specialist).toHaveText(name);
        await surface.reload({ waitUntil: "networkidle" });
        expect(
          (
            await admin.request.patch(endpoint, {
              data: { ...input, expectedUpdatedAt: version, actor: "inválido" },
            })
          ).status(),
        ).toBe(400);
      }
      for (const target of ["Sem especialista", name]) {
        await specialist.click();
        await surface.getByRole("option", { name: target, exact: true }).click();
        await save.click();
        await expect(save).toBeDisabled();
        if (demo) await expect(surface.getByText("Atribuição salva.")).toBeVisible();
        else
          await expect(surface.getByRole("row").filter({ hasText: "Diagnóstico final A" })).toContainText(
            target === name ? "Aguardando análise" : "Sem especialista",
          );
        await surface.reload({ waitUntil: "networkidle" });
        await expect(specialist).toHaveText(target);
      }
    }
    expect(dimensions[0]).toEqual(dimensions[1]);
    const otherTab = await page.context().newPage();
    try {
      await otherTab.goto(page.url(), { waitUntil: "networkidle" });
      for (const tab of [otherTab, page]) {
        await tab.locator("#company-specialist").click();
        await tab.getByRole("option", { name: "Sem especialista" }).click();
      }
      await page.getByRole("button", { name: "Salvar atribuição" }).click();
      await expect(page.getByText("Atribuição salva.")).toBeVisible();
      await otherTab.getByRole("button", { name: "Salvar atribuição" }).click();
      await expect(otherTab.getByRole("alert").filter({ hasText: "A atribuição mudou" })).toBeVisible();
      await expect(otherTab.locator("#company-specialist")).toHaveText("Sem especialista");
    } finally {
      await otherTab.close();
    }
  } finally {
    await admin.close();
    await owner.close();
  }
});

for (const [index, id] of (JSON.parse(process.env.DIRECTSCAL_E2E_REPORTS ?? "[]") as string[]).entries()) {
  const company = index ? "B" : "A";
  test(
    "Relatório publicado da empresa " + company + " preserva revisão privada",
    async ({ browser, baseURL, page }, info) => {
      test.setTimeout(120000);
      const owners = [process.env.DIRECTSCAL_E2E_OWNER_STATE, process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE];
      const client = await browser.newPage({
        baseURL,
        storageState: owners[index],
        colorScheme: index ? "dark" : "light",
        viewport: { width: 1440, height: 900 },
      });
      const foreign = await browser.newContext({ baseURL, storageState: owners[1 - index] });
      const admin = await browser.newContext({
        baseURL,
        storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE,
      });
      const url = "/api/admin/deliveries/" + id;
      const pdf = "/omdx/" + id + "/relatorio";
      const content = "Evidência de acompanhamento da equipe " + company;
      const data = {
        intent: "publish",
        specialistId: "especialista-teste",
        dimensionReadings: {},
        selectedActionPointIds: ["action_processos_ritual"],
        report: Object.fromEntries(
          [
            "executiveSummary",
            "generalReading",
            "vulnerabilities",
            "structuralCauses",
            "recommendations",
            "conclusion",
          ].map((key) => [key, content + " " + key]),
        ),
      };
      try {
        expect((await page.request.get(pdf)).status()).toBe(401);
        expect((await client.request.patch(url, { data })).status()).toBe(403);
        expect((await client.request.get(pdf)).status()).toBe(404);
        const publish = await admin.request.patch(url, { data });
        expect(publish.status(), await publish.text()).toBe(200);
        const result = await client.request.get(pdf);
        expect(result.status()).toBe(200);
        expect((await result.body()).subarray(0, 5).toString()).toBe("%PDF-");
        expect((await foreign.request.get(pdf)).status()).toBe(404);
        expect((await admin.request.get(pdf)).status()).toBe(403);
        await client.goto("/relatorios/" + id);
        await expect(client.getByText(content + " executiveSummary", { exact: true })).toBeVisible();
        const draft = "Revisão privada da equipe " + company;
        const editor = await admin.newPage();
        await editor.setViewportSize({ width: 1440, height: 960 });
        await editor.emulateMedia({ colorScheme: index ? "dark" : "light" });
        await editor.goto("/admin/entregas/" + id + "/relatorio");
        for (const [key, value] of Object.entries(data.report)) {
          await expect(editor.locator("#report-" + key)).toHaveValue(value);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.emulateMedia({ colorScheme: index ? "dark" : "light" });
        await page.goto("/demo/admin/entregas/analytics-example-1/relatorio");
        const layouts = [];
        for (const surface of [page, editor]) {
          await expect(
            surface.getByRole("banner").getByRole("link", { name: "Empresas", exact: true }),
          ).toHaveAttribute("href", (surface === page ? "/demo" : "") + "/admin/empresas");
          const fields = surface.locator("article textarea");
          await expect(fields).toHaveCount(6);
          await surface.evaluate(() => document.fonts.ready.then(() => true));
          layouts.push(
            await fields.evaluateAll((nodes) =>
              nodes.map((node) => {
                const { x, width, height } = node.getBoundingClientRect();
                const style = getComputedStyle(node);
                return [node.id, x, width, height, style.fontSize, style.backgroundColor, style.color];
              }),
            ),
          );
        }
        expect(layouts[1]).toEqual(layouts[0]);
        await editor.screenshot({
          path: info.outputPath("editor-" + company + ".png"),
          animations: "disabled",
        });
        const summary = editor.locator("#report-executiveSummary");
        const save = editor.locator("article").getByRole("button", { name: "Salvar rascunho" });
        await summary.fill(draft);
        const saved = editor.waitForResponse(
          (r) => r.url().endsWith(url) && r.request().method() === "PATCH",
        );
        await save.click();
        expect((await saved).status()).toBe(200);
        await expect(save).toBeDisabled();
        await editor.reload();
        await expect(summary).toHaveValue(draft);
        await client.reload();
        await expect(client.getByText(content + " executiveSummary", { exact: true })).toBeVisible();
        await expect(client.getByText(draft)).toHaveCount(0);
        const denied = await foreign.request.get("/relatorios/" + id);
        expect(await denied.text()).not.toContain(content);
        await client.screenshot({
          path: info.outputPath("relatorio-" + company + ".png"),
          animations: "disabled",
        });
        await client.goto("/insights/processos?diagnostico=" + id);
        await expect(client).toHaveURL("/omdx?dimensao=processos&diagnostico=" + id + "#nivel-perguntas");
        await expect(client.locator("#nivel-perguntas")).toBeVisible();
        for (const [route, title] of [
          ["/configuracoes?secao=empresa", "Empresa"],
          ["/perfil", "Perfil"],
        ]) {
          await client.goto(route);
          await expect(client.getByRole("heading", { name: title, exact: true }).first()).toBeVisible();
        }
      } finally {
        await Promise.all([client.close(), admin.close(), foreign.close()]);
      }
    },
  );
}

test("Especialistas só carrega o diretório na sessão global", async ({ page, browser, baseURL }) => {
  test.setTimeout(90000);
  const url = "/admin/especialistas";
  const client = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  try {
    for (const visitor of [page, client]) {
      const response = await visitor.request.get(url, { maxRedirects: 0 });
      expect(await response.text()).not.toContain("Especialista Teste");
      await visitor.goto(url);
      await expect(visitor).not.toHaveURL(new URL(url, baseURL).href);
      await expect(visitor.getByText("Especialista Teste")).toHaveCount(0);
    }
    await admin.goto(url);
    await expect(admin.getByText("Especialista Teste", { exact: true }).first()).toBeVisible();
  } finally {
    await Promise.all([client.close(), admin.close()]);
  }
});

async function holdProfileRefresh(page: Page) {
  let release!: () => void;
  let held = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/perfil?*", async route => {
    if (route.request().headers().rsc === "1") {
      held = true;
      await gate;
    }
    await route.continue();
  });
  return { release, isHeld: () => held };
}

async function expectProfileMenu(page: Page, name: string, avatarUrl?: string) {
  const menu = page.getByRole("button", { name: "Abrir menu de " + name, exact: true });
  await expect(menu).toBeVisible();
  await expect(menu).toContainText(name);
  if (avatarUrl) await expect(menu.locator("img")).toHaveAttribute("src", avatarUrl);
}

async function cropPrefix(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("canvas");
    return probe.toDataURL("image/webp").startsWith("data:image/webp;")
      ? "data:image/webp;base64,"
      : "data:image/png;base64,";
  });
}

test("Perfil preserva nome e foto por conta após falha e reabertura", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  const ownerState = process.env.DIRECTSCAL_E2E_OWNER_STATE;
  const owner = await browser.newPage({
    baseURL,
    storageState: ownerState,
    viewport: { width: 1440, height: 900 },
  });
  const foreign = await browser.newPage({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
  });
  const peer = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_MEMBER_STATE });
  const profile = "/api/profile";
  const input = owner.getByLabel("Nome", { exact: true });
  const save = owner.getByRole("button", { name: "Salvar alterações", exact: true });
  const name = "Editora de teste";
  const payload = { name, avatarUrl: null };
  try {
    expect((await page.request.put(profile, { data: payload })).status()).toBe(401);
    expect(
      (await owner.request.put(profile, { data: { ...payload, userId: crypto.randomUUID() } })).status(),
    ).toBe(400);
    expect(
      (await owner.request.put(profile, { data: { ...payload, avatarUrl: "blob:temporario" } })).status(),
    ).toBe(400);
    await owner.goto("/perfil");
    await expect(save).toBeVisible();
    const original = await input.inputValue();
    const image = await owner.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 80;
      canvas.height = 60;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "teal";
      context.fillRect(0, 0, 80, 60);
      return canvas.toDataURL().split(",")[1];
    });
    await owner.getByRole("main")
      .locator("#profile-avatar")
      .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(image, "base64") });
    await expect(owner.getByRole("dialog")).toBeVisible();
    await owner.getByRole("button", { name: "Aplicar recorte" }).click();
    await expect(owner.getByRole("dialog")).toHaveCount(0);
    await input.fill(name);
    await owner.route(
      "**/api/profile",
      (route) => route.fulfill({ status: 500, json: { message: "Falha no salvamento." } }),
      { times: 1 },
    );
    await save.click();
    await expect(owner.getByText("Falha no salvamento.")).toBeVisible();
    await expect(input).toHaveValue(name);
    await expectProfileMenu(owner, original);
    await owner.route("**/api/profile", route => route.fulfill({
      status: 200, json: { profile: { ...payload, profilePersisted: false } },
    }), { times: 1 });
    await save.click();
    await expect(owner.getByText("Não foi possível confirmar a gravação do perfil.")).toBeVisible();
    await expect(input).toHaveValue(name);
    await expectProfileMenu(owner, original);
    const reopened = await browser.newPage({ baseURL, storageState: ownerState });
    try {
      await reopened.goto("/perfil");
      await expect(reopened.getByLabel("Nome", { exact: true })).toHaveValue(original);
      const refresh = await holdProfileRefresh(owner);
      const response = owner.waitForResponse(
        (r) => r.url().endsWith(profile) && r.request().method() === "PUT",
      );
      let saved: { name: string; avatarUrl: string };
      try {
        await save.click();
        const result = await response;
        expect(result.status()).toBe(200);
        saved = (await result.json()).profile;
        expect(saved.name).toBe(name);
        expect(saved.avatarUrl.startsWith(await cropPrefix(owner))).toBe(true);
        await expect(owner.getByText("Alterações salvas.")).toBeVisible();
        await expect.poll(refresh.isHeld).toBe(true);
        await expect(input).toHaveValue(name);
        await expectProfileMenu(owner, name, saved.avatarUrl);
        await expect(owner.locator('main img[src^="data:image/"]').first()).toHaveAttribute(
          "src",
          saved.avatarUrl,
        );
      } finally {
        refresh.release();
      }
      await expectProfileMenu(owner, name, saved.avatarUrl);
      await owner.screenshot({ path: info.outputPath("perfil-claro.png"), animations: "disabled" });
      await reopened.emulateMedia({ colorScheme: "dark" });
      await reopened.reload();
      await expect(reopened.getByLabel("Nome", { exact: true })).toHaveValue(name);
      await expect(reopened.locator('img[src^="data:image/"]').first()).toHaveAttribute(
        "src",
        saved.avatarUrl,
      );
      await reopened.screenshot({ path: info.outputPath("perfil-escuro.png"), animations: "disabled" });
      for (const other of [peer, foreign]) {
        await other.goto("/perfil");
        await expect(other.getByLabel("Nome", { exact: true })).toBeVisible();
        await expect(other.getByLabel("Nome", { exact: true })).not.toHaveValue(name);
        expect(await other.content()).not.toContain(saved.avatarUrl);
      }
      const updated = "Revisora de teste";
      expect((await owner.request.put(profile, { headers: { "X-Profile-Scope": (await response).request().headers()["x-profile-scope"] }, data: { name: updated, avatarUrl: null } })).status()).toBe(
        200,
      );
      await reopened.reload();
      await expect(reopened.getByLabel("Nome", { exact: true })).toHaveValue(updated);
      await expectProfileMenu(reopened, updated);
      expect(await reopened.content()).not.toContain(saved.avatarUrl);
    } finally {
      await reopened.close();
    }
  } finally {
    await Promise.all([owner.close(), foreign.close(), peer.close()]);
  }
});

test("Empresa compartilha nome comercial apenas entre donos da mesma organização", async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  const open = (storageState?: string) =>
    browser.newPage({ baseURL, storageState, viewport: { width: 1440, height: 900 } });
  const a = await open(process.env.DIRECTSCAL_E2E_OWNER_STATE);
  const b = await open(process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE);
  const coowner = await open(process.env.DIRECTSCAL_E2E_COOWNER_STATE);
  const member = await open(process.env.DIRECTSCAL_E2E_MEMBER_STATE);
  const settings = "/configuracoes?secao=empresa";
  const social = (p: typeof a) => p.locator("#settings-company-social-name");
  try {
    await a.goto(settings);
    await expect(social(a)).toHaveValue("Oficina Alfa");
    await social(a).fill("Estúdio Alfa");
    const patch = a.waitForRequest((r) => r.method() === "PATCH" && r.url().endsWith("/api/profile"));
    await a.getByRole("button", { name: "Salvar alterações" }).click();
    const input = (await patch).postDataJSON();
    await expect(a.getByText("Informações da empresa salvas.")).toBeVisible();
    await a.reload();
    await expect(social(a)).toHaveValue("Estúdio Alfa");
    await expect(a.getByRole("button", { name: "Salvar alterações" })).toBeVisible();
    await a.screenshot({ path: info.outputPath("empresa-claro.png"), animations: "disabled" });
    await member.goto("/perfil");
    await member.locator("#profile-company-position").click();
    await member.getByRole("option", { name: "Diretor", exact: true }).click();
    const ownPatch = member.waitForResponse(r => r.url().endsWith("/api/profile") && r.request().method() === "PATCH");
    await member.getByRole("button", { name: "Salvar alterações" }).click();
    const ownResponse = await ownPatch;
    expect(ownResponse.status()).toBe(200);
    await expect(member.getByText("Alterações salvas.", { exact: true })).toBeVisible();
    const update = await member.request.patch("/api/profile", {
      headers: { "X-Profile-Scope": ownResponse.request().headers()["x-profile-scope"] },
      data: { ...input, position: "Diretor", socialName: "Nome indevido" },
    });
    expect(update.status()).toBe(200);
    await member.reload();
    await expect(member.locator("#profile-company-position")).toHaveText(/Diretor/);
    await coowner.goto(settings);
    await expect(social(coowner)).toHaveValue("Estúdio Alfa");
    await b.emulateMedia({ colorScheme: "dark" });
    await b.goto(settings);
    await expect(social(b)).toHaveValue("Oficina Beta");
    expect(await b.content()).not.toContain("Estúdio Alfa");
    await expect(b.getByRole("button", { name: "Salvar alterações" })).toBeVisible();
    await b.screenshot({ path: info.outputPath("empresa-escuro.png"), animations: "disabled" });
  } finally {
    await Promise.all([a.close(), b.close(), member.close(), coowner.close()]);
  }
});

test("Perfil e Empresa mantêm controles da demo no painel", async ({ page, browser, baseURL }) => {
  test.setTimeout(120000);
  const owner = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/profile")) requests.push(r.method());
  });
  try {
    for (const [suffix, selector, description] of [
      [
        "/configuracoes?secao=empresa",
        '[id^="settings-company-"]',
        "Consulte os dados cadastrais e atualize as informações comerciais.",
      ],
      [
        "/perfil",
        "#profile-avatar,#profile-name,#profile-email,#profile-company-position",
        "Edite seu nome e sua foto de perfil.",
      ],
    ]) {
      for (const colorScheme of ["light", "dark"] as const) {
        const controls = [];
        const headers = [];
        for (const p of [page, owner]) {
          await p.setViewportSize({ width: 1440, height: 960 });
          await p.emulateMedia({ colorScheme, reducedMotion: "reduce" });
          await p.goto((p === page ? "/demo" : "") + suffix);
          await expect(p.locator(selector).first()).toBeAttached();
          await expect(p.getByText(description, { exact: true })).toBeVisible();
          await expect(p.getByRole("button", { name: "Salvar alterações", exact: true })).toBeVisible();
          await p.evaluate(() => document.fonts.ready.then(() => true));
          const button = p.getByRole("button", { name: "Salvar alterações", exact: true });
          headers.push([
            await p.getByText(description, { exact: true }).boundingBox(),
            await button.boundingBox(),
          ]);
          controls.push(
            await p.locator(selector).evaluateAll((elements) =>
              elements.map((el) => {
                const { x, y, width, height } = el.getBoundingClientRect();
                const css = getComputedStyle(el);
                return [
                  el.id,
                  el.tagName,
                  el.matches(":disabled"),
                  x,
                  y,
                  width,
                  height,
                  css.fontSize,
                  css.color,
                  css.backgroundColor,
                ];
              }),
            ),
          );
        }
        expect(controls[0].length).toBeGreaterThan(3);
        expect(controls[1]).toEqual(controls[0]);
        expect(headers[1]).toEqual(headers[0]);
      }
    }
    await page.locator("#profile-name").fill("Nome local");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Alterações salvas.")).toBeVisible();
    await page.reload();
    await expect(page.locator("#profile-name")).toHaveValue("Nome local");
    expect(requests).toEqual([]);
  } finally {
    await owner.close();
  }
});

for (const width of [375, 1440])
  for (const colorScheme of ["light", "dark"] as const) {
    test("Entrada mantém controles da demo em " + width + " " + colorScheme, async ({ page }, info) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const layouts = [];
      for (const prefix of ["/demo", ""]) {
        await page.goto(prefix + "/entrar");
        const password = page.getByPlaceholder("Digite sua senha");
        await expect(password).toHaveAttribute("type", "password");
        const reset = page.getByRole("link", { name: "Esqueceu a senha?" });
        await expect(reset).toHaveAttribute("href", prefix + "/recuperar-senha");
        await page.evaluate(() => document.fonts.ready.then(() => true));
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const layout = [];
        for (const field of [
          page.locator("h1"),
          page.getByRole("button", { name: /Entrar com Google/ }),
          page.getByPlaceholder("Digite seu e-mail"),
          password,
          page.locator('form button[type="submit"]'),
          reset,
        ]) {
          layout.push(
            await field.evaluate((el) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              const { fontSize, borderRadius, backgroundColor, color } = getComputedStyle(el);
              return [x, y, width, height, fontSize, borderRadius, backgroundColor, color];
            }),
          );
        }
        layouts.push(layout);
        await page.screenshot({
          path: info.outputPath(
            "entrada-" + (prefix ? "demo" : "app") + "-" + width + "-" + colorScheme + ".png",
          ),
          animations: "disabled",
          fullPage: true,
        });
      }
      await page.getByRole("button", { name: "Mostrar senha" }).press("Enter");
      await expect(page.getByPlaceholder("Digite sua senha")).toHaveAttribute("type", "text");
      await page.getByRole("button", { name: "Ocultar senha" }).press("Enter");
      await expect(page.getByPlaceholder("Digite sua senha")).toHaveAttribute("type", "password");
      expect(layouts[1]).toEqual(layouts[0]);
    });
  }

test("Especialistas remove a lista e a edição ao perder a sessão durante a consulta", async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const admin = await browser.newPage({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE,
    viewport: { width: 1440, height: 900 },
  });
  const endpoint = "/api/admin/specialists";
  const refresh = async (status: number) => {
    const result = admin.waitForResponse((r) => r.url().endsWith(endpoint) && r.status() === status, {
      timeout: 10000,
    });
    await admin.evaluate(() => window.dispatchEvent(new Event("focus")));
    await result;
  };
  try {
    await admin.goto("/admin/especialistas");
    const person = admin.getByRole("button", { name: "Especialista Teste", exact: true });
    await expect(person).toBeVisible();
    await expect(admin.getByRole("button", { name: "Adicionar especialista" })).toBeVisible();
    // A lista vem do servidor. Confirme a interação antes de simular o retorno de foco.
    await admin.getByRole("button", { name: /^Arquivados \(/ }).click();
    await admin.getByRole("button", { name: "Voltar para ativos", exact: true }).click();
    await expect(person).toBeVisible();
    await admin.route("**" + endpoint, (r) => r.fulfill({ status: 503, json: {} }), { times: 1 });
    await refresh(503);
    await expect(admin.getByText("Não foi possível atualizar os especialistas.")).toBeVisible();
    await expect(person).toBeVisible();
    await person.click();
    const field = admin.getByLabel("Nome do especialista");
    await field.focus();
    await expect(field).toBeFocused();
    let resume!: () => void;
    const gate = new Promise<void>((resolve) => {
      resume = resolve;
    });
    let started!: () => void;
    const pending = new Promise<void>((resolve) => {
      started = resolve;
    });
    await admin.route(
      "**" + endpoint,
      async (route) => {
        started();
        await gate;
        await route.fulfill({ status: 200, json: { specialists: [] } });
      },
      { times: 1 },
    );
    await admin.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await pending;
    await admin.route("**" + endpoint, (r) => r.fulfill({ status: 403, json: {} }));
    const delayed = admin.waitForResponse((r) => r.url().endsWith(endpoint) && r.status() === 200);
    try {
      await refresh(403);
      await expect(admin.getByRole("link", { name: "Voltar ao início" })).toBeVisible();
      await expect(admin.getByRole("dialog")).toHaveCount(0);
      await expect(admin.getByText("Especialista Teste", { exact: true })).toHaveCount(0);
    } finally {
      resume();
      await (await delayed).finished();
    }
    await expect(admin.getByRole("link", { name: "Voltar ao início" })).toHaveAttribute("href", "/inicio");
    await admin.screenshot({ path: info.outputPath("diretorio-restrito.png"), animations: "disabled" });
  } finally {
    await admin.close();
  }
});

test("Especialistas encerra edição quando a gravação perde a sessão", async ({ browser, baseURL }, info) => {
  test.setTimeout(90000);
  const admin = await browser.newPage({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE,
    colorScheme: "dark",
    viewport: { width: 1440, height: 900 },
  });
  try {
    await admin.goto("/admin/especialistas");
    await expect(admin.getByRole("button", { name: "Adicionar especialista" })).toBeVisible();
    await admin.getByRole("button", { name: "Especialista Teste", exact: true }).click();
    await admin.getByLabel("Nome do especialista").fill("Rascunho do teste");
    await admin.context().clearCookies();
    const denied = admin.waitForResponse(
      (r) => r.url().endsWith("/api/admin/specialists") && r.request().method() === "PATCH",
      { timeout: 10000 },
    );
    await admin.getByRole("button", { name: "Salvar alterações" }).click();
    expect((await denied).status()).toBe(401);
    await expect(admin.getByRole("dialog")).toHaveCount(0);
    await expect(admin.getByText("Especialista Teste", { exact: true })).toHaveCount(0);
    await expect(admin.getByRole("link", { name: "Entrar novamente" })).toHaveAttribute("href", "/entrar");
    await admin.screenshot({ path: info.outputPath("diretorio-expirado.png"), animations: "disabled" });
  } finally {
    await admin.close();
  }
});

test("Especialistas mantém o cadastro da demo isolado e alinha o formulário nos dois temas", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120000);
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/admin/specialists")) calls.push(request.method());
  });
  const name = "Pessoa de demonstração";
  try {
    for (const theme of ["light", "dark"] as const) {
      const layouts = [];
      for (const surface of [admin, page]) {
        await surface.setViewportSize({ width: 1440, height: 900 });
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await surface.goto((surface === page ? "/demo" : "") + "/admin/especialistas");
        await surface.getByRole("button", { name: "Adicionar especialista" }).click();
        const sheet = surface.getByRole("dialog");
        const inputs = sheet.locator("input");
        await expect(inputs).toHaveCount(4);
        await surface.evaluate(() => document.fonts.ready.then(() => true));
        await expect(sheet).not.toHaveAttribute("data-starting-style");
        await sheet.evaluate(async (el) => {
          await Promise.all(el.getAnimations().map((a) => a.finished));
        });
        layouts.push(
          await inputs.evaluateAll((nodes) =>
            nodes.map((el) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return [el.id, x, y, width, height, style.fontSize, style.backgroundColor, style.color];
            }),
          ),
        );
        await surface.screenshot({
          path: info.outputPath("cadastro-" + (surface === page ? "demo" : "app") + "-" + theme + ".png"),
          animations: "disabled",
        });
        if (surface === admin || theme === "light") {
          await sheet.getByRole("button", { name: "Cancelar" }).click();
          await expect(sheet).toHaveCount(0);
        }
      }
      expect(layouts[1]).toEqual(layouts[0]);
    }
    const values = {
      name,
      email: "especialista-demo@example.invalid",
      title: "Processos",
      location: "São Paulo",
    };
    for (const [field, value] of Object.entries(values))
      await page.locator("#specialist-" + field).fill(value);
    await page.getByRole("dialog").getByRole("button", { name: "Adicionar especialista" }).click();
    const actions = page.getByRole("button", { name: "Ações de " + name });
    await actions.click();
    await expect(page.getByRole("menu").getByRole("separator")).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Arquivar" }).click();
    await expect(actions).toHaveCount(0);
    await page.reload();
    await page.getByRole("button", { name: /Arquivados/ }).click();
    await actions.click();
    await page.getByRole("menuitem", { name: "Restaurar" }).click();
    await expect(actions).toHaveCount(0);
    await page.reload();
    await expect(actions).toBeVisible();
    await admin.reload();
    await expect(admin.getByRole("button", { name: "Especialista Teste", exact: true })).toBeVisible();
    await expect(admin.getByText(name)).toHaveCount(0);
    expect(calls).toEqual([]);
  } finally {
    await admin.close();
  }
});

test.describe("Guia e geradores da operação", () => {
  test.use({ storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });

  for (const colorScheme of ["light", "dark"] as const) {
    test("compara guia e briefings em " + colorScheme, async ({ page }, info) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      for (const kind of ["guia", "diagnosticos", "contratos", "documentos", "propostas", "sops"]) {
        const snapshots = [];
        for (const prefix of ["/demo", ""]) {
          const path = prefix + "/admin/" + (kind === "guia" ? kind : "geradores/" + kind);
          await page.goto(path);
          const title = page.getByRole("heading", { level: 1, name: /Guia de operação|Gerador de/ });
          await expect(title).toBeVisible();
          if (kind === "guia") {
            const links = page.locator("article a");
            await expect(links).toHaveCount(3);
            for (const [i, route] of ["empresas", "especialistas", "operacao"].entries())
              await expect(links.nth(i)).toHaveAttribute("href", prefix + "/admin/" + route);
          } else {
            await expect(page.locator("#" + kind + "-titulo")).toHaveValue("");
          }
          await page.evaluate(() => document.fonts.ready.then(() => true));
          snapshots.push(
            await page
              .locator("article h1, article h2, article a, section label, section input, section textarea")
              .evaluateAll((elements) =>
                elements.map((el) => {
                  const { x, y, width, height } = el.getBoundingClientRect();
                  const { fontSize, fontWeight, color, backgroundColor, borderRadius } = getComputedStyle(el);
                  return [
                    el.textContent,
                    x,
                    y,
                    width,
                    height,
                    fontSize,
                    fontWeight,
                    color,
                    backgroundColor,
                    borderRadius,
                  ];
                }),
              ),
          );
          if (kind === "guia" || kind === "diagnosticos")
            await page.screenshot({
              path: info.outputPath("s12-" + kind + (prefix ? "-demo-" : "-app-") + colorScheme + ".png"),
              animations: "disabled",
              caret: "initial",
            });
          if (kind === "guia") {
            await page.getByRole("link", { name: "Abrir Especialistas" }).click();
            await expect(page).toHaveURL(new RegExp(prefix + "/admin/especialistas$"));
          }
        }
        expect(snapshots[0].length).toBeGreaterThan(4);
        expect(snapshots[1], kind).toEqual(snapshots[0]);
      }
    });
  }

  for (const prefix of ["/demo", ""]) {
    test("somente o último CSV define o diagnóstico " + (prefix || "autenticado"), async ({ page }) => {
      test.setTimeout(90000);
      await page.goto(prefix + "/admin/geradores/diagnosticos");
      const input = page.getByLabel("CSV de respostas");
      const csv = (value: number) =>
        "resposta;grupo;enviado_em;dimensao;pergunta;nota\n" +
        "1;fundador;2026-11-02T12:00:00Z;Cultura;Pergunta A;" +
        value;
      const title = page.locator("#diagnosticos-titulo");
      await title.fill("Teste de revisão");
      const slow = await input.evaluateHandle((element, content) => {
        const file = new File([content], "anterior.csv", { type: "text/csv" });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        const target = element as HTMLInputElement;
        target.files = transfer.files;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        target.files[0].text = async () => {
          await gate;
          return content;
        };
        target.dispatchEvent(new Event("change", { bubbles: true }));
        return release;
      }, csv(1));
      await input.setInputFiles({ name: "vigente.csv", mimeType: "text/csv", buffer: Buffer.from(csv(5)) });
      const summary = page.getByText(/vigente.csv:/);
      await expect(summary).toContainText("1 resposta completa, 1 dimensão, média geral 5,0");
      await slow.evaluate((release) => release());
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      );
      await expect(summary).toContainText("1 resposta completa, 1 dimensão, média geral 5,0");
      await expect(page.getByText(/anterior.csv:/)).toHaveCount(0);
      await page.getByRole("button", { name: "Gerar rascunho" }).click();
      await page.locator("#diagnostic-draft-0").fill("Revisão da coleta vigente");
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: "Baixar diagnóstico .md" }).click();
      const download = await pending;
      expect(download.suggestedFilename()).toBe("diagnostico-rascunho.md");
      const { readFile } = await import("node:fs/promises");
      expect(await readFile(await download.path(), "utf8")).toContain("Revisão da coleta vigente");
      await input.setInputFiles({ name: "invalido.csv", mimeType: "text/csv", buffer: Buffer.from(csv(6)) });
      await expect(page.getByRole("alert").filter({ hasText: /escala de 1 a 5/ })).toBeVisible();
      await expect(summary).toHaveCount(0);
      await expect(page.locator("#diagnostic-draft-0")).toHaveCount(0);
      await page.getByRole("link", { name: "Contratos", exact: true }).click();
      await expect(page.locator("#contratos-titulo")).toHaveValue("");
      await expect(page.getByText("Teste de revisão")).toHaveCount(0);
    });
  }
});

test("Guia e geradores recusam visitante e membros das duas empresas", async ({ browser, baseURL }) => {
  test.setTimeout(120000);
  for (const storageState of [
    { cookies: [], origins: [] },
    process.env.DIRECTSCAL_E2E_OWNER_STATE,
    process.env.DIRECTSCAL_E2E_MEMBER_STATE,
    process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
  ]) {
    expect(storageState).toBeTruthy();
    const visitor = await browser.newPage({ baseURL, storageState });
    try {
      for (const path of ["/admin/guia", "/admin/geradores/diagnosticos"]) {
        await visitor.goto(path);
        await expect(visitor).not.toHaveURL(new URL(path, baseURL).href);
        await expect(visitor.getByRole("heading", { name: /Guia de operação|Gerador de diagnósticos/ })).toHaveCount(0);
        await expect(visitor.locator("#generator-csv")).toHaveCount(0);
      }
    } finally {
      await visitor.close();
    }
  }
});

test("Perfil global e Empresa recusam salvar em outra sessão", async ({ browser, baseURL }) => {
  test.setTimeout(120000);
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const owner = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const other = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE });
  try {
    const settings = "/configuracoes?secao=empresa";
    const company = "#settings-company-social-name";
    await other.goto("/perfil");
    const original = await other.locator("#profile-name").inputValue();
    await other.goto(settings);
    const previous = await other.locator(company).inputValue();
    for (const [page, path, selector, method] of [
      [admin, "/admin/perfil", "#admin-profile-name", "PUT"],
      [owner, settings, company, "PATCH"],
    ] as const) {
      await page.goto(path);
      const save = page.getByRole("button", { name: "Salvar alterações", exact: true });
      await expect(save).toBeVisible();
      await page.locator(selector).fill("Edição anterior");
      const submit = async () => {
        const result = page.waitForResponse(
          (r) => r.url().endsWith("/api/profile") && r.request().method() === method,
        );
        await save.click();
        const response = await result;
        const body = response.request().postDataJSON();
        expect(method === "PUT" ? body.name : body.socialName).toBe("Edição anterior");
        return response;
      };
      await page.context().clearCookies();
      expect((await submit()).status()).toBe(401);
      await expect(page.getByText("Entre para continuar.")).toBeVisible();
      await page.context().addCookies(await other.context().cookies());
      expect((await submit()).status()).toBe(403);
      await expect(page.getByText(/Recarregue a página/)).toBeVisible();
      await expect(page.locator(selector)).toHaveValue("Edição anterior");
    }
    await other.reload();
    await expect(other.locator(company)).toHaveValue(previous);
    await other.goto("/perfil");
    await expect(other.locator("#profile-name")).toHaveValue(original);
  } finally {
    await Promise.all([admin.close(), owner.close(), other.close()]);
  }
});

test("Perfil global persiste recorte e mantém os controles da demo", async ({ browser, baseURL }, info) => {
  test.setTimeout(120000);
  const storageState = process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE;
  const admin = await browser.newPage({ baseURL, storageState });
  const demo = await browser.newPage({ baseURL });
  const reopened = await browser.newPage({ baseURL, storageState });
  const writes: string[] = [];
  demo.on("request", (r) => {
    if (r.url().endsWith("/api/profile")) writes.push(r.method());
  });
  try {
    for (const colorScheme of ["light", "dark"] as const) {
      const snapshots = [];
      for (const page of [demo, admin]) {
        const prefix = page === demo ? "/demo" : "";
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.goto(prefix + "/admin/perfil");
        await expect(page.locator("#admin-profile-email")).toBeDisabled();
        const save = page.getByRole("button", { name: "Salvar alterações", exact: true });
        await expect(save).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const measurements = [];
        for (const control of [
          page.locator("#admin-profile-name"),
          page.locator("#admin-profile-email"),
          page.locator('label[for="admin-profile-avatar"]'),
          save,
        ]) {
          measurements.push(
            await control.evaluate((el) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              const { color, fontSize, fontWeight, backgroundColor, borderRadius } = getComputedStyle(el);
              return [x, y, width, height, color, fontSize, fontWeight, backgroundColor, borderRadius];
            }),
          );
        }
        snapshots.push(measurements);
        await page.screenshot({
          path: info.outputPath("s12-perfil-" + (prefix ? "demo-" : "app-") + colorScheme + ".png"),
          animations: "disabled",
          caret: "initial",
        });
      }
      expect(snapshots[1]).toEqual(snapshots[0]);
    }
    const data = await admin.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "teal";
      context.fillRect(0, 0, 64, 64);
      return canvas.toDataURL().split(",")[1];
    });
    await demo
      .locator("#admin-profile-avatar")
      .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
    await demo.getByRole("button", { name: "Aplicar recorte" }).click();
    await expect(demo.getByRole("dialog")).toHaveCount(0);
    await demo.locator("#admin-profile-name").fill("Perfil local");
    await demo.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(demo.getByText("Alterações salvas.")).toBeVisible();
    await demo.reload();
    await expect(demo.locator("#admin-profile-name")).toHaveValue("Perfil local");
    const preview = demo.getByRole("main").locator('img[src^="data:image/"]').first();
    await expect(preview).toBeVisible();
    expect((await preview.getAttribute("src"))?.startsWith(await cropPrefix(demo))).toBe(true);
    await expect(preview).toHaveJSProperty("naturalWidth", 512);
    expect(writes).toEqual([]);
    const name = admin.locator("#admin-profile-name");
    const original = await name.inputValue();
    expect(original).not.toBe("Perfil local");
    await admin
      .locator("#admin-profile-avatar")
      .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
    await admin.getByRole("button", { name: "Aplicar recorte" }).click();
    await expect(admin.getByRole("dialog")).toHaveCount(0);
    await name.fill("Operação global");
    const save = admin.getByRole("button", { name: "Salvar alterações" });
    await admin.route(
      "**/api/profile",
      (route) => route.fulfill({ status: 500, json: { message: "Falha temporária." } }),
      { times: 1 },
    );
    await save.click();
    await expect(admin.getByText("Falha temporária.")).toBeVisible();
    await expect(name).toHaveValue("Operação global");
    await admin.route("**/api/profile", route => route.fulfill({ status: 200, json: {} }), { times: 1 });
    await save.click();
    await expect(admin.getByText("Não foi possível confirmar a gravação do perfil.")).toBeVisible();
    await expect(name).toHaveValue("Operação global");
    await expectProfileMenu(admin, original);
    await reopened.goto("/admin/perfil");
    await expect(reopened.locator("#admin-profile-name")).toHaveValue(original);
    const response = admin.waitForResponse(
      (r) => r.url().endsWith("/api/profile") && r.request().method() === "PUT",
    );
    const refresh = await holdProfileRefresh(admin);
    let saved: { name: string; avatarUrl: string };
    try {
      await save.click();
      const result = await response;
      expect(result.status()).toBe(200);
      await expect(admin.getByText("Alterações salvas.")).toBeVisible();
      await expect.poll(refresh.isHeld).toBe(true);
      saved = result.request().postDataJSON();
      expect(saved.name).toBe("Operação global");
      expect(saved.avatarUrl.startsWith(await cropPrefix(admin))).toBe(true);
      await expectProfileMenu(admin, saved.name, saved.avatarUrl);
    } finally {
      refresh.release();
    }
    await reopened.reload();
    await expect(reopened.locator("#admin-profile-name")).toHaveValue("Operação global");
    await expect(reopened.locator('img[src^="data:image/"]').first()).toHaveAttribute(
      "src",
      saved.avatarUrl,
    );
    await expect(demo.locator("#admin-profile-name")).toHaveValue("Perfil local");
  } finally {
    await Promise.all([admin.close(), demo.close(), reopened.close()]);
  }
});

test("PDF administrativo persiste, restringe a empresa e permite retirada", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  const [a, b] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES ?? "[]") as string[];
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const owner = await browser.newContext({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const foreign = await browser.newContext({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
  });
  const title = "Diagnóstico de janeiro";
  const endpoint = (id: string) => "/api/admin/companies/company_" + id + "/documents";
  const dimensions = [];
  try {
    // Apenas o gerador da amostra depende de Chromium. A operação continua no navegador em teste.
    const generator = browser.browserType().name() === "chromium" ? browser : await chromium.launch();
    let buffer: Buffer;
    try {
      const sample = await generator.newPage();
      await sample.setContent("<h1>Relatório fictício para teste local</h1>");
      buffer = await sample.pdf();
      await sample.close();
    } finally {
      if (generator !== browser) await generator.close();
    }
    const file = { name: "janeiro.pdf", mimeType: "application/pdf", buffer };
    expect(
      (await owner.request.post(endpoint(a), { multipart: { title, kind: "report", file } })).status(),
    ).toBe(403);
    for (const surface of [admin, page]) {
      const demo = surface === page;
      const path = demo
        ? "/demo/admin/empresas/demo-vertex/relatorio"
        : "/admin/empresas/company_" + a + "/relatorio";
      await surface.setViewportSize({ width: 1440, height: 1000 });
      await surface.goto(path, { waitUntil: "networkidle" });
      const empty = surface.getByText("Nenhum diagnóstico em PDF foi enviado para esta empresa.");
      await expect(empty).toBeVisible();
      await surface.getByRole("button", { name: "Enviar PDF" }).click();
      const dialog = surface.getByRole("dialog");
      const send = dialog.getByRole("button", { name: /Enviar e publicar/ });
      await dialog.locator("#customer-file-title").fill(title);
      const input = dialog.locator("#customer-file-input");
      await input.setInputFiles({ ...file, buffer: Buffer.from("arquivo inválido") });
      await send.click();
      await expect(dialog.getByRole("alert")).toContainText("não corresponde");
      await expect(
        surface.getByText("O conteúdo do arquivo não corresponde ao formato informado."),
      ).toHaveCount(1);
      await input.setInputFiles(file);
      await expect(dialog.getByRole("alert")).toHaveCount(0);
      for (const theme of ["light", "dark"] as const) {
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await surface.screenshot({
          path: info.outputPath("s12-pdf-" + (demo ? "demo-" : "painel-") + theme + ".png"),
          animations: "disabled",
        });
      }
      dimensions.push(await dialog.boundingBox());
      const post = demo
        ? null
        : admin.waitForResponse(
            (response) => response.url().endsWith(endpoint(a)) && response.request().method() === "POST",
          );
      await send.click();
      let url = "";
      if (post) {
        const result = await post;
        expect(result.status()).toBe(201);
        const { document } = await result.json();
        expect(document.organizationId).toBe(a);
        url = "/api/customer-documents/" + document.id;
        const response = await owner.request.get(url);
        expect(response.status()).toBe(200);
        expect((await response.body()).equals(buffer)).toBe(true);
        expect(response.headers()["cache-control"]).toContain("no-store");
        expect((await foreign.request.get(url)).status()).toBe(404);
        expect(
          (await admin.request.delete(endpoint(b), { data: { documentId: document.id } })).status(),
        ).toBe(404);
      }
      await expect(dialog).toHaveCount(0);
      const link = surface.getByRole("button", { name: title, exact: true });
      await expect(link).toHaveCount(1);
      await surface.reload({ waitUntil: "networkidle" });
      await expect(link).toBeVisible();
      const download = surface.waitForEvent("download");
      await link.click();
      const received = await download;
      expect(received.suggestedFilename()).toBe(file.name);
      const parts = [];
      for await (const chunk of await received.createReadStream()) parts.push(chunk);
      expect(Buffer.concat(parts).equals(buffer)).toBe(true);
      const client = await (demo ? page.context() : owner).newPage();
      await client.goto(demo ? "/demo/relatorios" : "/relatorios", { waitUntil: "domcontentloaded" });
      const visible = client.getByRole("button", { name: "Baixar diagnóstico " + title });
      await expect(visible).toBeVisible();
      const remove = surface.getByRole("button", { name: "Excluir " + title });
      surface.once("dialog", (dialog) => dialog.dismiss());
      await remove.click();
      await expect(link).toBeVisible();
      surface.once("dialog", (dialog) => dialog.accept());
      await remove.click();
      await expect(empty).toBeVisible();
      await surface.reload({ waitUntil: "networkidle" });
      await expect(empty).toBeVisible();
      await client.reload({ waitUntil: "domcontentloaded" });
      await expect(client.getByText("Nenhum diagnóstico disponível")).toBeVisible();
      await expect(visible).toHaveCount(0);
      await client.close();
      if (url) expect((await owner.request.get(url)).status()).toBe(404);
    }
    expect(dimensions[0]).toEqual(dimensions[1]);
  } finally {
    await admin.close();
    await owner.close();
    await foreign.close();
  }
});

test("Rotina manual preserva a edição e recusa teste desatualizado", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150000);
  const [org, other] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES ?? "[]") as string[];
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const owner = await browser.newContext({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
  const api = (id: string) => "/api/admin/companies/company_" + id + "/action-points";
  try {
    expect((await owner.request.put(api(org), { data: {} })).status()).toBe(403);
    expect((await admin.request.put(api(org), { data: {} })).status()).toBe(400);
    expect((await admin.request.get(api("invalida"))).status()).toBe(404);
    expect(await (await admin.request.get(api(org))).json()).toMatchObject({
      slackConnected: true,
      leaders: [{ userId: "UACTIVE" }],
      assets: expect.arrayContaining([expect.objectContaining({ title: "Conferir roteiro" })]),
    });
    for (const surface of [admin, page]) {
      const demo = surface === page;
      await surface.setViewportSize({ width: 1440, height: 1000 });
      await surface.goto(
        demo
          ? "/demo/admin/empresas/demo-vertex/action-points"
          : "/admin/empresas/company_" + org + "/action-points",
        { waitUntil: "networkidle" },
      );
      surface.setDefaultTimeout(12000);
      const expand = () => surface.locator('button[aria-controls="admin-manual-person-0"]').click();
      const create = surface.getByRole("button", { name: "Nova rotina" });
      await expect(create).toBeEnabled();
      await create.click();
      const dialog = surface.getByRole("dialog");
      const title = "Revisão da pauta operacional";
      await expect(dialog).toBeVisible();
      await dialog.locator("#action-point-title").fill(title);
      for (const field of ["asset", "leader"]) {
        const trigger = dialog.locator("#action-point-" + field);
        await trigger.press("Enter");
        const option = surface.getByRole("option").first();
        await expect(option).toBeVisible();
        const label = await option.innerText();
        await option.press("Enter");
        await expect(trigger).toContainText(label);
        await expect(surface.getByRole("option")).toHaveCount(0);
      }
      await dialog.locator("#action-point-reason").fill("Alinhar as prioridades da área.");
      await dialog.locator("#action-point-action").fill("Revisar a pauta com a equipe.");
      await dialog.locator("#action-point-continuity").fill("Registrar os próximos passos.");
      const save = dialog.getByRole("button", { name: "Salvar" });
      await expect(save).toBeEnabled();
      for (const theme of ["light", "dark"] as const) {
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(surface.locator("html")).toHaveClass(new RegExp(theme));
        await surface.screenshot({
          path: info.outputPath("s12-manual-" + (demo ? "demo-" : "painel-") + theme + ".png"),
        });
      }
      await save.click();
      await expect(dialog).toBeHidden();
      await expand();
      await expect(surface.getByText(title, { exact: true })).toBeVisible();
      const prior = demo ? null : (await (await admin.request.get(api(org))).json()).items[0];
      await surface.getByRole("button", { name: "Editar", exact: true }).last().click();
      await expect(dialog.locator("#action-point-title")).toHaveValue(title);
      await dialog.locator("#action-point-title").fill(title + " mensal");
      await save.click();
      await expect(dialog).toBeHidden();
      await surface.reload({ waitUntil: "networkidle" });
      await expand();
      await expect(surface.getByText(title + " mensal", { exact: true })).toBeVisible();
      if (demo) {
        await surface.getByRole("button", { name: "Simular envio agora" }).last().click();
        await expect(surface.getByText(/Envio simulado apenas/)).toBeVisible();
        await surface.reload({ waitUntil: "networkidle" });
        await expand();
        await expect(surface.getByText(/Envio simulado apenas/)).toBeVisible();
      } else {
        const data = {
          actionPointId: prior.id,
          expectedUpdatedAt: prior.updatedAt,
          previousFollowupId: null,
        };
        expect((await admin.request.put(api(org), { data })).status()).toBe(409);
        expect((await admin.request.put(api(other), { data })).status()).toBe(404);
      }
    }
  } finally {
    await admin.close();
    await owner.close();
  }
});

test("Motores de IA compartilham o catálogo visual e isolam as conexões", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const api = "/api/admin/ai-providers";
  const catalog = api + "?catalog=1";
  const calls: string[] = [];
  const geometry = new Map<string, unknown>();
  page.on("request", (req) => {
    if (req.url().includes(api)) calls.push(req.method());
  });
  try {
    for (const storageState of [
      process.env.DIRECTSCAL_E2E_OWNER_STATE,
      process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
    ]) {
      const org = await browser.newContext({ baseURL, storageState });
      try {
        for (const method of ["GET", "PUT", "DELETE", "POST", "PATCH"])
          expect((await org.request.fetch(catalog, { method })).status()).toBe(403);
      } finally {
        await org.close();
      }
    }
    const original = await (await admin.request.get(catalog)).json();
    expect(original.engines).toEqual([]);
    expect((await admin.request.patch(api, { data: { ...original, apiKey: "nao-gravar" } })).status()).toBe(
      400,
    );
    for (const surface of [admin, page]) {
      const demo = surface === page;
      await surface.setViewportSize({ width: 1440, height: 1000 });
      await surface.goto((demo ? "/demo" : "") + "/admin/motores-de-ia", { waitUntil: "networkidle" });
      surface.setDefaultTimeout(15000);
      const add = surface.getByRole("button", { name: "Adicionar modelo" }).nth(1);
      for (const label of ["Modelo A", "Modelo B"]) {
        await add.click();
        const dialog = surface.getByRole("dialog");
        await dialog.locator("#ai-engine-name").fill(label);
        await dialog.locator("#ai-engine-model").fill("modelo-local");
        await dialog.getByRole("button", { name: "Salvar modelo" }).click();
        await expect(dialog).toBeHidden();
        await expect(surface.getByRole("cell", { name: label })).toBeVisible();
      }
      for (const role of ["planner", "conductor", "classifier"]) {
        const trigger = surface.locator("#ai-role-" + role);
        await trigger.press("Enter");
        await surface.getByRole("option", { name: "Modelo A · OpenAI" }).click();
        await expect(trigger).toContainText("Modelo A");
        await expect(surface.getByRole("option")).toHaveCount(0);
      }
      await surface.reload({ waitUntil: "networkidle" });
      await expect(surface.locator("#ai-role-planner")).toContainText("Modelo A");
      await expect(surface.getByText(/Classificação interpreta os pedidos do Gestor/)).toHaveCount(demo ? 0 : 1);
      for (const theme of ["light", "dark"] as const) {
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(surface.locator("html")).toHaveClass(new RegExp(theme));
        const header = surface.locator("header:has(h1)");
        const action = await header.getByRole("button", { name: "Adicionar motor" }).boundingBox();
        const utility = header.getByRole("button", { name: "Demo", exact: true });
        await expect(utility).toHaveCount(demo ? 1 : 0);
        const extra = demo ? await utility.boundingBox() : null;
        expect(action).toBeTruthy();
        if (demo) {
          expect(extra).toBeTruthy();
          expect(extra!.x - action!.x - action!.width).toBe(12);
        }
        const right = extra ?? action!;
        const alignment = [right.x + right.width, action!.y, action!.width, action!.height];
        if (demo) expect(alignment).toEqual(geometry.get(theme + "-action"));
        else geometry.set(theme + "-action", alignment);
        const controls = await surface
          .locator("header:has(h1) h1, #ai-providers-title, #ai-models-title, table, th, td, [aria-labelledby=ai-providers-title] button, #ai-routing-title, [id^=ai-role-]")
          .evaluateAll((nodes) =>
            nodes.map((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return [node.id || node.tagName, x, y, width, height];
            }),
          );
        expect(controls.length).toBeGreaterThanOrEqual(8);
        if (demo) expect(controls).toEqual(geometry.get(theme));
        else geometry.set(theme, controls);
        await surface.screenshot({
          path: info.outputPath("s12-motores-" + (demo ? "demo-" : "painel-") + theme + ".png"),
          fullPage: true,
        });
      }
      const row = surface.getByRole("row").filter({ hasText: "Modelo A" });
      await row.getByRole("button", { name: "Pausar" }).click();
      await expect(row).toContainText("Pausado");
      for (const role of ["planner", "conductor", "classifier"])
        await expect(surface.locator("#ai-role-" + role)).toContainText("Sem modelo");
      await row.getByRole("button", { name: "Disponibilizar" }).click();
      await expect(row).toContainText("Disponível");
      await row.getByRole("button", { name: "Editar" }).click();
      await expect(surface.getByRole("dialog")).toBeVisible();
      await expect(surface.locator("#ai-engine-name")).toHaveValue("Modelo A");
      await expect(surface.getByRole("dialog")).toHaveCSS("opacity","1");
      const fields = await surface.locator("#ai-engine-name,#ai-engine-model,#ai-engine-provider").evaluateAll(nodes =>
        nodes.map(node=>node.getBoundingClientRect().toJSON()));
      if (demo) expect(fields).toEqual(geometry.get("dialog"));
      else geometry.set("dialog",fields);
      await surface.screenshot({
        path: info.outputPath("s12-motores-" + (demo ? "demo-" : "painel-") + "editar.png"),
      });
      await surface.locator("#ai-engine-name").fill("Modelo ajustado");
      await surface.getByRole("button", { name: "Salvar modelo" }).click();
      const edited = surface.getByRole("row").filter({ hasText: "Modelo ajustado" });
      await edited.getByRole("button", { name: "Remover" }).click();
      await expect(edited).toHaveCount(0);
    }
    expect(calls).toEqual([]);
    expect((await admin.request.patch(api, { data: original })).status()).toBe(409);
    const after = await (await admin.request.get(catalog)).json();
    expect(after.engines.map((e: { name: string }) => e.name)).toEqual(["Modelo B"]);
    await admin.getByRole("link", { name: "Conexões", exact: true }).click();
    const form = admin.getByRole("region", { name: "OpenAI" });
    await form.locator("#openai-model").fill("modelo-local");
    await form.locator("#openai-key").fill("chave-ficticia-local");
    await form.getByRole("button", { name: "Testar" }).click();
    await expect(form.getByRole("status")).toContainText("Resposta de teste");
    const initial = await (await admin.request.get(api)).json();
    expect(initial.providers.every((p: { configured: boolean }) => !p.configured)).toBe(true);
    await form.getByRole("button", { name: "Usar no agente" }).click();
    await expect(form.getByText("Em uso")).toBeVisible();
    await expect(form.locator("#openai-key")).toHaveValue("");
    const response = await admin.request.get(api);
    expect(await response.text()).not.toMatch(/chave-ficticia-local|sealed_key|ciphertext/);
    const versions = { openai: null, gemini: null, anthropic: null };
    expect((await admin.request.delete(api, { data: { provider: "openai", versions } })).status()).toBe(409);
    await admin.reload({ waitUntil: "networkidle" });
    await expect(form.getByText("Em uso")).toBeVisible();
    await form.getByRole("button", { name: "Testar" }).click();
    await expect(form.getByRole("status")).toContainText("Resposta de teste");
    await form.getByRole("button", { name: "Desconectar" }).click();
    await expect(form.getByText("Sem chave conectada")).toBeVisible();
    expect(await (await admin.request.get(catalog)).json()).toEqual(after);
  } finally {
    await admin.close();
  }
});

test("Limites de acompanhamento recuperam a revisão sem repetir a gravação", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  const [a, b] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES ?? "[]") as string[];
  const api = (id: string) => "/api/admin/companies/company_" + id + "/routine-contact-policy";
  const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const other = await browser.newContext({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
  });
  const geometry = new Map<string, unknown>();
  let writes = 0;
  let interrupt = false;
  let staleRead = false;
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/admin/")) calls.push(request.method());
  });
  await admin.route("**/routine-contact-policy", async (route) => {
    if (route.request().method() === "POST") {
      writes++;
      interrupt = writes === 1;
    } else if (interrupt) {
      interrupt = false;
      staleRead = true;
      return route.fulfill({ status: 503, json: {} });
    } else if (staleRead) {
      staleRead = false;
      return route.fulfill({ json: { policy: null } });
    }
    return route.continue();
  });
  try {
    expect((await other.request.get(api(b))).status()).toBe(403);
    expect((await other.request.post(api(b), { data: {} })).status()).toBe(403);
    const before = await (await admin.request.get(api(a))).json();
    expect(await (await admin.request.get(api(b))).json()).toEqual({ policy: null });
    for (const surface of [admin, page]) {
      const demo = surface === page;
      await surface.setViewportSize({ width: 1440, height: 1000 });
      await surface.goto(
        demo ? "/demo/admin/empresas/demo-vertex/rotinas" : "/admin/empresas/company_" + b + "/rotinas",
        { waitUntil: "networkidle" },
      );
      surface.setDefaultTimeout(15000);
      const open = surface.getByRole("button", { name: "Configurar acompanhamento" });
      const form = surface.getByRole("dialog", { name: "Acompanhamento das rotinas" });
      const company = form.locator("#contact-company-limit");
      const person = form.locator("#contact-person-limit");
      const reason = form.locator("#contact-policy-reason");
      const save = form.getByRole("button", { name: "Salvar configuração" });
      await open.click();
      await expect(form.getByRole("checkbox", { name: /Autorizar contatos/ })).not.toBeChecked();
      await form
        .getByRole("group", { name: "Público do acompanhamento" })
        .getByRole("checkbox")
        .first()
        .check();
      await form.getByRole("combobox", { name: "Fuso dos contatos" }).press("Enter");
      await surface.getByRole("option", { name: "Manaus" }).click();
      await company.fill("1");
      await person.fill("2");
      await reason.fill("Acordo com a equipe");
      await save.click();
      await expect(form.getByRole("alert")).toContainText("não pode superar");
      await company.fill("7");
      await form.getByRole("button", { name: "Sexta" }).click();
      await save.click();
      if (!demo) {
        await expect(form.getByRole("alert")).toContainText("foi gravada");
        await expect(reason).toHaveValue("Acordo com a equipe");
        await expect(reason).toBeDisabled();
        await form.getByRole("button", { name: "Conferir configuração" }).click();
        await expect(form.getByRole("alert")).toContainText("Não foi possível conferir");
        await form.getByRole("button", { name: "Conferir configuração" }).click();
        await expect(form).toBeHidden();
        expect(writes).toBe(1);
      }
      await expect(form).toBeHidden();
      await surface.reload({ waitUntil: "networkidle" });
      await open.click();
      await expect(form.getByRole("combobox", { name: "Fuso dos contatos" })).toContainText("Manaus");
      await expect(company).toHaveValue("7");
      await expect(person).toHaveValue("2");
      await expect(form.getByRole("button", { name: "Sexta" })).toHaveAttribute("aria-pressed", "false");
      await expect(form.getByText(/Revisão atual: 1/)).toBeAttached();
      await expect(form).toHaveCSS("opacity", "1");
      for (const theme of ["light", "dark"] as const) {
        await surface.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(surface.locator("html")).toHaveClass(new RegExp(theme));
        const controls = await form.locator("input,button,textarea").evaluateAll(nodes =>
          nodes.map(node => {
            const {x,y,width,height}=node.getBoundingClientRect();
            return [node.tagName,x,y,width,height];
          }));
        expect(controls.length).toBeGreaterThan(14);
        if (demo) expect(controls).toEqual(geometry.get(theme));
        else geometry.set(theme, controls);
        await surface.screenshot({
          path: info.outputPath("s12-limites-" + (demo ? "demo-" : "painel-") + theme + ".png"),
        });
      }
      if (!demo) {
        const { policy } = await (await admin.request.get(api(b))).json();
        const input = {
          id: crypto.randomUUID(),
          expectedRevision: 1,
          enabled: false,
          sectorIds: policy.sectorIds,
          weekdays: policy.weekdays,
          startHour: 9,
          endHour: 17,
          timeZone: "America/Sao_Paulo",
          maxCompanyPerDay: 9,
          maxPersonPerDay: 2,
          reason: "Outra aba",
        };
        expect(
          (
            await admin.request.post(api(b), { data: { ...input, sectorIds: before.policy.sectorIds } })
          ).status(),
        ).toBe(400);
        expect((await admin.request.post(api(b), { data: { ...input, enabled: true } })).status()).toBe(409);
        for (let i = 0; i < 2; i++)
          expect(await (await admin.request.post(api(b), { data: input })).json()).toEqual({ revision: 2 });
        await reason.fill("Preservar no conflito");
        await save.click();
        await expect(form.getByRole("alert")).toContainText("configuração mudou");
        await expect(reason).toHaveValue("Preservar no conflito");
        await form.getByRole("button", { name: "Conferir configuração" }).click();
        await expect(form).toBeHidden();
        await open.click();
        await expect(company).toHaveValue("9");
        await expect(form.getByText(/Revisão atual: 2/)).toBeAttached();
        expect(writes).toBe(2);
        expect(await (await admin.request.get(api(a))).json()).toEqual(before);
      }
    }
    expect(calls).toEqual([]);
  } finally {
    await admin.close();
    await other.close();
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test("Assistente preserva fontes e confirmação da avaliação em " + colorScheme, async ({ browser, page, baseURL }, info) => {
    test.setTimeout(120000);
    const panel = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_OWNER_STATE });
    const external: string[] = [];
    await page.route("**/api/assistant/**", route => {
      external.push(route.request().url());
      return route.abort();
    });
    let fail = true;
    await panel.route("**/api/assistant/ask", route => route.fulfill({ json: { answer: {
      answer: "Consulte o registro da rotina.", status: "answered", confidence: "alta",
      auditId: "00000000-0000-4000-8000-000000000001", citations: [],
    } } }));
    await panel.route("**/api/assistant/feedback", route => route.fulfill({
      status: fail ? 503 : 200, json: { ok: !fail },
    }));
    const geometry = [];
    try {
      for (const surface of [page, panel]) {
        const demo = surface === page;
        await surface.setViewportSize({ width: 1440, height: 900 });
        await surface.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await surface.goto(demo ? "/demo/agente" : "/assistente");
        const field = surface.getByRole("textbox", { name: "Mensagem para o assistente" });
        await expect(field).toBeVisible();
        await surface.evaluate(() => document.fonts.ready.then(() => true));
        const history = surface.getByRole("button", { name: "Histórico de consultas" });
        const send = surface.getByRole("button", { name: "Enviar mensagem", exact: true });
        // A demo tem margens próprias. Meça o formulário pelo centro e pelo rodapé
        // da página, e o histórico pelo canto superior direito do mesmo conteúdo.
        const bounds = await field.evaluate(element => {
          const rect = element.closest("main")!.getBoundingClientRect();
          return { center: rect.x + rect.width / 2, right: rect.right, top: rect.top, bottom: rect.bottom };
        });
        geometry.push(await Promise.all([field, send, history].map(async control => {
          const box = await control.boundingBox();
          if (!box) throw new Error("Controle do Assistente fora da página");
          const { x, y, width, height } = box;
          return control === history
            ? { width, height, right: bounds.right - x - width, top: y - bounds.top }
            : { width, height, x: x - bounds.center, bottom: bounds.bottom - y - height };
        })));
        await surface.screenshot({ caret: "initial", path: info.outputPath((demo ? "demo-" : "painel-") + colorScheme + ".png") });
        await field.fill("Como funciona a comunicação?");
        await field.press("Enter");
        const vote = surface.getByRole("button", { name: "Resposta útil", exact: true });
        if (!demo) {
          await vote.click();
          await expect(surface.getByText("Avaliação não salva. Tente novamente.")).toBeVisible();
          await expect(vote).toHaveAttribute("aria-pressed", "false");
          fail = false;
        }
        await vote.click();
        await expect(vote).toHaveAttribute("aria-pressed", "true");
        await surface.screenshot({ caret: "initial", path: info.outputPath((demo ? "fonte-" : "feedback-") + colorScheme + ".png") });
        if (demo) {
          const link = surface.locator('main article a[href^="/demo/ativos-de-gestao/"]').first();
          await expect(link).toBeVisible();
          const href = await link.getAttribute("href");
          await surface.reload();
          await history.click();
          const sheet = surface.getByRole("dialog");
          await sheet.getByText("Como funciona a comunicação?", { exact: false }).first().click();
          await expect(sheet.getByRole("link")).toHaveAttribute("href", href!);
          await sheet.getByRole("link").click();
          await expect(surface).toHaveURL(new URL(href!, baseURL!).href);
          await expect(surface.locator("#objetivo")).toHaveText("Objetivo");
        }
      }
      expect(external).toEqual([]);
      expect(geometry[1]).toEqual(geometry[0]);
    } finally {
      await panel.close();
    }
  });
}


test("Recorte grande em PNG preserva transparência e cabe no perfil", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/demo/admin/perfil");
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toBeVisible();
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d")!;
    const pixels = context.createImageData(512, 512);
    let seed = 48668;
    for (let i = 0; i < pixels.data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      pixels.data[i] = seed >>> 24;
    }
    context.putImageData(pixels, 0, 0);
    const encode = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function () {
      return encode.call(this, "image/png");
    };
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("#admin-profile-avatar").setInputFiles({
    name: "amostra.png", mimeType: "image/png", buffer: Buffer.from(data, "base64"),
  });
  const apply = page.getByRole("button", { name: "Aplicar recorte" });
  await expect(apply).toBeEnabled();
  const crop = page.getByRole("dialog").locator("canvas");
  await expect.poll(() => crop.evaluate(c => (c as HTMLCanvasElement).toDataURL().length)).toBeGreaterThan(1_000_000);
  await apply.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const image = page.getByRole("main").locator('img[src^="data:image/png"]').first();
  await expect(image).toBeVisible();
  const result = await image.evaluate(async node => {
    const img = node as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = img.naturalWidth;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return {
      width: img.naturalWidth, height: img.naturalHeight, length: img.src.length,
      corner: ctx.getImageData(0, 0, 1, 1).data[3],
      center: ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3],
    };
  });
  expect(result).toMatchObject({ width: 416, height: 416, corner: 0 });
  expect(result.center).toBeGreaterThan(0);
  expect(result.length).toBeLessThanOrEqual(1_000_000);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Alterações salvas.")).toBeVisible();
  await page.reload();
  await expect(image).toHaveJSProperty("naturalWidth", 416);
});

test("Rotinas preserva uma única ocorrência de Projetos após resposta tardia", async ({ browser, baseURL }, info) => {
  const [a, b] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES ?? "[]") as string[];
  for (const colorScheme of ["light", "dark"] as const) {
    const admin = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE,
      viewport: { width: colorScheme === "light" ? 1440 : 375, height: 900 }, colorScheme });
    try {
      const section = admin.getByRole("region", { name: "Acompanhamento de Projetos" });
      await admin.goto("/admin/empresas/company_" + a + "/rotinas");
      await expect(section.getByRole("listitem")).toHaveCount(1);
      await expect(section).toContainText("Resposta recebida em");
      await expect(section).not.toContainText("Qual o andamento?");
      await section.screenshot({ path: info.outputPath("ocorrencia-" + colorScheme + ".png") });
      await admin.goto("/admin/empresas/company_" + b + "/rotinas");
      await expect(admin.getByRole("heading", { name: "Revisão e intervenção", exact: true })).toBeVisible();
      await expect(section).toHaveCount(0);
      await expect(admin.getByText("Não foi possível consultar os contatos", { exact: false })).toHaveCount(0);
    } finally {
      await admin.close();
    }
  }
});
