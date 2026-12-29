import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

const pipelines = "/api/operations/pipelines";
const items = "/api/operations/items";
const workspace = async page => {
  const response = await page.request.get(pipelines + "?include=items");
  assert.equal(response.status(), 200);
  return response.json();
};

async function write(page, url, data, method = "post") {
  const response = await page.request[method](url, { data });
  assert.equal(response.status(), method === "post" ? 201 : 200, await response.text());
  return response.json();
}

function unique(rows, title) {
  const matches = rows.filter(row => row.title === title);
  assert.ok(matches.length <= 1, "Registro duplicado em " + title);
  return matches[0];
}

async function prepare(page, team, company) {
  const initial = await workspace(page);
  async function board(title, names, members) {
    const found = unique(initial.pipelines, title);
    if (found) return found;
    const stages = names.map((title, i) => ({ id: randomUUID(), title, completed: i === 2 }));
    const participants = Object.fromEntries(members.map((n, i) => [team[n].id, i ? "member" : "leader"]));
    const { id } = await write(page, pipelines, { action: "create", title, stages, participants });
    return { id, stages };
  }
  const copy = await board("Copywriting", ["Produção", "Revisão", "Aprovada"], [1, 3, 4, 5]);
  const video = await board("Vídeo", ["Edição", "Aguardando narração", "Concluída"], [2, 3, 6, 7, 8]);
  async function ensure(board, stage, draft) {
    const found = unique(initial.rows.filter(row => row.pipelineId === board.id), draft.title);
    if (found) return found;
    const [saved] = await write(page, items, [{
      action: "create", pipelineId: board.id, stageId: board.stages[stage].id, ...draft,
    }]);
    return saved;
  }
  const offer = await ensure(copy, 0, { kind: "offer", title: "Aurora", code: "AUR", productId: null });
  const task = { kind: "task", taskType: "operational", offerId: offer.id };
  const batch = await ensure(copy, 0, {
    ...task, taskType: "creative_batch", title: "Aurora · Leva 12",
    description: "A edição depende da entrega da narração pela Eva.",
    deadline: "2027-01-08", assigneeId: team[4].id,
    brief: { batch: 12, firstAd: 45, bodies: 4, hooks: 1 },
  });
  const voice = await ensure(video, 1, {
    ...task, title: "Aurora · Narração da leva 12", assigneeId: team[8].id,
    deadline: "2027-01-07", description: "Falta o áudio da abertura para iniciar a edição.",
  });
  if (!batch.relatedTaskIds?.includes(voice.id)) {
    await write(page, items, [{ action: "link", pipelineId: copy.id, id: batch.id,
      version: batch.version, targetId: voice.id }], "patch");
  }
  await ensure(copy, 1, { ...task, title: "Aurora · Revisão " + company, assigneeId: team[3].id });
  for (const [board, experienced, available] of [[copy, 4, 5], [video, 6, 7]]) {
    const approved = { ...task, title: "Aurora · Piloto aprovado", assigneeId: team[experienced].id };
    const previous = await ensure(board, 0, approved);
    const done = board.stages.find(stage => stage.completed);
    if (previous.stageId !== done.id) {
      await write(page, items, [{ ...approved, action: "update", id: previous.id, version: previous.version,
        pipelineId: board.id, stageId: done.id }], "patch");
    }
    for (const [i, n] of [experienced, experienced, available].entries()) {
      await ensure(board, 0, { ...task, title: "Fila · Ajuste " + (i + 1), assigneeId: team[n].id });
    }
  }
  const { rows, pipelines: boards } = await workspace(page);
  for (const [board, head, experienced, available] of [[copy, 1, 4, 5], [video, 2, 6, 7]]) {
    const { participants } = boards.find(p => p.id === board.id);
    assert.equal(participants[team[head].id], "leader");
    assert.equal(participants[team[3].id], "member");
    const queue = n => rows.filter(row => row.pipelineId === board.id && row.assigneeId === team[n].id);
    const completed = row => board.stages.some(stage => stage.id === row.stageId && stage.completed);
    const open = n => queue(n).filter(row => !completed(row)).length;
    assert.ok(open(experienced) > open(available));
    const previous = queue(experienced).find(row => completed(row) && row.offerId === offer.id);
    assert.ok(previous);
    const detail = await page.request.get(items + "?pipelineId=" + board.id + "&id=" + previous.id);
    assert.equal(detail.status(), 200);
    assert.ok((await detail.json())[0].events.some(event => event.completed && event.previousStage !== event.currentStage));
    assert.ok(!queue(available).some(completed));
  }
  const pieces = rows.filter(item => item.parentId === batch.id);
  assert.deepEqual(pieces.map(piece => piece.ad).sort(), [45, 46, 47, 48]);
  assert.ok(pieces.every(piece => piece.batch === 12 && piece.hook === 1 && piece.offerId === offer.id));
  const saved = rows.find(item => item.id === batch.id);
  assert.ok(saved.relatedTaskIds.includes(voice.id));
  return { copy, video, batch: saved, versions: rows.map(row => [row.id, row.version]).sort() };
}

function reschedule(batch, deadline) {
  const { id, version, pipelineId, stageId, title, description, kind, taskType, offerId, assigneeId, priority } = batch;
  return [{ action: "update", id, version, pipelineId, stageId, title, description, kind, taskType, offerId, assigneeId, priority, deadline }];
}

async function search(page, board, company) {
  await page.goto("/operacoes/esteiras?esteira=" + board.id, { timeout: 90000 });
  const button = name => page.getByRole("button", { name, exact: true });
  await button("Configurações da visualização").click();
  await button("Visualização avançada").click();
  await page.getByLabel("Buscar por título").fill("Aurora");
  await button("Aplicar").click();
  await expect(page.getByText("Aurora · Revisão " + company, { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Aurora · Revisão " + (company === "A" ? "B" : "A"))).toHaveCount(0);
  await expect(page.getByText("Fila · Ajuste 1", { exact: true })).toHaveCount(0);
}

const panel = "/agentes?agente=projetos";
const section = page => page.getByRole("region", { name: "Preparação da equipe" });

async function configure(page, team, roles, create = false) {
  const label = create ? "Criar Copywriting" : "Configurar Copywriting";
  await section(page).getByRole("button", { name: label }).click();
  for (const [n, role] of roles) {
    await page.getByRole("combobox", { name: "Papel de " + team[n].name, exact: true }).click();
    await page.getByRole("option", { name: role, exact: true }).click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
  }
  const saved = page.waitForResponse(r => r.url().endsWith(pipelines) && r.request().method() === (create ? "POST" : "PATCH"));
  await page.getByRole("button", { name: "Salvar esteira" }).click();
  const result = await saved;
  assert.equal(result.status(), create ? 201 : 200);
  await expect(section(page).getByRole("button", { name: "Configurar Copywriting" })).toBeVisible();
}

async function enter(page, team, company) {
  await page.goto(panel, { timeout: 90000 });
  const area = section(page);
  await expect(area).toContainText(company === "A" ? "Empresa Teste" : "Empresa B", { timeout: 20000 });
  await expect(area).toContainText("0 de 2");
  if (company === "B") await expect(area).toContainText("Slack desconectado");
  const { people } = await workspace(page);
  assert.ok(!JSON.stringify(people).includes("USLACKONLY"));
  const unauthorized = await page.request.post(pipelines, { data: {
    action: "create", title: "Sem vínculo", stages: [{ id: randomUUID(), title: "Entrada" }],
    participants: { USLACKONLY: "leader" },
  } });
  assert.equal(unauthorized.status(), 400);
  const unknown = await page.request.post(pipelines, { data: {
    action: "create", title: "Sem vínculo", stages: [{ id: randomUUID(), title: "Entrada" }],
    participants: { [randomUUID()]: "leader" },
  } });
  assert.equal(unknown.status(), 403);
  assert.ok(!unique((await workspace(page)).pipelines, "Sem vínculo"));
  await configure(page, team, [[1, "Líder"]], true);
  await expect(area).toContainText("Adicione um membro");
  await page.reload();
  await expect(area).toContainText("Adicione um membro");
  await configure(page, team, [[3, "Membro"], [4, "Membro"], [5, "Membro"]]);
  await expect(area).toContainText("crie a primeira tarefa");
}

async function revoke(page, member, team, copy, batch) {
  const url = items + "?pipelineId=" + copy.id + "&id=" + batch.id;
  const detail = await member.request.get(url);
  assert.equal(detail.status(), 200);
  const command = reschedule((await detail.json())[0], "2027-01-11");
  await write(member, items, command, "patch");
  const [updated] = await (await member.request.get(url)).json();
  const endpoint = "/api/operations/agents/executions";
  const headers = { "X-Agent-Scope": (await member.request.get(pipelines)).headers()["x-agent-scope"] };
  const data = { requestId: randomUUID(), action: "simulate", pipelineId: copy.id,
    itemId: batch.id, version: updated.version, boardVersion: copy.version };
  const simulate = () => member.request.post(endpoint, { headers, data });
  const simulation = await simulate();
  assert.equal(simulation.status(), 200);
  const receipt = await simulation.json();
  assert.equal(receipt.actorId, team[4].id);
  assert.equal(receipt.result.code, "simulated");
  assert.deepEqual(await (await simulate()).json(), receipt);
  assert.deepEqual((await (await member.request.get(url)).json())[0], updated);
  await configure(page, team, [[4, "Sem acesso"]]);
  assert.equal((await simulate()).status(), 403);
  assert.equal((await member.request.get(endpoint + "?requestId=" + data.requestId, { headers })).status(), 403);
  assert.equal((await member.request.get(url)).status(), 403);
  assert.equal((await member.request.patch(items, { data: reschedule(updated, "2027-01-12") })).status(), 403);
  assert.ok(!(await workspace(member)).pipelines.some(p => p.id === copy.id));
  await configure(page, team, [[4, "Membro"]]);
  const [resumed] = await (await member.request.get(url)).json();
  assert.equal(resumed.deadline, "2027-01-11");
  await write(page, items, reschedule(resumed, batch.deadline), "patch");
}

export async function reviewAurora(baseURL, teams, headless) {
  assert.match(baseURL, /^http:\/\/127\.0\.0\.1:\d+$/);
  const browser = await chromium.launch({ headless });
  try {
    const pages = [];
    async function open(person, colorScheme) {
      const context = await browser.newContext({ baseURL, colorScheme, storageState: person.path,
        serviceWorkers: "block", viewport: { width: 1440, height: 900 } });
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      pages.push(page);
      return page;
    }
    const evidence = mkdtempSync(join(tmpdir(), "symbach-aurora-"));
    const owners = [await open(teams[0][0], "light"), await open(teams[1][0], "dark")];
    for (const [i, owner] of owners.entries()) {
      const company = i ? "B" : "A";
      await enter(owner, teams[i], company).catch(async error => {
        await owner.screenshot({ path: join(evidence, "entrada.png") });
        console.log("Captura da preparação em", evidence);
        throw error;
      });
      const first = await prepare(owner, teams[i], company);
      const second = await prepare(owner, teams[i], company);
      assert.deepEqual(second.versions, first.versions);
      const { batch, copy } = second;
      const other = owners[1 - i];
      const detail = items + "?pipelineId=" + copy.id + "&id=" + batch.id;
      assert.equal((await owner.request.get(detail)).status(), 200);
      assert.equal((await other.request.get(detail)).status(), 403);
      assert.equal((await other.request.patch(items, { data: reschedule(batch, "2027-01-15") })).status(), 403);
      assert.ok(!(await workspace(other)).rows.some(row => row.id === batch.id));
      await write(owner, items, reschedule(batch, "2027-01-09"), "patch");
      const restored = await prepare(owner, teams[i], company);
      assert.equal(restored.batch.deadline, "2027-01-09");
      await owner.reload();
      await expect(section(owner)).toContainText("2 de 2");
      await section(owner).screenshot({ path: join(evidence, company + ".png"), animations: "disabled" });
      const contacts = owner.getByRole("region", { name: "Condições de contato" });
      await contacts.getByRole("button", { name: "Conferir contatos" }).click();
      await expect(contacts).toContainText(teams[i][4].name);
      await expect(contacts).not.toContainText(teams[1 - i][4].name);
      await expect(contacts).toContainText("vincular o Slack pelo perfil");
      if (i) {
        await expect(contacts).toContainText("Conecte o Slack");
        await expect(contacts.getByRole("button", { name: /Verificar no Slack/ })).toHaveCount(0);
      } else {
        await expect(contacts.getByRole("button", { name: "Verificar no Slack · Pedro Teste" })).toBeVisible();
      }
      await contacts.getByLabel("Buscar pessoa nos contatos").fill(i ? teams[i][4].name : "Pedro Teste");
      await expect(contacts.getByRole("heading", { level: 3 })).toHaveCount(1);
      await contacts.screenshot({ path: join(evidence, "contatos-" + company + ".png"), animations: "disabled" });
      const member = await open(teams[i][4], "light");
      await revoke(owner, member, teams[i], copy, restored.batch);
      await member.context().close();
    }
    for (const [i, owner] of owners.entries()) {
      const { pipelines: boards } = await workspace(owner);
      await search(owner, unique(boards, "Copywriting"), i ? "B" : "A");
    }
    const editor = await open(teams[0][6], "dark");
    const visible = (await workspace(editor)).pipelines;
    assert.ok(!unique(visible, "Copywriting"));
    const video = unique(visible, "Vídeo");
    await editor.goto("/operacoes/esteiras?esteira=" + video.id);
    await expect(editor.getByText("Aurora · Narração da leva 12", { exact: true }).first()).toBeVisible();
    console.log("Aurora nas empresas A e B. Leva 12 e quatro peças por empresa, prazo preservado e acesso cruzado negado.");
    console.log("Entrada, retomada e revogação imediata verificadas. Capturas em", evidence);
    if (headless) return;
    console.log("Ana e Caio em Copywriting, Marina em Vídeo de A. Feche as janelas para encerrar.");
    await Promise.all(pages.map(page => page.isClosed() ? undefined : page.waitForEvent("close", { timeout: 0 })));
  } finally {
    await browser.close();
  }
}
