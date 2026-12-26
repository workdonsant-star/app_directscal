import { enableIndividualEditing } from "./demo-editing-mode";
import { expect, test, type Page } from "@playwright/test";

async function selectList(page: Page) {
  await expect(page.getByRole("region", { name: "Kanban por status" })).toHaveAttribute("style", /--board-top/, { timeout: 20000 });
  await page.getByRole("button", { name: "Configurações da visualização" }).click();
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await page.keyboard.press("Escape");
}

for (const theme of ["light", "dark"] as const) {
  test(`Lista em lote em tema ${theme}`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
    const list = page.getByRole("tab", { name: "Todas", exact: true });
    await selectList(page);
    async function openList() {
      await expect(async () => {
        await list.click();
        await expect(page.getByRole("table", { name: "Tarefas da esteira" })).toBeVisible({ timeout: 1500 });
      }).toPass({ timeout: 30000 });
    }
    await openList();
    const rows = page.locator("table:visible tbody tr");
    const nova = page.getByRole("button", { name: "Nova", exact: true });
    await nova.click();
    const form = page.getByRole("form", { name: "Criar tarefa" });
    await form.getByLabel("Título da nova tarefa").fill("Validar edição coletiva");
    await form.getByRole("button", { name: "Criar tarefa" }).click();
    await expect(rows.getByText("Validar edição coletiva")).toBeVisible();
    const count = await rows.count();
    const header = page.locator("table:visible thead input");
    const boxes = rows.getByRole("checkbox");
    const bar = page.getByRole("group", { name: "Ações em lote" });
    await expect(boxes.first()).toHaveCSS("opacity", "0");
    await expect(header).toHaveCSS("opacity", "0");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(boxes.first()).toHaveCSS("transform", "none");
    await expect(boxes.first()).toHaveCSS("transition-duration", "0s");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(boxes.first()).toHaveCSS("transition-duration", "0.12s, 0.15s");
    await page.locator("table:visible thead button").last().focus();
    await page.keyboard.press("Tab");
    await expect(boxes.first()).toBeFocused();
    await expect(boxes.first()).toHaveCSS("opacity", "1");
    await page.keyboard.press("Tab");
    const title = rows.first().getByRole("button").first();
    const restingX = (await title.boundingBox())!.x;
    await rows.first().getByRole("cell").first().hover();
    await expect(boxes.first()).toHaveCSS("opacity", "0");
    await rows.first().getByRole("cell").nth(1).hover();
    await expect(boxes.first()).toHaveCSS("opacity", "0");
    await page.locator("table:visible thead th").first().hover();
    await expect(header).toHaveCSS("opacity", "0");
    await boxes.first().locator("..").hover();
    await expect(boxes.first()).toHaveCSS("opacity", "1");
    expect((await title.boundingBox())!.x).toBe(restingX);
    const box = (await boxes.first().boundingBox())!;
    const cell = (await rows.first().getByRole("cell").first().boundingBox())!;
    expect(box.x + box.width).toBeLessThan(cell.x);
    expect(cell.x).toBe((await page.getByRole("heading", { name: "Copywriting" }).boundingBox())!.x);
    await boxes.first().hover();
    await expect(boxes.first()).toHaveCSS("transition-duration", "0.16s, 0.21s");
    await page.screenshot({ path: testInfo.outputPath("hover.png") });
    await expect(boxes.first()).toHaveCSS("opacity", "1");
    await boxes.first().check();
    await boxes.nth(1).hover();
    await boxes.nth(1).check();
    await expect(header).toBeChecked({ indeterminate: true });
    await expect(bar).toContainText("2 selecionadas");
    await expect(boxes.first()).toHaveCSS("opacity", "1");
    await expect(boxes.nth(2)).toHaveCSS("opacity", "0");
    expect((await title.boundingBox())!.x).toBe(restingX);
    const first = (await rows.first().boundingBox())!;
    const toolbar = (await bar.boundingBox())!;
    expect(Math.abs(toolbar.y - first.y - first.height - 6)).toBeLessThan(2);
    expect(toolbar.x).toBe(cell.x);
    await page.screenshot({ path: testInfo.outputPath("selection.png") });
    await bar.getByLabel("Mais propriedades").click();
    await page.getByRole("button", { name: "Mercado", exact: true }).click();
    const batchMarket = page.getByRole("button", { name: "Mercado: vazio" }).last();
    await expect(batchMarket).toHaveText("Selecione uma ou mais opções");
    await batchMarket.click();
    await page.getByRole("button", { name: "França", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Aplicar", exact: true }).click();
    for (const i of [0, 1]) await expect(rows.nth(i).getByRole("button", { name: "Mercado: França" })).toHaveCount(1);
    await bar.getByText("Prioridade").click();
    await page.getByRole("menuitem", { name: "Urgente" }).click();
    await expect(rows.getByRole("combobox", { name: "Prioridade: Urgente" }).first()).toBeVisible();
    await bar.getByText("Status").click();
    await page.getByRole("menuitem", { name: "Backlog" }).click();
    for (const i of [0, 1]) {
      await expect(rows.nth(i)).toContainText("Urgente");
      await expect(rows.nth(i)).toContainText("Backlog");
    }
    await bar.getByLabel("Excluir selecionadas").click();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(rows).toHaveCount(count);
    await bar.getByLabel("Arquivar selecionadas").click();
    await expect(rows).toHaveCount(count - 2);
    await page.getByRole("tab", { name: /Arquivadas/ }).click();
    await header.locator("..").hover();
    await header.check();
    await expect(bar).toContainText("2 selecionadas");
    await bar.getByLabel("Restaurar selecionadas").click();
    await list.click();
    await expect(rows).toHaveCount(count);
    await header.locator("..").hover();
    await header.check();
    await expect(bar).toContainText(`${count} selecionadas`);
    const head = (await page.locator("table:visible thead").boundingBox())!;
    const allBar = (await bar.boundingBox())!;
    expect(allBar.y + allBar.height < head.y || allBar.y > head.y + head.height).toBe(true);
    expect(allBar.x).toBe(cell.x);
    await page.screenshot({ path: testInfo.outputPath("all.png") });
    await header.uncheck();
    await expect(bar).toHaveCount(0);
    await rows.nth(5).hover();
    await boxes.nth(5).check();
    await rows.first().getByRole("cell").first().hover();
    await boxes.first().check();
    const sixth = (await rows.nth(5).boundingBox())!;
    const anchored = (await bar.boundingBox())!;
    expect(Math.abs(sixth.y - anchored.y - anchored.height - 6)).toBeLessThan(2);
    await bar.getByLabel("Excluir selecionadas").click();
    await page.getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(rows).toHaveCount(count - 2);
    await page.reload({ waitUntil: "domcontentloaded" });
    await openList();
    await expect(rows).toHaveCount(count - 2);

    const heads = page.locator("table:visible thead th");
    const cells = rows.first().getByRole("cell");
    const offer = heads.getByRole("button", { name: "Ordenar por Oferta", exact: true });
    const status = heads.getByRole("button", { name: "Ordenar por Status", exact: true });
    await expect(heads.first()).toHaveText("Tarefa");
    await expect(heads.first().getByRole("button", { name: "Ordenar por Tarefa" })).toBeVisible();
    const source = (await offer.boundingBox())!;
    const destination = (await status.boundingBox())!;
    await page.mouse.move(source.x + 10, source.y + 15);
    await page.mouse.down();
    await page.mouse.move(destination.x + 15, destination.y + 15, { steps: 15 });
    await page.mouse.up();
    await expect(heads.nth(1)).toHaveText("Oferta");
    await expect(cells.nth(1).getByRole("button", { name: /^Oferta:/ })).toHaveCount(1);
    await expect(heads.nth(1)).not.toHaveAttribute("aria-sort");
    await offer.click();
    await expect(heads.nth(1)).toHaveAttribute("aria-sort", "ascending");
    await offer.press("Enter");
    await expect(heads.nth(1)).toHaveAttribute("aria-sort", "descending");
    const market = heads.getByRole("button", { name: "Ordenar por Mercado", exact: true });
    await market.press("Home");
    await expect(heads.nth(1)).toHaveText("Mercado");
    await market.press("ArrowRight");
    await expect(heads.nth(2)).toHaveText("Mercado");
    await expect(cells.nth(2).getByRole("button", { name: /^Mercado:/ })).toHaveCount(1);
    await page.getByRole("tab", { name: /Arquivadas/ }).click();
    await expect(heads.nth(1)).toHaveText("Status");
    await page.reload({ waitUntil: "domcontentloaded" });
    await openList();
    await expect(heads.nth(1)).toHaveText("Oferta");
    await expect(heads.nth(2)).toHaveText("Mercado");
    await expect(heads.nth(1)).toHaveAttribute("aria-sort", "descending");
    await expect(heads.nth(3)).toHaveText("Status");
    await page.screenshot({ path: testInfo.outputPath("columns.png") });
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`Ordenação pelo cabeçalho em tema ${theme}`, async ({ page }, testInfo) => {
    test.setTimeout(90000);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
    const table = page.getByRole("table", { name: "Tarefas da esteira" });
    await expect(async () => {
      await selectList(page);
      await expect(table).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 30000 });
    const offers = table.getByRole("button", { name: /^Oferta:/ });
    const names = () => offers.evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")!).filter(name => name !== "Oferta: sem oferta"));
    const sorted = (await names()).sort(new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" }).compare);
    expect(new Set(sorted).size).toBeGreaterThan(1);
    const offer = table.getByRole("button", { name: "Ordenar por Oferta" });
    await offer.click();
    expect(await names()).toEqual(sorted);
    await offer.click();
    expect(await names()).toEqual(sorted.reverse());
    await page.screenshot({ path: testInfo.outputPath("sort.png") });
    await table.getByRole("button", { name: "Ordenar por Tarefa" }).press("Enter");
    await expect(table.locator("th[aria-sort]")).toHaveText("Tarefa");
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`Visualizações nomeadas em tema ${theme}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/demo/operacoes/esteiras/copywriting");
    const board = page.getByRole("region", { name: "Kanban por status" });
    await expect(board).toHaveAttribute("style", /--board-top/, { timeout: 20000 });
    await page.getByRole("button", { name: "Nova visualização" }).click();
    const name = page.getByLabel("Nome da visualização");
    await name.fill(" todas ");
    await expect(page.getByRole("button", { name: "Criar visualização" })).toBeDisabled();
    await name.fill("Revisão");
    await name.press("Enter");
    const review = page.getByRole("tab", { name: "Revisão", exact: true });
    await expect(review).toHaveAttribute("aria-selected", "true");
    await selectList(page);
    const table = page.getByRole("table", { name: "Tarefas da esteira" });
    await expect(table).toBeVisible();
    const description = page.getByLabel("Descrição da esteira");
    await description.fill("Descrição compartilhada");
    await description.blur();
    await page.getByRole("button", { name: "Adicionar capa" }).click();
    await page.getByRole("button", { name: "Azul", exact: true }).click();
    await table.getByRole("button", { name: "Ordenar por Oferta", exact: true }).click();
    await page.getByRole("button", { name: "Filtrar e agrupar", exact: true }).click();
    await page.getByRole("button", { name: "Atlas Essencial", exact: true }).click();
    await page.keyboard.press("Escape");
    const options = page.getByRole("button", { name: "Opções de Revisão", exact: true });
    await options.click();
    await page.getByRole("button", { name: "Favoritar", exact: true }).click();
    await page.reload();
    await expect(table).toBeVisible();
    await expect(review).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Todas", exact: true }).click();
    await expect(board).toBeVisible();
    await expect(description).toHaveValue("Descrição compartilhada");
    await expect(page.getByRole("button", { name: "Trocar capa" })).toBeAttached();
    await expect(page.getByRole("button", { name: "Filtrar e agrupar", exact: true })).toBeVisible();
    await selectList(page);
    await expect(table.locator("[aria-sort=ascending]")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("views.png") });
    await review.click();
    await expect(table.locator("[aria-sort=ascending]")).toHaveText("Oferta");
    await expect(page.getByRole("button", { name: "Filtrar e agrupar: Atlas Essencial" })).toBeVisible();
    await options.click();
    await expect(page.getByRole("button", { name: "Remover dos favoritos" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("options.png") });
    await page.getByRole("button", { name: "Renomear", exact: true }).click();
    await name.fill("Equipe");
    await name.press("Enter");
    await page.reload();
    await expect(table).toBeVisible();
    await page.getByRole("button", { name: "Opções de Equipe", exact: true }).click();
    await page.getByRole("button", { name: "Excluir", exact: true }).click();
    await page.getByRole("button", { name: "Excluir visualização", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Equipe" })).toHaveCount(0);
    await page.reload();
    await expect(table).toBeVisible();
    await expect(page.getByRole("tab", { name: "Equipe" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Todas", exact: true })).toHaveAttribute("aria-selected", "true");
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`Campos personalizados da tarefa em tema ${theme}`, async ({ page }, testInfo) => {
    test.setTimeout(150000);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/demo/operacoes/esteiras/copywriting");
    await expect(page.getByRole("region", { name: "Kanban por status" })).toHaveAttribute("style", /--board-top/, { timeout: 20000 });
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const form = page.getByRole("form", { name: "Criar tarefa" });
    const title = "Revisar campos do anúncio";
    await form.getByLabel("Título da nova tarefa").fill(title);
    await form.getByRole("button", { name: "Criar tarefa" }).click();
    const task = page.getByRole("button", { name: title, exact: true });
    await task.click();
    const fields = page.getByRole("region", { name: "Personalizadas" });
    const cells = fields.locator("[data-field-id]");
    async function checkGrid(names: string[]) {
      await expect(cells).toHaveCount(names.length);
      await expect(fields.getByRole("button", { name: /^(Reordenar|Mover campo |Restaurar ordem)/ })).toHaveCount(0);
      const positions = await cells.evaluateAll(nodes => nodes.map(node => {
        const { x, y } = node.getBoundingClientRect();
        return { x, y, name: node.querySelector("button")?.textContent };
      }));
      expect(positions.map(cell => cell.name)).toEqual(names);
      expect(positions[1].x).toBeGreaterThan(positions[0].x);
      positions.forEach(({ x, y }, index) => {
        expect(x).toBe(positions[index % 2].x);
        if (index % 2) expect(y).toBe(positions[index - 1].y);
        else if (index) expect(y).toBeGreaterThan(positions[index - 1].y);
      });
    }
    const defaults = ["Canal", "Editor", "Produto", "País", "Link Copy", "Link Vídeo"];
    await checkGrid(defaults);
    await fields.getByRole("button", { name: "Canal: vazio" }).click();
    await page.getByRole("button", { name: "Meta Ads", exact: true }).click();
    await page.keyboard.press("Escape");
    await fields.screenshot({ path: testInfo.outputPath("fields.png") });
    await page.reload();
    await task.click();
    await expect(fields.getByRole("button", { name: "Canal: Meta Ads" })).toBeVisible();
    await checkGrid(defaults);
    await fields.getByRole("button", { name: "Adicionar propriedade" }).click();
    await page.getByLabel("Nome da propriedade", { exact: true }).fill("Revisor");
    await page.getByRole("button", { name: /^Pessoa Pessoas da equipe/ }).click();
    await checkGrid(["Canal", "Editor", "Revisor", "Produto", "País", "Link Copy", "Link Vídeo"]);
    await fields.screenshot({ path: testInfo.outputPath("odd.png") });
    // Duas configurações legadas de País, como categoria ou como tag.
    const singleProduct = theme === "dark";
    await page.evaluate(singleProduct => {
      const key = "directscal:presentation:v1";
      const state = JSON.parse(localStorage.getItem(key)!);
      const catalog = state.drPipelineSettings.copywriting.drTagProperties;
      const reviewer = catalog.find((field: { name: string }) => field.name === "Revisor");
      for (const id of ["tags-1", "tags-2"]) {
        catalog.push({ id, type: "tags", name: id === "tags-1" ? "Tags" : "Tags 2", options: [], color: "gray" });
      }
      if (singleProduct) {
        catalog.find((field: { id: string }) => field.id === "pais").type = "tags";
        catalog.push({ id: "tags-3", type: "tags", name: "Tags 3", options: [], color: "gray" });
        reviewer.name = "Pessoa";
      }
      state.drBoardViews ??= {};
      state.drBoardViews.copywriting ??= { visible: [], offerId: "", owner: "" };
      state.drBoardViews.copywriting.propertyOrder = singleProduct
        ? ["canal", "pais", "tags-1", "tags-2", "tags-3", "produto", "link-video", "link-copy", "editor", reviewer.id]
        : ["canal", "produto", "link-video", "pais", "tags-1", "tags-2", "link-copy", "editor", reviewer.id];
      localStorage.setItem(key, JSON.stringify(state));
    }, singleProduct);
    await page.reload();
    await task.click();
    await expect(fields.getByRole("button", { name: "Canal: Meta Ads" })).toBeVisible();
    await checkGrid(singleProduct
      ? ["Canal", "País", "Tags", "Tags 2", "Tags 3", "Editor", "Pessoa", "Produto", "Link Copy", "Link Vídeo"]
      : ["Canal", "Tags", "Tags 2", "Editor", "Revisor", "Produto", "País", "Link Copy", "Link Vídeo"]);
    await fields.screenshot({ path: testInfo.outputPath("grouped.png") });
  });
}

test("Subtarefas exibem padrões vazios e aceitam edição em lote sem alterar as demais", async ({ page }, testInfo) => {
  test.setTimeout(150000);
  const url = "/demo/operacoes/esteiras/copywriting";
  const open = async () => {
    await page.goto(url);
    await page.getByRole("button", { name: "Escrever hooks da próxima leva", exact: true }).first().click();
  };
  await page.goto(url);
  await enableIndividualEditing(page);
  await open();
  const section = page.getByRole("region", { name: "Subtarefas" });
  const table = section.getByRole("table");
  const rows = table.locator("tbody tr");
  const bar = section.getByRole("group", { name: "Ações em lote" });
  for (const name of ["Canal", "Editor", "Produto", "Link Copy", "Link Vídeo", "País"]) {
    await expect(table.getByRole("columnheader", { name, exact: true })).toBeVisible();
  }
  const firstName = table.getByRole("columnheader").first();
  await section.scrollIntoViewIfNeeded();
  await expect(firstName).toHaveCSS("border-bottom-width", "1px");
  const firstCell = rows.first().getByRole("cell").first();
  await expect(firstCell).toHaveCSS("border-bottom-width", "1px");
  const before = await firstName.boundingBox();
  expect((await firstCell.boundingBox())!.x).toBe(before!.x);
  const all = table.getByLabel("Selecionar todas as subtarefas");
  await all.check();
  await expect(bar).toContainText("3 selecionadas");
  expect(await firstName.boundingBox()).toEqual(before);
  expect((await all.boundingBox())!.width).toBeLessThan(16);
  expect((await all.boundingBox())!.x).toBeLessThan(before!.x);
  await rows.nth(2).getByRole("checkbox").uncheck();
  await expect(all).toBeChecked({ indeterminate: true });
  await expect(bar).toContainText("2 selecionadas");
  await expect(bar.getByLabel("Excluir selecionadas")).toBeVisible();
  await expect(bar.getByLabel("Arquivar selecionadas")).toBeVisible();
  await bar.getByRole("button", { name: "Responsável" }).click();
  await page.getByRole("menuitem", { name: "Rafael Nunes" }).click();
  await bar.getByLabel("Mais propriedades").click();
  await page.getByRole("button", { name: "País", exact: true }).last().click();
  const country = page.getByRole("button", { name: "País: vazio" }).last();
  await expect(country).toHaveText("Selecione uma opção");
  await expect(country).toHaveCSS("border-top-width", "1px");
  await country.click();
  await page.getByRole("button", { name: "Brasil", exact: true }).click();
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(table.getByRole("button", { name: "País: Brasil" })).toHaveCount(2);
  const scroller = section.locator('[data-slot="table-container"]');
  await rows.first().getByRole("button", { name: "Link Copy: vazio" }).click();
  const linkInput = page.getByLabel("Adicionar link em Link Copy");
  await linkInput.fill("https://music.youtube.com/watch?v=demo");
  await linkInput.press("Enter");
  await page.keyboard.press("Escape");
  const fade = () => firstCell.evaluate(cell => getComputedStyle(cell, "::after").maskImage);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await scroller.evaluate(node => { node.scrollLeft = node.scrollWidth; });
    await expect.poll(fade).toContain("linear-gradient");
    expect(await firstCell.evaluate(cell => getComputedStyle(cell, "::after").width)).toBe("40px");
    expect((await firstCell.boundingBox())!.x).toBe(before!.x);
    expect((await all.boundingBox())!.x).toBeLessThan(before!.x);
    const rect = (await section.boundingBox())!;
    const clip = { x: rect.x - 32, y: rect.y - 12, width: rect.width + 40, height: rect.height + 22 };
    await page.screenshot({ clip, path: testInfo.outputPath("rolagem-" + colorScheme + ".png") });
    await scroller.evaluate(node => { node.scrollLeft = 0; });
    await expect.poll(fade).toBe("none");
    await page.screenshot({ clip, path: testInfo.outputPath("subtarefas-" + colorScheme + ".png") });
  }
  await bar.getByRole("button", { name: "Status", exact: true }).click();
  await page.getByRole("menuitem", { name: "Concluída", exact: true }).click();
  await expect(table.getByRole("button", { name: /Status de .*: Concluída/ })).toHaveCount(2);
  await bar.getByLabel("Limpar seleção").click();
  await rows.nth(2).getByRole("button", { name: "Canal: vazio" }).click();
  await page.getByRole("button", { name: "Meta Ads", exact: true }).click();
  await page.keyboard.press("Escape");
  await open();
  await expect(table.getByRole("button", { name: "País: Brasil" })).toHaveCount(2);
  await expect(rows.nth(2).getByRole("button", { name: "Canal: Meta Ads" })).toBeVisible();
  await expect(rows.nth(2).getByRole("button", { name: "País: vazio" })).toBeVisible();
  await expect(table.getByText("Rafael Nunes")).toHaveCount(2);
  await page.goto("/demo/operacoes/esteiras/video");
  await expect(page.getByRole("button", { name: /^Anúncio 0[12] · Hook/ })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Anúncio 03 · Hook/ })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`Compartilhar propriedade entre esteiras em tema ${theme}`, async ({ page }, testInfo) => {
    test.setTimeout(360000);
    await page.emulateMedia({ colorScheme: theme });
    const fields = page.getByRole("region", { name: "Personalizadas" });
    const button = (name: string) => fields.getByRole("button", { name, exact: true });
    const openTask = async (pipeline: string, title: string) => {
      await page.goto(`/demo/operacoes/esteiras/${pipeline}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("region", { name: "Kanban por status" })).toHaveAttribute("style", /--board-top/, { timeout: 60000 });
      await page.getByRole("button", { name: title, exact: true }).first().click();
      await expect(fields).toBeVisible();
    };
    const copy = () => openTask("copywriting", "VSL - Horizonte Pro");
    const video = () => openTask("video", "Editar primeira leva de anúncios");
    const add = () => button("Adicionar propriedade").click();
    const search = page.getByLabel("Nome da propriedade", { exact: true });
    const grant = async (name: string) => {
      await button(name).click();
      await page.getByRole("menuitem", { name: "Disponibilizar em esteiras" }).click();
      return page.getByRole("menuitemcheckbox", { name: /^Vídeo/ });
    };
    await copy();
    await add();
    await search.fill("Versão final");
    await page.getByRole("button", { name: /^Categoria Uma opção/ }).click();
    await button("Versão final: vazio").click();
    await page.getByLabel("Buscar opção de Versão final").fill("Aprovada");
    await page.keyboard.press("Enter");
    await expect(button("Versão final: Aprovada")).toBeVisible();
    await add();
    await search.fill("versao");
    await expect(page.getByText("Nesta esteira", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    const checkbox = await grant("Versão final");
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await page.screenshot({ path: testInfo.outputPath("sharing.png") });
    await openTask("devops", "Revisar checklist de publicação");
    await add();
    await search.fill("versao");
    const shared = page.getByRole("button", { name: "Adicionar Versão final de Copywriting" });
    await expect(shared).toHaveCount(0);
    await video();
    await expect(button("Versão final")).toHaveCount(0);
    await add();
    await search.fill("versao");
    await expect(shared).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("reuse.png") });
    await shared.click();
    await button("Versão final: vazio").click();
    await page.getByRole("button", { name: "Aprovada", exact: true }).click();
    await button("Versão final").click();
    await page.getByRole("menuitem", { name: "Renomear" }).click();
    await search.fill("Versão da peça");
    await search.press("Enter");
    await copy();
    await expect(button("Versão da peça: Aprovada")).toBeVisible();
    const inUse = await grant("Versão da peça");
    await expect(inUse).toBeChecked();
    await inUse.click();
    await expect(inUse).not.toBeChecked();
    await video();
    await expect(button("Versão da peça: Aprovada")).toBeVisible();
    await button("Versão da peça").click();
    await expect(page.getByRole("menuitem", { name: "Disponibilizar em esteiras" })).toBeVisible();
  });
}

test("Nome fixo suaviza a rolagem na lista e em Ofertas", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 850, height: 800 });
  for (const pipeline of ["copywriting", "kickoff"]) {
    await page.goto("/demo/operacoes/esteiras/" + pipeline, { waitUntil: "domcontentloaded" });
    if (pipeline === "copywriting") await selectList(page);
    const table = page.getByRole("table", { name: pipeline === "copywriting" ? "Tarefas da esteira" : "Ofertas" });
    const scroller = table.locator("..");
    const head = table.locator("thead th").first();
    const name = table.locator("tbody td").first();
    await expect(name).toBeVisible();
    await expect.poll(() => scroller.evaluate(node => node.scrollWidth - node.clientWidth)).toBeGreaterThan(0);
    const offset = (cell: typeof name) => cell.evaluate(node =>
      node.getBoundingClientRect().left - node.closest('[data-slot="table-container"]')!.getBoundingClientRect().left);
    const x = await offset(name);
    const mask = () => name.evaluate(cell => getComputedStyle(cell, "::after").maskImage);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await scroller.evaluate(node => { node.scrollLeft = 65; });
      await expect.poll(mask).toContain("linear-gradient");
      for (const cell of [head, name]) {
        expect(await offset(cell)).toBeCloseTo(x, 0);
        expect(await cell.evaluate(node => getComputedStyle(node, "::after").width)).toBe("40px");
        expect(await cell.evaluate(node => getComputedStyle(node, "::after").pointerEvents)).toBe("none");
      }
      await scroller.screenshot({ path: testInfo.outputPath(pipeline + "-" + colorScheme + ".png") });
      await scroller.evaluate(node => { node.scrollLeft = 0; });
      await expect.poll(mask).toBe("none");
    }
  }
});

test("Criativos refletem a leva e mantêm editor e vídeo individuais", async ({ page }, testInfo) => {
  test.setTimeout(150000);
  await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
  const board = page.getByRole("region", { name: "Kanban por status" });
  await expect(board).toHaveAttribute("style", /--board-top/, { timeout: 90000 });
  await enableIndividualEditing(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Nova").click();
  const form = page.getByRole("form", { name: "Criar tarefa" });
  for (const [field, value] of [["Tipo de tarefa", "Leva de criativos"], ["Pessoa responsável", "Camila Rocha"], ["Oferta da tarefa", "Atlas Essencial"]]) {
    await form.getByLabel(field).click();
    await page.getByRole("option", { name: value }).click();
  }
  await form.getByLabel("Hooks").fill("2");
  await form.getByLabel("Bodies").fill("1");
  await button("Criar tarefa").click();
  await button("[ATL] [Leva 01]").click();
  const fields = page.getByRole("region", { name: "Personalizadas" });
  const table = page.getByRole("table", { name: "Subtarefas" });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await fields.getByRole("button", { name: "Produto: vazio" }).click();
  const product = page.getByLabel("Buscar opção de Produto");
  await product.fill("Atlas Essencial");
  await product.press("Enter");
  await expect(table.getByRole("button", { name: "Produto: Atlas Essencial" })).toHaveCount(2);
  for (const [key, value] of [["Canal", "Meta Ads"], ["Editor", "Diego Martins"]]) {
    await fields.getByRole("button", { name: key + ": vazio" }).click();
    await button(value).click();
    await page.keyboard.press("Escape");
    await expect(table.getByRole("button", { name: key + ": " + value })).toHaveCount(2);
  }
  for (const key of ["Link Copy", "Link Vídeo"]) {
    await fields.getByRole("button", { name: key + ": vazio" }).click();
    const input = page.getByLabel("Adicionar link em " + key);
    await input.fill("https://example.org/" + (key === "Link Copy" ? "copy" : "video"));
    await input.press("Enter");
    await page.keyboard.press("Escape");
  }
  await expect(table.getByRole("button", { name: /Link Copy: .*example.org/ })).toHaveCount(2);
  await expect(table.getByRole("button", { name: "Link Vídeo: vazio" })).toHaveCount(2);
  await rows.first().getByRole("button", { name: "Editor: Diego Martins" }).click();
  await button("Diego Martins").click();
  await button("Rafael Nunes").click();
  await page.keyboard.press("Escape");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(board).toHaveAttribute("style", /--board-top/, { timeout: 90000 });
  await button("[ATL] [Leva 01]").click();
  await expect(rows.first().getByRole("button", { name: "Editor: Rafael Nunes" })).toBeVisible();
  await expect(rows.last().getByRole("button", { name: "Editor: Diego Martins" })).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await table.locator("..").screenshot({ path: testInfo.outputPath("criativos-" + colorScheme + ".png") });
  }
  await rows.first().getByRole("button", { name: "ATLAD01H01", exact: true }).click();
  await expect(fields.getByRole("button", { name: "Editor: Rafael Nunes" })).toBeVisible();
  await expect(fields.getByRole("button", { name: "Canal: Meta Ads" })).toBeVisible();
  await expect(fields.getByRole("button", { name: /Link Copy: .*example.org/ })).toBeVisible();
  await expect(fields.getByRole("button", { name: "Link Vídeo: vazio" })).toBeVisible();
  await page.getByRole("dialog").getByRole("combobox", { name: "Status: A fazer" }).click();
  await page.getByRole("option", { name: "Concluída" }).click();
  await expect(page.getByRole("combobox", { name: "Status: Concluída" })).toBeVisible();
  await page.goto("/demo/operacoes/esteiras/video", { waitUntil: "domcontentloaded" });
  await expect(board).toHaveAttribute("style", /--board-top/, { timeout: 90000 });
  await button("ATLAD01H01").click();
  const received = fields.getByRole("button", { name: "Produto: Atlas Essencial" });
  await expect(received).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await received.locator("../..").screenshot({ path: testInfo.outputPath("produto-" + colorScheme + ".png") });
  }
});

test("Subtarefas permitem arquivar, restaurar e excluir só a seleção", async ({ page }) => {
  test.setTimeout(120000);
  const open = async () => {
    await page.goto("/demo/operacoes/esteiras/copywriting", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("region", { name: "Kanban por status" })).toHaveAttribute("style", /--board-top/, { timeout: 20000 });
    await page.getByRole("button", { name: "Escrever hooks da próxima leva", exact: true }).first().click();
  };
  await open();
  const section = page.getByRole("region", { name: "Subtarefas" });
  const rows = section.locator("tbody tr");
  const all = section.getByLabel("Selecionar todas as subtarefas");
  await all.check();
  await rows.last().getByRole("checkbox").uncheck();
  await section.getByLabel("Arquivar selecionadas").click();
  await expect(rows).toHaveCount(1);
  await open();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Anúncio 03");
  await section.getByRole("button", { name: "Arquivadas (2)" }).click();
  await expect(rows).toHaveCount(2);
  await all.check();
  await section.getByLabel("Restaurar selecionadas").click();
  await expect(rows).toHaveCount(3);
  await all.check();
  await rows.last().getByRole("checkbox").uncheck();
  const dialog = page.getByRole("dialog", { name: "Excluir 2 subtarefas?" });
  await section.getByLabel("Excluir selecionadas").click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(section).toContainText("2 selecionadas");
  await section.getByLabel("Excluir selecionadas").click();
  await dialog.getByRole("button", { name: "Excluir" }).click();
  await expect(rows).toHaveCount(1);
  await open();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Anúncio 03");
  await expect(section.getByText(/Arquivadas/)).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`Ads prontos oculta a coluna inteira em tema ${theme}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/demo/operacoes/esteiras/ads-prontos");
    const table = page.getByRole("table", { name: "Ads prontos" });
    const headers = table.locator("thead th");
    const channel = table.getByRole("button", { name: "Ordenar por Canal", exact: true });
    const settings = page.getByRole("button", { name: "Configurações da visualização" });
    const toggle = page.getByRole("button", { name: "Canal", exact: true });
    await expect(channel).toBeAttached();
    const before = await headers.allTextContents();
    await settings.click();
    await toggle.click();
    await page.keyboard.press("Escape");
    await expect(channel).toHaveCount(0);
    await page.reload();
    await expect(headers).toHaveText(before.filter(label => label !== "Canal"));
    for (const row of await table.locator("tbody tr").all()) {
      await expect(row.locator("td")).toHaveCount(before.length - 1);
    }
    await page.screenshot({ path: testInfo.outputPath("ads.png") });
    await settings.click();
    await toggle.click();
    await expect(headers).toHaveText(before);
    await expect(table.getByRole("button", { name: "Canal: Meta Ads" }).first()).toBeAttached();
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`Conta de anúncios na lista de Ads prontos em tema ${theme}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    const accounts = [{ account_id: "123", name: "Atlas" }, { account_id: "456", name: "Horizonte" }];
    let requests = 0;
    let reads = 0;
    await page.route("**/configuracoes/meta-local*", async route => {
      if (route.request().method() === "GET") reads++;
      const url = new URL(route.request().url());
      if (route.request().method() === "POST") {
        requests++;
        const body = route.request().postDataBuffer()!.toString();
        expect(body).toContain('name="conta"\r\n\r\n456');
        expect(body).toContain('name="adset"\r\n\r\n78');
        return route.fulfill({ status: 201, json: { id: "321" } });
      }
      if (url.searchParams.get("lista") === "destinos") return route.fulfill({ json: { sets: [{ id: "78", name: "Conjunto A" }] } });
      const selected = url.searchParams.get("conta");
      return route.fulfill({ json: { selected, accounts, rows: selected ? [
        { id: "9", name: "Anúncio " + selected, status: "PAUSED", metrics: { currency: "BRL", adSpend: 20 } },
      ] : [] } });
    });
    await page.goto("/demo/operacoes/esteiras/ads-prontos");
    await expect(page.getByRole("tab", { name: "Meta Ads" })).toHaveCount(0);
    const table = page.getByRole("table", { name: "Ads prontos" });
    await expect(table).toBeVisible();
    const demo = page.getByRole("button", { name: "Meta Ads", exact: true });
    if (testInfo.project.name === "demo-distribution") {
      await expect(demo).toBeVisible();
      await demo.click();
      await expect(page.getByRole("dialog").getByRole("tab", { name: "Publicações" })).toBeVisible();
      expect(reads).toBe(0);
      expect(requests).toBe(0);
      return;
    }
    if (process.env.DIRECTSCAL_E2E_META_LOCAL === "true") await expect(demo).toHaveCount(0);
    else test.skip(await demo.isVisible(), "Requer a integração local configurada.");
    const select = page.getByRole("combobox", { name: "Conta de anúncios" });
    await select.click();
    await page.getByRole("option", { name: /Atlas/ }).click();
    await expect(table.getByText("Anúncio 123")).toBeVisible();
    await select.click();
    await page.getByRole("option", { name: /Horizonte/ }).click();
    await expect(table.getByText("Anúncio 456")).toBeVisible();
    await expect(table.getByText("Anúncio 123")).toHaveCount(0);
    await expect(table.getByText("Pausado", { exact: true })).toBeVisible();
    await expect(table.getByText(/20,00/)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("lista.png"), fullPage: true });
    await table.locator("tbody input[type=checkbox]").first().check({ force: true });
    await page.getByRole("button", { name: "Subir anúncio" }).click();
    await page.getByRole("combobox", { name: "Conjunto de anúncios" }).click();
    await page.getByRole("option", { name: /Conjunto A/ }).click();
    if (theme === "light") {
      await page.getByText("Usar criativo existente na Meta").click();
      await page.getByLabel("ID do criativo da Meta").fill("654");
    } else {
      await page.getByLabel("Imagem JPG").setInputFiles({ name: "teste.png", mimeType: "image/png", buffer: Buffer.from("teste") });
      await page.getByLabel("ID da página do Facebook").fill("54");
      await page.getByLabel("Texto do anúncio").fill("Teste");
      await page.getByLabel("URL de destino").fill("https://example.org");
    }
    await page.getByRole("button", { name: "Criar anúncio pausado" }).click();
    await expect(page.getByText(/Anúncio pausado criado/)).toBeVisible();
    expect(requests).toBe(1);
    await page.goto("/demo/configuracoes?secao=meta");
    await expect(page.getByRole("button", { name: "Conectar outra conta" })).toBeVisible();
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`Painel Status em tema ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/demo/operacoes/esteiras/copywriting");
    await expect(page.getByRole("region", {name:"Kanban por status"})).toHaveAttribute("style", /--board-top/, {timeout:20000});
    const open = async () => {
      await page.getByRole("button",{name:"Configurações da visualização"}).click();
      await page.getByRole("button",{name:/^Status [0-9]+$/}).click();
    };
    await open();
    const handles = page.getByRole("button",{name:/^Reordenar status /});
    const second = await handles.nth(1).getAttribute("aria-label");
    await handles.nth(1).press("ArrowUp");
    await expect(handles.first()).toHaveAttribute("aria-label",second!);
    const color = page.getByRole("switch",{name:"Colorir colunas"});
    const enabled = await color.getAttribute("aria-checked");
    await color.click();
    await expect(color).toHaveAttribute("aria-checked",String(enabled!=="true"));
    await page.getByRole("button",{name:"Ocultar A fazer",exact:true}).click();
    await page.reload();
    await expect(page.getByRole("region",{name:"Kanban por status"})).toHaveAttribute("style", /--board-top/);
    await open();
    await expect(handles.first()).toHaveAttribute("aria-label",second!);
    await expect(color).toHaveAttribute("aria-checked",String(enabled!=="true"));
    await page.getByRole("button",{name:"Mostrar A fazer",exact:true}).click();
    await expect(page.getByRole("button",{name:"Ocultar A fazer",exact:true})).toBeVisible();
  });
}

test.describe("Lista em lote em tema claro com toque", () => {
  test.use({ hasTouch: true });
  test("mantém a barra junto à seleção durante a rolagem", async ({ page }) => {
    await page.goto("/demo/operacoes/esteiras/copywriting");
    await selectList(page);
    await page.getByRole("tab", { name: "Todas", exact: true }).click();
    const table = page.getByRole("table", { name: "Tarefas da esteira" });
    const first = table.locator("tbody tr").first();
    const check = first.getByRole("checkbox");
    await expect(check).toHaveCSS("opacity", "1");
    await check.tap();
    const bar = page.getByRole("group", { name: "Ações em lote" });
    await expect(bar).toBeVisible();
    const initial = (await first.boundingBox())!.y;
    await page.mouse.wheel(0, 45);
    await expect.poll(async () => (await first.boundingBox())!.y).toBeLessThan(initial);
    await expect.poll(async () => {
      const row = (await first.boundingBox())!;
      return Math.abs((await bar.boundingBox())!.y - row.y - row.height - 6);
    }).toBeLessThan(2);
    await check.tap();
    await expect(bar).toHaveCount(0);
  });
});
