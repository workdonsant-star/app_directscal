import { expect, type Page } from "@playwright/test";

export async function openEditingMode(page: Page) {
  await expect(page.getByRole("region", { name: "Kanban por status" })).toHaveAttribute("style", /--board-top/, { timeout: 30000 });
  await page.getByRole("button", { name: "Opções de Copywriting", exact: true }).click();
  await page.getByRole("menuitem", { name: "Configurações da esteira" }).click();
  await expect(page.getByRole("radio", { name: /Mover a tarefa inteira/ })).toBeChecked();
}

export async function enableIndividualEditing(page: Page) {
  await openEditingMode(page);
  await page.getByRole("radio", { name: /Mover os criativos/ }).check();
  await page.getByRole("button", { name: "Salvar configurações" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
