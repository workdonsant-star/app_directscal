import { expect, test } from "@playwright/test";

test("tema Sistema acompanha a preferência do dispositivo", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("theme"));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/demo/admin/especialistas");
  const html = page.locator("html");
  const menu = page.getByRole("button", { name: "Abrir menu de Admin Directscal" });
  const option = (name: string) => page.getByRole("menuitem", { name: "Tema: " + name, exact: true });
  await expect(html).toHaveClass(/\blight\b/);
  await menu.click();
  await expect(option("Sistema")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveClass(/\bdark\b/);

  await option("Sistema").click();
  await expect(html).toHaveClass(/\blight\b/);
  await option("Claro").click();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveClass(/\bdark\b/);

  await option("Escuro").click();
  await expect(option("Sistema")).toBeVisible();
  await expect(html).toHaveClass(/\blight\b/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveClass(/\bdark\b/);
});
