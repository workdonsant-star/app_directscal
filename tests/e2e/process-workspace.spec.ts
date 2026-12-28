import { test, expect } from "@playwright/test";

const owner = process.env.DIRECTSCAL_E2E_OWNER_STATE;
const native = process.env.DIRECTSCAL_E2E_NATIVE_PROCESS === "true";
test.use({ storageState: owner || { cookies: [], origins: [] } });
test.skip(!owner || process.env.DIRECTSCAL_E2E_PROCESS !== "true" || process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true",
  "Exige conta descartável com reunião fictícia de Vídeo na Memória.");

for (const status of [200, 503]) test("cancelar a entrevista descarta a leitura pendente da Memória " + status, async ({ page }, info) => {
  const colorScheme = status === 200 ? "light" : "dark";
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme });
  const source = /\/api\/operations\/processes\?source=/;
  const open = page.getByRole("button", { name: "Nova entrevista", exact: true });
  const text = page.getByLabel("Transcrição da entrevista");
  const draft = "Pessoa: Estou com uma nova entrevista.";
  const pending = Promise.withResolvers<void>();
  await page.route(source, async route => {
    const response = status === 200 ? await route.fetch() : undefined;
    await pending.promise;
    await route.fulfill(response ? { response } : { status, json: { message: "Fonte indisponível." } });
  });
  await page.goto("/ativos-de-gestao/processos");
  await open.click();
  const started = page.waitForRequest(source);
  await page.getByRole("combobox", { name: "Origem da entrevista" }).click();
  await page.getByRole("option", { name: /Entrevista de Vídeo/ }).click();
  await started;
  if (status === 200) await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  else await page.keyboard.press("Escape");
  await open.click();
  await expect(page.getByLabel("Nome do processo")).toBeFocused();
  const finished = page.waitForResponse(source);
  try {
    await expect(text).toBeEditable();
    await text.fill(draft);
  } finally { pending.resolve(); }
  const response = await finished;
  expect(response.status()).toBe(status);
  await response.finished();
  await page.getByLabel("Nome do processo").fill("Entrevista seguinte");
  await expect(page.getByRole("button", { name: "Gerar diagnóstico" })).toBeEnabled();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
  await expect(text).toHaveValue(draft);
  await expect(text).toBeEditable();
  await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
  await page.screenshot({ path: info.outputPath("nova-entrevista-" + colorScheme + ".png"), animations: "disabled" });
});

test("entrevistas de Copy e Vídeo, trecho e referência", async ({ page }, info) => {
  test.setTimeout(90000);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const submit = async (name: string) => {
    const response = page.waitForResponse(res => res.request().method() === "POST" && res.url().endsWith("/operations/processes"));
    await button(name).click();
    expect((await response).status()).toBe(200);
  };
  const prepare = async (sector: string, title = "Produção de " + sector) => {
    await button("Nova entrevista").click();
    const name = page.getByLabel("Nome do processo");
    const area = page.getByLabel("Setor", { exact: true });
    await expect(name).toBeFocused();
    await name.fill(title);
    await area.fill(sector);
    await expect(name).toHaveValue(title);
    await expect(area).toHaveValue(sector);
    if (sector === "Copy") {
      await page.getByLabel("Transcrição da entrevista").fill("Pessoa: Minha etapa é escrever roteiro. Recebo pauta. Entrego texto. Hoje levo 20 minutos.");
    } else {
      await page.getByRole("combobox", { name: "Origem da entrevista" }).click();
      await page.getByRole("option", { name: /Entrevista de Vídeo/ }).click();
      await expect(page.getByLabel("Transcrição da entrevista")).toHaveValue(/Recebo roteiro/);
    }
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ativos-de-gestao/processos");
  for (const sector of ["Copy", "Vídeo"]) {
    await prepare(sector);
    await submit("Gerar diagnóstico");
    await tab("Etapas").click();
    if (sector === "Copy") await page.getByRole("link", { name: "Processos", exact: true }).first().click();
  }
  await page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Editar vídeo", exact: true }) })
    .getByRole("button", { name: "Avaliar" }).click();
  await expect(page.getByLabel("Etapa", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Responsável", { exact: true })).toHaveValue("");
  await page.getByLabel("Responsável", { exact: true }).fill("Equipe de edição");
  await page.getByLabel("Etapa", { exact: true }).fill("Editar material");
  await page.getByText("Trecho da entrevista", { exact: true }).click();
  await expect(page.locator("blockquote")).toContainText("Recebo roteiro");
  await page.getByLabel("Conferi a fala e confirmei o responsável").check();
  await page.screenshot({ path: info.outputPath("trecho.png"), animations: "disabled" });
  await submit("Salvar");
  await page.reload();
  await tab("Etapas").click();
  await expect(page.getByRole("heading", { name: "Editar material", exact: true })).toBeVisible();
  await tab("Referência").click();
  await page.getByLabel("Início do período").fill("2026-11-01");
  await page.getByLabel("Fim do período").fill("2026-11-30");
  await page.getByLabel("Indicador", { exact: true }).fill("Tempo de edição");
  await page.getByLabel("Unidade", { exact: true }).fill("min");
  await page.getByLabel("Valor", { exact: true }).fill("15");
  await page.getByLabel("Registro autorizado").fill("Amostra de novembro");
  await page.getByLabel("Lacunas e método de reconstrução").fill("Falta a última semana");
  await submit("Salvar diagnóstico");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByText(/Referência inicial · Tempo de edição/).click();
  await expect(page.getByText(/Registro · Amostra de novembro/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("referencia.png"), animations: "disabled" });
  await page.goto("/ativos-de-gestao/processos");
  await prepare("Vídeo", "Tentativa repetida");
  await button("Gerar diagnóstico").click();
  await expect(page.getByText(/Esta entrevista já está no mapa/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(button("Produção de Vídeo")).toHaveCount(1);
  await expect(button("Tentativa repetida")).toHaveCount(0);
});

test("compartilha intervenções sem a entrevista e gera dois rascunhos", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(240000);
  const state = process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE;
  test.skip(!state, "Exige uma segunda sessão administrativa.");
  const admin = await browser.newPage({ baseURL, storageState: state, viewport: { width: 1440, height: 900 } });
  const endpoint = "/api/admin/methods";
  const checkAssistant = async (version?: string) => {
    if (!native) return;
    const response = await page.request.post("/api/assistant/ask", { data: { question: "Como conferir o vídeo?" } });
    expect(response.status()).toBe(200);
    const { answer } = await response.json();
    if (!version) {
      expect(answer).toMatchObject({ status: "insufficient_evidence", citations: [] });
      return;
    }
    expect(answer.status).toBe("answered");
    expect(answer.citations.length).toBeGreaterThan(0);
    for (const source of answer.citations)
      expect(source).toMatchObject({ title: "Protocolo · Revisar materiais", versionNumber: version });
  };
  const doc = { title: "Protocolo", type: "sop", category: "Vídeo", content: { type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Conferir o vídeo." }] }] } };
  try {
    const { selected: id } = await (await admin.request.post(endpoint, { data: { action: "create", document: doc } })).json();
    expect((await admin.request.post(endpoint, { data: { action: "publish", id, revision: 1 } })).ok()).toBe(true);
    const processes = "/api/operations/processes";
    const listing = await page.request.get(processes);
    expect(listing.status()).toBe(200);
    const scope = listing.headers()["x-process-scope"];
    expect(scope).toBeTruthy();
    const headers = { "X-Process-Scope": scope };
    const current = await listing.json();
    const processId = crypto.randomUUID();
    const map = { id: processId, name: "Revisão", stages: [{ id: "a", name: "Verificar", input: "", output: "", owner: "",
      digital: null, review: null, allowed: null, repeatable: null, verifiable: null }] };
    const data = { action: "save", revision: current.revision, maps: [...current.maps, map] };
    expect((await page.request.post(processes, { data })).status()).toBe(403);
    expect((await page.request.post(processes, { data, headers: { "X-Process-Scope": scope + "-outro" } })).status()).toBe(403);
    const result = await page.request.post(processes, { headers, data });
    expect(result.status()).toBe(200);
    const reference = await page.request.post(processes, { headers, data: { action: "diagnose", revision: current.revision + 1, processId,
      evidence: { start: "2026-10-01", end: "2026-10-30", intervention: null, indicator: "Tempo", value: 30, unit: "min",
        quality: "medido", record: "registro privado", maturity: "", observation: "", gaps: "" } } });
    expect(reference.ok()).toBe(true);
    await page.goto("/ativos-de-gestao/processos?processo=" + processId);
    await page.getByRole("tab", { name: "Referência" }).click();
    const proposals = ["Orientar edição", "Revisar materiais"];
    for (const proposal of proposals) {
      const details = page.locator("details").filter({ hasText: "Referência inicial" });
      if (await details.getAttribute("open") === null) await details.locator("summary").click();
      await page.getByLabel("Intervenção autorizada").fill(proposal);
      await page.getByLabel("Referência da evidência").fill("Amostra A");
      await page.getByRole("button", { name: "Compartilhar intervenção com a DirectScal" }).click();
      await expect(details).toContainText(proposal);
    }
    expect((await admin.request.get(endpoint + "/drafts")).ok()).toBe(true);
    await admin.goto("/admin/metodologia");
    const refreshed = admin.waitForResponse(response =>
      response.request().method() === "GET" && new URL(response.url()).pathname === endpoint + "/drafts");
    await admin.getByRole("button", { name: "Atualizar intervenções" }).click();
    expect((await refreshed).status()).toBe(200);
    await expect(admin.getByText("Orientar edição", { exact: true })).toBeVisible();
    for (const proposal of proposals) {
      await admin.getByRole("combobox", { name: "Modelo para " + proposal }).click();
      await expect(admin.getByRole("option", { name: /Protocolo/ })).toBeVisible({ timeout: 3000 });
      await admin.getByRole("option", { name: "Protocolo · v1" }).click();
      await expect(admin.getByRole("listbox")).toHaveCount(0);
      await expect(admin.getByRole("combobox", { name: "Modelo para " + proposal })).toContainText("Protocolo");
    }
    await admin.getByRole("button", { name: "Gerar rascunhos (2)" }).click();
    await expect(admin.getByRole("link", { name: "Abrir no editor" })).toHaveCount(2);
    await checkAssistant();
    await expect(admin.locator("body")).not.toContainText("registro privado");
    await page.goto("/evolucao?secao=resultados");
    const guides = page.getByRole("list",{name:"Guias das intervenções"});
    await expect(guides.getByText(/· Rascunho/)).toHaveCount(2);
    await expect(guides.getByRole("link")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Conferir o vídeo.");
    await admin.getByRole("button", { name: "Atualizar intervenções" }).click();
    await expect(admin.getByRole("link", { name: "Abrir no editor" })).toHaveCount(2);
    await admin.getByText("Comparar conteúdo original e atual").first().click();
    await expect(admin.getByRole("button", { name: "Protocolo", exact: true })).toBeInViewport();
    await admin.screenshot({ path: info.outputPath("gerados.png"), fullPage: true });
    const row = admin.locator("article").filter({ hasText: proposals[0] });
    await row.getByLabel("Revisão (min)").fill("8");
    await row.getByLabel("Correções").fill("1");
    admin.once("dialog", dialog => dialog.accept());
    await row.getByText("Rejeitar rascunho").click();
    await expect(row).toContainText("arquivado");
    await checkAssistant();
    await admin.emulateMedia({ colorScheme: "dark" });
    await admin.screenshot({ path: info.outputPath("revisados.png"), fullPage: true });
    await admin.getByRole("link", { name: "Abrir no editor" }).click();
    await expect(admin.getByLabel("Líder responsável")).toBeVisible({ timeout: 60000 });
    await admin.getByLabel("Líder responsável").fill("Produção");
    const publicationResponse = () => admin.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/transition"), { timeout: 60000 });
    const published = publicationResponse();
    await admin.getByRole("button", { name: "Publicar versão 1" }).click();
    expect((await published).status()).toBe(200);
    await expect(admin.getByText(/Versão publicada/).first()).toBeVisible();
    const assets = await (await admin.request.get(endpoint + "/drafts")).json();
    expect(assets.map((r: { asset: { status: string } }) => r.asset.status).sort()).toEqual(["arquivado","publicado"]);
    await checkAssistant("1");
    await page.reload();
    await expect(guides.getByText(/· Arquivado/)).toHaveCount(1);
    const link = guides.getByRole("link",{name:/Protocolo · Revisar materiais · v1/});
    await expect(link).toBeVisible();
    await expect(page.getByText(/Protocolo · Revisar materiais · v1/)).toHaveCount(1);
    await expect(link).toHaveAttribute("href",/^\/ativos-de-gestao\/sops\//);
    for (const colorScheme of ["light","dark"] as const) {
      await page.emulateMedia({colorScheme});
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await guides.scrollIntoViewIfNeeded();
      await page.screenshot({path:info.outputPath("guias-"+colorScheme+".png"),animations:"disabled"});
    }
    const publication = await link.textContent();
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Conferir o vídeo.").first()).toBeVisible({ timeout: 60000 });
    const timestamp = await page.locator("main time[datetime]").first().getAttribute("datetime");
    expect(publication).toContain(new Date(timestamp!).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}));
    await admin.screenshot({ path: info.outputPath("publicado.png"), animations: "disabled" });
    await admin.getByRole("button",{name:"Editar como nova versão"}).click();
    const publish = admin.getByRole("button",{name:"Publicar versão 2"});
    await expect(publish).toBeVisible();
    await page.goto("/evolucao?secao=resultados");
    await expect(link).toBeVisible();
    await admin.bringToFront();
    const [secondPublication] = await Promise.all([publicationResponse(), publish.click()]);
    expect(secondPublication.status()).toBe(200);
    await expect(admin.getByRole("button",{name:"Editar como nova versão"})).toBeVisible();
    await page.reload();
    await expect(guides.getByRole("link",{name:/Revisar materiais · v2/})).toBeVisible();
    await checkAssistant("2");
    await expect(link).toHaveCount(0);
    await admin.getByRole("button",{name:"Arquivar ativo"}).click();
    await admin.getByRole("button",{name:"Confirmar arquivamento"}).click();
    await expect(admin.getByRole("button",{name:"Restaurar ativo"})).toBeVisible();
    await page.reload();
    await expect(guides.getByText(/· Arquivado/)).toHaveCount(2);
    await expect(guides.getByRole("link")).toHaveCount(0);
    await checkAssistant();
  } finally { await admin.close(); }
});

test("entrevistas fictícias da Memória preservam divergências e trechos após revisão", async ({ page }, info) => {
  test.setTimeout(100000);
  const calls: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) calls.push(path);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const capture = (name: string) => page.screenshot({ path: info.outputPath("entrevista-" + name + ".png"), animations: "disabled" });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/demo/memoria-organizacional");
  const sources = new Map<string, string>();
  for (const sector of ["Copy", "Vídeo"]) {
    await button("Entrevista de " + sector).click();
    const dialog = page.getByRole("dialog");
    const text = await dialog.locator("p.whitespace-pre-wrap").innerText();
    expect(text).toContain("Entrevistadora:");
    sources.set(sector, text);
    if (sector === "Copy") await capture("memoria");
    await page.keyboard.press("Escape");
  }
  const route = "/demo/ativos-de-gestao/processos";
  for (const [sector, transcript] of sources) {
    await page.goto(route);
    await button("Nova entrevista").click();
    const name = field("Nome do processo");
    const area = field("Setor");
    const title = "Produção de " + sector;
    await expect(name).toBeFocused();
    await name.fill(title);
    await area.fill(sector);
    await page.getByRole("combobox", { name: "Origem da entrevista" }).click();
    await page.getByRole("option", { name: new RegExp("Entrevista de " + sector) }).click();
    await expect(page.getByRole("textbox", { name: "Transcrição da entrevista", exact: true })).toHaveValue(transcript);
    await expect(page.getByRole("textbox", { name: "Transcrição da entrevista", exact: true })).toHaveAttribute("readonly", "");
    await expect(name).toHaveValue(title);
    await expect(area).toHaveValue(sector);
    await button("Gerar diagnóstico").click();
    await expect(page.getByRole("dialog", { name: "Nova entrevista" })).toBeHidden();
    await tab("Referência").click();
    if (sector === "Copy") {
      await expect(page.getByText(/Há relatos divergentes/)).toBeVisible();
      await capture("conflito");
      await tab("Etapas").click();
      await expect(page.getByRole("heading", { name: "Escrever o roteiro", exact: true })).toHaveCount(2);
    }
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await tab("Etapas").click();
  await button("Avaliar").last().click();
  await expect(field("Etapa")).toBeFocused();
  await expect(field("Responsável")).toHaveValue("");
  await expect(field("Hoje (min)")).toHaveValue("");
  await expect(field("Devoluções por mês")).toHaveValue("4");
  await expect(field("Execuções/mês")).toHaveValue("40");
  await field("Conferi a fala e confirmei o responsável").check();
  await button("Salvar").click();
  await expect(page.getByText("Informe o responsável confirmado.")).toBeVisible();
  await field("Responsável").fill("Equipe de edição");
  await field("Etapa").fill("Editar anúncio");
  await button("Salvar").click();
  await button("Subir Editar anúncio").click();
  await page.reload();
  await tab("Etapas").click();
  const stages = page.getByRole("tabpanel").getByRole("listitem");
  await expect(stages.first()).toContainText("Editar anúncio");
  await expect(stages.first()).toContainText("Equipe de edição");
  await stages.first().getByRole("button", { name: "Avaliar" }).click();
  await page.getByText("Trecho da entrevista", { exact: true }).click();
  await expect(page.locator("blockquote")).toHaveText(sources.get("Vídeo")!.split("\n").at(-1)!);
  await expect(field("Hoje (min)")).toHaveValue("");
  await capture("trecho");
  await page.keyboard.press("Escape");
  await tab("Entrevista").click();
  await expect(page.locator('[role="tabpanel"]:not([inert])')).toContainText("Edição: Minha etapa é editar o vídeo.");
  await tab("Referência").click();
  await expect(page.getByText(/Confirme tempo.*Editar anúncio/)).toBeVisible();
  await field("Início do período").fill("2026-11-01");
  await field("Fim do período").fill("2026-11-30");
  await field("Indicador").fill("Tempo de edição");
  await field("Unidade").fill("min");
  await field("Registro autorizado").fill("Entrevista de Vídeo");
  await field("Lacunas e método de reconstrução").fill("Sem tempo de edição declarado");
  await button("Salvar diagnóstico").click();
  await page.getByText(/Referência inicial · Tempo de edição · Pendente/).click();
  await expect(page.locator("details[open]")).toContainText("Editar anúncio · Equipe de edição · Edição:");
  await expect(button("Compartilhar intervenção com a DirectScal")).toHaveCount(0);
  await capture("referencia");
  expect(calls).toEqual([]);
});

test("editorial da demo gera individualmente e em lote sem duplicar, rejeita e publica", async ({ page }, info) => {
  test.setTimeout(140000);
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(60000);
  const calls: string[] = [];
  page.context().on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) calls.push(path);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const capture = (name: string) => page.screenshot({ path: info.outputPath("editorial-" + name + ".png"), animations: "disabled" });
  const proposals = ["Conferir storyboard", "Revisar legendagem"];
  await page.goto("/demo/ativos-de-gestao/processos?processo=creative");
  await page.getByRole("tab", { name: "Referência" }).click();
  await field("Início do período").fill("2026-11-01");
  await field("Fim do período").fill("2026-11-30");
  await field("Indicador").fill("Retrabalho");
  await field("Unidade").fill("peças");
  await field("Registro autorizado").fill("Registro privado da entrevista");
  await field("Lacunas e método de reconstrução").fill("Amostra parcial");
  await button("Salvar diagnóstico").click();
  const details = page.locator("details").filter({ hasText: "Referência inicial" });
  await details.locator("summary").click();
  for (const proposal of proposals) {
    await field("Intervenção autorizada").fill(proposal);
    await field("Referência da evidência").fill("Devoluções de novembro");
    await button("Autorizar intervenção na demo").click();
    await expect(details).toContainText("Autorizado na demo · " + proposal);
  }
  await capture("autorizadas");
  const open = async (surface: typeof page) => {
    await surface.goto("/demo/admin");
    await surface.locator('a[href="/demo/admin/metodologia"]').first().click();
    await surface.getByRole("button", { name: "Atualizar intervenções" }).click();
    await expect(surface.getByText(proposals[0], { exact: true })).toBeVisible();
    await expect(surface.locator("body")).not.toContainText("Registro privado da entrevista");
    await expect(surface.locator("body")).not.toContainText("Minha etapa é");
  };
  await open(page);
  await button("Novo modelo").click();
  await field("Título do modelo").fill("Protocolo");
  await field("Categoria").fill("Vídeo");
  await field("Conteúdo do modelo").fill("Registre a conferência antes do envio.");
  await button("Salvar rascunho").click();
  await button("Publicar versão").click();
  await expect(page.getByText("Versão publicada na biblioteca interna.")).toBeVisible();
  await button("Voltar à biblioteca").click();
  await button("Atualizar intervenções").click();
  const select = async (surface: typeof page, proposal: string) => {
    await surface.getByRole("combobox", { name: "Modelo para " + proposal }).click();
    await expect(surface.getByRole("option", { name: "Protocolo · v1" })).toBeVisible();
    await surface.getByRole("option", { name: "Protocolo · v1" }).click();
    await expect(surface.getByRole("listbox")).toHaveCount(0);
    await expect(surface.getByRole("combobox", { name: "Modelo para " + proposal })).toContainText("Protocolo");
  };
  const links = page.getByRole("link", { name: "Abrir no editor" });
  const stale = await page.context().newPage();
  stale.setDefaultTimeout(15000);
  try {
    await open(stale);
    for (const proposal of proposals) await select(stale, proposal);
    await select(page, proposals[0]);
    await button("Gerar rascunhos (1)").click();
    await expect(links).toHaveCount(1);
    const first = await links.first().getAttribute("href");
    await stale.getByRole("button", { name: "Gerar rascunhos (2)" }).click();
    await expect(stale.getByRole("link", { name: "Abrir no editor" })).toHaveCount(2);
    await button("Atualizar intervenções").click();
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute("href", first!);
    const reviewForm = (surface: typeof page) => surface.locator("article").filter({ hasText: proposals[0] });
    const current = reviewForm(page);
    const previous = reviewForm(stale);
    await previous.getByLabel("Revisão (min)").fill("3");
    await previous.getByLabel("Correções").fill("0");
    await current.getByLabel("Revisão (min)").fill("8");
    await current.getByLabel("Correções").fill("1");
    await current.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(current).toContainText("Revisão 8 min · Correções 1");
    await previous.getByRole("button", { name: "Registrar revisão" }).click();
    const conflict = stale.getByText(/Atualize as intervenções/);
    await expect(conflict).toBeVisible({ timeout: 5000 });
    await expect(previous.getByLabel("Revisão (min)")).toHaveValue("3");
    await stale.emulateMedia({ colorScheme: "dark" });
    await stale.screenshot({ path: info.outputPath("editorial-conflito.png"), animations: "disabled" });
    stale.once("dialog", dialog => dialog.accept());
    await previous.getByRole("button", { name: "Rejeitar rascunho" }).click();
    await expect(previous.getByRole("button", { name: "Registrar revisão" })).toBeEnabled();
    await expect(conflict).toBeVisible();
    await stale.getByRole("button", { name: "Atualizar intervenções" }).click();
    await expect(previous).toContainText("Revisão 8 min · Correções 1");
    await expect(previous.getByLabel("Revisão (min)")).toHaveValue("8");
    await expect(previous.getByLabel("Correções")).toHaveValue("1");
    await expect(previous.getByRole("link", { name: "Abrir no editor" })).toHaveAttribute("href", first!);
    await stale.screenshot({ path: info.outputPath("editorial-atualizado.png"), animations: "disabled" });
  } finally { await stale.close(); }
  await page.getByText("Comparar conteúdo original e atual").first().click();
  await expect(page.locator("details[open]")).toContainText("Registre a conferência antes do envio.");
  await capture("gerados");
  const rejected = page.locator("article").filter({ hasText: proposals[0] });
  const rejectedId = (await rejected.getByRole("link", { name: "Abrir no editor" }).getAttribute("href"))!.split("/").at(-1);
  await rejected.getByLabel("Revisão (min)").fill("8");
  await rejected.getByLabel("Correções").fill("1");
  page.once("dialog", dialog => dialog.accept());
  await rejected.getByRole("button", { name: "Rejeitar rascunho" }).click();
  await expect(rejected).toContainText("arquivado");
  await expect(links).toHaveCount(1);
  await page.emulateMedia({ colorScheme: "dark" });
  await capture("rejeitado");
  await links.click();
  await page.getByLabel("Líder responsável").fill("Produção");
  await button("Publicar versão 1").click();
  await expect(page.getByText(/Versão publicada/).first()).toBeVisible();
  await expect(page.getByRole("tab", { name: "Publicada v1" })).toHaveAttribute("aria-selected", "true");
  await capture("publicado");
  await page.goto("/demo/agente");
  const question = page.getByRole("textbox", { name: "Mensagem para o assistente" });
  await question.fill("storyboard");
  await question.press("Enter");
  await expect(page.getByText(/Não encontrei uma orientação publicada/)).toBeVisible();
  await question.fill("legendagem");
  await question.press("Enter");
  const source = page.locator('main article a[href^="/demo/ativos-de-gestao/"]');
  await expect(source).toHaveCount(1);
  await expect(source).toContainText("Revisar legendagem");
  await capture("consulta");
  await source.click();
  await expect(page.getByText("Registre a conferência antes do envio.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Registre a conferência antes do envio.")).toBeVisible();
  await page.goto("/demo/ativos-de-gestao/sops/" + rejectedId);
  await expect(page.getByText("Ativo não encontrado")).toBeVisible();
  expect(calls).toEqual([]);
});
