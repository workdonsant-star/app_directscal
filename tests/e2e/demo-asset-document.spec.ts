import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test.setTimeout(90_000);

const path = "/demo/ativos-de-gestao/governanca/ativo-rotina-comunicacao";

test("Documento da Biblioteca mantém blocos, sumário e Markdown na versão local", async ({ page }, info) => {
  const writes: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/") && request.method() !== "GET") writes.push(request.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const main = page.getByRole("main");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const edit = button("Editar ativo");
  const article = main.getByRole("article");
  const outline = main.getByRole("navigation", { name: "Seções do documento" });
  await expect(edit).toBeEnabled();
  await expect(article.getByRole("heading", { level: 1 })).toContainText("Rotina de Comunicação");
  await expect(outline.getByRole("link")).toHaveCount(5);
  await expect(article.getByRole("definition").nth(1)).toHaveText("3");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await page.screenshot({ path: info.outputPath(colorScheme + ".png"), animations: "disabled" });
  }
  const lastSection = outline.getByRole("link", { name: "Exceções" });
  await lastSection.click();
  await expect(article.locator("#excecoes")).toBeInViewport();
  await expect(lastSection).toHaveAttribute("aria-current", "location");
  await main.evaluate(element => element.scrollTo({ top: 0, behavior: "instant" }));
  await edit.click();
  await expect(button("Salvar atualização")).toBeDisabled();
  const editor = article.getByRole("textbox", { name: "Conteúdo do ativo de gestão" });
  await expect(editor).toBeVisible();
  await article.getByLabel("Título", { exact: true }).fill("Rituais da equipe");
  await editor.locator("p").first().click();
  await editor.locator("p").first().evaluate(node => window.getSelection()?.collapse(node, node.childNodes.length));
  await page.keyboard.press("Enter");
  await page.keyboard.type("/tit");
  const commands = page.getByRole("listbox", { name: "Inserir bloco" });
  await expect(commands.getByRole("option").first()).toHaveText("Título de seção");
  await page.keyboard.press("ArrowDown");
  await expect(commands.getByRole("option", { selected: true })).toHaveText("Subtítulo");
  await page.keyboard.press("ArrowUp");
  await expect(commands.getByRole("option", { selected: true })).toHaveText("Título de seção");
  await page.screenshot({ path: info.outputPath("comandos.png"), animations: "disabled" });
  await page.keyboard.press("Enter");
  await page.keyboard.type("Nova pauta");
  await expect(editor.locator("h2").nth(1)).toHaveText("Nova pauta");
  await editor.locator("h2").nth(1).hover();
  await button("Inserir bloco abaixo").click();
  await page.getByRole("menuitem", { name: "Lista com marcadores" }).click();
  await expect(editor).toBeFocused();
  await page.keyboard.type("Revisar entregas");
  await expect(editor.locator("ul li")).toHaveText("Revisar entregas");
  await editor.locator("ul li").hover();
  await button("Opções do bloco").click();
  await button("Duplicar bloco").click();
  await expect(editor.locator("ul")).toHaveCount(2);
  await button("Opções do bloco").click();
  await button("Mover para cima").click();
  await button("Opções do bloco").click();
  await button("Excluir bloco").click();
  await expect(editor.locator("ul")).toHaveCount(1);
  await button("Salvar atualização").click();
  await expect(article.locator("h1")).toHaveText("Rituais da equipe");
  await expect(article.getByRole("definition").nth(1)).toHaveText("4");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(article.locator("h1")).toHaveText("Rituais da equipe");
  await expect(article.locator("ul li")).toHaveText("Revisar entregas");
  await expect(article.locator("ol li")).toHaveCount(4);
  const destination = outline.getByRole("link", { name: "Nova pauta" });
  await destination.click();
  await expect(page).toHaveURL(/#nova-pauta$/);
  await expect(article.locator("#nova-pauta")).toBeInViewport();
  const download = page.waitForEvent("download");
  await button("Baixar MD").click();
  const markdown = await readFile(await (await download).path(), "utf8");
  expect(markdown).toContain("## Nova pauta");
  expect(markdown).toContain("- Revisar entregas");
  expect(writes).toEqual([]);
});

test("Documento compacto abre o índice e descarta uma edição de tabela", async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const main = page.getByRole("main");
  const edit = main.getByRole("button", { name: "Editar ativo" });
  await expect(edit).toBeEnabled();
  await main.getByText("Nesta página", { exact: true }).filter({ visible: true }).click();
  await expect(main.getByRole("link", { name: "Como executar" })).toBeVisible();
  await edit.click();
  const editor = main.locator(".tiptap");
  await editor.locator("h2").first().hover();
  await main.getByRole("button", { name: "Inserir bloco abaixo" }).click();
  await page.getByRole("menuitem", { name: "Tabela" }).click();
  await expect(editor.locator("tr")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Adicionar linha abaixo" })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar linha abaixo" }).click();
  await expect(editor.locator("tr")).toHaveCount(4);
  await page.screenshot({ path: info.outputPath("tabela.png"), animations: "disabled" });
  expect(await main.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await main.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Descartar alterações" }).click();
  await expect(edit).toBeVisible();
  await expect(main.locator("table")).toHaveCount(0);
});

test("Alça reposiciona o bloco inteiro e seleção oferece formatação", async ({ page, browserName }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const main = page.getByRole("main");
  const editor = main.locator(".tiptap");
  await main.getByRole("button", { name: "Editar ativo" }).click();
  const first = editor.locator("h2").first();
  const second = editor.locator("h2").nth(1);
  await first.hover();
  const grip = main.getByRole("button", { name: "Opções do bloco" });
  if (browserName === "chromium") {
    await grip.dragTo(second, { targetPosition: { x: 8, y: 3 } });
  } else {
    await grip.click();
    await page.getByRole("button", { name: "Mover para baixo" }).click();
  }
  await expect(editor.locator(":scope > :first-child")).toContainText("Manter rotina");
  await expect(editor.locator(":scope > :nth-child(2)")).toHaveText("Objetivo");
  await expect(editor.locator("ol li")).toHaveCount(4);
  const paragraph = editor.locator("p").first();
  await paragraph.dblclick({ position: { x: 22, y: 14 } });
  const toolbar = page.getByRole("toolbar", { name: "Formatação do conteúdo" });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole("button", { name: "Negrito" }).click();
  await expect(paragraph.locator("strong")).toHaveText("Manter");
  await page.screenshot({ path: info.outputPath("formatacao.png"), animations: "disabled" });
  await main.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Descartar alterações" }).click();
  await expect(main.getByRole("heading", { level: 2 }).first()).toHaveText("Objetivo");
});
