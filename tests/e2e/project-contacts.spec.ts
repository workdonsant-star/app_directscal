import { expect, test } from "@playwright/test";
import { costSteps } from "./cost-steps";

const owner = process.env.DIRECTSCAL_E2E_OWNER_STATE;
test.use({ storageState: owner || { cookies: [], origins: [] } });
test.skip(!owner || process.env.DIRECTSCAL_E2E_PROJECTS !== "true" || process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true",
  "Exige ambiente descartável sem transporte Slack externo.");

test("piloto do Gestor limita o painel, a pausa e a retomada por empresa", async ({ page, browser, baseURL }, info) => {
  const [org, other] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES!);
  const admin = await browser.newContext({ baseURL, storageState:process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE });
  const peer = await browser.newContext({ baseURL, storageState:process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE });
  const policy = "/api/admin/companies/company_" + org + "/agent-operations";
  const contacts = "/api/operations/project-contacts";
  try {
    expect((await page.request.get(policy)).status()).toBe(403);
    expect((await admin.request.get(contacts)).status()).toBe(403);
    expect((await peer.request.get(contacts)).status()).toBe(403);
    const initial = await admin.request.get(policy);
    expect(initial.status()).toBe(200);
    const { granted, revision } = await initial.json();
    expect(granted).toHaveLength(5);
    const second = await admin.request.get(policy.replace(org, other));
    expect(await second.json()).toEqual({ revision:0, granted:[], blocked:[] });
    await page.setViewportSize({width:1440,height:1050});
    await page.goto("/agentes?agente=projetos");
    const controls = page.getByRole("region",{name:"Permissões do Gestor de projetos"});
    const pause = controls.getByRole("button",{name:"Pausar Gestor"});
    const list = page.getByRole("button",{name:"Consultar tarefas"});
    const conversation = page.getByRole("button", { name: "Gestor de projetos", exact: true });
    await expect(conversation).toBeVisible();
    await expect(list).toBeVisible();
    const before = await page.request.get(contacts);
    const headers = { "X-Agent-Scope":before.headers()["x-agent-scope"] };
    expect((await peer.request.patch(contacts,{ headers,data:{revision,flags:["read"]} })).status()).toBe(409);
    await controls.screenshot({path:info.outputPath("piloto-light.png"),animations:"disabled"});
    await conversation.click();
    await expect(page.getByRole("textbox", { name: "Mensagem para Gestor de projetos" })).toBeVisible();
    await pause.click();
    await expect(controls.getByText("Permissões salvas.")).toBeVisible();
    await expect(list).toHaveCount(0);
    await expect(conversation).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Gestor de projetos" })).toHaveCount(0);
    expect((await page.request.get(contacts)).status()).toBe(403);
    expect((await admin.request.patch(policy,{data:{revision,flags:granted}})).status()).toBe(409);
    await page.emulateMedia({colorScheme:"dark"});
    await page.reload();
    const read = controls.getByRole("switch",{name:"Leitura de tarefas"});
    await expect(read).not.toBeChecked();
    await controls.screenshot({path:info.outputPath("piloto-dark.png"),animations:"disabled"});
    await read.click();
    await controls.getByRole("button",{name:"Salvar permissões"}).click();
    await expect(list).toBeVisible();
    await expect(conversation).toBeVisible();
    expect((await page.request.get(contacts)).status()).toBe(200);
    expect((await peer.request.get(contacts)).status()).toBe(403);
  } finally { await admin.close(); await peer.close(); }
});

test("dono agenda e cancela contato de VSL", async ({ page },info) => {
  const browser = await page.context().newCDPSession(page);
  await browser.send("Emulation.setTimezoneOverride", { timezoneId: "America/Manaus" });
  await page.setViewportSize({ width: 1440, height: 960 });
  const posts: unknown[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/api/operations/project-contacts")) posts.push(request.postDataJSON());
  });
  await page.clock.setFixedTime(new Date("2030-01-07T12:00:00Z"));
  await page.goto("/agentes?agente=projetos");
  await page.getByRole("button", { name: "Nova rotina" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Nome da rotina").fill("Revisar entrega");
  await editor.getByLabel("Pergunta inicial").fill("Como ficou a revisão?");
  await editor.getByLabel("Horário de Brasília").fill("10:30");
  await editor.getByRole("button", { name: "Criar rotina" }).click();
  await expect(editor).toBeHidden();
  await page.reload();
  const toggle = page.getByLabel("Rotina ativa: Revisar entrega");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.getByText("Consultar tarefas").click();
  await page.getByRole("combobox", { name: "Tarefa para acompanhar" }).click();
  await page.getByRole("option", { name: /VSL 1/ }).click();
  const templates = page.getByRole("combobox", { name: "Rotina de projetos" });
  await templates.click();
  await expect(page.getByRole("option", { name: "Revisar entrega" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await toggle.click();
  await expect(toggle).toBeChecked();
  await templates.click();
  await page.getByRole("option", { name: "Revisar entrega" }).click();
  await page.getByText("Usar rotina", { exact: true }).click();
  await expect(page.getByText(/Próximo horário de Brasília/)).toContainText("10:30");
  const question = page.getByLabel("Pergunta", { exact: true });
  await expect(question).toHaveValue("Como ficou a revisão? Algum impedimento precisa de atenção?");
  await question.fill("x".repeat(281));
  await expect(page.getByText("Agendar contato no Slack")).toBeDisabled();
  await question.fill("Como ficou a revisão final?");
  await expect(page.getByLabel("Permitir avanço para Revisão")).not.toBeChecked();
  await expect(page.getByLabel("Sinalizar bloqueios")).not.toBeChecked();
  expect(posts).toEqual([]);
  await page.getByLabel("Permitir avanço para Revisão").check();
  await page.getByLabel("Sinalizar bloqueios").check();
  await page.screenshot({ path: info.outputPath("agendar.png"), animations: "disabled" });
  await page.getByText("Agendar contato no Slack").click();
  await expect(page.getByText(/VSL 1 · .*09:30 \(hora local\) · agendado/)).toBeVisible();
  expect(posts).toEqual([expect.objectContaining({
    scheduledAt: "2030-01-07T13:30:00.000Z", question: "Como ficou a revisão final?", escalate: true,
  })]);
  await page.reload();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByText("Consultar tarefas").click();
  await page.getByText("Cancelar acompanhamento").click();
  await expect(page.getByText(/VSL 1 · .*cancelado/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("cancelado.png"), animations: "disabled" });
});

test("relatório com recorrência, fonte e período vazio", async ({ page },info) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/operacoes/relatorio");
  await page.getByText("Como os totais foram calculados?").click();
  await page.getByText(/Revisão semanal · Bloqueio/).first().click();
  await page.getByText("O que sustenta esse bloqueio?").first().click();
  await expect(page.getByText("2 relatos de bloqueio neste item no período.").first()).toBeVisible();
  await expect(page.getByText(/pode ser recorrente/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("relatorio.png"), animations: "disabled" });
  await page.getByLabel("Consultar até").fill("2026-12-01");
  await page.getByText("Atualizar", { exact: true }).click();
  await expect(page.getByText(/Sem novidades/)).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: info.outputPath("vazio.png"), animations: "disabled" });
});

test("salva competência, concilia a oferta e verifica produtividade", async ({ page, browser, baseURL },info) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { button, tab, choose, sample, save, openDecember } = costSteps(page);
  await page.clock.setFixedTime(new Date("2026-11-15T12:00:00Z"));
  await page.goto("/configuracoes/custos");
  await expect(button("novembro de 2026")).toBeEnabled();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/operations/costs?month=2026-12", async route => {
    await gate;
    await route.continue();
  }, { times: 1 });
  await button("Próximo mês").click();
  try {
    await expect(button("Mês anterior")).toBeDisabled();
    await expect(button("Definir horas")).toBeDisabled();
    await expect(button("Salvar mês")).toBeDisabled();
    await expect(page.getByLabel("Motivo do registro")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(button("dezembro de 2026")).toBeEnabled();
  await sample(info, "Pedro Teste", "Produto Alfa", ["VSL 1", "VSL 2"], "Oferta Alfa");
  const submission = page.waitForRequest(r => r.method() === "PUT" && r.url().endsWith("/api/operations/costs"));
  await save("Conferência");
  await expect(page.getByText(/Mês salvo/)).toBeVisible();
  const endpoint = "/api/operations/costs";
  const query = endpoint + "?month=2026-12";
  const current = await page.request.get(query);
  expect(current.status()).toBe(200);
  expect(current.headers()["cache-control"]).toContain("no-store");
  expect((await current.json()).versions[0].sheet.expenses.map((item: { amount: number }) => item.amount))
    .toEqual([80000, 16000]);
  const data = (await submission).postDataJSON();
  for (const [role, storageState] of [
    ["admin", process.env.DIRECTSCAL_E2E_MEMBER_STATE],
    ["outra empresa", process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE],
  ] as const) {
    expect(storageState).toBeTruthy();
    const session = await browser.newPage({ baseURL, storageState });
    try {
      const read = await session.request.get(query);
      expect(read.status()).toBe(role === "admin" ? 403 : 200);
      expect(await read.text()).not.toMatch(/Encargo de teste|Pedro Teste|Oferta Alfa/);
      if (role === "admin") {
        await session.goto("/configuracoes/custos");
        // A primeira visita do admin também compila /inicio no laboratório local.
        await expect(session).toHaveURL(/\/inicio/, { timeout: 60000 });
        await expect(session.getByRole("button", { name: "Salvar mês" })).toHaveCount(0);
      } else {
        expect((await read.json()).versions).toEqual([]);
      }
      const write = await session.request.put(endpoint, { data });
      expect(write.status()).toBe(role === "admin" ? 403 : 400);
      if (role !== "admin") expect((await (await session.request.get(query)).json()).versions).toEqual([]);
    } finally {
      await session.close();
    }
  }
  await page.reload();
  await openDecember();
  await choose("Histórico","Versão 1");
  await tab("Produtividade");
  await expect(page.getByText("Queda de produtividade")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: info.outputPath("produtividade.png"), animations: "disabled" });
});

test("dono autoriza dois horários e suspende a recorrência da VSL", async ({page},info)=>{
  const browser = await page.context().newCDPSession(page);
  await browser.send("Emulation.setTimezoneOverride", { timezoneId: "America/Manaus" });
  await page.clock.setFixedTime(new Date("2030-01-07T13:01:00Z"));
  await page.setViewportSize({width:1440,height:1050});
  const catalog = await page.request.get("/api/operations/agents");
  const scope = catalog.headers()["x-agent-scope"];
  expect(scope).toBeTruthy();
  const requests: string[] = [];
  page.on("request", request => {
    if (request.url().endsWith("/api/operations/project-contacts"))
      requests.push(request.headers()["x-agent-scope"]);
  });
  await page.goto("/agentes?agente=projetos");
  await page.getByRole("button",{name:"Nova rotina"}).click();
  const editor=page.getByRole("dialog");
  await editor.getByLabel("Nome da rotina").fill("Revisão diária");
  await editor.getByLabel("Pergunta inicial").fill("Como ficou a entrega?");
  await editor.getByLabel("Horário de Brasília").fill("10:00");
  await editor.getByText("Adicionar horário").click();
  await editor.getByLabel("Horário de Brasília 2").fill("16:00");
  await editor.getByRole("button",{name:"Criar rotina"}).click();
  await expect(editor).toBeHidden();
  await page.getByText("Consultar tarefas").click();
  await page.getByRole("combobox",{name:"Tarefa para acompanhar"}).click();
  await page.getByRole("option",{name:/VSL 2/}).click();
  await page.getByRole("combobox",{name:"Rotina de projetos"}).click();
  await page.getByRole("option",{name:"Revisão diária"}).click();
  const repeat=page.getByLabel("Repetir nos horários da rotina");
  await expect(repeat).not.toBeChecked();
  await repeat.check();
  await expect(page.getByText(/10:00, 16:00 · Brasília/)).toBeVisible();
  const reminder = page.getByText(/o agente pula aquele horário/);
  await expect(reminder).toBeVisible();
  await page.setViewportSize({width:375,height:812});
  await page.emulateMedia({colorScheme:"dark"});
  await reminder.scrollIntoViewIfNeeded();
  await expect(reminder).toBeInViewport();
  await page.screenshot({path:info.outputPath("recorrencia-movel.png"),animations:"disabled"});
  await page.setViewportSize({width:1440,height:1050});
  await page.emulateMedia({colorScheme:"light"});
  const forecast = page.getByText(/Primeiro horário previsto/);
  await expect(forecast).toContainText(/07\/01\/2030.*16:00 \(Brasília\)/);
  await page.getByText("Excluir feriado ou outra data").click();
  await expect(forecast).toHaveCount(0);
  await page.getByLabel("Data sem contato").fill("2030-01-07");
  await expect(forecast).toContainText(/08\/01\/2030.*10:00 \(Brasília\)/);
  await page.getByLabel("Data sem contato").fill("2030-01-08");
  await expect(forecast).toContainText(/07\/01\/2030.*16:00 \(Brasília\)/);
  // A autorização usa o relógio real do PostgreSQL. Exclua o próximo dia da série nos dois ambientes.
  await page.clock.setFixedTime(new Date());
  await page.getByLabel("Data sem contato").fill("");
  await expect(forecast).toHaveCount(0);
  await page.getByText("Remover data").click();
  const first = (await forecast.innerText()).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!first) throw new Error("Data prevista indisponível");
  const skipped = [first[3], first[2], first[1]].join("-");
  await page.getByText("Excluir feriado ou outra data").click();
  await page.getByLabel("Data sem contato").fill(skipped);
  await expect(forecast).not.toContainText(first[0]);
  const expected = (await forecast.innerText()).split(" · ")[1];
  expect(expected).toMatch(/(10|16):00 \(Brasília\)/);
  const submit=page.getByText("Autorizar contatos recorrentes");
  await submit.scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath("recorrencia-light.png"),animations:"disabled"});
  const post=page.waitForRequest(r=>r.method()==="POST" && r.url().endsWith("/api/operations/project-contacts"));
  await submit.click();
  expect((await post).postDataJSON()).toMatchObject({action:"repeat",exceptions:[skipped]});
  const stop=page.getByText("Suspender recorrência");
  await expect(stop).toBeVisible();
  await expect(page.getByText("VSL 2 · "+expected+" · agendado · Revisão diária")).toBeVisible();
  await page.reload();
  await page.emulateMedia({colorScheme:"dark"});
  await page.getByText("Consultar tarefas").click();
  await stop.click();
  await expect(page.getByText("VSL 2 · "+expected+" · suspenso · Revisão diária")).toBeVisible();
  expect(requests).toEqual([scope, scope, scope, scope]);
  await expect(stop).toHaveCount(0);
  await page.screenshot({path:info.outputPath("recorrencia-dark.png"),animations:"disabled"});
});
