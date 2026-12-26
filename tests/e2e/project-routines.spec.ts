import { expect, test } from "@playwright/test";

for (const agent of ["projetos", "rotinas"]) {
  test(`Gestor de ${agent} preserva a agenda anterior e edita rotinas independentes`, async ({ page }) => {
    await page.addInitScript(agent => {
      const key = `symbach:agents:demo:${agent}`;
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
        days: [1], time: "11:30", question: "Como está a entrega?", confirm: false, blockers: true,
      }));
    }, agent);
    await page.goto(`/demo/agentes/${agent}`);
    const table = page.getByRole("table", { name: "Rotinas de acompanhamento" });
    await expect(table).toContainText("11:30");
    await page.getByRole("button", { name: "Nova rotina" }).click();
    const editor = page.getByRole("dialog");
    const create = editor.getByRole("button", { name: "Criar rotina" });
    await expect(create).toBeDisabled();
    await editor.getByLabel("Nome da rotina").fill("Revisão semanal");
    for (const day of ["Seg", "Ter", "Qua", "Qui", "Sex"]) {
      await editor.getByRole("button", { name: day, exact: true }).click();
    }
    await expect(create).toBeDisabled();
    await editor.getByRole("button", { name: "Sex" }).click();
    await editor.getByLabel("Horário de Brasília").fill("17:00");
    await create.click();
    await expect(table.getByRole("row")).toHaveCount(3);
    await table.getByText("Revisão semanal").click();
    await expect(editor.getByLabel("Nome da rotina")).toBeFocused();
    await editor.getByLabel("Pergunta inicial").fill("O que foi entregue?");
    const preview = editor.locator("aside");
    if (agent === "rotinas") {
      await expect(preview).toContainText("Estou acompanhando a rotina “Revisão semanal”.");
      await expect(editor.getByText("Pedir confirmação antes de registrar o relato")).toBeVisible();
      await expect(editor).not.toContainText("VSL");
    }
    await expect(preview.getByText("O que foi entregue?", { exact: true })).toBeVisible();
    await expect(preview.getByText(/\?/).first()).toHaveText("O que foi entregue?");
    await editor.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(editor).toBeHidden();
    await page.reload();
    const previous = table.getByRole("row").filter({ hasText: agent === "projetos" ? "Acompanhamento de tarefas" : "Acompanhamento de rotinas" });
    await expect(previous).toContainText("11:30");
    await expect(previous).toContainText("Como está a entrega?");
    const added = table.getByRole("row").filter({ hasText: "Revisão semanal" });
    await expect(added).toContainText("17:00");
    await expect(added).toContainText("O que foi entregue?");
    await added.getByText("17:00").click({ position: { x: 4, y: 4 } });
    await expect(editor.getByLabel("Nome da rotina")).toHaveValue("Revisão semanal");
    await editor.getByRole("button", { name: "Cancelar" }).click();
    await expect(editor).toBeHidden();
    const toggle = added.getByRole("switch");
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(editor).toBeHidden();
    await expect(toggle).not.toBeChecked();
    await page.reload();
    await expect(toggle).not.toBeChecked();
    await expect(previous.getByRole("switch")).toBeChecked();
    await toggle.press("Space");
    await expect(editor).toBeHidden();
    await expect(toggle).toBeChecked();
    await page.goto(`/demo/agentes/${agent === "projetos" ? "rotinas" : "projetos"}`);
    await expect(table).toBeVisible();
    await expect(table).not.toContainText("Revisão semanal");
  });

  test(`Gestor de ${agent} aceita vários horários por dia e impede duplicação`, async ({ page }) => {
    await page.addInitScript(agent => {
      const key = `symbach:agents:demo:${agent}`;
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{
        id: "check", name: "Entregas", days: [1, 3], time: "15:30", active: false,
        question: "O que falta?", confirm: true, blockers: false,
      }]));
    }, agent);
    await page.goto(`/demo/agentes/${agent}`);
    const table = page.getByRole("table", { name: "Rotinas de acompanhamento" });
    const editor = page.getByRole("dialog");
    const save = editor.getByRole("button", { name: "Salvar alterações" });
    await table.getByText("Entregas").click();
    await editor.getByText("Adicionar horário").click();
    await expect(save).toBeDisabled();
    const second = editor.getByLabel("Horário de Brasília 2");
    await second.fill("15:30");
    await expect(editor.getByText("Use horários diferentes.")).toBeVisible();
    await expect(save).toBeDisabled();
    await second.fill("08:00");
    const add = editor.getByText("Adicionar horário");
    await add.click();
    await add.click();
    await expect(save).toBeDisabled();
    await editor.getByLabel("Horário de Brasília 3").fill("12:30");
    await editor.getByLabel("Horário de Brasília 4").fill("19:00");
    await expect(editor.getByText("4 vezes por dia")).toBeVisible();
    await expect(editor.locator("aside")).toContainText("08:00, 12:30, 15:30, 19:00");
    await save.click();
    await expect(table).toContainText("08:00, 12:30, 15:30, 19:00");
    await page.reload();
    await table.getByText("Entregas").click();
    await editor.getByLabel("Remover horário 4").click();
    await editor.getByLabel("Remover horário 2").click();
    await expect(editor.locator("aside")).toContainText("Ter, Qui · 08:00, 15:30");
    await save.click();
    await expect(table).toContainText("08:00, 15:30");
    await page.reload();
    await expect(table).toContainText("08:00, 15:30");
    await expect(table.getByRole("switch")).not.toBeChecked();
    await table.getByText("Entregas").click();
    await editor.getByLabel("Remover horário 2").click();
    await save.click();
    await expect(table).not.toContainText("15:30");
    await expect(table).toContainText("08:00");
  });
}

test("Agentes reúne os dois gestores em Configurações", async ({ page }) => {
  await page.goto("/demo");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const agents = nav.getByRole("link", { name: "Agentes", exact: true });
  await expect(nav.getByText("Visão geral", { exact: true })).toBeVisible();
  await expect(agents).toHaveCount(0);
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await expect(nav.getByRole("link").last()).toHaveText("Agentes");
  await agents.click();
  await expect(page).toHaveURL(/\/demo\/agentes$/);
  await expect(agents).toHaveCount(1);
  await expect(nav).not.toContainText("Gestor de");
  const list = page.getByRole("table", { name: "Agentes" });
  await expect(list).toHaveAttribute("data-variant", "operational");
  await expect(list.getByRole("row")).toHaveCount(3);
  for (const agent of ["projetos", "rotinas"]) {
    await list.getByLabel(`Configurar Gestor de ${agent}`).click();
    await expect(page.getByRole("heading", { name: `Gestor de ${agent}` })).toBeVisible();
    await list.getByLabel(`Fechar Gestor de ${agent}`).click();
    await expect(page.getByRole("table")).toHaveCount(1);
  }
  await expect(nav.getByText("Voltar", { exact: true })).toBeVisible();
});

test("Novo cadastra um agente local com lista compacta e rotinas próprias", async ({ page }) => {
  await page.goto("/demo/agentes");
  const list = page.getByRole("table", { name: "Agentes" });
  const dialog = page.getByRole("dialog");
  const open = page.getByRole("button", { name: "Novo", exact: true });
  await open.click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  await expect(list.getByRole("row")).toHaveCount(3);
  await open.click();
  const name = dialog.getByLabel("Nome", { exact: true });
  const create = dialog.getByRole("button", { name: "Criar agente" });
  await expect(name).toBeFocused();
  await name.fill("   ");
  await dialog.getByLabel("Função").fill("Revisa entregas");
  await create.click();
  await expect(dialog.getByRole("alert")).toContainText("Preencha");
  await name.fill("gestor de projetos");
  await create.click();
  await expect(dialog.getByRole("alert")).toContainText("Já existe");
  await name.fill("Qualidade");
  await create.click();
  await expect(list).toContainText("Revisa entregas");
  await page.reload();
  await list.getByLabel("Configurar Qualidade").click();
  await expect(page.getByText("Nenhuma rotina cadastrada.")).toBeVisible();
  await page.getByRole("button", { name: "Nova rotina" }).click();
  await dialog.getByLabel("Nome da rotina").fill("Conferência");
  await dialog.getByRole("button", { name: "Criar rotina" }).click();
  await page.reload();
  await expect(page.getByText("Conferência")).toBeVisible();
  await expect(list.locator("thead th").first()).toHaveCSS("height", "36px");
  await expect(list.locator("tbody td").first()).toHaveCSS("height", "36px");
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.getByText("Reiniciar demo", { exact: true }).click();
  await dialog.getByRole("button", { name: "Reiniciar demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.goto("/demo/agentes");
  await expect(list.getByRole("row")).toHaveCount(3);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("symbach:agents:demo:")))).toEqual([]);
});

test("a edição antiga não sobrescreve a rotina salva em outra aba", async ({ page }) => {
  const other = await page.context().newPage();
  for (const tab of [page, other]) {
    await tab.goto("/demo/agentes?agente=projetos");
    await tab.getByText("Acompanhamento de tarefas", { exact: true }).click();
    await tab.getByLabel("Nome da rotina").fill(tab === page ? "Rascunho" : "Revisão final");
  }
  await other.getByText("Salvar alterações").click();
  await expect(other.getByRole("dialog")).toBeHidden();
  await page.getByText("Salvar alterações").click();
  await expect(page.getByRole("dialog")).toContainText("mudou em outra aba");
  await expect(page.getByLabel("Nome da rotina")).toHaveValue("Rascunho");
  await page.getByText("Cancelar", { exact: true }).click();
  await expect(page.getByRole("table", { name: "Rotinas de acompanhamento" })).toContainText("Revisão final");
});

test("preserva dados locais ilegíveis sem criar rotinas por cima", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("symbach:agents:demo:rotinas", "{"));
  await page.goto("/demo/agentes?agente=rotinas");
  await expect(page.getByText(/Os dados foram preservados/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Nova rotina" })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("symbach:agents:demo:rotinas"))).toBe("{");
});
