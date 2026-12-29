import { expect, type Page, type TestInfo } from "@playwright/test";

export function costSteps(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true }).click();
  const fill = (name: string, value: string) => page.getByLabel(name, { exact: true }).fill(value);
  const row = (name: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });

  async function choose(name: string, value: string) {
    await page.getByRole("combobox", { name, exact: true }).click();
    await page.getByRole("option", { name: value, exact: true }).click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
  }

  async function openDecember() {
    await page.getByRole("group", { name: "Mês de referência" }).getByRole("button", { name: /de 20/ }).click();
    await choose("Ano de referência", "2026");
    await choose("Mês de referência", "Dezembro");
    await page.getByRole("button", { name: /^(Abrir|Recarregar) mês$/ }).click();
    await expect(button("dezembro de 2026")).toBeEnabled();
  }

  async function capacity(value: string) {
    await page.getByRole("button", { name: /^(Definir horas|Editar capacidade)$/ }).click();
    await fill("Capacidade da equipe (h)", value);
    await button("Aplicar").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  async function save(reason: string) {
    await button("Salvar mês").click();
    await fill("Motivo do registro", reason);
    await button("Confirmar e salvar").click();
  }

  async function sample(info: TestInfo, person: string, product: string, tasks: string[], offer: string, month = "2026-12") {
    await capacity("8");
    await tab("Custos");
    await button("Adicionar custo").click();
    await choose("Colaborador", person);
    await fill("Descrição (opcional)", "Base");
    await fill("Valor mensal (R$)", "800");
    await button("Adicionar").click();
    await expect(row("Base")).toContainText("Remuneração");
    await expect(row("Base")).toContainText(person);
    await button("Adicionar custo").click();
    await choose("Tipo de custo", "Encargos");
    await choose("Colaborador", person);
    await fill("Descrição", "Encargo de teste");
    await fill("Valor mensal (R$)", "160");
    await button("Adicionar").click();
    await expect(row("Encargo de teste")).toContainText("Encargos");
    await expect(row("Encargo de teste")).toContainText(person);
    await tab("Produtos");
    await button("Adicionar pacote").click();
    await choose("Produto", product);
    await fill("Nível", "A");
    await fill("Unidades", "6");
    await fill("CPA por venda (R$)", "140");
    await button("Adicionar").click();
    await tab("Horas");
    for (const task of tasks) {
      await button("Adicionar intervalo").click();
      await choose("Colaborador", person);
      await choose("Tarefa", task);
      await fill("Início", month + "-10T09:00");
      await fill("Fim", month + "-10T13:00");
      await button("Adicionar").click();
    }
    await tab("Rateio");
    await expect(row(offer)).toContainText(/R\$\s*240,00/);
    await expect(row("Trabalho sem oferta")).toContainText(/R\$\s*240,00/);
    await expect(row("Saldo não atribuído")).toContainText(/R\$\s*480,00/);
    await expect(row(offer)).toContainText(/CPA por venda · R\$\s*140,00/);
    await expect(page.getByText("4 h utilizadas de 8 h", { exact: false })).toBeVisible();
    await page.screenshot({ path: info.outputPath("custos.png"), animations: "disabled" });
    await tab("Produtividade");
    await button("Comparar períodos").click();
    await fill("Unidade comparável", "VSL");
    const inputs = page.getByRole("dialog").getByRole("spinbutton");
    for (const [i, value] of [10, 15, 20, 40, 10, 5, 2, 6, 3, 2, 8, 300, 0].entries()) await inputs.nth(i).fill(String(value));
    await fill("Períodos, fontes e limites", "Amostra mensal");
    await button("Aplicar comparação").click();
    await expect(page.getByText("Queda de produtividade")).toBeVisible();
    await expect(page.getByText("Capacidade liberada · 1 h")).toBeVisible();
    await expect(page.getByText(/Saída de caixa · R\$\s*300,00 · Economia realizada informada · R\$\s*0,00/)).toBeVisible();
  }
  return { button, tab, fill, row, choose, openDecember, capacity, save, sample };
}
