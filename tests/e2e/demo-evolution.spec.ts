import { expect, test, type Page } from "@playwright/test";
function actions(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true }).click();
  const pick = async (name: string, option: string) => {
    await page.getByRole("combobox", { name, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  return { button, tab, pick };
}
test.beforeEach(async ({ page }) => {
  await page.goto("/demo/evolucao");
  await expect(page.getByRole("tab", { name: "Resultados" })).toBeVisible();
});
test("referências, comparação mensal e preservação da pesquisa", async ({ page }) => {
  const { tab, pick, button } = actions(page);
  await expect(page.getByText(/O volume cresceu/)).toBeVisible();
  await button("Simular publicação do guia").click();
  await button("Ler como gestora").click();
  await expect(page.getByText("Marina · Copy · Novembro de 2026")).toBeVisible();
  await expect(page.getByText(/Novembro 3,3/)).toBeVisible();
  for (const scenario of [
    "Base zero",
    "Dados ausentes",
    "Amostra diferente",
    "Mudança de equipe",
    "Outro instrumento",
    "Outros grupos",
  ]) {
    await pick("Cenário", scenario);
    await expect(page.getByText(/comparações afetadas/)).toContainText(scenario);
    if (scenario.startsWith("Outro")) await expect(page.getByText(/Sem comparação/)).toBeVisible();
  }
  await tab("Linha de base");
  await button("Registrar Projeção de economia").click();
  await pick("Confiabilidade", "D · Declarado");
  await page.getByLabel("Valor", { exact: true }).fill("12");
  await page.getByLabel("Amostra", { exact: true }).fill("2");
  await page.getByLabel("Fonte", { exact: true }).fill("Estimativa da equipe");
  await page.getByLabel("Limite da leitura").fill("Sem medição posterior");
  await button("Salvar referência").click();
  await expect(page.getByText("12 h estimadas")).toBeVisible();
  await button("Revisar Volume").click();
  await page.getByLabel("Valor", { exact: true }).fill("45");
  await button("Salvar referência").click();
  await expect(page.getByText("45 peças")).toBeVisible();
  await page.reload();
  await button("Revisar Volume").click();
  await expect(page.getByRole("dialog")).toContainText("· 40");
  await expect(page.getByRole("dialog")).toContainText("Ajuste manual · Marina Alves");
  await expect(page.getByRole("dialog")).toContainText("Esteira · conclusões · amostra 40");
  await expect(page.getByRole("dialog")).toContainText("Referência inicial");
  await pick("Confiabilidade", "Indisponível");
  await button("Salvar referência").click();
  await tab("Resultados");
  await expect(page.getByRole("row").filter({ hasText: "Volume" }).first()).toContainText(
    "Dados ausentes",
  );
  await expect(page.getByText("12 h estimadas")).toHaveCount(0);
  await pick("Processo", "Vídeo");
  await expect(page.getByText(/20 peças/).first()).toBeVisible();
});
test("meses da evolução isolam ajustes por processo e preservam a seleção após recarga", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1040 });
  const { button, tab, pick } = actions(page);
  const volume = page.getByRole("row").filter({ has: page.getByRole("cell", { name: "Volume", exact: true }) });
  const revise = async (value: string) => {
    await button("Revisar Volume").click();
    await page.getByLabel("Valor", { exact: true }).fill(value);
    await button("Salvar referência").click();
    await expect(page.getByText(value + " peças", { exact: true })).toBeVisible();
  };
  await tab("Linha de base");
  await revise("45");
  await page.evaluate(() => {
    const key = "directscal:presentation:v1";
    const stored = JSON.parse(localStorage.getItem(key)!);
    delete stored.evolution.references[0].month;
    localStorage.setItem(key, JSON.stringify(stored));
  });
  await page.reload();
  await expect(page.getByText("45 peças", { exact: true })).toBeVisible();
  await pick("Mês de referência", "Setembro");
  await expect(page.getByText("32 peças", { exact: true })).toBeVisible();
  await revise("30");
  await tab("Resultados");
  await pick("Mês de comparação", "Outubro");
  await expect(volume).toContainText("+33,33%");
  await expect(page.getByText(/Setembro sem coleta/)).toBeVisible();
  await expect(page.getByText(/Treinamento de Copy/)).toHaveCount(0);
  await button("Ler como gestora").click();
  await expect(page.getByText("Marina · Copy · Outubro de 2026")).toBeVisible();
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: info.outputPath("meses-copy.png"), animations: "disabled" });
  await pick("Processo", "Vídeo");
  await expect(volume).toContainText("+25%");
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Processo" })).toContainText("Vídeo");
  await expect(page.getByRole("combobox", { name: "Mês de referência" })).toContainText("Setembro");
  await expect(page.getByRole("combobox", { name: "Mês de comparação" })).toContainText("Outubro");
  await expect(volume).toContainText("16 peças");
  await expect(volume).toContainText("20 peças");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: info.outputPath("meses-video.png"), animations: "disabled" });
  await pick("Mês de comparação", "Setembro");
  await expect(page.getByText("Selecione um mês posterior à referência.")).toBeVisible();
  await pick("Ano de comparação", "2027");
  await expect(page.getByText(/Sem dados para essa comparação/)).toBeVisible();
  await expect(volume).toHaveCount(0);
  await tab("Linha de base");
  await pick("Processo", "Copy");
  await expect(page.getByText("30 peças", { exact: true })).toBeVisible();
  await pick("Mês de referência", "Outubro");
  await button("Revisar Volume").click();
  const history = page.getByRole("dialog");
  await expect(history).toContainText("· 45");
  await expect(history).toContainText("· 40");
  await expect(history).not.toContainText("· 30");
});
test("intervenções respeitam evidência e empresa", async ({ page }) => {
  const { tab, pick, button } = actions(page);
  await tab("Intervenções");
  await button("Rejeitar").click();
  await expect(page.getByText("Rejeitada")).toBeVisible();
  const editorial = page.getByRole("region", { name: "Fluxo editorial" });
  await expect(editorial).toHaveCount(0);
  await pick("Intervenção", "Matriz RACI");
  await button("Aprovar").click();
  await expect(page.getByRole("cell", { name: "Aprovada", exact: true })).toBeVisible();
  await button("Preparar proposta").click();
  await expect(editorial).toContainText("PASSAGEM-11");
  await expect(editorial).toContainText("RACI-1");
  await expect(editorial).not.toContainText("CP-12");
  await pick("Intervenção", "SOP de passagem");
  await expect(editorial).toHaveCount(0);
  await pick("Intervenção", "Matriz RACI");
  await pick("Empresa", "Lumen Health");
  await expect(editorial).toHaveCount(0);
  await pick("Empresa", "Vertex Logistics");
  await button("Aprovar proposta e gerar rascunho").click();
  await expect(editorial).toContainText("um único responsável pelo aceite");
  await page.reload();
  await tab("Intervenções");
  await expect(editorial).toContainText("um único responsável pelo aceite");
  await expect(editorial).toContainText("6 de 20 briefings");
  await button("Revogar aprovação").click();
  await expect(editorial).toHaveCount(0);
  await expect(page.getByText("Revogada")).toBeVisible();
  await button("Aprovar").click();
  await button("Preparar proposta").click();
  await button("Pedir esclarecimento").click();
  await expect(editorial).toHaveCount(0);
  await pick("Vulnerabilidade", "Responsabilidade indefinida");
  await expect(page.getByText("Recomendação · Matriz RACI")).toBeVisible();
  await pick("Vulnerabilidade", "Falta de recursos");
  await expect(page.getByText(/Um SOP não/)).toBeVisible();
  await pick("Vulnerabilidade", "Relato isolado");
  await expect(button("Aprovar")).toHaveCount(0);
  await button("Pedir esclarecimento").click();
  await expect(page.getByText("Esclarecimento solicitado")).toBeVisible();
  await pick("Empresa", "Lumen Health");
  await expect(page.getByText(/Sem acesso às evidências/)).toBeVisible();
  await expect(page.getByText(/CP-04/)).toHaveCount(0);
});
test("intervenções distinguem recomendação, escolha e aprovação nos quatro casos", async ({ page }, info) => {
  const { tab, button, pick } = actions(page);
  await page.setViewportSize({ width: 1440, height: 1060 });
  await tab("Intervenções");
  const shot = (name: string) =>
    page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
  const choice = page.getByRole("combobox", { name: "Intervenção", exact: true });
  const editorial = page.getByRole("region", { name: "Fluxo editorial" });
  await expect(page.getByText("Método em análise")).toBeVisible();
  await expect(page.getByText("Método aprovado")).toHaveCount(0);
  await expect(page.getByText(/Aprovar SOP de passagem permite/)).toBeVisible();
  await expect(page.getByText(/95% em 30 dias/)).toBeVisible();
  await shot("decisao-sop");
  await pick("Intervenção", "Matriz RACI");
  await expect(page.getByText(/Aprovar Matriz RACI permite/)).toBeVisible();
  await expect(page.getByText(/95% em 30 dias/)).toHaveCount(0);
  await button("Rejeitar").click();
  await expect(page.getByRole("row").filter({ hasText: "Rejeitada" })).toContainText("Matriz RACI");
  await expect(editorial).toHaveCount(0);
  await shot("decisao-troca");
  await pick("Vulnerabilidade", "Responsabilidade indefinida");
  await expect(page.getByText(/100% dos lotes com aprovador/)).toBeVisible();
  await button("Aprovar").click();
  await expect(page.getByText("Método aprovado")).toBeVisible();
  await button("Preparar proposta").click();
  await expect(editorial).toContainText("ACEITE-11");
  await expect(editorial).toContainText("RACI-1");
  await expect(editorial).not.toContainText("Ata 07");
  await shot("decisao-papeis");
  await page.emulateMedia({ colorScheme: "dark" });
  await pick("Vulnerabilidade", "Falta de recursos");
  await expect(editorial).toHaveCount(0);
  await expect(choice).toContainText("Plano de capacidade");
  await choice.click();
  await expect(page.getByRole("option", { name: "Matriz RACI" })).toBeVisible();
  await expect(page.getByRole("option", { name: "SOP de passagem" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("Aprovar").click();
  await button("Preparar proposta").click();
  await button("Aprovar proposta e gerar rascunho").click();
  await expect(editorial).toContainText("CARGA-11");
  await expect(editorial).toContainText("CAP-1");
  await expect(editorial).toContainText("Reagende o excedente");
  await expect(editorial).not.toContainText("VD-09");
  await expect(button("Publicar")).toHaveCount(0);
  await shot("decisao-capacidade");
  await pick("Vulnerabilidade", "Relato isolado");
  await expect(choice).toHaveCount(0);
  await expect(button("Rejeitar")).toHaveCount(0);
  await expect(button("Aprovar")).toHaveCount(0);
  await button("Pedir esclarecimento").click();
  await expect(page.getByRole("cell", { name: "Esclarecimento solicitado" })).toBeVisible();
  await expect(editorial).toHaveCount(0);
  await shot("decisao-relato");
  await pick("Vulnerabilidade", "Falta de recursos");
  await expect(editorial).toContainText("CAP-1");
  await pick("Empresa", "Lumen Health");
  await expect(editorial).toHaveCount(0);
  await expect(page.getByRole("cell")).toHaveCount(0);
});

test("intervenções exigem a evidência e a revisão da mesma decisão para avançar", async ({ page }, info) => {
  const { tab, button } = actions(page);
  await tab("Intervenções");
  const editorial = page.getByRole("region", { name: "Fluxo editorial" });
  for (const change of ["revisão", "evidência", "legado"]) {
    await button("Aprovar").click();
    await button("Preparar proposta").click();
    await expect(editorial).toContainText("SOP-1");
    await page.evaluate((change) => {
      const key = "directscal:presentation:v1";
      const stored = JSON.parse(localStorage.getItem(key)!);
      const decision = stored.evolution.decisions[0];
      if (change === "revisão") decision.approval.decisionId = crypto.randomUUID();
      if (change === "evidência") decision.record.evidence = "Amostra anterior";
      if (change === "legado") delete decision.record;
      localStorage.setItem(key, JSON.stringify(stored));
    }, change);
    await page.reload();
    await expect(page.getByRole("cell", { name: "Aprovada", exact: true }).first()).toBeVisible();
    await expect(editorial).toHaveCount(0);
    await expect(page.getByText(/Revise a evidência/)).toBeVisible();
    await expect(button("Aprovar")).toBeVisible();
  }
  await expect(page.getByText("Sem registro da evidência")).toBeVisible();
  await page.screenshot({ path: info.outputPath("decisao-anterior.png"), animations: "disabled" });
  await button("Aprovar").click();
  await expect(button("Preparar proposta")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Aprovada", exact: true })).toHaveCount(4);
});

test("entrega incerta preserva a versão e aguarda confirmação sem reenvio", async ({ page }) => {
  const { tab, button, pick } = actions(page);
  await tab("Resumos");
  await button("Agendar resumo").click();
  const version = page.getByText(/^Versão de /);
  const original = (await version.innerText()).split(" · ")[0];
  await button("Simular entrega incerta").click();
  await expect(version).toContainText("Incerto");
  await page.reload();
  await tab("Resumos");
  await expect(version).toContainText("Incerto");
  await expect(version).toContainText(original);
  for (const action of [
    "Simular entrega",
    "Agendar resumo",
    "Tentar novamente",
    "Ler como gestora",
    "Perguntar",
  ])
    await expect(button(action)).toHaveCount(0);
  await pick("Fuso", "UTC");
  await expect(button("Agendar resumo")).toBeVisible();
  await pick("Fuso", "America/Sao_Paulo");
  await button("Revogar acesso").click();
  const confirm = button("Simular confirmação do recebimento");
  await expect(confirm).toHaveCount(0);
  await expect(version).toHaveCount(0);
  await button("Restaurar acesso").click();
  await confirm.click();
  await expect(version).toContainText("Entregue");
  await expect(version).toContainText(original);
  await button("Ler como gestora").click();
  await expect(button("Perguntar")).toBeVisible();
  await expect(confirm).toHaveCount(0);
});
test("resumo congelado, fuso, autorização e leitura", async ({ page }) => {
  const { tab, pick, button } = actions(page);
  await tab("Resumos");
  await expect(page.getByText(/14 peças em/)).toBeVisible();
  await pick("Período", "2026-11-15");
  await expect(page.getByText(/Sem registros no período/)).toBeVisible();
  await pick("Período", "2026-11");
  await pick("Fuso", "UTC");
  await expect(page.getByText(/17 peças em/)).toBeVisible();
  await button("Agendar resumo").click();
  await button("Revogar acesso").click();
  await expect(button("Simular entrega")).toHaveCount(0);
  await button("Restaurar acesso").click();
  await button("Simular entrega").click();
  await button("Tentar novamente").click();
  await expect(page.getByText(/Nenhuma cópia/)).toBeVisible();
  await button("Ler como gestora").click();
  await expect(page.getByText(/Nenhuma cópia/)).toHaveCount(0);
  await expect(page.getByRole("row")).toHaveCount(8);
  await page.getByPlaceholder("Quais foram os bloqueios?").fill("bloqueios");
  await button("Perguntar").click();
  await expect(page.getByText(/VD-23 ·/)).toBeVisible();
  await page.getByPlaceholder("Quais foram os bloqueios?").fill("salário");
  await button("Perguntar").click();
  await expect(page.getByText(/Sem evidência autorizada/)).toBeVisible();
  await button("Revogar acesso").click();
  await expect(button("Perguntar")).toHaveCount(0);
  await tab("Resultados");
  await expect(page.getByText(/Acesso do gestor revogado/)).toBeVisible();
});
async function simulateMissingReceipt(page: Page) {
  const { button } = actions(page);
  for (let step = 0; step < 2; step++) {
    await button("Permitir uma vez").click();
    await button("Executar uma vez").click();
  }
  await button("Permitir uma vez").click();
  await button("Simular perda de confirmação").click();
}
test("briefing sem recibo exige conciliação sem repetir custo nem ação", async ({ page }) => {
  const { tab, button } = actions(page);
  await tab("Aprovações");
  await simulateMissingReceipt(page);
  const cost = page.getByText(/4 de 5 créditos utilizados · 3 tentativas/);
  const confirm = button("Simular recebimento do briefing");
  const receipt = await page.getByText(/Tentativa 3 · 2 créditos/).innerText();
  await expect(cost).toBeVisible();
  await button("Interromper").click();
  await expect(confirm).toBeDisabled();
  await page.reload();
  await expect(confirm).toBeDisabled();
  await button("Retomar").click();
  await expect(button("Executar uma vez")).toHaveCount(0);
  await expect(button("Permitir uma vez")).toHaveCount(0);
  await button("Revogar acesso").click();
  await expect(confirm).toBeDisabled();
  await button("Restaurar acesso").click();
  await confirm.click();
  await expect(cost).toBeVisible();
  await expect(page.getByText(receipt, { exact: true })).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByText(/Horizonte Pro · Concluído/)).toBeVisible();
  await button("Novo objetivo").click();
  await simulateMissingReceipt(page);
  await button("Cancelar objetivo").click();
  await expect(confirm).toHaveCount(0);
  await expect(button("Permitir uma vez")).toHaveCount(0);
});
test("autorização única, retomada, orçamento e cancelamento", async ({ page }) => {
  const { tab, pick, button } = actions(page);
  await tab("Aprovações");
  const allow = button("Permitir uma vez");
  const run = button("Executar uma vez");
  await allow.click();
  await pick("Oferta", "Atlas");
  await expect(run).toHaveCount(0);
  await button("Negar").click();
  await button("Retomar").click();
  await allow.click();
  await run.click();
  await button("Consultar ata").click();
  await expect(page.getByText(/Ata 18/)).toBeVisible();
  await button("Interromper").click();
  await expect(button("Retomar")).toBeVisible();
  await page.reload();
  await button("Retomar").click();
  await expect(page.getByText(/Proposta · Preparar briefing de Atlas/)).toBeVisible();
  await pick("Orçamento", "1 crédito");
  await expect(allow).toBeDisabled();
  await pick("Orçamento", "5 créditos");
  await allow.click();
  await button("Revogar acesso").click();
  await expect(run).toHaveCount(0);
  await button("Restaurar acesso").click();
  await pick("Validade", "5 segundos");
  await allow.click();
  await expect(run).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.now() + 10000));
  await run.click();
  await expect(page.getByText("Autorização expirada")).toBeVisible();
  await allow.click();
  await run.click();
  await allow.click();
  await pick("Destinatário", "Rafael · Vídeo");
  await expect(run).toHaveCount(0);
  await allow.click();
  await run.click();
  await expect(page.getByText(/Atlas · Concluído/)).toBeVisible();
  await button("Novo objetivo").click();
  await button("Cancelar objetivo").click();
  await expect(allow).toHaveCount(0);
});
test("reinício limpa decisões e a prévia restringe o acesso", async ({ page }) => {
  const { button } = actions(page);
  await button("Simular publicação do guia").click();
  await expect(button("Simulação registrada")).toBeVisible();
  await button("Demo").click();
  await page.getByRole("menuitem", { name: "Reiniciar demo" }).click();
  await button("Reiniciar demo").click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.getByRole("link", { name: "Evolução empresarial" }).click();
  await expect(button("Simular publicação do guia")).toBeEnabled();
  await page.evaluate(() => sessionStorage.setItem("symbach:demo:preview-person", "visitor"));
  await page.reload();
  await expect(page.getByText(/Área restrita ao dono/)).toBeVisible();
  await expect(button("Simular publicação do guia")).toHaveCount(0);
});
for (const colorScheme of ["light", "dark"] as const)
  test("interface " + colorScheme, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1120 });
    await page.emulateMedia({ colorScheme });
    const { tab } = actions(page);
    for (const title of ["Resultados", "Linha de base", "Intervenções", "Resumos", "Aprovações"]) {
      await tab(title);
      await expect(page.getByRole("tabpanel", { name: title })).toBeVisible();
      await expect(page.getByRole("tab", { name: title, exact: true })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      if (title === "Intervenções") {
        await actions(page).button("Aprovar").click();
        await actions(page).button("Preparar proposta").click();
      }
      if (title === "Resumos") {
        await actions(page).button("Agendar resumo").click();
        await actions(page).button("Simular entrega incerta").click();
      }
      if (title === "Aprovações") await simulateMissingReceipt(page);
      await page.screenshot({
        animations: "disabled",
        path: testInfo.outputPath(title + "-" + colorScheme + ".png"),
      });
    }
  });

test("aprovação em outra aba não permite executar a proposta anterior", async ({
  page,
  context,
}, info) => {
  const { tab, button, pick } = actions(page);
  await tab("Aprovações");
  for (let i = 0; i < 2; i++) {
    await button("Permitir uma vez").click();
    await button("Executar uma vez").click();
  }
  await button("Permitir uma vez").click();
  await expect(button("Executar uma vez")).toBeVisible();
  const stale = await context.newPage();
  try {
    await stale.addInitScript(() =>
      window.addEventListener("storage", (event) => event.stopImmediatePropagation()),
    );
    await stale.emulateMedia({ colorScheme: "dark" });
    await stale.goto("/demo/evolucao?secao=aprovacoes");
    const previous = actions(stale).button("Executar uma vez");
    await expect(previous).toBeVisible();
    await pick("Destinatário", "Rafael · Vídeo");
    await button("Permitir uma vez").click();
    await expect(button("Executar uma vez")).toBeVisible();
    await expect(
      stale.getByText(/Proposta · Enviar briefing de Horizonte Pro para Marina/),
    ).toBeVisible();
    await previous.click();
    await expect(stale.getByRole("alert").filter({ hasText: "O plano mudou em outra aba" })).toBeVisible(
      { timeout: 4500 },
    );
    await expect(
      stale.getByText(/Proposta · Enviar briefing de Horizonte Pro para Rafael/),
    ).toBeVisible();
    await expect(stale.getByText(/2 de 5 créditos utilizados · 2 tentativas/)).toBeVisible();
    await stale.screenshot({
      path: info.outputPath("aprovacao-desatualizada.png"),
      animations: "disabled",
    });
    await page.reload();
    await expect(button("Executar uma vez")).toBeVisible();
    await button("Executar uma vez").click();
    await expect(page.getByText(/4 de 5 créditos utilizados · 3 tentativas/)).toBeVisible();
    await expect(
      page.getByText(/Enviar briefing de Horizonte Pro para Rafael · Vídeo · execução simulada/),
    ).toHaveCount(1);
    await expect(page.getByText(/para Marina · Copy · execução simulada/)).toHaveCount(0);
  } finally {
    await stale.close();
  }
});

test("orçamento do plano preserva o gasto e o histórico da autorização", async ({ page }, info) => {
  const { tab, button } = actions(page);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.emulateMedia({ colorScheme: "light" });
  await tab("Aprovações");
  for (let i = 0; i < 2; i++) {
    await button("Permitir uma vez").click();
    await button("Executar uma vez").click();
  }
  await expect(page.getByText(/2 de 5 créditos utilizados · 2 tentativas/)).toBeVisible();
  await page.getByRole("combobox", { name: "Orçamento" }).click();
  await expect(page.getByRole("option", { name: "5 créditos" })).toBeVisible();
  await expect(page.getByRole("option", { name: "1 crédito", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("Permitir uma vez").click();
  const approval = page.getByRole("cell", {
    name: /Permitida uma vez · Enviar briefing de Horizonte Pro para Marina · Copy · Limite de 2 créditos · Válida até .*\(Brasília\)/,
  });
  await expect(approval).toHaveCount(1);
  const original = await approval.innerText();
  await button("Revogar autorização").click();
  await expect(button("Executar uma vez")).toHaveCount(0);
  await page.reload();
  await expect(approval).toHaveText(original);
  await expect(page.getByText(/2 de 5 créditos utilizados · 2 tentativas/)).toBeVisible();
  await expect(button("Permitir uma vez")).toBeEnabled();
  await page.screenshot({ path: info.outputPath("historico-autorizacao.png"), animations: "disabled" });
});

test("revogação do plano continua após cancelamento e novo objetivo", async ({ page }, info) => {
  const { tab, button } = actions(page);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ colorScheme: "light" });
  await tab("Aprovações");
  await button("Permitir uma vez").click();
  await button("Executar uma vez").click();
  await button("Revogar acesso").click();
  await expect(button("Restaurar acesso")).toBeVisible();
  await button("Cancelar objetivo").click();
  await button("Novo objetivo").click();
  await expect(page.getByText(/0 de 5 créditos utilizados · 0 tentativas/)).toBeVisible();
  await expect(button("Permitir uma vez")).toBeDisabled();
  await expect(button("Consultar ata")).toHaveCount(0);
  await page.reload();
  await expect(button("Permitir uma vez")).toBeDisabled();
  await expect(button("Executar uma vez")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("objetivo-revogado.png"), animations: "disabled" });
  await button("Restaurar acesso").click();
  await expect(button("Permitir uma vez")).toBeEnabled();
  await expect(button("Executar uma vez")).toHaveCount(0);
  await button("Permitir uma vez").click();
  await button("Executar uma vez").click();
  await expect(page.getByText(/1 de 5 créditos utilizados · 1 tentativa/)).toBeVisible();
});

test("revogação do plano impede consultar a ata em aba desatualizada", async ({ page, context }, info) => {
  const { tab, button } = actions(page);
  await tab("Aprovações");
  await button("Permitir uma vez").click();
  await button("Executar uma vez").click();
  await expect(button("Consultar ata")).toBeVisible();
  const stale = await context.newPage();
  try {
    await stale.setViewportSize({ width: 1440, height: 960 });
    await stale.emulateMedia({ colorScheme: "dark" });
    await stale.addInitScript(() => window.addEventListener("storage", e => e.stopImmediatePropagation()));
    await stale.goto("/demo/evolucao?secao=aprovacoes");
    const old = actions(stale);
    await expect(old.button("Consultar ata")).toBeVisible();
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await old.button("Consultar ata").click();
    await expect(old.button("Restaurar acesso")).toBeVisible();
    await expect(stale.getByText(/Ata 12/)).toHaveCount(0);
    await expect(old.button("Consultar ata")).toHaveCount(0);
    await expect(stale.getByText(/1 de 5 créditos utilizados · 1 tentativa/)).toBeVisible();
    await stale.screenshot({ path: info.outputPath("ata-revogada.png"), animations: "disabled" });
    await button("Restaurar acesso").click();
    await expect(button("Consultar ata")).toBeVisible();
    await old.tab("Resultados");
    await old.tab("Aprovações");
    await expect(stale.getByText(/Ata 12/)).toHaveCount(0);
    await old.button("Consultar ata").click();
    await expect(stale.getByText(/Ata 12/)).toBeVisible();
  } finally { await stale.close(); }
});

async function holdApprovalWrites(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((acquired) => {
        void navigator.locks.request(
          "directscal:presentation:v1:publications",
          () =>
            new Promise<void>((release) => {
              window.addEventListener("release-plan", () => release(), { once: true });
              acquired();
            }),
        );
      }),
  );
  return () => page.evaluate(() => window.dispatchEvent(new Event("release-plan")));
}

test("duas abas consomem apenas uma autorização e uma tentativa", async ({ page, context }) => {
  const { tab, button } = actions(page);
  await tab("Aprovações");
  await button("Permitir uma vez").click();
  await expect(button("Executar uma vez")).toBeVisible();
  const other = await context.newPage();
  try {
    await other.goto("/demo/evolucao?secao=aprovacoes");
    await expect(actions(other).button("Executar uma vez")).toBeVisible();
    const release = await holdApprovalWrites(page);
    try {
      await Promise.all([page, other].map((p) => actions(p).button("Executar uma vez").click()));
    } finally {
      await release();
    }
    for (const p of [page, other]) {
      await expect(p.getByText(/1 de 5 créditos utilizados · 1 tentativa/)).toBeVisible();
      await expect(p.getByText(/Consultar a ata de Horizonte Pro · execução simulada/)).toHaveCount(1);
      await expect(actions(p).button("Executar uma vez")).toHaveCount(0);
    }
    await page.reload();
    await expect(page.getByText(/1 de 5 créditos utilizados · 1 tentativa/)).toBeVisible();
  } finally {
    await other.close();
  }
});

test("validade expira na tela e também enquanto a ação aguarda gravação", async ({ page }, info) => {
  const { tab, button, pick } = actions(page);
  await page.emulateMedia({ colorScheme: "light" });
  await tab("Aprovações");
  await pick("Validade", "5 segundos");
  await button("Permitir uma vez").click();
  await expect(button("Executar uma vez")).toBeVisible();
  await expect(page.getByText("Autorização expirada", { exact: false })).toBeVisible({ timeout: 10000 });
  await expect(button("Executar uma vez")).toHaveCount(0);
  await expect(page.getByText(/0 de 5 créditos utilizados · 0 tentativas/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("aprovacao-expirada.png"), animations: "disabled" });
  await pick("Validade", "5 minutos");
  await button("Permitir uma vez").click();
  await expect(button("Executar uma vez")).toBeVisible();
  const release = await holdApprovalWrites(page);
  try {
    await button("Executar uma vez").click();
    await page.clock.setFixedTime(new Date(Date.now() + 310000));
  } finally {
    await release();
  }
  await expect(page.getByText("Autorização expirada", { exact: true })).toBeVisible();
  await expect(page.getByText(/0 de 5 créditos utilizados · 1 tentativa/)).toBeVisible();
  await expect(button("Executar uma vez")).toHaveCount(0);
});

test("a validade começa no clique e a revogação não retira o acesso", async ({ page }) => {
  const { tab, button, pick } = actions(page);
  await tab("Aprovações");
  await pick("Validade", "5 segundos");
  const release = await holdApprovalWrites(page);
  try {
    await button("Permitir uma vez").click();
    await page.clock.setFixedTime(new Date(Date.now() + 10000));
  } finally {
    await release();
  }
  await expect(page.getByText(/Autorização expirada/)).toBeVisible();
  await expect(button("Executar uma vez")).toHaveCount(0);
  await expect(page.getByText(/0 de 5 créditos utilizados · 0 tentativas/)).toBeVisible();
  await button("Permitir uma vez").click();
  await button("Revogar autorização").click();
  await expect(button("Permitir uma vez")).toBeEnabled();
  await expect(button("Revogar acesso")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Autorização revogada · Consultar a ata/)).toHaveCount(1);
  await expect(button("Executar uma vez")).toHaveCount(0);
  await expect(button("Permitir uma vez")).toBeEnabled();
});

test("linha de base protege o ajuste anterior entre duas abas", async ({ page, context }, info) => {
  await actions(page).tab("Linha de base");
  await actions(page).button("Revisar Volume").click();
  const stale = await context.newPage();
  try {
    await stale.emulateMedia({ colorScheme: "dark" });
    await stale.goto("/demo/evolucao?secao=referencias");
    const { button, pick } = actions(stale);
    await button("Revisar Volume").click();
    const value = stale.getByLabel("Valor", { exact: true });
    await value.fill("52");
    await pick("Confiabilidade", "Indisponível");
    await expect(value).toBeHidden();
    await pick("Confiabilidade", "B · Reconstruído");
    await expect(value).toHaveValue("52");
    await page.getByLabel("Valor", { exact: true }).fill("49");
    await actions(page).button("Salvar referência").click();
    await expect(page.getByText("49 peças")).toBeVisible();
    await button("Salvar referência").click();
    await expect(stale.getByRole("alert").filter({ hasText: "A referência mudou" })).toBeVisible();
    await expect(value).toHaveValue("52");
    await stale.screenshot({ path: info.outputPath("referencia-conflito.png"), animations: "disabled" });
    await stale.keyboard.press("Escape");
    await button("Revisar Volume").click();
    await expect(value).toHaveValue("49");
    await expect(stale.getByText(/A referência mudou/)).toHaveCount(0);
    await stale.reload();
    await expect(stale.getByText("49 peças")).toBeVisible();
    await expect(stale.getByText("52 peças")).toHaveCount(0);
  } finally {
    await stale.close();
  }
});

test("linha de base preserva autoria ao renomear o perfil e abrir revisões antigas", async ({
  page,
}, info) => {
  test.setTimeout(65000);
  const { button, tab } = actions(page);
  await tab("Linha de base");
  const revise = async (value: string) => {
    await button("Revisar Volume").click();
    await page.getByLabel("Valor", { exact: true }).fill(value);
    await button("Salvar referência").click();
    await expect(page.getByText(value + " peças", { exact: true })).toBeVisible();
  };
  await revise("41");
  await revise("42");
  await page.goto("/demo/perfil");
  await page.locator("#profile-name").fill("Clara Teste");
  await button("Salvar alterações").click();
  await expect(page.getByText("Alterações salvas.", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const key = "directscal:presentation:v1";
    const stored = JSON.parse(localStorage.getItem(key)!);
    delete stored.evolution.references[0].author;
    delete stored.evolution.references[0].revision;
    localStorage.setItem(key, JSON.stringify(stored));
  });
  await page.goto("/demo/evolucao?secao=referencias");
  await revise("43");
  await page.reload();
  await button("Revisar Volume").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    /43.*Clara Teste.*42.*Marina Alves.*41.*Autoria não registrada.*40.*Referência inicial/,
  );
  await page.screenshot({ path: info.outputPath("referencia-autoria.png"), animations: "disabled" });
});

test("intervenções recusam aprovação antiga após rejeição e preservam a evidência", async ({
  page,
  context,
}, info) => {
  test.setTimeout(75000);
  const { tab, button, pick } = actions(page);
  await tab("Intervenções");
  const stale = await context.newPage();
  try {
    for (const screen of [page, stale]) await screen.setViewportSize({ width: 1440, height: 1120 });
    await stale.addInitScript(() =>
      window.addEventListener("storage", (event) => event.stopImmediatePropagation()),
    );
    await stale.goto("/demo/evolucao?secao=intervencoes");
    const previous = actions(stale);
    await previous.pick("Intervenção", "Matriz RACI");
    await button("Rejeitar").click();
    await expect(page.getByRole("cell", { name: "Rejeitada" })).toBeVisible();
    await previous.button("Aprovar").click();
    await page.reload();
    await expect(page.getByRole("cell", { name: "Rejeitada" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Aprovada" })).toHaveCount(0);
    await expect(stale.getByRole("alert").filter({ hasText: "A decisão mudou" })).toBeVisible();
    await expect(previous.button("Preparar proposta")).toHaveCount(0);
    await page.getByText("Ver evidência", { exact: true }).click();
    await expect(page.locator("details[open]")).toContainText("6 de 20 briefings");
    await expect(page.locator("details[open]")).toContainText("Marina Alves");
    await page.screenshot({ path: info.outputPath("intervencao-historico.png"), animations: "disabled" });
    await pick("Empresa", "Lumen Health");
    await expect(page.getByText("Ver evidência", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/CP-12/)).toHaveCount(0);
    await pick("Empresa", "Vertex Logistics");
    await button("Aprovar").click();
    await expect(button("Preparar proposta")).toBeVisible();
    await stale.reload();
    await expect(previous.button("Preparar proposta")).toBeVisible();
    await button("Preparar proposta").click();
    const editorial = page.getByRole("region", { name: "Fluxo editorial" });
    await expect(editorial).toContainText("6 de 20 briefings");
    await expect(editorial).not.toContainText("CP-12");
    await expect(editorial).not.toContainText("Marina Alves");
    await previous.button("Preparar proposta").click();
    await expect(stale.getByRole("alert").filter({ hasText: "A decisão mudou" })).toBeVisible();
    await expect(previous.button("Aprovar proposta e gerar rascunho")).toBeVisible();
    await stale.reload();
    await expect(previous.button("Aprovar proposta e gerar rascunho")).toBeVisible();
    await button("Revogar aprovação").click();
    await expect(page.getByText("Revogada", { exact: true })).toBeVisible();
    await stale.emulateMedia({ colorScheme: "dark" });
    await previous.button("Aprovar proposta e gerar rascunho").click();
    await expect(stale.getByRole("alert").filter({ hasText: "A decisão mudou" })).toBeVisible();
    await expect(stale.getByRole("region", { name: "Fluxo editorial" })).toHaveCount(0);
    await stale.screenshot({ path: info.outputPath("intervencao-revogada.png"), animations: "disabled" });
    await pick("Vulnerabilidade", "Responsabilidade indefinida");
    await button("Rejeitar").click();
    await expect(page.getByRole("cell", { name: "Rejeitada" })).toBeVisible();
    await previous.button("Pedir esclarecimento").click();
    await expect(stale.getByRole("cell", { name: "Esclarecimento solicitado" })).toBeVisible();
    await expect(stale.getByRole("alert").filter({ hasText: "A decisão mudou" })).toHaveCount(0);
    await previous.pick("Vulnerabilidade", "Responsabilidade indefinida");
    await expect(stale.getByRole("cell", { name: "Rejeitada" })).toBeVisible();
    await expect(stale.getByRole("cell", { name: "Esclarecimento solicitado" })).toHaveCount(0);
  } finally {
    await stale.close();
  }
});

async function delayedReports(page: Page) {
  const stale = await page.context().newPage();
  await stale.addInitScript(() =>
    window.addEventListener("storage", (event) => event.stopImmediatePropagation()),
  );
  await stale.goto("/demo/evolucao?secao=resumos");
  await expect(actions(stale).button("Revogar acesso")).toBeVisible();
  return stale;
}

test("resumos não restauram acesso ao repetir a revogação em outra aba", async ({ page }) => {
  test.setTimeout(65000);
  const { button, tab } = actions(page);
  await tab("Resumos");
  await button("Agendar resumo").click();
  await expect(button("Simular entrega")).toBeVisible();
  const stale = await delayedReports(page);
  try {
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await actions(stale).button("Revogar acesso").click();
    await expect(actions(stale).button("Restaurar acesso")).toBeVisible({ timeout: 3500 });
    await page.reload();
    await expect(button("Restaurar acesso")).toBeVisible();
    await expect(button("Simular entrega")).toHaveCount(0);
    await button("Restaurar acesso").click();
    await expect(button("Simular entrega")).toBeVisible();
  } finally {
    await stale.close();
  }
});

test("resumos revalidam o acesso antes de responder na aba antiga", async ({ page }, info) => {
  const { button, tab } = actions(page);
  await tab("Resumos");
  for (const label of ["Agendar resumo", "Simular entrega", "Ler como gestora"]) await button(label).click();
  await expect(button("Perguntar")).toBeVisible();
  const stale = await delayedReports(page);
  try {
    await stale.emulateMedia({ colorScheme: "dark" });
    await stale.getByLabel("Pergunta sobre o período").fill("Quais foram os bloqueios?");
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await actions(stale).button("Perguntar").click();
    await expect(stale.getByRole("alert").filter({ hasText: "Acesso revogado" })).toBeVisible({
      timeout: 3500,
    });
    await expect(stale.getByText(/VD-23/)).toHaveCount(0);
    await expect(stale.getByRole("table")).toHaveCount(0);
    await stale.screenshot({ path: info.outputPath("resumo-revogado.png"), animations: "disabled" });
    await actions(stale).tab("Resultados");
    await expect(stale.getByText(/Acesso do gestor revogado/)).toBeVisible();
  } finally {
    await stale.close();
  }
});

test("resumos distinguem dados ausentes e limitam perguntas às fontes da versão", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1020 });
  await page.emulateMedia({ colorScheme: "light" });
  const { tab, pick, button } = actions(page);
  await tab("Resumos");
  await pick("Período", "2026-12-01");
  await expect(page.getByText(/Fonte indisponível/)).toBeVisible();
  await expect(button("Agendar resumo")).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await pick("Período", "2026-11-15");
  await expect(page.getByText(/Sem registros no período/)).toBeVisible();
  await pick("Período", "2026-11-09");
  await expect(page.getByText(/Volume indisponível/)).toBeVisible();
  await expect(page.getByText(/0 peças em/)).toHaveCount(0);
  await expect(page.getByText(/Agenda aprovada · Diária/)).toBeVisible();
  const open = async () => {
    for (const label of ["Agendar resumo", "Simular entrega", "Ler como gestora"])
      await button(label).click();
  };
  const ask = async (text: string) => {
    await page.getByLabel("Pergunta sobre o período").fill(text);
    await button("Perguntar").click();
  };
  const answer = page.getByRole("tabpanel", { name: "Resumos" }).getByRole("status");
  await open();
  await ask("Quais foram os bloqueios?");
  await expect(answer).toContainText("VD-23");
  await expect(answer).not.toContainText("VD-25");
  await ask("Quais foram as entregas parciais?");
  await expect(answer).toContainText(/1 relato parcial.*exclui relatos parciais.*CP-22/);
  await expect(answer).not.toContainText(/RT-21|VD-23/);
  await ask("Quais rotinas ficaram sem resposta?");
  await expect(answer).toContainText(/1 rotina sem resposta.*RT-21.*Execução desconhecida/);
  await expect(answer).not.toContainText(/CP-22|VD-23/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: info.outputPath("resumo-rotinas.png"), animations: "disabled", fullPage: true });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveClass(/light/);
  for (const question of [
    "rotinas sem resposta da outra empresa",
    "houve relatos parciais ontem?",
    "VD-25",
    "volume",
    "volume da Lumen Health",
    "bloqueios da diretoria",
    "salário de VD-23",
  ]) {
    await ask(question);
    await expect(answer).toContainText("Sem evidência autorizada");
  }
  await ask("vd-23");
  await expect(answer).toContainText("falta de referência visual");
  await pick("Período", "2026-11");
  await expect(page.getByText(/Hipótese de recorrência/)).toBeVisible();
  await open();
  await ask("Quantos bloqueios houve?");
  await expect(answer).toContainText(/2 bloqueios relatados.*VD-23.*VD-25/);
  await ask("Quantas peças foram confirmadas?");
  await expect(answer).toContainText(/14 peças.*CP-24.*VD-26/);
  await expect(answer).not.toContainText("CP-18");
  await page.screenshot({ path: info.outputPath("resumo-fontes.png"), animations: "disabled" });
  await pick("Período", "2026-11-09");
  await expect(answer).toBeEmpty();
  await pick("Período", "2026-10");
  await open();
  await ask("impedimentos");
  await expect(answer).toContainText("Sem evidência autorizada");
});

for (const [zone, timestamp] of [
  ["America/Sao_Paulo", "02/12/2026, 22:30:00"],
  ["UTC", "03/12/2026, 01:30:00"],
] as const) {
  test("resumos mostram a criação da versão no fuso " + zone, async ({ page }) => {
    const { tab, pick, button } = actions(page);
    await tab("Resumos");
    if (zone === "UTC") await pick("Fuso", zone);
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await page.clock.setFixedTime(new Date("2026-12-03T01:30:00Z"));
    await button("Agendar resumo").click();
    await expect(page.getByText("Versão de " + timestamp + " · Na fila")).toBeVisible();
  });
}

test("resumos mostram a janela local e sustentam recorrência só com fontes da versão", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1020 });
  const { tab, pick, button } = actions(page);
  await tab("Resumos");
  const agenda = page.getByText(/Agenda aprovada/);
  const question = page.getByLabel("Pergunta sobre o período");
  const answer = page.getByRole("tabpanel", { name: "Resumos" }).getByRole("status");
  const ask = async (text: string) => {
    await question.fill(text);
    await expect(answer).toBeEmpty();
    await button("Perguntar").click();
  };
  const open = async () => {
    for (const name of ["Agendar resumo", "Simular entrega", "Ler como gestora"]) await button(name).click();
  };
  await page.emulateMedia({ colorScheme: "light" });
  await expect(agenda).toContainText("01/11/2026 a 30/11/2026");
  await expect(agenda).toContainText("01/12/2026 às 9h (Brasília)");
  await open();
  await ask("Os bloqueios se repetiram?");
  await expect(answer).toContainText(/Hipótese de recorrência.*não comprovam a causa.*VD-23.*VD-25/);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("janela-mensal.png"), animations: "disabled" });
  await ask("recorrência de bloqueios da diretoria");
  await expect(answer).toContainText("Sem evidência autorizada");
  await pick("Fuso", "UTC");
  await expect(agenda).toContainText("01/12/2026 às 9h (UTC)");
  await expect(question).toHaveCount(0);
  await open();
  await ask("volume");
  await expect(answer).toContainText(/17 peças.*CP-18.*CP-24.*VD-26/);
  await pick("Período", "2026-11-09");
  await expect(agenda).toContainText("Diária · 09/11/2026");
  await expect(agenda).toContainText("10/11/2026 às 9h (UTC)");
  await open();
  await page.emulateMedia({ colorScheme: "dark" });
  await ask("Houve recorrência de bloqueios?");
  await expect(answer).toContainText(/Um único relato.*VD-23/);
  await expect(answer).not.toContainText("VD-25");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("janela-diaria.png"), animations: "disabled" });
  await pick("Período", "2026-11-15");
  await open();
  await ask("recorrência");
  await expect(answer).toContainText("Sem evidência autorizada");
  await pick("Período", "2026-10");
  await expect(agenda).toContainText("01/10/2026 a 31/10/2026");
  await expect(agenda).toContainText("01/11/2026 às 9h (UTC)");
});

test("resumos impedem restaurar uma revogação mais recente e revalidam a leitura mensal", async ({
  page,
}) => {
  const { tab, button } = actions(page);
  await tab("Resumos");
  const stale = await delayedReports(page);
  const old = actions(stale);
  try {
    await old.tab("Resultados");
    await expect(old.button("Ler como gestora")).toBeVisible();
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await old.button("Ler como gestora").click();
    await expect(stale.getByText(/Acesso do gestor revogado/)).toBeVisible();
    await expect(stale.getByText(/Marina · Copy · Novembro/)).toHaveCount(0);
    await old.tab("Resumos");
    await expect(old.button("Restaurar acesso")).toBeVisible();
    await button("Restaurar acesso").click();
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await old.button("Restaurar acesso").click();
    await stale.reload();
    await expect(old.button("Restaurar acesso")).toBeVisible();
    await expect(old.button("Agendar resumo")).toHaveCount(0);
  } finally {
    await stale.close();
  }
});

test("resumos não reabrem a versão lida ao trocar de período ou aba sem acesso", async ({ page }) => {
  const { button, tab } = actions(page);
  await tab("Resumos");
  for (const label of ["Agendar resumo", "Simular entrega", "Ler como gestora"]) await button(label).click();
  await expect(button("Perguntar")).toBeVisible();
  const stale = await delayedReports(page);
  const old = actions(stale);
  try {
    await old.pick("Período","2026-11-15");
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await old.pick("Período","2026-11");
    await expect(old.button("Restaurar acesso")).toBeVisible();
    await expect(old.button("Perguntar")).toHaveCount(0);
    await expect(stale.getByText(/VD-23/)).toHaveCount(0);
    await button("Restaurar acesso").click();
    await expect(button("Perguntar")).toBeVisible();
    await stale.reload();
    await expect(old.button("Perguntar")).toBeVisible();
    await old.tab("Intervenções");
    await button("Revogar acesso").click();
    await expect(button("Restaurar acesso")).toBeVisible();
    await old.tab("Resumos");
    await expect(old.button("Restaurar acesso")).toBeVisible();
    await expect(stale.getByRole("table")).toHaveCount(0);
    await expect(old.button("Perguntar")).toHaveCount(0);
  } finally {
    await stale.close();
  }
});

test("resultados preservam ausências e isolam comparações incompatíveis", async ({ page }) => {
  const { tab, pick, button } = actions(page);
  const row = (name: string) =>
    page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });
  const variation = (name: string) => row(name).getByRole("cell").nth(3);
  await pick("Cenário", "Base zero");
  await expect(variation("Retrabalho")).toHaveText("Base zero");
  await expect(variation("Volume")).toHaveText("+25%");
  await pick("Cenário", "Dados ausentes");
  await expect(variation("Produtividade")).toHaveText("Dados ausentes");
  await expect(variation("Retrabalho")).toHaveText("-20%");
  await pick("Cenário", "Outro instrumento");
  await expect(page.getByText(/Sem comparação · Outro instrumento/)).toBeVisible();
  await expect(variation("Produtividade")).toHaveText("-16,67%");
  await tab("Linha de base");
  await button("Revisar Retrabalho").click();
  await pick("Confiabilidade", "Indisponível");
  await button("Salvar referência").click();
  await tab("Resultados");
  await pick("Cenário", "Base zero");
  await expect(row("Retrabalho").getByRole("cell").nth(1)).toHaveText("Indisponível");
  await expect(variation("Retrabalho")).toHaveText("Dados ausentes");
  await expect(variation("No prazo")).toHaveText("+12,5%");
  await expect(page.getByText(/Novembro 3,3/)).toBeVisible();
  await pick("Processo", "Vídeo");
  await expect(variation("Retrabalho")).toHaveText("Base zero");
});
