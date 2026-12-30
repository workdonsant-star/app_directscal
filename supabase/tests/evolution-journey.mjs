import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { chromium, request } from "@playwright/test";

const api = "/api/operations/";
const overview = api + "overview";
const digest = api + "digest";
const costs = api + "costs";

async function json(response, status = 200) {
  assert.equal(response.status(), status, new URL(response.url()).pathname);
  return response.json();
}

async function exerciseOverview(db, { owner, member, peer, other }, memberId) {
  const month = db.exec("select month from app_private.work_capacity");
  assert.match(month, /^20\d\d-\d\d$/);
  const read = client => client.get(overview + "?month=" + month).then(res => json(res));
  const write = (client, revision, status) => client.put(overview, {
    data: { month, revision, capacity: { creatives: 12 } },
  }).then(res => json(res, status));
  const first = await read(owner);
  assert.deepEqual(first.capacity, { creatives: 10 });
  assert.equal(first.tasks.length, 1);
  const ad = first.tasks[0];
  assert.equal(ad.pipeline, "Tráfego");
  assert.equal(ad.events.filter(event => event.title === "Em teste").length, 2);
  const changed = await write(peer, first.revision, 200);
  assert.equal(changed.revision, first.revision + 1);
  assert.deepEqual(changed.capacity, { creatives: 12 });
  await write(owner, first.revision, 409);
  await write(member, changed.revision, 403);
  assert.deepEqual(await read(owner), changed);
  assert.deepEqual((await read(other)).capacity, {});
  assert.deepEqual((await read(other)).tasks, []);
  const pipelines = api + "pipelines";
  const board = (await json(await owner.get(pipelines))).pipelines.find(p => p.title === ad.pipeline);
  const share = (version, participants) => owner.patch(pipelines, { data: {
    action: "update", id: board.id, version, title: board.title, stages: board.stages, participants,
  } }).then(res => json(res));
  assert.deepEqual((await read(member)).tasks, []);
  await share(board.version, { [memberId]: "member" });
  assert.deepEqual((await read(member)).tasks, [ad]);
  await share(board.version + 1, {});
  assert.deepEqual((await read(member)).tasks, []);
  assert.deepEqual((await read(owner)).tasks, [ad]);
  console.log("✓ Tráfego repetiu a entrada em teste. Meta preservada entre donos e histórico oculto após remoção");

  const stages = ["Aberta", "Concluída"].map((title, i) => ({ id: randomUUID(), title, completed: i === 1 }));
  const { id: pipelineId } = await json(await owner.post(pipelines, {
    data: { action: "create", title: "Vídeo", stages, participants: {} },
  }), 201);
  const items = api + "items";
  const create = async fields => (await json(await owner.post(items, {
    data: [{ action: "create", pipelineId, stageId: stages[0].id, ...fields }],
  }), 201))[0];
  const product = await create({ kind: "product", title: "Cursos", code: "CUR" });
  const offer = await create({ kind: "offer", title: "Curso fictício", productId: product.id, code: "FIC" });
  const task = { kind: "task", taskType: "operational", offerId: offer.id, title: "Montagem do curso" };
  let video = await create(task);
  const internal = await create({ ...task, title: "Processo interno", offerId: null });
  for (const stage of [1,0,1]) {
    [video] = await json(await owner.patch(items, { data: [{
      ...task, ...video, pipelineId, stageId: stages[stage].id, action: "update",
    }] }));
  }
  // Só a cronologia da peça fictícia é deslocada para um mês já fechado na cópia descartável.
  assert.match(video.id, /^[a-f0-9-]{36}$/);
  db.exec(`update app_private.work_events set recorded_at=timestamptz '2025-12-01T01:00Z'
    + version * interval '1 minute' where item_id='${video.id}'`);
  assert.equal(db.exec(`select count(*) from app_private.work_events where item_id='${video.id}' and completed`), "2");
  return { video: video.id, internal: internal.id, product: product.id };
}

async function checkDigest({ owner, member, peer, other }, recipient, foreign, video) {
  const scope = { recipient, period: "2025-11", zone: "America/Sao_Paulo" };
  const post = (action, extras = {}, status = 200, client = owner) =>
    client.post(digest, { data: { ...scope, action, ...extras } }).then(res => json(res, status));
  const access = (client, enabled) => client.post(digest, { data: { recipient, action: "access" } })
    .then(res => json(res)).then(result => assert.deepEqual(result, { enabled }));
  const individual = () => owner.get(digest + "?day=2025-12-01").then(res => json(res));
  const report = await individual();
  assert.equal(report.production.filter(event => event.item === video && event.completed).length, 2);
  const local = (await post("preview")).state;
  assert.equal(local.records.length, 1);
  assert.equal(local.records[0].id, video);
  assert.equal(local.records[0].title, "Montagem do curso");
  assert.equal(local.records[0].source, "Produção");
  assert.equal(Date.parse(local.records[0].at), Date.parse("2025-12-01T01:02:00Z"));
  assert.deepEqual((await post("preview", { zone: "UTC" })).state.records, []);
  assert.deepEqual((await post("preview", { zone: "UTC", period: "2025-12-01" })).state.records, local.records);
  await post("preview", { recipient: foreign }, 403);
  await post("preview", {}, 403, member);
  await post("preview", {}, 403, other);
  const outside = await post("preview", { recipient: foreign, period: "2026-12-23" }, 200, other);
  assert.equal(outside.state.records.length, 1);
  assert.equal(outside.state.records[0].status, "parcial");
  const routine = await post("preview", { period: "2026-12-23" });
  assert.equal(routine.state.records.length, 2);
  assert.ok(routine.state.records.every(row => row.status === "bloqueado"));
  assert.doesNotMatch(JSON.stringify([outside, routine]), /dado privado/);
  const [a,b] = await Promise.all([post("queue"),post("queue")]);
  assert.deepEqual(a, b);
  assert.equal(a.state.status, "Na fila");
  assert.deepEqual((await post("preview", {}, 200, peer)).state, local);
  await post("open", {}, 409);
  await post("revoke");
  await post("deliver", {}, 403);
  assert.deepEqual(await post("restore"), a);
  const [one,two] = await Promise.all([post("deliver"),post("deliver")]);
  assert.deepEqual(one, two);
  assert.equal(one.state.status, "Entregue");
  const ask = (question, status) => post("ask", { question }, status);
  await ask("volume", 409);
  const read = await post("open");
  assert.deepEqual(read.state, { ...a.state, status: "Lido" });
  assert.deepEqual(await post("deliver"), read);
  assert.match((await ask(video)).answer, /Montagem do curso/);
  assert.match((await ask("bloqueios")).answer, /Sem evidência/);
  await post("revoke");
  await access(owner, false);
  await access(peer, true);
  await ask(video, 403);
  await post("open", {}, 403);
  assert.deepEqual(await post("preview"), { state: { enabled: false } });
  assert.deepEqual(await individual(), report);
  assert.deepEqual(await post("restore"), read);
  console.log("✓ Dois eventos de conclusão e uma tarefa distinta. Novembro em Brasília e dezembro em UTC");
  console.log("✓ Versão única, revogação antes da entrega e após a leitura. Relatório individual preservado");
}

async function checkCosts({ owner, member, peer, other }, people, tasks) {
  const month = "2025-11";
  const read = (client, period = month, status) => client.get(costs + "?month=" + period).then(res => json(res, status));
  const put = (client, sheet, revision, status) => client.put(costs, {
    data: { revision, sheet, reason: "Conferência fictícia" },
  }).then(res => json(res, status));
  const interval = (task, start, end) => ({ person: people.member.id, task,
    start: month + "-03T" + start + ":00", end: month + "-03T" + end + ":00" });
  const sheet = {
    month, capacityHours: 8,
    expenses: [
      { type: "salario", person: people.member.id, name: "Base fictícia", amount: 60000, basisPoints: null },
      { type: "fixo", person: null, name: "Estrutura", amount: 20000, basisPoints: null },
    ],
    options: [{ product: tasks.product, level: "A", units: 2, profile: "afiliado", amount: 3500 }],
    intervals: [interval(tasks.video, "08", "12"), interval(tasks.internal, "10", "14")],
    productivity: { unit: "Peças", previousAccepted: 40, accepted: 50, previousHours: 100, hours: 150,
      previousManager: 6, manager: 3, previousTeam: 2, team: 3, consultant: 1, ai: 200, reviewCost: 800,
      cash: 30000, savings: 0, limits: "Amostra manual com a mesma regra de aceite" },
  };
  await read(member, month, 403);
  await put(member, sheet, 0, 403);
  await put(other, sheet, 0, 400);
  const first = await put(owner, sheet, 0);
  assert.equal(first.versions.length, 1);
  assert.deepEqual(first.versions[0].sheet, sheet);
  assert.deepEqual(await put(peer, sheet, 0), first);
  const writes = await Promise.all([owner, peer].map((client, i) => client.put(costs, {
    data: { revision: 1, sheet: { ...sheet, capacityHours: i + 1 }, reason: "Revisar capacidade" },
  })));
  assert.deepEqual(writes.map(response => response.status()).sort(), [200, 409]);
  const second = await read(peer);
  assert.equal(second.versions.length, 2);
  assert.deepEqual(second.versions[1], first.versions[0]);
  const separate = { ...sheet, month: "2025-12", expenses: [], options: [], intervals: [], productivity: null };
  await put(owner, separate, 0);
  await put(owner, { ...separate, capacityHours: 20 }, 1);
  assert.deepEqual(await read(owner), second);
  assert.deepEqual((await read(other)).versions, []);
  await put(other, { ...separate, month, capacityHours: 16 }, 0);
  const outside = await read(other);
  assert.deepEqual(outside.versions.map(row => row.sheet.capacityHours), [16]);
  assert.ok(!JSON.stringify(outside).includes(tasks.video));
  assert.deepEqual(await read(owner), second);
  console.log("✓ Custos de duas empresas e dois meses. Uma revisão concorrente aceita, histórico e fontes preservados");
}

async function verifyAllocation(baseURL, storageState, outputDir) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL, storageState, viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(12000);
    await page.goto("/configuracoes/custos");
    await page.getByRole("group", { name: "Mês de referência" }).getByRole("button", { name: /de 20/ }).click();
    for (const [label, value] of [["Ano de referência", "2025"], ["Mês de referência", "Novembro"]]) {
      await page.getByRole("combobox", { name: label }).click();
      await page.getByRole("option", { name: value, exact: true }).click();
      await page.getByRole("listbox").waitFor({ state: "hidden" });
    }
    await page.getByRole("button", { name: /^(Abrir|Recarregar) mês$/ }).click();
    const visible = text => page.getByText(text, { exact: true }).waitFor({ state: "visible" });
    const allocated = (name, amount) => page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) })
      .getByRole("cell", { name: "R$ " + amount, exact: true }).waitFor({ state: "visible" });
    await allocated("Saldo não atribuído", "0,00");
    await allocated("Curso fictício", "400,00");
    await allocated("Trabalho sem oferta", "400,00");
    await page.getByRole("combobox", { name: "Histórico" }).click();
    await page.getByRole("option", { name: "Versão 1", exact: true }).click();
    await visible("R$ 800,00");
    await visible("6 h utilizadas de 8 h · Excedente 0 h");
    await allocated("Curso fictício", "300,00");
    await allocated("Trabalho sem oferta", "300,00");
    await allocated("Saldo não atribuído", "200,00");
    await visible("A · 2 un. · CPA por venda · R$ 35,00");
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.locator("html." + colorScheme).waitFor();
      await page.screenshot({ path: join(outputDir, "rateio-" + colorScheme + ".png"), animations: "disabled" });
    }
    await page.getByRole("tab", { name: "Produtividade" }).click();
    await visible("Queda de produtividade");
    await visible("Peças · 40 em 100 h → 50 em 150 h · 0,4 → 0,333 por hora");
    await visible("Capacidade liberada · 2 h");
    await visible("Saída de caixa · R$ 300,00 · Economia realizada informada · R$ 0,00");
    await page.screenshot({ path: join(outputDir, "produtividade.png"), fullPage: true, animations: "disabled" });
    console.log("✓ Seis horas distintas. Oferta 300, trabalho interno 300 e saldo 200. CPA fora do rateio");
    await page.goto("/evolucao?secao=resultados&processo=V%C3%ADdeo&base=2024-10&ate=2024-11");
    await page.getByRole("button", { name: "Ler como gestor" }).click();
    await visible("Esforço · 150 h trabalhadas");
    await page.getByText("O que mudou", { exact: true }).scrollIntoViewIfNeeded();
    await page.getByText(/A coincidência entre datas não demonstra causa/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(outputDir, "mensal.png"), animations: "disabled" });
    await checkCapacity(page, outputDir);
    const demo = await browser.newPage({ baseURL, hasTouch: true, viewport: { width: 375, height: 812 } });
    demo.setDefaultTimeout(12000);
    const remote = [];
    await demo.route("**/api/**", route => {
      remote.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    await demo.goto("/demo?painel=analytics");
    const open = demo.getByRole("button", { name: "Capacidade de teste" });
    await open.tap();
    const dialog = demo.getByRole("dialog");
    await dialog.waitFor({ state: "visible" });
    assert.ok(await dialog.evaluate(node => document.activeElement === node), "Toque abriu o diálogo sem focar um número");
    const offers = dialog.getByLabel("Ofertas");
    const creatives = dialog.getByLabel("Criativos");
    for (const value of ["0", "1.5"]) {
      await offers.fill(value);
      assert.equal(await offers.evaluate(input => input.checkValidity()), false);
    }
    await offers.fill("");
    await creatives.fill("33");
    await dialog.getByRole("button", { name: "Salvar capacidade" }).click();
    await dialog.waitFor({ state: "hidden" });
    await demo.reload();
    await open.click();
    assert.equal(await creatives.inputValue(), "33");
    assert.equal(await offers.inputValue(), "");
    assert.deepEqual(remote, []);
    await page.reload();
    await page.getByRole("button", { name: "Capacidade de teste" }).click();
    assert.equal(await page.getByRole("dialog").getByLabel("Criativos").inputValue(), "20");
    console.log("✓ Demo com toque em 375 px e meta própria, sem chamadas a APIs. Campos recusaram zero e fração");
  } finally {
    await browser.close();
  }
}

async function checkCapacity(page, outputDir) {
  const open = page.getByRole("button", { name: "Capacidade de teste" });
  const dialog = page.getByRole("dialog");
  const creatives = dialog.getByLabel("Criativos");
  const offers = dialog.getByLabel("Ofertas");
  const close = async () => {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  await page.goto("/inicio");
  await open.focus();
  await page.keyboard.press("Enter");
  assert.ok(await offers.evaluate(field => document.activeElement === field), "Primeiro campo com foco pelo teclado");
  await page.keyboard.press("Tab");
  assert.ok(await creatives.evaluate(field => document.activeElement === field), "Tab passa para Criativos");
  await close();
  // Reproduz a seleção do segundo campo antes do primeiro quadro da animação de abertura.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const field = document.querySelector('[role="dialog"] input[name="creatives"]');
      if (field) {
        observer.disconnect();
        field.focus();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await open.click();
  assert.ok(await creatives.evaluate(field => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.activeElement === field)));
  })), "O foco precisa permanecer em Criativos durante a abertura");
  assert.equal(await creatives.inputValue(), "12");
  for (const [count, plan] of [["15", "4"], ["18", ""], ["", "5"], ["20", "6"]]) {
    await creatives.fill(count);
    await offers.fill(plan);
    const response = page.waitForResponse(res => res.url().endsWith(overview) && res.request().method() === "PUT");
    await dialog.getByRole("button", { name: "Salvar capacidade" }).click();
    const receipt = await response;
    const saved = await json(receipt);
    const expected = { ...(count && { creatives: Number(count) }), ...(plan && { offers: Number(plan) }) };
    assert.deepEqual(saved.capacity, expected);
    await dialog.waitFor({ state: "hidden" });
    await open.click();
    const persisted = await json(await page.request.get(overview + "?month=" + receipt.request().postDataJSON().month));
    assert.deepEqual(persisted.capacity, expected);
    assert.equal(await creatives.inputValue(), count, "Criativos ao reabrir depois de salvar");
    assert.equal(await offers.inputValue(), plan, "Ofertas ao reabrir depois de salvar");
    await creatives.fill("99");
    await close();
    await open.click();
    assert.equal(await creatives.inputValue(), count, "Criativos ao descartar edição");
  }
  await close();
  await page.reload();
  await open.click();
  assert.equal(await creatives.inputValue(), "20");
  assert.equal(await offers.inputValue(), "6");
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    await page.locator("html." + colorScheme).waitFor();
    await page.screenshot({ path: join(outputDir, "capacidade-" + colorScheme + ".png"), animations: "disabled" });
  }
  console.log("✓ Quatro gravações conferidas por PUT, GET e reabertura. Escape descartou o rascunho e recarga manteve os planos");
}

export async function verifyEvolution(db, baseURL, teams, outputDir) {
  assert.equal(db.exec("select current_database(),current_setting('listen_addresses')"), "copia|");
  const sessions = {};
  const people = { owner: teams[0][0], member: teams[0][1], peer: teams[0][8], other: teams[1][0] };
  try {
    for (const [key, person] of Object.entries(people))
      sessions[key] = await request.newContext({ baseURL, storageState: person.path, maxRedirects: 0 });
    const tasks = await exerciseOverview(db, sessions, people.member.id);
    await checkDigest(sessions, people.member.id, teams[1][1].id, tasks.video);
    await checkCosts(sessions, people, tasks);
    await verifyAllocation(baseURL, people.peer.path, outputDir);
  } finally {
    await Promise.all(Object.values(sessions).map(client => client.dispose()));
  }
}
