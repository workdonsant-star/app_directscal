import { expect, test } from "@playwright/test";

for (const width of [1440, 375]) {
  test(`Hoje do fundador filtra combinados e preserva a decisão global em ${width}px`, async ({ page }, info) => {
    test.setTimeout(120_000);
    const mobile = width === 375;
    const calls: string[] = [];
    page.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/api/")) calls.push(request.method());
    });
    await page.setViewportSize({ width, height: mobile ? 812 : 1050 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/demo");
    const main = page.locator("main");
    await expect(page).toHaveURL(/\/demo$/);
    const title = main.getByRole("heading", { level: 1, name: "Hoje" });
    await expect(title).toBeVisible();
    await expect(page.getByText(/Visão do fundador|Visão de dono/i)).toHaveCount(0);
    const table = main.getByRole("table", { name: "Combinados por oferta" });
    const goals = main.getByRole("region", { name: "Placar de dezembro" });
    const events = main.getByRole("region", { name: "Desde sua última visita" });
    const turn = page.getByRole("button", { name: /^Sua vez/ });
    const filter = main.getByRole("combobox", { name: "Filtrar por oferta" });
    await expect(title).toHaveCSS("font-size", "30px");
    await expect(main.locator("header time")).toHaveCSS("font-size", "12px");
    const message = main.getByRole("article", { name: "Mensagem do Symbach" });
    await expect(message.getByText("Symbach", { exact: true })).toBeVisible();
    await expect(message.locator("time")).toHaveText("11h45");
    const summary = message.getByText(/^Bom dia, Marina\. Os oito criativos da Atlas Essencial/);
    await expect(summary).toHaveCSS("font-size", "16px");
    await expect(summary).toHaveCSS("font-weight", "400");
    await expect(message).toContainText("Já recebi as narrações");
    for (const name of ["Combinados", "Placar de dezembro", "Desde sua última visita"]) {
      const heading = main.getByRole("heading", { level: 2, name });
      await expect(heading).toHaveCSS("font-size", "16px");
      await expect(heading).toHaveCSS("font-weight", "700");
    }
    await expect(table.getByRole("button").first()).toHaveCSS("font-size", "14px");
    await expect(goals.locator("dd").first()).toHaveCSS("font-size", "24px");
    async function select(name: string) {
      await filter.click();
      await page.getByRole("option", { name, exact: true }).click();
      await expect(page.getByRole("listbox")).toHaveCount(0);
    }
    async function checkWidth() {
      for (const area of [main, main.locator('[data-slot="table-container"]')]) {
        expect(await area.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      }
    }
    const horizon = table.getByRole("button", { name: "Horizonte Pro", exact: true });
    const atlas = table.getByRole("button", { name: "Atlas Essencial", exact: true });
    const rota = table.getByRole("button", { name: "Rota Leve", exact: true });
    await expect(table.locator("tbody > tr")).toHaveCount(3);
    await expect(horizon).toHaveAttribute("aria-expanded", "false");
    await expect(table.locator("tbody > tr").first()).toContainText("1 de 2 concluídos");
    await expect(table.locator("tbody > tr").first()).toContainText("63%");
    await expect(table.getByRole("button", { name: "Atraso em Edição" })).toBeVisible();
    await expect(table).toHaveAttribute("data-variant", "operational");
    if (!mobile) {
      await expect(table.locator("th").first()).toHaveCSS("height", "36px");
      await expect(table.locator("td").first()).toHaveCSS("padding-block-start", "4px");
    }
    await expect(goals).toContainText("8 / 10");
    await expect(goals).toContainText("142 / 160");
    await expect(goals).toContainText("7 / 8");
    await expect(events.getByRole("listitem")).toHaveCount(4);
    await expect(turn).toContainText("1");
    if (mobile) {
      const button = await turn.boundingBox();
      const viewport = await main.boundingBox();
      expect(viewport!.y + viewport!.height).toBeLessThanOrEqual(button!.y);
    }
    await page.evaluate(() => document.fonts.ready);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await checkWidth();
      await page.screenshot({ path: info.outputPath(`hoje-${width}-${colorScheme}.png`), animations: "disabled" });
    }
    const delayed = table.getByRole("button", { name: "Horizonte Pro · Leva 3 de criativos" });
    await expect(delayed).toHaveCount(0);
    const deliveryColumn = table.getByRole("columnheader", { name: "Entrega" });
    const deliveryBefore = await deliveryColumn.boundingBox();
    await horizon.press("Enter");
    await expect(horizon).toHaveAttribute("aria-expanded", "true");
    await expect(table.getByRole("button", { name: "Horizonte Pro · Página de vendas" })).toBeVisible();
    expect((await deliveryColumn.boundingBox())?.x).toBe(deliveryBefore?.x);
    await checkWidth();
    await page.screenshot({ path: info.outputPath(`oferta-${width}.png`), animations: "disabled" });
    await delayed.press("Enter");
    await expect(delayed).toHaveAttribute("aria-expanded", "true");
    await expect(table.getByText(/O teste passa de 18 para 19/)).toBeVisible();
    await checkWidth();
    await delayed.press("Space");
    await expect(delayed).toHaveAttribute("aria-expanded", "false");
    if (!mobile) {
      await page.setViewportSize({ width: 1200, height: 900 });
      await checkWidth();
      await page.screenshot({ path: info.outputPath("oferta-1200.png"), animations: "disabled" });
      await page.setViewportSize({ width, height: 1050 });
    }
    await atlas.click();
    await expect(delayed).toHaveCount(0);
    await expect(atlas).toHaveAttribute("aria-expanded", "true");
    await expect(table.getByRole("button", { name: "Atlas Essencial · Nova VSL" })).toBeVisible();
    await expect(goals).toContainText("142 / 160");
    await select("Atlas Essencial");
    await expect(main).not.toContainText("Horizonte Pro");
    await expect(message).toContainText("A gravação da nova VSL");
    await expect(message).toContainText("Avisei a equipe de tráfego");
    await expect(atlas).toHaveAttribute("aria-expanded", "true");
    await expect(table.locator("tbody > tr")).toHaveCount(3);
    await expect(goals).toContainText("64 / 68");
    await expect(goals.getByText("Meta atingida")).toHaveCount(2);
    await expect(events.getByRole("listitem")).toHaveCount(1);
    await turn.click();
    const panel = page.getByRole(mobile ? "dialog" : "complementary", { name: "Sua vez" });
    await expect(panel).toContainText("Rota Leve");
    await expect(panel).toContainText("R$ 1.200");
    if (mobile) {
      expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    } else {
      await checkWidth();
    }
    await page.screenshot({ path: info.outputPath(`decisao-${width}.png`), animations: "disabled" });
    await expect(panel).not.toContainText(/simulaç|simular/i);
    const approve = panel.getByRole("button", { name: "Aprovar limite" });
    await approve.click();
    await expect(panel).toContainText("Nada depende de você agora.");
    await panel.getByRole("button", { name: "Desfazer" }).click();
    await expect(approve).toBeVisible();
    await approve.click();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(turn).not.toContainText("1");
    await turn.click();
    await panel.getByRole("link", { name: /Rota Leve · Primeiro teste/ }).click();
    await expect(page).toHaveURL(/\/demo\?iniciativa=fundador-rota$/);
    if (mobile) await expect(panel).toBeHidden();
    else await panel.getByRole("button", { name: "Fechar Sua vez" }).click();
    await expect(table).toContainText("limite aprovado");
    await expect(message).toContainText("Anotei o limite de R$ 1.200");
    await expect(table.getByText(/Com o limite de R\$ 1.200 aprovado/)).toBeVisible();
    const firstTest = table.getByRole("button", { name: "Rota Leve · Primeiro teste" });
    await firstTest.click();
    await expect(firstTest).toHaveAttribute("aria-expanded", "false");
    await expect(rota).toHaveAttribute("aria-expanded", "true");
    await expect(goals).toContainText("42 / 50");
    await select("Horizonte Pro");
    await expect(message).toContainText("já reservei a edição");
    await expect(events.getByRole("listitem")).toHaveCount(2);
    await expect(goals).toContainText("36 / 42");
    await select("Rota Leve");
    await expect(table).toContainText("limite aprovado");
    await select("Todas as ofertas");
    await expect(table.locator("tbody > tr")).toHaveCount(3);
    await expect(summary).toBeVisible();
    if (!mobile) {
      await page.getByRole("link", { name: "Analytics", exact: true }).click();
      await expect(turn).toContainText("2");
      await page.getByRole("link", { name: "Hoje", exact: true }).click();
      await expect(page).toHaveURL(/\/demo$/);
      await rota.click();
      await expect(table).toContainText("limite aprovado");
    }
    await page.reload();
    await expect(turn).toContainText("1");
    await select("Rota Leve");
    await expect(message).toContainText("preciso da sua aprovação");
    await expect(table).not.toContainText("limite aprovado");
    expect(calls).toEqual([]);
  });
}

test("O endereço anterior de Hoje preserva o recorte de cada perfil da demo", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/hoje?iniciativa=desconhecida&oferta=externa");
  await expect(page.getByText("5 em acompanhamento")).toBeVisible();
  const menu = page.getByRole("button", { name: /^Abrir menu de / });
  await expect(menu.locator("img")).toBeVisible();
  async function preview(name: string) {
    await menu.click();
    await page.getByRole("menuitem", { name: "Simular acesso" }).hover();
    await page.getByRole("menuitem", { name, exact: true }).click();
  }
  await preview("Camila Rocha");
  await expect(page.getByText("Prioridades de hoje")).toBeVisible();
  await expect(page.getByRole("article", { name: "Mensagem do Symbach" })).toHaveCount(0);
  await expect(page.getByText("Placar de dezembro")).toHaveCount(0);
  await preview("Outra empresa");
  await expect(page.getByText("Nenhuma iniciativa disponível nesta empresa.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Atlas Essencial");
  await preview("Meu perfil (dono)");
  await expect(page.getByText("Placar de dezembro")).toBeVisible();
  await page.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("table", { name: "Combinados por oferta" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sua vez/ })).toContainText("1");
});
