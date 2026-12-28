import { expect, test, type Page } from "@playwright/test";
import type { DemoState } from "../../src/lib/data/demo/demo-state";
import { enableIndividualEditing } from "./demo-editing-mode";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function readDemo(page: Page): Promise<DemoState> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("directscal:presentation:v1")!));
}

async function createBatch(page: Page, offer: string, title: string, bodies: number, hooks: number) {
  await button(page, "Nova").click();
  const form = page.getByRole("form", { name: "Criar tarefa" });
  for (const [field, value] of [
    ["Tipo de tarefa", "Leva de criativos"], ["Pessoa responsável", "Camila Rocha"], ["Oferta da tarefa", offer],
  ]) {
    await form.getByLabel(field).click();
    await page.getByRole("option", { name: value, exact: true }).click();
  }
  await form.getByLabel("Hooks").fill(String(hooks));
  await form.getByLabel("Bodies").fill(String(bodies));
  await expect(form.getByText(title, { exact: true })).toBeVisible();
  await form.getByRole("button", { name: "Criar tarefa" }).click();
  await expect(button(page, title)).toBeVisible();
  const state = await readDemo(page);
  const batch = state.drCreatedTasks!.find(task => task.title === title)!;
  return { id: batch.id, items: state.drTaskDetails![batch.id].subtasks! };
}

test("Sequência por oferta preserva dez pares após dois envios individuais e repetição da leva", async ({ page }, info) => {
  test.setTimeout(90000);
  await page.goto("/demo/operacoes/esteiras/copywriting");
  await enableIndividualEditing(page);
  const title = "[ATL] [Leva 01]";
  const batch = await createBatch(page, "Atlas Essencial", title, 5, 2);
  const codes = Array.from({ length: 10 }, (_, i) => `ATLAD0${1 + Math.floor(i / 2)}H0${1 + i % 2}`);
  expect(batch.items.map(item => item.title)).toEqual(codes);
  await button(page, title).click();
  const table = page.getByRole("table", { name: "Subtarefas" });
  await expect(table.locator("tbody tr")).toHaveCount(10);
  for (const code of codes.slice(0, 2)) {
    await table.getByRole("button", { name: "Status de " + code }).click();
    await page.getByRole("menuitem", { name: "Concluída", exact: true }).click();
    await expect(button(page, "Status de " + code + ": Concluída")).toBeVisible();
  }
  const videos = async () => (await readDemo(page)).drCreatedTasks!.filter(task => task.pipeline === "video");
  const individual = await videos();
  expect(individual.map(item => item.title)).toEqual(codes.slice(0, 2));
  await page.screenshot({ path: info.outputPath("duas-pecas.png"), animations: "disabled" });
  const dialog = page.getByRole("dialog");
  async function moveBatch(status: string) {
    const select = dialog.getByRole("combobox", { name: /^Status:/ });
    await select.click();
    await page.getByRole("option", { name: status, exact: true }).click();
    await expect(select).toHaveAccessibleName("Status: " + status);
  }
  await moveBatch("Concluída");
  const sent = await videos();
  expect(sent.slice(0, 2)).toEqual(individual);
  expect(sent.slice(2).map(item => item.title)).toEqual(codes.slice(2));
  expect(sent.map(item => item.editingSourceId)).toEqual(batch.items.map(item => batch.id + "~" + item.id));
  expect(new Set(sent.map(item => item.id)).size).toBe(10);
  await moveBatch("Ajuste");
  await moveBatch("Concluída");
  await page.reload();
  await expect(button(page, title)).toBeVisible();
  expect(await videos()).toEqual(sent);
  const next = await createBatch(page, "Atlas Essencial", "[ATL] [Leva 02]", 1, 1);
  expect(next.items.map(item => item.title)).toEqual(["ATLAD06H01"]);
  const other = await createBatch(page, "Horizonte Pro", "[HOR] [Leva 01]", 1, 1);
  expect(other.items.map(item => item.title)).toEqual(["HORAD01H01"]);
});

test("Ads prontos devolve só a segunda edição e conserva o teste após concluir e restaurar", async ({ page }, info) => {
  test.setTimeout(90000);
  const calls: string[] = [];
  await page.route(/\/api\/integrations\/meta|\/configuracoes\/meta-local|graph\.facebook\.com/, route => {
    calls.push(route.request().method());
    return route.abort();
  });
  const base = "/demo/operacoes/esteiras/";
  await page.goto(base + "copywriting");
  await enableIndividualEditing(page);
  const title = "[ATL] [Leva 01]";
  await createBatch(page, "Atlas Essencial", title, 1, 3);
  await button(page, title).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /^Status:/ }).click();
  await page.getByRole("option", { name: "Concluída", exact: true }).click();
  const names = ["ATLAD01H01", "ATLAD01H02", "ATLAD01H03"];
  await expect(button(page, "Status de " + names[1] + ": Concluída")).toBeVisible();
  await page.goto(base + "video");
  async function finish(name: string) {
    await button(page, name).click();
    await dialog.getByRole("combobox", { name: /^Status:/ }).click();
    await page.getByRole("option", { name: "Concluída", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(button(page, name)).toHaveCount(0);
  }
  for (const name of names) await finish(name);
  await page.goto(base + "ads-prontos");
  await button(page, names[1]).click();
  await dialog.getByRole("combobox", { name: /^Status:/ }).click();
  await page.getByRole("option", { name: "Em teste", exact: true }).click();
  await dialog.getByRole("button", { name: "Link Vídeo: vazio" }).click();
  const url = page.getByLabel("Adicionar link em Link Vídeo");
  const material = "https://example.org/material/corte-02";
  await url.fill(material);
  await url.press("Enter");
  await page.keyboard.press("Escape");
  const message = "Conferir o segundo corte antes de revisar";
  await dialog.getByRole("textbox", { name: "Novo comentário" }).fill(message);
  await button(page, "Comentar").click();
  await expect(dialog.getByText(message)).toBeVisible();
  const before = await readDemo(page);
  const pieces = names.map(name => before.drCreatedTasks!.find(task => task.title === name)!);
  const [first, second, third] = pieces;
  const original = before.drTaskDetails![second.id];
  expect(JSON.stringify(original.urls)).toContain(material);
  await button(page, "Devolver para edição").click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(button(page, first.title)).toHaveCount(1);
  await expect(button(page, third.title)).toHaveCount(1);
  await expect(button(page, second.title)).toHaveCount(0);
  const back = await readDemo(page);
  expect(back.drTaskStatuses![second.id]).toBe("Ajuste");
  expect(back.drTaskDetails![second.id].readyAdMovedAt).toBeUndefined();
  for (const id of [first.id, third.id, ...pieces.map(task => task.editingSourceId!)]) {
    expect(back.drTaskStatuses![id]).toBe(before.drTaskStatuses![id]);
    expect(back.drTaskDetails![id]).toEqual(before.drTaskDetails![id]);
  }
  await page.goto(base + "video");
  await finish(second.title);
  await page.goto(base + "ads-prontos");
  await button(page, second.title).click();
  await expect(dialog.getByRole("combobox", { name: "Status: Em teste" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Link Vídeo: .*example.org/ })).toBeVisible();
  await expect(dialog.getByText(message)).toBeVisible();
  await page.getByRole("tab", { name: "Atividade", exact: true }).click();
  await page.screenshot({ path: info.outputPath("historico-ads.png"), animations: "disabled" });
  await button(page, "Fechar tarefa").click();
  await expect(dialog).toHaveCount(0);
  const checkbox = page.getByRole("checkbox", { name: "Selecionar " + third.title, exact: true });
  for (const action of ["Arquivar", "Restaurar"]) {
    if (action === "Restaurar") await page.getByRole("tab", { name: /^Arquivadas/ }).click();
    await checkbox.hover();
    await checkbox.check();
    await button(page, action + " anúncios selecionados").click();
    await expect(button(page, third.title)).toHaveCount(0);
  }
  await page.getByRole("tab", { name: "Todas", exact: true }).click();
  await page.reload();
  for (const name of names) await expect(button(page, name)).toHaveCount(1);
  const final = await readDemo(page);
  expect(final.drCreatedTasks).toEqual(before.drCreatedTasks);
  const revised = final.drTaskDetails![second.id];
  expect(revised.urls).toEqual(original.urls);
  expect(revised.comments).toEqual(original.comments);
  expect(revised.activity?.slice(0, original.activity!.length)).toEqual(original.activity);
  expect(revised.activity?.slice(original.activity!.length).map(entry => entry.move?.to).filter(Boolean))
    .toEqual(["Ajuste", "Concluída"]);
  expect(calls).toEqual([]);
});
