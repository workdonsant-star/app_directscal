import { expect, test } from "@playwright/test";

for (const agent of ["projetos", "rotinas"]) {
  test(`Gestor de ${agent} preserva a agenda anterior e edita rotinas independentes`, async ({ page }) => {
    await page.addInitScript(agent => {
      const key = `symbach:agents:demo:${agent}`;
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
        days: [1], time: "11:30", question: "Como está a entrega?", confirm: false, blockers: true,
      }));
    }, agent);
    await page.goto(`/demo/estudos/agentes?agente=${agent}`);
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
    await page.goto(`/demo/estudos/agentes?agente=${agent === "projetos" ? "rotinas" : "projetos"}`);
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
    await page.goto(`/demo/estudos/agentes?agente=${agent}`);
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

test("Estudo de Agentes reúne lista, autonomia e rotinas na mesma tela", async ({ page }) => {
  await page.goto("/demo/estudos/agentes");
  const list = page.getByRole("navigation", { name: "Agentes", exact: true });
  const detail = page.getByRole("main").getByRole("article");
  const routines = detail.getByRole("table", { name: "Rotinas de acompanhamento" });
  await expect(list.getByRole("link")).toHaveCount(3);
  await expect(detail.getByRole("heading", { name: "Gestor de projetos" })).toBeVisible();
  await expect(routines).toContainText("Seg a sex");
  await detail.getByRole("group", { name: "Comentar na tarefa" }).getByText("Observa").click();
  await list.getByRole("link", { name: /Gestor de rotinas/ }).click();
  await expect(detail.getByRole("heading", { name: "Gestor de rotinas" })).toBeVisible();
  await expect(routines).toBeVisible();
  await expect(detail.getByText("Espera você")).toHaveCount(0);
  await list.getByRole("link", { name: /Agente de consulta/ }).click();
  await expect(detail.getByRole("heading", { name: "Agente de consulta" })).toBeVisible();
  await expect(routines).toHaveCount(0);
  await list.getByRole("link", { name: /Gestor de projetos/ }).click();
  await expect(detail.getByRole("group", { name: "Comentar na tarefa" }).getByRole("radio", { name: "Observa" })).toBeChecked();
  await detail.getByRole("button", { name: "Decidir em Sua vez" }).click();
  const turn = page.getByRole("complementary", { name: "Sua vez" });
  await turn.getByRole("button", { name: "Liberar", exact: true }).click();
  await expect(detail.getByText("Liberar R$ 3.000 para a Leva 5 subir hoje?")).toHaveCount(0);
  await expect(turn.getByRole("article", { name: /Leva 5 subir hoje/ })).toContainText("Gasto da Leva 5 liberado");
  await expect(list.getByRole("link", { name: /1 decisão espera você/ })).toBeVisible();
});

test("No celular, Agentes abre a lista e volta do detalhe", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/demo/estudos/agentes");
  const list = page.getByRole("navigation", { name: "Agentes", exact: true });
  await expect(page.getByRole("article")).toBeHidden();
  await list.getByRole("link", { name: /Gestor de rotinas/ }).click();
  await expect(page.getByRole("heading", { name: "Gestor de rotinas" })).toBeVisible();
  await expect(list).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Todos os agentes" }).click();
  await expect(list).toBeVisible();
});

test("Novo cadastra um agente local com lista compacta e rotinas próprias", async ({ page }) => {
  await page.goto("/demo/estudos/agentes");
  const list = page.getByRole("navigation", { name: "Agentes", exact: true });
  const dialog = page.getByRole("dialog");
  const open = page.getByRole("button", { name: "Novo", exact: true });
  await open.click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  await expect(list.getByRole("link")).toHaveCount(3);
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
  await list.getByRole("link", { name: /Qualidade/ }).click();
  await expect(page.getByText("Nenhuma rotina cadastrada.")).toBeVisible();
  await page.getByRole("button", { name: "Nova rotina" }).click();
  await dialog.getByLabel("Nome da rotina").fill("Conferência");
  await dialog.getByRole("button", { name: "Criar rotina" }).click();
  await page.reload();
  await expect(page.getByText("Conferência")).toBeVisible();
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.getByText("Reiniciar demo", { exact: true }).click();
  await dialog.getByRole("button", { name: "Reiniciar demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.goto("/demo/estudos/agentes");
  await expect(list.getByRole("link")).toHaveCount(3);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("symbach:agents:demo:")))).toEqual([]);
});

test("a edição antiga não sobrescreve a rotina salva em outra aba", async ({ page }) => {
  const other = await page.context().newPage();
  for (const tab of [page, other]) {
    await tab.goto("/demo/estudos/agentes?agente=projetos");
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
  await page.goto("/demo/estudos/agentes?agente=rotinas");
  await expect(page.getByText(/Os dados foram preservados/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Nova rotina" })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("symbach:agents:demo:rotinas"))).toBe("{");
});

test("Galeria permite experimentar e personalizar um especialista sem alterar o catálogo da empresa", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  const key = "symbach:agents:demo:catalog";
  await page.goto("/demo/estudos/agentes");
  const gallery = page.getByRole("tab", { name: "Galeria de agentes" });
  const dialog = page.getByRole("dialog");
  await gallery.click();
  await expect(page).toHaveURL(/aba=galeria/);
  const search = page.getByRole("searchbox", { name: "Buscar agente ou tarefa" });
  await search.fill("conversao");
  await expect(page.getByRole("button", { name: /Ver exemplo/ })).toHaveCount(1);
  await page.getByRole("combobox", { name: "Filtrar por área" }).click();
  await page.getByRole("option", { name: "Produção" }).click();
  await expect(page.getByText("Nenhum agente encontrado.")).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(page.getByRole("button", { name: /Ver exemplo/ })).toHaveCount(6);
  const reviewer = page.getByRole("button", { name: /Revisor de copy/ });
  await reviewer.click();
  await expect(dialog).toContainText("pesquisa com clientes de novembro");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: /Sono Fundo/ }).click();
  await expect(dialog).toContainText("Duas peças voltaram");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
  await reviewer.press("Enter");
  await dialog.getByRole("button", { name: "Usar modelo" }).click();
  const name = dialog.getByLabel("Nome", { exact: true });
  await expect(name).toHaveValue("Revisor de copy");
  await expect(dialog.getByLabel("Função")).toHaveValue(/Confere as promessas/);
  await name.fill("Agente de consulta");
  const add = dialog.getByRole("button", { name: "Adicionar à equipe" });
  await add.click();
  await expect(dialog.getByRole("alert")).toContainText("Já existe");
  await name.fill("Revisão editorial");
  await add.click();
  await expect(page).toHaveURL(/agentes\?agente=[a-f0-9-]+$/);
  await expect(page.getByRole("heading", { name: "Revisão editorial" })).toBeVisible();
  await expect(page.getByText("Nenhuma rotina cadastrada.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Conferir as fontes do roteiro" })).toBeVisible();
  await page.getByRole("button", { name: "Delegar tarefa" }).click();
  await dialog.getByRole("button", { name: "Simular entrega" }).click();
  await expect(page.getByRole("article")).toContainText("pesquisa com clientes de novembro");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Revisão editorial" })).toBeVisible();
  await expect(page.getByText("Entrega simulada")).toHaveCount(0);
  await page.getByRole("button", { name: "Editar Revisão editorial" }).click();
  await dialog.getByRole("switch").click();
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("button", { name: "Delegar tarefa" })).toHaveCount(0);
  await gallery.click();
  await page.getByRole("link", { name: /Revisor de copy.*Perfil desativado/ }).click();
  await expect(page.getByRole("heading", { name: "Revisão editorial" })).toBeVisible();
  const profiles = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(profiles).toMatchObject([{ name: "Revisão editorial", active: false, templateId: "copy" }]);
  await page.getByRole("button", { name: "Editar Revisão editorial" }).click();
  await dialog.getByRole("switch").click();
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("button", { name: "Delegar tarefa" })).toBeVisible();
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.getByText("Reiniciar demo", { exact: true }).click();
  await dialog.getByRole("button", { name: "Reiniciar demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
  expect(requests).toEqual([]);
});

test("Delegação conserva a última simulação por agente e mantém as decisões em Sua vez", async ({ page }) => {
  await page.goto("/demo/estudos/agentes?agente=projetos");
  const list = page.getByRole("navigation", { name: "Agentes", exact: true });
  const detail = page.getByRole("article");
  const dialog = page.getByRole("dialog");
  for (const [profile, result] of [
    ["Gestor de projetos", "Diego, os três áudios chegaram"],
    ["Gestor de rotinas", "Abra a reunião pelas duas peças"],
    ["Agente de consulta", "O SOP de revisão"],
  ]) {
    await list.getByRole("link", { name: new RegExp(profile) }).click();
    await detail.getByRole("button", { name: "Delegar tarefa" }).click();
    await dialog.getByRole("button", { name: "Simular entrega" }).click();
    await expect(detail).toContainText(result);
  }
  await detail.getByRole("button", { name: "Delegar tarefa" }).click();
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: /Rota Leve/ }).click();
  await dialog.getByRole("button", { name: "Simular entrega" }).click();
  await expect(detail).toContainText("Nenhum documento publicado");
  await expect(detail).not.toContainText("O SOP de revisão");
  await list.getByRole("link", { name: /Gestor de projetos/ }).click();
  await expect(detail).toContainText("Diego, os três áudios chegaram");
  await expect(list.getByRole("link", { name: /2 decisões esperam você/ })).toBeVisible();
});

test("Galeria no celular volta ao especialista e respeita a prévia de colaborador", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/demo/estudos/agentes?aba=galeria");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: /Relator de resultados/ }).click();
  await dialog.getByRole("button", { name: "Usar modelo" }).click();
  await dialog.getByRole("button", { name: "Adicionar à equipe" }).click();
  await expect(page.getByRole("heading", { name: "Relator de resultados" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goBack();
  await expect(page.getByRole("link", { name: /Relator de resultados.*Na equipe/ })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("symbach:demo:preview-person", "demo-camila"));
  await page.reload();
  await expect(page.getByText(/Área restrita ao dono/)).toBeVisible();
  await expect(page.getByRole("tab", { name: "Galeria de agentes" })).toHaveCount(0);
  await expect(page.getByText("Relator de resultados")).toHaveCount(0);
});

test("Hiperpersonalização em Configurações salva, descarta e restaura uma orientação da empresa", async ({ page }, info) => {
  const writes: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/") && request.method() !== "GET") writes.push(request.url());
  });
  await page.goto("/demo");
  await expect(page.getByRole("link", { name: "Agentes", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await page.getByRole("group", { name: "Configurações" }).getByRole("link", { name: "Agentes" }).click();
  await expect(page).toHaveURL(/\/demo\/agentes$/);
  const field = page.getByRole("textbox", { name: "Hiperpersonalização" });
  const save = page.getByRole("button", { name: "Salvar alterações" });
  await expect(field).toBeEditable();
  await expect(field).toHaveValue("");
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await expect(page.getByRole("main")).toContainText("Vertex Logistics");
  await expect(page.getByText(/Sua vez|Gestor de projetos|Galeria de agentes|Nova rotina/)).toHaveCount(0);
  await expect(page.getByText("Padrão da DirectScal", { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  await page.screenshot({ animations: "disabled", path: info.outputPath("agentes-claro.png") });

  await field.fill("Fale em português.");
  await page.getByRole("button", { name: /Adicionar exemplo.*Tom de voz/ }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(/^Fale em português\.\n\nUse o primeiro nome/);
  await expect(page.getByRole("button", { name: /Exemplo adicionado.*Tom de voz/ })).toBeDisabled();
  const text = await field.inputValue();
  await expect(page.getByText("Alterações não salvas")).toBeVisible();
  await save.click();
  await expect(page.getByText("Orientações salvas", { exact: true })).toBeVisible();
  await page.reload();
  await expect(field).toHaveValue(text);
  await field.fill("Outra abordagem");
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(field).toHaveValue(text);
  await page.getByRole("button", { name: "Restaurar padrão" }).click();
  await expect(page.getByText(/Ao salvar, o padrão/)).toBeVisible();
  await save.click();
  await expect(page.getByText("Padrão restaurado")).toBeVisible();
  await page.reload();
  await expect(field).toHaveValue("");
  await field.fill("Teste de reinício");
  await field.press("Control+Enter");
  await expect(page.getByText("Orientações salvas", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.getByText("Reiniciar demo", { exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reiniciar demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.goto("/demo/agentes/projetos");
  await expect(page).toHaveURL(/\/demo\/agentes$/);
  await expect(field).toHaveValue("");
  expect(writes).toEqual([]);
});

test("Hiperpersonalização preserva o rascunho quando outra aba salva ou a gravação falha", async ({ page }) => {
  const other = await page.context().newPage();
  await Promise.all([page.goto("/demo/agentes"), other.goto("/demo/agentes")]);
  const save = page.getByRole("button", { name: "Salvar alterações" });
  const field = page.getByRole("textbox", { name: "Hiperpersonalização" });
  await field.fill("Rascunho");
  await other.getByRole("textbox", { name: "Hiperpersonalização" }).fill("Outra orientação");
  await other.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Outra orientação");
  await expect(field).toHaveValue("Rascunho");
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "Manter meu texto" }).click();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "symbach:agents:demo:personalization") {
        Storage.prototype.setItem = write;
        throw new DOMException("QuotaExceededError");
      }
      return write.call(this, key, value);
    };
  });
  await save.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível salvar");
  await expect(field).toHaveValue("Rascunho");
  await expect(other.getByRole("textbox", { name: "Hiperpersonalização" })).toHaveValue("Outra orientação");
  await save.click();
  await expect(other.getByRole("textbox", { name: "Hiperpersonalização" })).toHaveValue("Rascunho");
  await other.close();
});

test("Hiperpersonalização bloqueia a gravação até conseguir ler o texto salvo", async ({ page }) => {
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === "symbach:agents:demo:personalization") {
        if (sessionStorage.getItem("tentar")) return "Orientação preservada";
        throw new Error("Armazenamento indisponível");
      }
      return read.call(this, key);
    };
  });
  await page.goto("/demo/agentes");
  const field = page.getByRole("textbox", { name: "Hiperpersonalização" });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível ler");
  await expect(field).toBeDisabled();
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
  await page.evaluate(() => sessionStorage.setItem("tentar", "sim"));
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(field).toHaveValue("Orientação preservada");
});

test("Hiperpersonalização no celular respeita a prévia de colaborador e ignora a galeria antiga", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/demo/agentes?aba=galeria");
  const field = page.getByRole("textbox", { name: "Hiperpersonalização" });
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await field.fill("Use termos familiares à equipe.");
  await page.screenshot({ animations: "disabled", path: info.outputPath("agentes-escuro.png") });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("button", { name: /Sua vez/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Adicionar exemplo.*Dúvidas/ }).click();
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport();
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Orientações salvas", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ animations: "disabled", path: info.outputPath("agentes-celular.png") });
  await page.evaluate(() => sessionStorage.setItem("symbach:demo:preview-person", "demo-camila"));
  await page.reload();
  await expect(page.getByText(/Área restrita ao dono/)).toBeVisible();
  await expect(field).toHaveCount(0);
  await expect(page.getByText(/Use termos familiares/)).toHaveCount(0);
});

test("Painel dos agentes mantém a página, separa conversas e alterna com Sua vez", async ({ page }, info) => {
  const writes: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.goto("/demo");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const team = nav.getByRole("group", { name: "Agentes" });
  const project = team.getByRole("button", { name: "Gestor de Projetos" });
  const ops = team.getByRole("button", { name: "Gestor de Operações" });
  const process = team.getByRole("button", { name: "Especialista de Processos" });
  await expect(team.getByRole("button")).toHaveCount(3);
  const panel = page.getByRole("complementary", { name: "Gestor de Projetos" });
  await project.click();
  await expect(panel).toBeVisible();
  await expect(project).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("table", { name: "Combinados por oferta" })).toBeVisible();
  await expect(panel.getByText("Diego Martins")).toBeVisible();
  await panel.getByRole("tab", { name: "Ações" }).click();
  await expect(panel.getByText("Diego Martins")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: /Horizonte Pro/ })).toBeVisible();
  await panel.getByRole("tab", { name: "Conversas" }).click();
  await expect(panel.getByRole("link")).toHaveCount(0);
  await panel.getByRole("tab", { name: "Tudo" }).click();
  await page.screenshot({ path: info.outputPath("gestor-projetos.png"), animations: "disabled" });

  const question = panel.getByRole("textbox");
  await panel.getByRole("button", { name: /Como está a Leva/ }).click();
  await expect(question).toBeFocused();
  await ops.click();
  const operations = page.getByRole("complementary", { name: "Gestor de Operações" });
  await expect(operations.getByRole("textbox")).toHaveValue("");
  await expect(operations).toContainText("Fizemos a daily");
  await operations.getByRole("textbox").fill("Quantas rotinas?");
  await operations.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(operations).toContainText("lideranças no acompanhamento");
  await expect(panel).toHaveCount(0);
  await project.click();
  await expect(question).toHaveValue(/Como está a Leva/);
  await question.press("Enter");
  await expect(panel).toContainText("Diego entrega os três vídeos");
  await expect(question).toHaveValue("");
  await nav.getByRole("button", { name: /Sua vez/ }).click();
  await expect(page.getByRole("complementary", { name: "Sua vez" })).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await project.click();
  await expect(panel).toContainText("Diego entrega os três vídeos");
  await expect(panel).not.toContainText("Quantas rotinas?");
  await panel.getByRole("link", { name: /Horizonte Pro/ }).last().click();
  await expect(page).toHaveURL(/iniciativa=leva3/);
  await expect(page.getByRole("main")).toContainText("O que já foi feito");
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await page.emulateMedia({ colorScheme: "dark" });
  await process.click();
  const specialist = page.getByRole("complementary", { name: "Especialista de Processos" });
  await specialist.getByRole("button", { name: /Como registrar as decisões/ }).click();
  await specialist.getByRole("textbox").press("Enter");
  await expect(specialist).toContainText("Registrar a data");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: info.outputPath("especialista-processos.png"), animations: "disabled" });
  await specialist.getByRole("link").last().click();
  await expect(page).toHaveURL(/\/demo\/ativos-de-gestao\//);
  await expect(page.getByRole("main")).toContainText("Registro e acompanhamento");
  await specialist.getByRole("button", { name: "Fechar Especialista de Processos" }).click();
  await expect(specialist).toBeHidden();
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.getByText("Reiniciar demo", { exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reiniciar demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await project.click();
  await expect(panel).toBeVisible();
  await expect(panel).not.toContainText("Diego entrega os três vídeos");
  expect(writes).toEqual([]);
});

test("Painel dos agentes abre pela sidebar no celular e fica restrito ao dono", async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Abrir navegação" }).click();
  await page.getByRole("button", { name: "Gestor de Operações" }).click();
  const sheet = page.getByRole("dialog", { name: "Gestor de Operações" });
  await expect(sheet.getByRole("textbox")).toBeVisible();
  await expect(sheet.getByRole("textbox")).not.toBeFocused();
  await sheet.getByRole("button", { name: /Como foi a daily/ }).click();
  await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(sheet).toContainText("relatou na daily");
  await expect(sheet.getByRole("textbox")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("gestor-operacoes-celular.png"), animations: "disabled" });
  await sheet.getByRole("link", { name: "Rotinas" }).last().click();
  await expect(page).toHaveURL(/\/demo\/action-points/);
  await expect(sheet).toBeHidden();
  await page.evaluate(() => sessionStorage.setItem("symbach:demo:preview-person", "demo-camila"));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/demo");
  await expect(page.getByRole("link", { name: "Seu trabalho" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Agentes" })).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("textbox", { name: "Busca" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gestor de Operações" })).toHaveCount(0);
});
