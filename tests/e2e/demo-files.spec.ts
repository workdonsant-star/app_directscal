import { enableIndividualEditing, openEditingMode } from "./demo-editing-mode";
import { expect, test } from "@playwright/test";

test("Migração da demo preserva o cartão e atualiza a regra antiga sem reiniciar", async ({ page }) => {
  const key = "directscal:presentation:v1";
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) !== null) return;
    localStorage.setItem(key, JSON.stringify({
      version: 1, surveys: [], records: [], messages: [],
      drCreatedTasks: [{ id: "nt-piloto", title: "Roteiro existente", taskType: "vsl",
        pipeline: "copywriting", owner: "Camila Rocha", offerId: "atlas" }],
      namingRules: { vsl: { target: "vsl", active: false, blocks: [
        { kind: "literal", text: "VSL - " }, { kind: "field", field: "offer", format: "original", width: 1 },
      ] } },
    }));
  }, key);
  await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
  const card = page.getByRole("button", { name: "Roteiro existente", exact: true });
  await expect(card).toBeVisible();
  const read = () => page.evaluate(key => localStorage.getItem(key), key);
  const migrated = await read();
  expect(JSON.parse(migrated!)).toMatchObject({ version: 2, namingRules: { vsl: { active: true } } });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(card).toBeVisible();
  expect(await read()).toBe(migrated);
  await test.info().attach("Cartão preservado", { body: await card.locator("../..").screenshot(), contentType: "image/png" });
});

test("Migração da demo protege uma versão futura mesmo após uma edição", async ({ page }) => {
  const raw = JSON.stringify({ version: 99, surveys: [], records: [], messages: [] });
  await page.addInitScript(raw => localStorage.setItem("directscal:presentation:v1", raw), raw);
  await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/As alterações duram somente nesta aba/)).toBeVisible();
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).first().click();
  const title = page.getByRole("textbox", { name: "Título da nova tarefa" });
  await title.fill("Somente em memória");
  await title.press("Enter");
  await expect(page.getByRole("button", { name: "Somente em memória", exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("directscal:presentation:v1"))).toBe(raw);
});

test("VSL aguarda a oferta antes de compor o título", async ({ page }) => {
  await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
  const form = page.getByRole("form", { name: "Criar tarefa" });
  await expect(async () => {
    if (!(await form.isVisible())) await page.getByRole("button", { name: "Nova tarefa", exact: true }).first().click();
    await expect(form).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10000 });
  const title = form.getByRole("textbox", { name: "Título da nova tarefa" });
  await title.fill("XPTIOESA");
  await form.getByLabel("Tipo de tarefa").click();
  await page.getByRole("option", { name: "Tarefa de VSL" }).click();
  await expect(form.getByLabel("Oferta da tarefa")).toBeVisible();
  await expect(form.getByLabel(/Sigla da oferta|Produto/)).toHaveCount(0);
  await expect(form).not.toContainText("Preencha");
  await expect(form.getByRole("button", { name: "Criar tarefa" })).toHaveCount(0);
  await test.info().attach("Antes da oferta", { body: await form.screenshot(), contentType: "image/png" });
  await title.press("Enter");
  await expect(form.getByRole("alert")).toHaveText("Selecione uma oferta.");
  await form.getByLabel("Pessoa responsável").click();
  await page.getByRole("option", { name: "Camila Rocha" }).click();
  await expect(title).toBeFocused();
  await form.getByLabel("Oferta da tarefa").click();
  await page.getByRole("option", { name: "Atlas Essencial" }).click();
  const name = "ATL - Método Atlas - XPTIOESA";
  await expect(form.getByText(name, { exact: true })).toBeVisible();
  await expect(form.getByLabel(/Sigla da oferta|Produto/)).toHaveCount(0);
  await title.press("Enter");
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(form).not.toContainText("Preencha");
});

test("Nova usa o padrão da leva e mantém o nome após recarregar", async ({ page }, testInfo) => {
  await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
  const form = page.getByRole("form", { name: "Criar tarefa" });
  await expect(async () => {
    if (!(await form.isVisible())) await page.getByRole("button", { name: "Nova", exact: true }).click();
    await expect(form).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10000 });
  await form.getByLabel("Tipo de tarefa").click();
  await page.getByRole("option", { name: "Leva de criativos" }).click();
  await form.getByLabel("Pessoa responsável").click();
  await page.getByRole("option", { name: "Camila Rocha" }).click();
  await form.getByLabel("Oferta da tarefa").click();
  await page.getByRole("option", { name: "Atlas Essencial" }).click();
  await form.getByLabel("Hooks").fill("2");
  await form.getByLabel("Bodies").fill("1");
  const name = "[ATL] [Leva 01]";
  await expect(form.getByText(name)).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await form.screenshot({ path: testInfo.outputPath(colorScheme + ".png") });
  }
  await form.getByRole("button", { name: "Criar tarefa" }).click();
  const card = page.getByRole("button", { name, exact: true });
  await expect(card).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(card).toBeVisible();
});

test("Criação oferece três tipos e permite nova oferta na leva", async ({ page }) => {
  await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
  const form = page.getByRole("form", { name: "Criar tarefa" });
  await expect(async () => {
    if (!(await form.isVisible())) await page.getByRole("button", { name: "Nova tarefa", exact: true }).first().click();
    await expect(form).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10000 });
  const title = form.getByRole("textbox", { name: "Título da nova tarefa" });
  await expect(title).toHaveAttribute("required", "");
  await expect(form.getByRole("button", { name: "Criar tarefa", exact: true })).toHaveCount(0);
  await expect(form.getByRole("button", { name: "Cancelar", exact: true })).toHaveCount(0);
  await title.press("Enter");
  await expect(form.getByText("Informe o título da tarefa.")).toBeVisible();
  await form.getByRole("combobox", { name: "Tipo de tarefa" }).click();
  await expect(page.getByRole("option")).toHaveText(["Leva de criativos", "Tarefa de VSL", "Operacional"]);
  await page.getByRole("option", { name: "Leva de criativos" }).click();
  await form.getByRole("combobox", { name: "Pessoa responsável" }).click();
  await page.getByRole("option", { name: "Camila Rocha" }).click();
  await form.getByRole("combobox", { name: "Oferta da tarefa" }).click();
  await page.getByRole("option", { name: "Atlas Essencial" }).click();
  await expect(form.getByRole("combobox", { name: "Pessoa responsável" }).locator("img")).toBeVisible();
  await expect(title).toHaveCount(0);
  await expect(form.getByText("[ATL] [Leva 01]")).toBeVisible();
  await form.getByLabel("Hooks").fill("3");
  await form.getByLabel("Bodies").fill("2");
  await expect(form.getByText("2 × 3 = 6 criativos")).toBeVisible();
  await form.getByLabel("Modelagem").check();
  await form.getByLabel("Bodies").press("Enter");
  await expect(form.getByRole("alert")).toContainText("criativo de referência");
  await form.getByLabel("Criativo de referência").click();
  await page.getByRole("option", { name: /Criativo 01 · Hook de problema/ }).click();
  await form.getByRole("button", { name: "Criar tarefa" }).click();
  const batch = page.getByRole("button", { name: "[ATL] [Leva 01]", exact: true }).locator("../..");
  await expect(batch.getByText("Leva de criativos", { exact: true })).toBeVisible();
  await expect(batch.getByText("Finanças", { exact: true })).toHaveCount(0);

  await form.getByRole("combobox", { name: "Oferta da tarefa" }).click();
  await page.getByRole("option", { name: "Nova oferta" }).click();
  await form.getByRole("textbox", { name: "Nome da nova oferta" }).fill("Oferta piloto");
  await form.getByLabel("Hooks").fill("2");
  await form.getByLabel("Bodies").fill("1");
  await form.getByLabel("Sigla da oferta").fill("PIL");
  await form.getByLabel("Número da leva").fill("7");
  await form.getByLabel("Número da leva").press("Enter");
  await expect(page.getByRole("button", { name: "[PIL] [Leva 07]", exact: true })).toBeVisible();
  await form.getByLabel("Tipo de tarefa").click();
  await page.getByRole("option", { name: "Operacional" }).click();
  await title.fill("Rascunho cancelado");
  await page.getByRole("region", { name: "A fazer", exact: true }).getByRole("heading", { name: "A fazer", exact: true }).click();
  await expect(form).toBeVisible();
  await page.getByRole("heading", { name: "Copywriting", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rascunho cancelado", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).first().click();
  await expect(title).toHaveValue("");
  await expect(form.getByRole("combobox", { name: "Tipo de tarefa" })).toHaveText("Operacional");
  await title.press("Escape");
  await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Ofertas", exact: true }).click();
  await expect(page).toHaveURL(/\/demo\/operacoes\/esteiras\/kickoff$/);
  await expect(page.getByRole("table", { name: "Ofertas" }).getByRole("button", { name: "Oferta piloto", exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("table", { name: "Ofertas" }).getByRole("button", { name: "Oferta piloto", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Oferta piloto" })).toBeVisible();
});

test("Ofertas exibe o nome atualizado na navegação, no quadro e no detalhe", async ({ page }) => {
  await page.goto("/demo");
  const sidebar = page.getByRole("navigation", { name: "Navegação principal" });
  await sidebar.getByRole("link", { name: "Ofertas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ofertas", exact: true })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Ofertas", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("table", { name: "Ofertas" }).getByRole("button", { name: "Atlas Essencial", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Ofertas", exact: true })).toBeVisible();
  const name = page.getByLabel("Nome da oferta",{exact:true});
  await name.fill("Descartar");
  await name.press("Escape");
  await expect(name).toHaveValue("Atlas Essencial");
  const description = page.getByLabel("Descrição da oferta");
  await description.fill("  Próximo\nteste  ");
  await description.press("Enter");
  await expect(description).toHaveValue("Próximo teste");
  await page.reload();
  await expect(description).toHaveValue("Próximo teste");
  await expect(page.getByRole("region", {name:"Pessoas na oferta"}).getByRole("table")).toBeVisible();
  const decisions = page.getByRole("list", {name:"Decisões da oferta"});
  await expect(decisions.getByText("Criativo 01 · Hook de problema · Tráfego").first()).toBeVisible();
  await decisions.getByRole("button",{name:"Abrir a tarefa Criativo 01 · Hook de problema"}).first().click();
  await expect(page.getByRole("dialog").getByText(/Escalar o Criativo 01 para/)).toBeVisible();
  await page.getByRole("button",{name:"Fechar tarefa"}).click();
});

test("Biblioteca usa abas de categoria e lista única", async ({ page }, testInfo) => {
  await page.goto("/demo");
  const navigation = page.getByRole("navigation", { name: "Navegação principal" });
  const assetsGroup = navigation.getByRole("group", { name: "Ativos de gestão" });
  await expect(assetsGroup.getByRole("link", { name: "Biblioteca", exact: true })).toBeVisible();
  await expect(assetsGroup.getByRole("button", { name: "Biblioteca", exact: true })).toHaveCount(0);
  await assetsGroup.getByRole("button", { name: "Categorias da Biblioteca" }).click();
  await assetsGroup.getByRole("link", { name: "Playbooks", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Playbooks", exact: true })).toBeVisible();
  await expect(assetsGroup.getByRole("link", { name: "Playbooks", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(assetsGroup.getByRole("link", { name: "Biblioteca", exact: true })).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: /Abrir Playbook Plano de Desenvolvimento/ })).toBeVisible();
  await assetsGroup.getByRole("link", { name: "Nomenclaturas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nomenclaturas", exact: true })).toBeVisible();
  await expect(assetsGroup.getByRole("link", { name: "Nomenclaturas", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("switch", { name: /Ativar regra/ })).toHaveCount(2);
  await expect(page.getByRole("status", { name: "Prévia de Nome de criativos" })).toContainText("ATLAD01H02");
  await expect(page.getByRole("status", { name: "Prévia de Tarefa de VSL" })).toContainText("ATL");
  await assetsGroup.getByRole("link", { name: "Biblioteca", exact: true }).click();
  const categories = page.getByRole("tablist", { name: "Categorias de ativos" });
  await expect(categories.getByRole("tab", { name: "Todos" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("table", { name: "Ativos de gestão" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Quadro", exact: true })).toHaveCount(0);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath("biblioteca-claro.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath("biblioteca-escuro.png") });
  await categories.getByRole("tab", { name: "Gestão de pessoas" }).click();
  await expect(categories.getByRole("tab", { name: "Gestão de pessoas" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("link", { name: /Abrir Playbook Plano de Desenvolvimento/ })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar categoria" }).click();
  await page.getByRole("textbox", { name: "Adicionar categoria" }).fill("Categoria de teste");
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(categories.getByRole("tab", { name: "Categoria de teste" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Opções de Categoria de teste" }).click();
  await page.getByRole("menuitem", { name: "Renomear categoria" }).click();
  await page.getByRole("textbox", { name: "Nome da categoria" }).fill("Categoria renomeada");
  await page.getByRole("button", { name: "Salvar nome" }).click();
  await expect(categories.getByRole("tab", { name: "Categoria renomeada" })).toBeVisible();
  await page.getByRole("button", { name: "Opções de Categoria renomeada" }).click();
  await page.getByRole("menuitem", { name: "Excluir categoria" }).click();
  await expect(page.getByText("Esta categoria está vazia. Você pode excluí-la.")).toBeVisible();
  await page.getByRole("button", { name: "Excluir categoria", exact: true }).click();
  await expect(categories.getByRole("tab", { name: "Todos" })).toHaveAttribute("aria-selected", "true");
  await expect(categories.getByRole("tab", { name: "Categoria renomeada" })).toHaveCount(0);
});

test("pasta e arquivos enviados pelo superadmin aparecem para o cliente na demo", async ({ page }) => {
  await page.goto("/demo/admin/empresas/demo-vertex");
  const navigation = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(navigation.getByRole("link", { name: "Operação", exact: true })).toHaveCount(0);
  await expect(navigation.getByRole("link", { name: "Rotinas", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Arquivos", exact: true }).click();
  await expect(page.getByRole("region", { name: "Arquivos", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo ativo" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Editor de ativos" })).toHaveCount(0);
  await page.getByRole("button", { name: /Gestão de pessoas/ }).click();
  await expect(page.getByRole("link", { name: "Plano de Desenvolvimento de Prestador" })).toBeVisible();
  await page.getByRole("button", { name: "Todas as pastas" }).click();

  await page.getByRole("button", { name: "Nova pasta" }).click();
  await page.getByRole("textbox", { name: "Nome da nova pasta" }).fill("Pasta piloto");
  await page.getByRole("button", { name: "Criar pasta" }).click();
  await expect(page.getByText("Pasta criada. Ela já aparece na visão do cliente.")).toBeVisible();
  await page.getByRole("button", { name: "Novo arquivo" }).click();
  await page.getByRole("combobox", { name: "Pasta" }).click();
  await page.getByRole("option", { name: "Pasta piloto" }).click();
  await page.getByRole("textbox", { name: "Título" }).fill("Manual piloto");
  await page.getByLabel("Arquivo", { exact: true }).setInputFiles({ name: "manual.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nativo fictício") });
  await page.getByRole("button", { name: "Enviar e publicar" }).click();
  await expect(page.getByText("Arquivo enviado e disponível para o cliente.")).toBeVisible();
  await page.getByRole("button", { name: /Pasta piloto/ }).click();
  await expect(page.getByRole("button", { name: "Manual piloto", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Demo" }).click();
  await page.getByRole("menuitem", { name: "Visão do cliente" }).click();
  await expect(page.getByRole("group", { name: "Ativos de gestão", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Biblioteca", exact: true }).click();
  const categories = page.getByRole("tablist", { name: "Categorias de ativos" });
  await expect(categories.getByRole("tab", { name: "Todos", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Quadro", exact: true })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Ativos de gestão" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Ativos de gestão" }).getByRole("button", { name: "Manual piloto" })).toBeVisible();
  await categories.getByRole("tab", { name: "Pasta piloto" }).click();
  await expect(categories.getByRole("tab", { name: "Pasta piloto" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("group", { name: "Ativos de gestão", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ofertas", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manual piloto" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Abrir Playbook Plano de Desenvolvimento/ })).toHaveCount(0);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Manual piloto" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("manual.pdf");
  await page.getByRole("button",{name:"Opções de Pasta piloto"}).click();
  await page.getByRole("menuitem",{name:"Excluir categoria"}).click();
  await expect(page.getByText(/Esta categoria contém 1 documento/)).toBeVisible();
  await page.getByRole("combobox",{name:"Categoria de destino"}).click();
  await page.getByRole("option",{name:"Criar nova categoria"}).click();
  await page.getByLabel("Nome da nova categoria de destino").fill("Materiais revisados");
  await page.getByRole("button",{name:"Transferir e excluir"}).click();
  await expect(categories.getByRole("tab",{name:"Materiais revisados"})).toHaveAttribute("aria-selected","true");
  await page.reload();
  await expect(categories.getByRole("tab",{name:"Pasta piloto"})).toHaveCount(0);
  const movedDownload = page.waitForEvent("download");
  await page.getByRole("button",{name:"Manual piloto"}).click();
  const file = await movedDownload;
  expect(file.suggestedFilename()).toBe("manual.pdf");
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const part of stream) chunks.push(part);
  expect(Buffer.concat(chunks).toString()).toBe("%PDF-1.4\nativo fictício");

  await page.goto("/demo/admin/empresas/demo-vertex/criacao-dos-ativos");
  await page.getByRole("button", { name: "Novo arquivo" }).click();
  await page.getByRole("combobox", { name: "Destino" }).click();
  await page.getByRole("option", { name: "Relatório de diagnóstico" }).click();
  await page.getByRole("textbox", { name: "Título" }).fill("Diagnóstico piloto");
  await page.getByLabel("Arquivo", { exact: true }).setInputFiles({ name: "diagnostico.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nrelatório fictício") });
  await page.getByRole("button", { name: "Enviar e publicar" }).click();
  await expect(page.getByText("Arquivo enviado e disponível para o cliente.")).toBeVisible();
  await page.goto("/demo/relatorios");
  await expect(page.getByRole("button", { name: "Diagnóstico piloto" })).toBeVisible();
});

test("Novo arquivo abre a modal no tema escuro", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/demo/admin/empresas/demo-vertex/criacao-dos-ativos");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Novo arquivo" }).click();
  await expect(page.getByRole("dialog", { name: "Novo arquivo" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Destino" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Título" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog", { name: "Novo arquivo" })).toHaveCount(0);
});

test("Configurações da sidebar navega por link sem erro de botão nativo", async ({ page }, testInfo) => {
  const nativeButtonErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("nativeButton")) {
      nativeButtonErrors.push(message.text());
    }
  });

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/demo");
    const theme = page.locator("html");
    if (colorScheme === "dark") {
      await expect(theme).toHaveClass(/dark/);
    } else {
      await expect(theme).not.toHaveClass(/dark/);
    }
    const settings = page.locator('[data-sidebar="footer"]').getByRole("link", { name: "Configurações", exact: true });
    const navigation = page.getByRole("navigation", { name: "Navegação principal" });
    await expect(navigation.getByRole("link", { name: "Coletas", exact: true })).toHaveCount(0);
    await expect(navigation.getByRole("link", { name: "Relatórios", exact: true })).toHaveCount(0);
    await expect(navigation.getByRole("link", { name: "Biblioteca", exact: true })).toBeVisible();
    await expect(settings).toBeVisible();
    await expect(settings).toHaveAttribute("href", "/demo/configuracoes");
    await page.screenshot({ path: testInfo.outputPath(`sidebar-${colorScheme}.png`) });
    await settings.focus();
    await expect(settings).toBeFocused();
    await settings.press("Enter");
    await expect(page).toHaveURL(/\/demo\/configuracoes$/);
    await expect(navigation.getByRole("link", { name: "Voltar" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`configuracoes-${colorScheme}.png`) });
    const profile = page.getByRole("button", { name: /Abrir menu de Marina/ });
    await profile.click();
    await page.getByRole("menuitem", { name: "Maturidade" }).click();
    const collections = navigation.getByRole("link", { name: "Coletas", exact: true });
    const reports = navigation.getByRole("link", { name: "Relatórios", exact: true });
    await expect(collections).toHaveAttribute("href", "/demo/pesquisas");
    await expect(reports).toHaveAttribute("href", "/demo/relatorios");
    await collections.click();
    await expect(page).toHaveURL(/\/demo\/pesquisas$/);
    await expect(collections).toHaveAttribute("aria-current", "page");
    await reports.click();
    await expect(page).toHaveURL(/\/demo\/relatorios$/);
    await expect(reports).toHaveAttribute("aria-current", "page");
    await profile.click();
    await page.getByRole("menuitem", { name: "Operação" }).click();
    await expect(page).toHaveURL(/\/demo$/);
    await expect(navigation.getByRole("link", { name: "Biblioteca", exact: true })).toBeVisible();
  }

  expect(nativeButtonErrors).toEqual([]);
});

test("sidebar e página respeitam a área visível ao mudar a barra do navegador", async ({ page }, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1920, height: 1028 });
  await page.goto("/demo", { waitUntil: "domcontentloaded" });
  const sidebar = page.locator("[data-demo-navigation]");
  const avatar = sidebar.locator('[data-slot="avatar"]').first();
  const content = page.locator('[data-slot="sidebar-inset"]');
  const settings = sidebar.getByRole("link", { name: "Configurações", exact: true });
  await expect(avatar).toBeVisible({ timeout: 30000 });
  await expect(sidebar).toHaveCSS("width", "236px");

  async function toolbar(top: number) {
    await page.evaluate(top => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, {
        offsetTop: { configurable: true, value: top },
        height: { configurable: true, value: window.innerHeight - top },
      });
      viewport.dispatchEvent(new Event("resize"));
    }, top);
    await expect.poll(async () => (await content.boundingBox())?.y).toBe(top + 20);
    await expect.poll(async () => (await sidebar.boundingBox())?.y).toBe(top);
    expect((await avatar.boundingBox())!.y).toBeGreaterThanOrEqual(top);
    const footer = (await settings.boundingBox())!;
    expect(footer.y + footer.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(page.viewportSize()!.height);
  }

  await toolbar(34);
  await page.screenshot({ path: info.outputPath("barra-claro.png"), animations: "disabled" });
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveCSS("width", "48px");
  await page.setViewportSize({ width: 1440, height: 640 });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await toolbar(34);
  await page.screenshot({ path: info.outputPath("barra-escuro.png"), animations: "disabled" });
  await toolbar(0);
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveCSS("width", "236px");
  await toolbar(0);
});

test("sidebar Symbach conserva Configurações e edição do logo da empresa na demo", async ({ page }, testInfo) => {
  await page.goto("/demo");
  const sidebar = page.locator("[data-demo-navigation]");
  const profile = page.getByRole("button", { name: /Abrir menu de Marina/ });
  await expect(profile).toBeVisible();
  await expect(sidebar).toHaveCSS("width", "236px");
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveCSS("width", "48px");
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveCSS("width", "236px");
  await expect(sidebar.getByRole("button", { name: /Buscar ou pedir/ })).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Buscar ou pedir" })).toBeVisible();
  await page.keyboard.press("Escape");
  const settingsLink = sidebar.locator('[data-sidebar="footer"]').getByRole("link", { name: "Configurações", exact: true });
  await expect(settingsLink).toHaveText("Configurações");
  await settingsLink.click();
  const navigation = sidebar.getByRole("navigation", { name: "Navegação principal" });
  await expect(navigation.getByRole("link", { name: "Voltar", exact: true })).toHaveAttribute("href", "/demo");
  await page.getByRole("link", { name: "Empresa", exact: true }).click();
  await page.getByLabel("Logo da empresa", { exact: true }).setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"),
  });
  await expect(page.getByRole("dialog", { name: "Ajustar logo" })).toBeVisible();
  await page.getByRole("button", { name: "Aplicar recorte" }).click();
  await expect(page.getByAltText("Prévia do logo")).toBeVisible();
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Informações da empresa salvas.")).toBeVisible();
  await page.reload();
  await expect(page.getByAltText("Prévia do logo")).toBeVisible();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath("empresa-claro.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath("empresa-escuro.png") });
  await page.getByRole("button", { name: "Remover", exact: true }).click();
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByAltText("Prévia do logo")).toHaveCount(0);
  await profile.click();
  await page.getByRole("menuitem", { name: "Meu perfil" }).click();
  await page.getByLabel("Enviar foto", { exact: true }).setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"),
  });
  await expect(page.getByRole("dialog", { name: "Ajustar foto" })).toBeVisible();
  await page.getByRole("button", { name: "Aplicar recorte" }).click();
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(profile.locator('[data-slot="avatar-image"]')).toHaveAttribute("src", /^data:image\//);
});

test("Copywriting envia uma peça e depois o restante da leva para Vídeo", async ({ page }) => {
  const base = "/demo/operacoes/esteiras/";
  const openTask = async (name: string) => {
    await expect(page.getByRole("region", { name: "Kanban por status" })).toHaveAttribute("style", /--board-top/);
    await page.getByRole("button", { name, exact: true }).first().click();
  };
  await page.goto(base + "copywriting");
  await enableIndividualEditing(page);
  await openTask("Escrever hooks da próxima leva");
  const first = "Anúncio 01 · Hook de problema";
  const second = "Anúncio 02 · Hook de prova";
  await page.getByRole("button", { name: "Status de " + first }).click();
  await page.getByRole("menuitem", { name: "Concluída" }).click();
  await expect(page.getByRole("button", { name: "Status de " + first + ": Concluída" })).toBeVisible();
  await page.goto(base + "video");
  const card = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(card(first)).toBeVisible();
  await expect(card(second)).toHaveCount(0);
  await page.goto(base + "copywriting");
  await openTask("Escrever hooks da próxima leva");
  await page.getByRole("dialog").getByRole("combobox", { name: "Status: Em produção" }).click();
  await page.getByRole("option", { name: "Concluída" }).click();
  await expect(page.getByRole("button", { name: "Status de " + second + ": Concluída" })).toBeVisible();
  await page.goto(base + "video");
  await expect(card(second)).toBeVisible();
  await expect(card(first)).toHaveCount(1);
  await expect(card("Anúncio 03 · Hook de objeção")).toBeVisible();
});

test("VSL concluída leva a propriedade de URL e seu valor para Vídeo", async ({ page }) => {
  const open = async (pipeline: string) => {
    await page.goto("/demo/operacoes/esteiras/" + pipeline);
    await page.getByRole("button", { name: "VSL - Atlas Essencial", exact: true }).first().click();
  };
  await open("copywriting");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Adicionar propriedade" }).click();
  await page.getByLabel("Nome da propriedade", { exact: true }).fill("Destino da VSL");
  await page.getByRole("button", { name: /^URL Links/ }).click();
  await dialog.getByRole("button", { name: "Destino da VSL: vazio" }).click();
  const input = page.getByLabel("Adicionar link em Destino da VSL");
  await input.fill("https://example.com/vsl");
  await input.press("Enter");
  await page.keyboard.press("Escape");
  await dialog.getByRole("combobox", { name: "Status: Em revisão" }).click();
  await page.getByRole("option", { name: "Concluída" }).click();
  await expect(dialog.getByRole("combobox", { name: "Status: Concluída" })).toBeVisible();
  await open("video");
  await expect(dialog.getByRole("combobox", { name: "Status: A fazer" })).toBeVisible();
  const link = dialog.getByRole("button", { name: /Destino da VSL: .*example.com/ });
  await expect(link).toBeVisible();
  await link.scrollIntoViewIfNeeded();
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await link.locator("../..").screenshot({ path: test.info().outputPath(theme + ".png") });
  }
});

test("Copywriting envia a tarefa inteira por padrão", async ({ page }, testInfo) => {
  const base = "/demo/operacoes/esteiras/";
  await page.goto(base + "copywriting");
  await openEditingMode(page);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.getByRole("dialog").screenshot({ path: testInfo.outputPath(colorScheme + ".png") });
  }
  await page.getByRole("radio", { name: /Mover os criativos/ }).check();
  await page.getByRole("button", { name: "Cancelar" }).click();
  const card = page.getByRole("button", { name: "Escrever hooks da próxima leva", exact: true });
  await card.first().click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Status: Em produção" }).click();
  await page.getByRole("option", { name: "Concluída" }).click();
  await expect(page.getByRole("button", { name: /Status de Anúncio .*: Concluída/ })).toHaveCount(3);
  await page.goto(base + "video");
  await expect(card).toHaveCount(1);
  await card.click();
  await expect(page.getByRole("button", { name: /Status de Anúncio .*: A fazer/ })).toHaveCount(3);
});
