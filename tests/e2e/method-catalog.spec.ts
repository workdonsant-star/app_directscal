import { expect, test } from "@playwright/test";

const admin = process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE;
const client = process.env.DIRECTSCAL_E2E_OWNER_STATE;
test.use({ storageState: admin || { cookies: [], origins: [] } });
test.skip(!admin || !client || process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true", "Exige duas sessões e uma base descartável.");

for (const demo of [false, true]) test("modelos internos e versões anteriores " + (demo ? "na demo" : "no painel"), async ({ page, browser, baseURL }, info) => {
  test.setTimeout(120000);
  const customer = await browser.newPage({ baseURL, storageState: client });
  const endpoint = "/api/admin/methods";
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const choose = async (name: string, label: string) => {
    await page.getByRole("combobox", { name, exact: true }).click();
    await page.getByRole("option", { name: label, exact: true }).click();
  };
  const save = async () => {
    await button("Salvar rascunho").click();
    await expect(page.getByText("Rascunho salvo.")).toBeVisible();
    await button("Publicar versão").click();
    await expect(page.getByText("Versão publicada na biblioteca interna.")).toBeVisible();
  };
  try {
    const requests: string[] = [];
    if (demo) {
      page.on("request", request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith("/api/admin/")) requests.push(path);
      });
      await page.goto("/demo/admin");
      await page.locator('a[href="/demo/admin/metodologia"]').first().click();
      await expect(page).toHaveURL(/\/demo\/admin\/metodologia$/);
    } else {
      expect((await customer.request.get(endpoint)).status()).toBe(403);
      expect((await customer.request.post(endpoint, { data: {} })).status()).toBe(403);
      await page.goto("/admin/metodologia");
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    for (const title of ["SOP de revisão", "Matriz de comunicação"]) {
      await button("Novo modelo").click();
      await page.getByLabel("Título do modelo").fill(title);
      await page.getByLabel("Categoria", { exact: true }).fill("Comunicação");
      if (title.startsWith("Matriz")) await choose("Formato", "Governança");
      await page.getByLabel("Conteúdo do modelo").fill("Primeira orientação");
      if (title.startsWith("SOP")) await page.screenshot({ path: info.outputPath("editor.png"), animations: "disabled" });
      await save();
      await button("Voltar à biblioteca").click();
    }
    await page.reload();
    await expect(button("Matriz de comunicação")).toBeEnabled();
    if (demo) {
      await button("Atualizar intervenções").click();
      await expect(page.getByText("Nenhuma intervenção compartilhada.")).toBeVisible();
      await page.reload();
      await expect(button("Matriz de comunicação")).toBeEnabled();
    }
    await page.screenshot({ path: info.outputPath("biblioteca.png"), animations: "disabled" });
    await button("SOP de revisão").click();
    await page.getByLabel("Conteúdo do modelo").fill("Segunda orientação");
    await save();
    await page.emulateMedia({ colorScheme: "dark" });
    await choose("Versão do modelo", "Versão 1");
    await expect(page.getByText("Primeira orientação")).toBeVisible();
    await page.screenshot({ path: info.outputPath("versao.png"), animations: "disabled" });
    await choose("Versão do modelo", "Versão 2");
    await expect(page.getByText("Segunda orientação")).toBeVisible();
    if (demo) {
      await page.goto("/demo");
      await expect(page.getByRole("heading", { name: /Olá/ }).first()).toBeVisible();
      await expect(page.locator('a[href="/demo/admin/metodologia"]')).toHaveCount(0);
      await page.goto("/demo/admin/metodologia");
      await expect(page).toHaveURL(/\/demo$/);
      await expect(button("SOP de revisão")).toHaveCount(0);
      await page.goto("/demo/admin");
      await page.locator('a[href="/demo/admin/metodologia"]').first().click();
      await expect(button("Matriz de comunicação")).toBeVisible();
      const second = await page.context().newPage();
      try {
        await second.goto("/demo/admin");
        await second.locator('a[href="/demo/admin/metodologia"]').first().click();
        await second.getByRole("button", { name: "SOP de revisão" }).click();
        await second.getByLabel("Conteúdo do modelo").fill("Outra proposta");
        await button("SOP de revisão").click();
        await page.getByLabel("Conteúdo do modelo").fill("Orientação atualizada");
        await button("Salvar rascunho").click();
        await expect(page.getByText("Rascunho salvo.")).toBeVisible();
        await second.getByRole("button", { name: "Salvar rascunho" }).click();
        await expect(second.getByText(/O modelo mudou em outra aba/)).toBeVisible();
        await expect(second.getByLabel("Conteúdo do modelo")).toHaveText("Outra proposta");
      } finally { await second.close(); }
      await page.goto("/demo/admin");
      await button("Demo").click();
      await page.getByRole("menuitem", { name: "Reiniciar demo" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Reiniciar demo" }).click();
      await page.locator('a[href="/demo/admin/metodologia"]').first().click();
      await expect(page.getByText("Nenhum modelo disponível.")).toBeVisible();
      expect(requests).toEqual([]);
    } else {
      await customer.goto("/admin/metodologia");
      await expect(customer).not.toHaveURL(/\/admin\/metodologia$/);
      await expect(customer.getByText("SOP de revisão")).toHaveCount(0);
      await expect(customer.locator('a[href="/admin/metodologia"]')).toHaveCount(0);
      expect((await customer.request.get(endpoint)).status()).toBe(403);
    }
  } finally { await customer.close(); }
});
