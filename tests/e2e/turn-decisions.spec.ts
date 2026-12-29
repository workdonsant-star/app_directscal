import { expect, test } from "@playwright/test";

for (const mobile of [false, true]) {
  test("Sua vez mostra o contexto, registra a resposta e permite desfazer em " + (mobile ? "celular" : "desktop"), async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize(mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: mobile ? "dark" : "light", reducedMotion: "reduce" });
    await page.goto("/demo?painel=analytics", { waitUntil: "domcontentloaded" });
    if (mobile) {
      await expect(page.locator('aside[aria-label="Sua vez"]')).toHaveCount(0, { timeout: 45000 });
    } else {
      await expect(page.getByRole("button", { name: "Abrir menu de Marina Alves" }).locator("img")).toBeVisible({ timeout: 45000 });
    }
    const toggle = mobile ? page.getByRole("button", { name: /Sua vez · 2/ })
      : page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: /Sua vez/ });
    await toggle.click();
    const panel = page.getByRole(mobile ? "dialog" : "complementary", { name: "Sua vez" });
    await expect(panel).toBeVisible();
    const decisions = panel.getByRole("article");
    await expect(decisions).toHaveCount(2);
    await expect(panel).not.toContainText(/Decisões|Simulação/);
    await expect(panel.getByRole("heading", { name: "Sua vez" })).toBeVisible();
    const first = decisions.first();
    const second = decisions.last();
    await expect(first.getByRole("link", { name: /Casa em Ordem/ })).toHaveAttribute("href", "/demo?iniciativa=m2");
    await expect(first.getByText("Gestor de Projetos")).toBeVisible();
    await expect(second).toContainText("quatro criativos");
    await page.evaluate(async () => { await document.fonts.ready; });
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    const amounts = second.getByRole("button", { name: /^R\$/ });
    await expect(amounts).toHaveCount(3);
    const tops = await amounts.evaluateAll(items => items.map(button => Math.round(button.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await panel.screenshot({ path: info.outputPath("turn.png"), animations: "disabled" });
    if (!mobile) {
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await expect(page.locator("html")).toHaveClass(/dark/);
      await panel.screenshot({ path: info.outputPath("turn-dark.png"), animations: "disabled" });
    }
    const layers = await first.evaluate(article => {
      const surfaces = [];
      let node: Element | null = article;
      while (node && !node.matches("aside, [role=dialog]")) {
        if (getComputedStyle(node).backgroundColor !== "rgba(0, 0, 0, 0)") surfaces.push(node.tagName);
        node = node.parentElement;
      }
      const gray = (el: Element) => Number(getComputedStyle(el).backgroundColor.match(/\d+/)?.[0]);
      return { surfaces, bubble: gray(article.firstElementChild!), panel: gray(node!) };
    });
    expect(layers.surfaces).toEqual([]);
    expect(layers.bubble).toBeGreaterThan(layers.panel);
    const details = first.locator("summary");
    await expect(first.getByText(/A Leva 4 usou/)).toBeHidden();
    await details.click();
    await expect(first.getByText(/A Leva 4 usou/)).toBeVisible();
    await details.click();
    await expect(first.getByText(/A Leva 4 usou/)).toBeHidden();
    const accept = first.getByRole("button", { name: "Liberar", exact: true });
    await accept.click();
    await expect(first).toContainText("Gasto da Leva 5 liberado");
    if (!mobile) await expect(toggle).toContainText("1");
    await expect(first.getByRole("button", { name: "Desfazer" })).toBeFocused();
    await second.getByRole("button", { name: "R$ 3.000" }).click();
    await expect(second).toContainText("Teto definido em R$ 3.000");
    await expect(panel.getByText("Nada depende de você agora.")).toBeVisible();
    await panel.screenshot({ path: info.outputPath("answered.png"), animations: "disabled" });
    await first.getByRole("button", { name: "Desfazer" }).click();
    await expect(accept).toBeFocused();
    await first.getByRole("button", { name: "Pedir revisão" }).click();
    await expect(first).toContainText("Revisão solicitada");
    const input = panel.getByRole("textbox", { name: "Pergunte ou delegue" });
    await input.fill("Verifique o briefing");
    await input.press("Shift+Enter");
    await expect(input).toHaveValue("Verifique o briefing\n");
    await input.press("Enter");
    await expect(input).toHaveValue("");
    await expect(panel.getByText("Plano do Symbach")).toBeInViewport();
    await panel.screenshot({ path: info.outputPath("plan.png"), animations: "disabled" });
    await second.getByRole("link", { name: /Rota Leve/ }).click();
    await expect(page).toHaveURL(/iniciativa=rota/);
    await expect(page.getByRole("table", { name: "Ofertas de hoje" })).toBeVisible();
    if (mobile) await expect(panel).toBeHidden();
  });
}

test("O cartão de decisão em Ofertas continua abrindo a tarefa", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/operacoes/ofertas/atlas", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Abrir menu de Marina Alves" }).locator("img")).toBeVisible({ timeout: 45000 });
  const decisions = page.getByRole("list", { name: "Decisões da oferta" });
  await expect(decisions.getByText("Desde a decisão").first()).toBeVisible();
  const card = decisions.getByRole("button", { name: /Abrir a tarefa Criativo 01/ }).first();
  await card.focus();
  await card.press("Enter");
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Novo comentário", exact: true })).toBeVisible();
});
