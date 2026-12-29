import { expect, test, type Page } from "@playwright/test";

const headerSelector = '[data-slot="app-page-header"]';

async function checkHeader(page: Page, path: string) {
  await page.goto("/demo" + path, { waitUntil: "domcontentloaded" });
  const header = page.locator(headerSelector);
  await expect(header, path).toHaveCount(1);
  await expect(header.getByRole("heading", { level: 1 }), path).toBeVisible();
  await expect(header.getByRole("button", { name: "Demo", exact: true }), path).toBeVisible();
  await expect(page.locator('[data-slot="app-topbar"]'), path).toHaveCount(0);
  await page.evaluate(async () => { await document.fonts.ready; });
  const geometry = await header.evaluate(element => {
    const box = element.getBoundingClientRect();
    const main = element.closest("main")!.getBoundingClientRect();
    const title = element.querySelector("h1")!;
    const style = getComputedStyle(title);
    return {
      top: Math.round(box.top - main.top),
      left: Math.round(box.left - main.left),
      padding: getComputedStyle(element).paddingTop,
      background: getComputedStyle(element).backgroundImage,
      title: [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight],
      overflow: element.scrollWidth > element.clientWidth + 1,
    };
  });
  expect(geometry, path).toMatchObject({ top: 0, left: 0, padding: "22px", background: "none", overflow: false });
  if (path === "?painel=analytics") await expect(page.getByText("Desempenho da operação", { exact: true })).toBeVisible();
  if (path === "/operacoes/ofertas/atlas") {
    await expect(header.getByRole("link", { name: "Ofertas" })).toHaveAttribute("href", "/demo/operacoes/esteiras/kickoff");
  }
  return geometry.title;
}

const screens = {
  operação: ["", "/operacoes", "?painel=analytics", "/action-points", "/operacoes/esteiras/kickoff", "/operacoes/ofertas/atlas", "/operacoes/esteiras/copywriting", "/operacoes/esteiras/ads-prontos", "/projetos"],
  conhecimento: ["/ativos", "/ativos-de-gestao/squads", "/ativos-de-gestao/playbooks", "/ativos-de-gestao/nomenclaturas", "/ativos-de-gestao/processos", "/memoria-organizacional", "/agente", "/evolucao"],
  configurações: ["/agentes", "/estudos/agentes", "/configuracoes", "/configuracoes?secao=empresa", "/configuracoes?secao=integracoes", "/configuracoes?secao=slack", "/configuracoes?secao=meta", "/configuracoes/custos", "/perfil"],
  maturidade: ["/pesquisas/resultados", "/pesquisas", "/relatorios", "/relatorio"],
  empresa: ["", "/operacao", "/rotinas", "/action-points", "/relatorio", "/criacao-dos-ativos"].map(section => "/admin/empresas/demo-vertex" + section),
  administração: ["/admin", "/admin/empresas", "/admin/especialistas", "/admin/motores-de-ia", "/admin/campanhas", "/admin/leads", "/admin/operacao", "/admin/perfil", "/admin/guia"],
};
for (const [area, paths] of Object.entries(screens)) {
  test("Cabeçalho compartilhado em " + area, async ({page}, info) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const reference = await checkHeader(page, "?painel=analytics");
    for (const path of paths) {
      await test.step(path || "Hoje", async () => {
        expect(await checkHeader(page, path)).toEqual(reference);
        if (path === "/configuracoes") await expect(page.locator(headerSelector).getByRole("button", {name: "Adicionar setor"})).toBeVisible();
        if (path === "/operacoes/esteiras/copywriting") {
          await page.locator(headerSelector).hover();
          await page.getByRole("button", { name: "Adicionar capa" }).click();
          await page.getByRole("button", {name: "Azul", exact: true}).click();
          await expect(page.locator(headerSelector)).toHaveAttribute("data-cover","blue");
          await expect(page.locator(headerSelector)).toHaveCSS("background-image","none");
        }
        if (["?painel=analytics", "/configuracoes", "/action-points", "/admin/empresas"].includes(path)) {
          await page.screenshot({path: info.outputPath((path || "hoje").replace(/[^a-z]+/g, "-") + ".png"), animations: "disabled", caret: "initial"});
        }
      });
    }
  });
}

test("Cabeçalho compacto mantém navegação, ações e contraste", async ({page}, info) => {
  test.setTimeout(120000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await checkHeader(page, "?painel=analytics");
  await page.screenshot({ path: info.outputPath("analytics-dark.png"), animations: "disabled", caret: "initial" });
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ["?painel=analytics", "/pesquisas", "/configuracoes", "/agentes", "/operacoes/esteiras/kickoff"]) {
    await checkHeader(page, path);
    await expect(page.locator(headerSelector).getByRole("button", { name: "Abrir navegação" })).toBeVisible();
    if (path === "?painel=analytics") await page.screenshot({ path: info.outputPath("analytics-mobile.png"), animations: "disabled", caret: "initial" });
  }
});

test("Acesso público mantém títulos uniformes e fundo liso", async ({ page }, info) => {
  test.setTimeout(120000);
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    for (const path of ["entrar", "criar-conta", "recuperar-senha"]) {
      await page.goto("/demo/" + path, { waitUntil: "domcontentloaded" });
      const title = page.getByRole("heading", { level: 1 });
      await expect(title).toBeVisible();
      await expect(title).toHaveCSS("font-size", "30px");
      await expect(page.locator("main header")).toHaveCSS("background-image", "none");
      await expect(page.locator("form")).toBeVisible();
      await page.evaluate(async () => { await document.fonts.ready; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath(path + width + ".png"), animations: "disabled", caret: "initial" });
    }
  }
});
