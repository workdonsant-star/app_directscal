import { expect, test } from "@playwright/test";

const url = "/demo/configuracoes?secao=integracoes";

test("Integrações reúne as conexões, mantém os estados locais e respeita a prévia", async ({ page }, info) => {
  test.setTimeout(90000);
  const requests: string[] = [];
  await page.route(/\/api\/integrations\/|\/configuracoes\/meta-local|graph\.facebook\.com/, route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/configuracoes/custos");
  const settings = page.getByRole("group", { name: "Configurações", exact: true });
  await expect(settings.getByRole("link", { name: "Custos e produtividade" })).toHaveAttribute("aria-current", "page");
  await expect(settings.getByRole("link", { name: /^(Slack|Meta Ads|Google Meet)$/ })).toHaveCount(0);
  await expect(settings.locator(".lucide-settings")).toHaveCount(0);
  const link = settings.getByRole("link", { name: "Integrações" });
  await link.click();
  await expect(page).toHaveURL(url);
  await expect(link).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Integrações");
  const apps = page.getByRole("article");
  await expect(apps).toHaveCount(6);
  for (const theme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveClass(new RegExp(theme));
    for (const card of await apps.all()) {
      await expect(card).toHaveCSS("border-width", "0px");
      await expect(card).toHaveCSS("box-shadow", "none");
    }
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect.poll(() => apps.locator("img").evaluateAll(imgs => imgs.filter(i => (i as HTMLImageElement).naturalWidth > 0).length)).toBe(6);
    await page.screenshot({ path: info.outputPath(theme + ".png"), animations: "disabled" });
  }

  const search = page.getByRole("textbox", { name: "Buscar integrações" });
  await search.fill("midia paga");
  await expect(apps).toHaveCount(1);
  await expect(apps.first()).toHaveAccessibleName("Meta Ads");
  await search.fill("desconhecida");
  await expect(page.getByText("Nenhuma integração encontrada")).toBeVisible();
  await page.getByRole("button", { name: "Ver todas as integrações" }).click();
  await page.getByRole("tab", { name: "Disponíveis" }).click();
  const dialog = page.getByRole("dialog");
  for (const name of ["Notion", "ClickUp"]) {
    const connect = page.getByRole("button", { name: "Conectar " + name });
    await connect.click();
    await expect(dialog).toHaveAccessibleName(name);
    await expect(dialog).toContainText("Simulação neste navegador");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await connect.click();
    await dialog.getByRole("button", { name: "Conectar na demo" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("article", { name })).toHaveCount(0);
  }
  await page.reload();
  await page.getByRole("tab", { name: "Conectadas" }).click();
  for (const name of ["Notion", "ClickUp", "Slack"]) {
    await page.getByRole("button", { name: "Gerenciar " + name }).click();
    await dialog.getByRole("button", { name: "Desconectar" }).click();
    await expect(page.getByRole("article", { name })).toHaveCount(0);
  }
  await page.getByRole("tab", { name: "Todas" }).click();
  await page.getByRole("button", { name: "Conectar Slack" }).click();
  await dialog.getByRole("button", { name: "Conectar na demo" }).click();
  await expect(page.getByRole("button", { name: "Gerenciar Slack" })).toBeVisible();
  await page.goto("/demo/configuracoes?secao=slack");
  await expect(link).toHaveAttribute("aria-current", "page");
  await page.locator("header").getByRole("link", { name: "Integrações" }).click();
  await expect(page).toHaveURL(url);
  await page.keyboard.press("Control+k");
  await page.getByRole("textbox", { name: "Busca", exact: true }).fill("notion");
  await page.getByRole("link", { name: "Notion · Integrações" }).click();
  await expect(search).toHaveValue("Notion");
  await expect(apps).toHaveCount(1);
  await page.evaluate(() => sessionStorage.setItem("symbach:demo:preview-person", "external"));
  await page.reload();
  await expect(page.getByText(/Área restrita ao dono/)).toBeVisible();
  await expect(apps).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("Integrações no celular mantém busca, filtros e confirmação acessíveis", async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(url);
  const search = page.getByRole("textbox", { name: "Buscar integrações" });
  await expect(search).toBeVisible();
  await page.screenshot({ path: info.outputPath("celular.png"), animations: "disabled" });
  await search.fill("clickup");
  await page.getByRole("button", { name: "Conectar ClickUp" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: info.outputPath("confirmacao.png"), animations: "disabled" });
  expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  for (const element of [page.getByRole("tablist"), page.locator("main").last()]) {
    expect(await element.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  await expect(page.getByRole("button", { name: "Conectar ClickUp" })).toBeVisible();
});
