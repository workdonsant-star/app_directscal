import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { checkScreenSizes, resumeDraft, textSample } from "./aurora-experience.mjs";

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
  const open = await conversation(member, { action: "open", requestId: randomUUID(), offerId: batch.offerId, batch: 12 });
  assert.ok(open.threadId);
  await configure(page, team, [[4, "Sem acesso"]]);
  assert.deepEqual((await conversation(member)).topics, []);
  await conversation(member, { action: "refresh", requestId: randomUUID(), threadId: open.threadId }, 403);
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

async function projectWork(page, query = "offer=aurora&batch=12", status = 200) {
  const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
  const response = await page.request.get("/api/operations/agents/work?" + query, { headers });
  assert.equal(response.status(), status, await response.text());
  return response.json();
}

async function checkSources(owner, editor, member, team, batch, video) {
  const before = await workspace(owner);
  const endpoint = "/api/operations/agents/intents";
  const payload = { requestId: randomUUID(), message: "Quando sai a leva 12 da Aurora?" };
  const headersFor = async page => ({ "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] });
  const interpret = async (page, data = payload) => page.request.post(endpoint, { data, headers: await headersFor(page) });
  const offline = await interpret(owner);
  assert.equal(offline.status(), 503);
  const unavailable = await offline.json();
  assert.equal(unavailable.reason, "provider_unavailable");
  assert.equal(unavailable.status, "failed");
  assert.ok(unavailable.recordedAt && unavailable.catalogRevision);
  assert.deepEqual(await (await interpret(owner)).json(), unavailable);
  assert.equal((await interpret(owner, { ...payload, message: "Outra mensagem" })).status(), 409);
  assert.equal((await interpret(member)).status(), 403);
  const answer = await projectWork(owner);
  assert.equal(answer.status, "found");
  assert.equal(answer.offer.id, batch.offerId);
  assert.deepEqual(answer.progress, { pieces: 4, completed: 0 });
  assert.ok(Date.parse(answer.readAt));
  const saved = answer.tasks.find(row => row.id === batch.id);
  assert.equal(saved.originalDeadline, "2027-01-08");
  assert.equal(saved.deadline, "2027-01-09");
  assert.equal(saved.assigneeId, team[4].id);
  assert.equal(saved.stage, before.pipelines.find(p => p.id === batch.pipelineId).stages.find(s => s.id === batch.stageId).title);
  assert.equal(saved.forecast.reason, "dependency");
  const voice = answer.tasks.find(row => row.id === saved.dependencies[0]);
  assert.equal(voice.title, "Aurora · Narração da leva 12");
  assert.equal(voice.forecast.reason, "insufficient_history");
  assert.equal(voice.forecast.at, null);
  assert.deepEqual(answer.tasks.filter(row => row.parentId === saved.id).map(row => row.ad), [45, 46, 47, 48]);
  const restricted = await projectWork(member);
  assert.equal(restricted.tasks.length, 5);
  assert.ok(!JSON.stringify(restricted).includes(voice.id));
  assert.equal((await projectWork(editor)).status, "unavailable");
  await projectWork(owner, "offer=Aurora&offerId=" + batch.offerId, 400);
  await projectWork(owner, "offer=Aurora&batch=12&batch=3", 400);
  for (const row of answer.tasks) {
    assert.equal((await owner.request.get(items + "?pipelineId=" + row.pipelineId + "&id=" + row.id)).status(), 200);
  }
  await owner.goto(saved.href);
  await expect(owner.getByRole("dialog", { name: saved.title, exact: true })).toBeVisible();
  const api = "/api/operations/projects";
  const headers = { "X-Project-Scope": (await owner.request.get(api)).headers()["x-project-scope"] };
  const change = async data => {
    const response = await owner.request.post(api, { headers, data: { ...data, requestId: randomUUID() } });
    assert.equal(response.status(), 200, await response.text());
    return (await response.json()).projects.find(project => project.title === saved.title);
  };
  const project = await change({ action: "create", fields: { title: saved.title, kind: "oferta", objective: "",
    owner: "Dono", deadline: "2027-01-30", status: "planejada" } });
  assert.deepEqual((await projectWork(owner)).commitments, []);
  const linked = await change({ action: "link", id: project.id, version: project.version, item: batch.id });
  const result = await projectWork(owner);
  assert.deepEqual(result.commitments.map(c => [c.id, c.itemIds, c.deadline]), [[project.id, [batch.id], "2027-01-30"]]);
  assert.equal(result.tasks.find(row => row.id === batch.id).deadline, "2027-01-09");
  assert.deepEqual((await projectWork(member)).commitments, []);
  await change({ action: "access", id: project.id, version: linked.version, participant: team[6].id, enabled: true });
  assert.equal((await projectWork(editor, "offerId=" + batch.offerId)).status, "unavailable");
  assert.equal((await editor.request.patch(items, { data: reschedule(batch, "2027-01-21") })).status(), 403);
  assert.deepEqual((await workspace(owner)).rows.map(row => [row.id, row.version]).sort(),
    before.rows.map(row => [row.id, row.version]).sort());
  await write(owner, items, [{ action: "create", kind: "offer", pipelineId: video.id,
    stageId: video.stages[0].id, title: "Aurora", code: "AUX", productId: null }]);
  const ambiguous = await projectWork(owner);
  assert.equal(ambiguous.status, "clarify");
  assert.equal(ambiguous.choices.length, 2);
  assert.equal((await projectWork(member)).status, "found");
  assert.equal((await projectWork(owner, "offerId=" + batch.offerId + "&batch=12")).status, "found");
}

async function checkGuidance(owner, leader, member, videoLeader, outsider, team, batch, invoke) {
  const api = "/api/operations/agents/guidance";
  const { pipelineId, offerId } = batch;
  const action = async (page, data, status = 200) => {
    const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
    const result = data ? await page.request.post(api, { data, headers }) :
      await page.request.get(api + "?pipelineId=" + pipelineId, { headers });
    assert.equal(result.status(), status, await result.text());
    return (await result.json()).events;
  };
  const ruleId = randomUUID(), eventId = randomUUID(), personId = team[5].id;
  const scope = { pipelineId, offerId, batchId: null, taskType: "operational" };
  const rule = { ...scope, ruleId, eventId, explicit: true, action: "add", value: { type: "exclude", personId, until: null } };
  const resolve = (overrides = {}) => invoke(team[0].id, { ...scope, action: "resolve", ...overrides });
  for (const page of [member, videoLeader, outsider]) {
    await action(page, rule, 403);
    await action(page, null, 403);
  }
  await action(owner, { ...rule, explicit: false }, 400);
  await action(owner, { ...rule, origin: "report" }, 400);
  await action(owner, { ...rule, value: { ...rule.value, until: "2001-01-01T00:00:00Z" } }, 400);
  assert.deepEqual(await action(owner), []);
  const board = (await workspace(owner)).pipelines.find(p => p.id === pipelineId);
  const [task] = await write(owner, items, [{ pipelineId, offerId, action: "create", kind: "task", taskType: "operational",
    stageId: board.stages[0].id, title: "Atribuição com revisão" }]);
  const draft = { action: "assign", itemId: task.id, personId, boardVersion: board.version,
    version: task.version, revision: (await resolve()).revision };
  const added = await action(leader, rule);
  assert.equal(added[0].role, "leader");
  assert.equal(added[0].actorId, team[1].id);
  assert.equal(added[0].previous, null);
  assert.ok(added[0].active);
  assert.deepEqual(await action(leader, rule), added);
  await action(leader, { ...rule, value: { ...rule.value, type: "prefer" } }, 409);
  const restricted = await resolve();
  assert.deepEqual(restricted.excluded, [personId]);
  assert.deepEqual((await resolve({ taskType: "vsl" })).excluded, []);
  await assert.rejects(invoke(team[0].id, draft), { code: "PT409" });
  await assert.rejects(invoke(team[0].id, { ...draft, revision: restricted.revision }), { code: "PT403" });
  const update = { action: "change", explicit: true, eventId: randomUUID(), ruleId, version: 1, pipelineId,
    value: { type: "prefer", personId, until: null } };
  const changed = await action(owner, update);
  assert.deepEqual(changed[0].previous, rule.value);
  assert.deepEqual(changed[0].value, update.value);
  assert.deepEqual((await resolve()).preferred, [personId]);
  await action(owner, { ...update, eventId: randomUUID() }, 409);
  const receipt = await invoke(team[0].id, { ...draft, revision: (await resolve()).revision });
  assert.equal(receipt[0].version, task.version + 1);
  assert.equal((await workspace(owner)).rows.find(row => row.id === task.id).assigneeId, personId);
  const withdraw = { action: "withdraw", explicit: true, eventId: randomUUID(), ruleId, version: 2, pipelineId };
  const removed = await action(owner, withdraw);
  assert.equal(removed.length, 3);
  assert.deepEqual(removed[0].previous, update.value);
  assert.equal(removed[0].value, null);
  assert.deepEqual(await action(owner, withdraw), removed);
  assert.deepEqual((await resolve()).preferred, []);
  const local = { ...rule, eventId: randomUUID(), ruleId: randomUUID(), batchId: batch.id,
    taskType: null, value: { type: "language", style: "formal", until: null } };
  await action(leader, local);
  assert.equal((await resolve()).style, null);
  assert.equal((await resolve({ batchId: batch.id, taskType: "creative_batch" })).style, "formal");
  await write(owner, items, [{ action: "archive", id: batch.id, version: batch.version, pipelineId }], "patch");
  assert.equal((await action(owner)).find(row => row.eventId === local.eventId).active, false);
}

async function checkDistribution(owner, member, outsider, team, offerId) {
  const endpoint = "/api/operations/agents/distribution";
  const headers = { "X-Agent-Scope": (await owner.request.get(pipelines)).headers()["x-agent-scope"] };
  const run = async (data, expected = 200, page = owner) => {
    const scope = page === owner ? headers : { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
    const response = typeof data === "string" ? await page.request.get(endpoint + "?requestId=" + data, { headers: scope })
      : await page.request.post(endpoint, { headers: scope, data });
    assert.equal(response.status(), expected, await response.text());
    return response.json();
  };
  const { pipelines: boards } = await workspace(owner);
  for (const [title, specialty, experienced, alternate] of [["Copywriting", "copy", 4, 5], ["Vídeo", "video", 6, 7]]) {
    const board = unique(boards, title);
    const pipelineId = board.id, deadline = "2027-01-20", taskType = "operational";
    const [target] = await write(owner, items, [{ action: "create", pipelineId, stageId: board.stages[0].id,
      kind: "task", title: "Distribuição · " + title, offerId, taskType, deadline }]);
    const plan = { action: "plan", requestId: randomUUID(), pipelineId, offerId, taskType, deadline, itemId: target.id, nominee: null };
    const choice = await run(plan);
    assert.equal(choice.state, "selected");
    assert.equal(choice.specialty, specialty);
    assert.equal(choice.reason, "experience");
    assert.equal(choice.selectedId, team[experienced].id);
    assert.ok(choice.explanation.includes(team[experienced].name));
    assert.ok(choice.candidates.find(c => c.personId === team[alternate].id && !c.eligible));
    assert.deepEqual(await run(plan.requestId), choice);
    await run(plan.requestId, 403, outsider);
    await run(plan, 403, member);
    await run({ ...plan, moveQueue: true }, 409);
    for (const [flag, reason] of [["moveQueue", "queue"], ["changePriority", "priority"]]) {
      const blocked = await run({ ...plan, requestId: randomUUID(), [flag]: true });
      assert.equal(blocked.state, "needs_leader");
      assert.equal(blocked.reason, reason);
      assert.equal(blocked.selectedId, null);
    }
    const fresh = { ...plan, requestId: randomUUID(), taskType: "vsl", itemId: null };
    assert.equal((await run(fresh)).reason, "no_history");
    const personId = team[alternate].id;
    assert.equal((await run({ ...fresh, requestId: randomUUID(), nominee: personId })).reason, "indication");
    const change = { action: "availability", requestId: randomUUID(), pipelineId, personId: team[experienced].id, until: "2099-01-01T00:00:00Z" };
    assert.equal((await run(change)).state, "availability");
    assert.equal((await run({ ...plan, requestId: randomUUID() })).state, "needs_leader");
    const rule = { action: "add", explicit: true, eventId: randomUUID(), ruleId: randomUUID(), pipelineId, offerId,
      batchId: null, taskType, value: { type: "prefer", personId, until: null } };
    const guidance = await owner.request.post("/api/operations/agents/guidance", { headers, data: rule });
    assert.equal(guidance.status(), 200, await guidance.text());
    const apply = { action: "assign", requestId: randomUUID(), planId: plan.requestId };
    const receipt = await run(apply);
    assert.equal(receipt.state, "assigned");
    assert.equal(receipt.selectedId, personId);
    assert.equal(receipt.reason, "guidance");
    assert.equal(receipt.appliedVersion, target.version + 1);
    assert.equal(receipt.candidates.find(c => c.personId === team[experienced].id).available, false);
    assert.deepEqual(await run(apply), receipt);
    await run({ ...apply, requestId: randomUUID() }, 409);
    assert.equal((await workspace(owner)).rows.find(r => r.id === target.id).assigneeId, personId);
    assert.equal((await run({ ...plan, requestId: randomUUID() })).reason, "occupied");
    assert.deepEqual(await run(plan.requestId), choice);
    await run({ ...change, requestId: randomUUID(), until: null });
    if (specialty === "copy") {
      await owner.goto(panel);
      await configure(owner, team, [[experienced, "Sem acesso"]]);
      const redacted = await run(plan.requestId);
      assert.equal(redacted.selectedId, null);
      assert.ok(!JSON.stringify(redacted).includes(team[experienced].name));
      await configure(owner, team, [[experienced, "Membro"]]);
    }
  }
  console.log("Distribuição de copy e vídeo, mudança de disponibilidade, orientação e acesso atual conferidos.");
}

async function checkPanel(owner, reopened, batch, evidence) {
  const name = "Gestor de projetos";
  const button = page => page.getByRole("button", { name, exact: true });
  const drawer = page => page.getByRole("complementary", { name });
  const field = page => page.getByRole("textbox", { name: "Mensagem para " + name });
  const source = page => page.getByRole("link", { name: batch.title, exact: true });
  await button(owner).click();
  await expect(field(owner)).toBeFocused();
  await expect(drawer(owner)).toContainText("09/01/2027");
  await field(owner).fill("Rascunho");
  await field(owner).press("Shift+Enter");
  await field(owner).pressSequentially("privado");
  await field(owner).press("Escape");
  await expect(button(owner)).toBeFocused();
  await button(owner).press("Enter");
  await expect(field(owner)).toHaveValue("Rascunho\nprivado");
  await resumeDraft(owner, evidence);
  await drawer(owner).screenshot({ path: join(evidence, "conversa-clara.png"), animations: "disabled" });
  await reopened.goto(panel);
  await button(reopened).click();
  const current = drawer(reopened);
  await expect(field(reopened)).toHaveValue("");
  await expect(current).toContainText("Mudou · prazo");
  await current.getByRole("tab", { name: "Conversas" }).click();
  await expect(source(reopened)).toHaveCount(0);
  await current.getByRole("tab", { name: "Ações" }).click();
  await expect(source(reopened)).toBeVisible();
  await current.getByRole("tab", { name: "Tudo" }).click();
  const sent = [];
  const pattern = "**/api/operations/agents/conversations";
  await reopened.route(pattern, async route => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push(route.request().postDataJSON());
    if (sent.length !== 1) return route.fallback();
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    await route.abort();
  });
  await field(reopened).fill("E agora?");
  await field(reopened).press("Enter");
  await expect(current.getByRole("alert")).toContainText("Falha");
  await current.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(current.getByRole("status")).toContainText("Concluído");
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  await reopened.unroute(pattern);
  await expect(field(reopened)).toBeFocused();
  await current.screenshot({ path: join(evidence, "conversa-escura.png"), animations: "disabled" });
  await source(reopened).click();
  await expect(reopened).toHaveURL(new RegExp("tarefa=" + batch.id));
  await expect(reopened.getByRole("dialog").getByRole("button", { name: batch.title + ". Editar título", exact: true })).toBeVisible();
  await expect(reopened.locator('aside[aria-label="Gestor de projetos"]')).toBeAttached();
  await owner.setViewportSize({ width: 375, height: 812 });
  const mobile = owner.getByRole("dialog", { name });
  await expect(mobile).toBeVisible();
  await expect(field(owner)).toHaveValue("Rascunho\nprivado");
  await owner.screenshot({ path: join(evidence, "conversa-movel.png"), animations: "disabled" });
  await source(owner).click();
  await expect(mobile).toHaveCount(0);
  await expect(owner).toHaveURL(new RegExp("tarefa=" + batch.id));
  await owner.setViewportSize({ width: 1440, height: 900 });
  await owner.goto(panel);
  console.log("Conversa no shell, rascunho, retomada, repetição após resposta perdida e fontes em celular e desktop em", evidence);
  return sent[0];
}

async function conversation(page, data, expected = 200) {
  const api = "/api/operations/agents/conversations";
  const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
  const response = data?.method ? await page.request.fetch(api + "?threadId=" + data.threadId, { headers, method: data.method })
    : data ? await page.request.post(api, { headers, data }) : await page.request.get(api, { headers });
  assert.equal(response.status(), expected, await response.text());
  return response.json();
}

async function checkOrders(owner, member, team, batch, setClassifier, failLastPiece, evidence, checkDelivery, reopened) {
  const { pipelineId, offerId } = batch;
  const order = "Crie duas levas para Aurora, cada uma com um hook e dois bodies";
  const ask = message => ({ action: "ask", requestId: randomUUID(), message });
  const headers = { "X-Agent-Scope": (await owner.request.get(pipelines)).headers()["x-agent-scope"] };
  const query = async requestId => {
    const response = await owner.request.get("/api/operations/agents/conversations?requestId=" + requestId, { headers });
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  const rows = async () => (await workspace(owner)).rows.filter(row => row.offerId === offerId && row.batch > 18);
  await setClassifier(true);
  assert.equal((await conversation(owner, ask("E se fizéssemos duas levas?"))).status, "simulated");
  assert.equal((await conversation(owner, ask(order))).status, "clarification");
  const duplicate = (await workspace(owner)).rows.find(row => row.kind === "offer" && row.title === "Aurora" && row.id !== offerId);
  await write(owner, items, [{ action: "archive", id: duplicate.id, pipelineId: duplicate.pipelineId, version: duplicate.version }], "patch");
  assert.equal((await conversation(owner, ask("Crie duas levas para Aurora"))).status, "clarification");
  assert.equal((await conversation(owner, ask("E se fizéssemos duas levas para Aurora com um hook e dois bodies?"))).status, "simulated");
  assert.equal((await conversation(owner, ask(order))).status, "clarification");
  await conversation(member, ask(order), 403);
  assert.equal((await rows()).length, 0);
  const rule = { action: "add", explicit: true, eventId: randomUUID(), ruleId: randomUUID(), pipelineId, offerId,
    taskType: "creative_batch", batchId: null, value: { type: "prefer", personId: team[5].id, until: null } };
  const changed = await owner.request.post("/api/operations/agents/guidance", { headers, data: rule });
  assert.equal(changed.status(), 200, await changed.text());
  const name = "Gestor de projetos";
  const trigger = page => page.getByRole("button", { name, exact: true });
  const receipt = page => page.getByRole("region", { name: "Recibo do pedido" });
  await owner.goto(panel);
  await trigger(owner).click();
  const side = owner.getByRole("complementary", { name });
  const topics = side.getByRole("combobox", { name: "Assunto da conversa" });
  await topics.click();
  await owner.getByRole("option", { name: "Nova conversa" }).click();
  await expect(side.getByRole("region", { name: "Plano de conclusão" })).toBeVisible();
  await side.getByRole("textbox").fill(order);
  const reply = owner.waitForResponse(res => res.request().method() === "POST" && res.url().endsWith("/agents/conversations"));
  await side.getByRole("textbox").press("Enter");
  const response = await reply;
  const request = response.request().postDataJSON();
  const result = await response.json();
  assert.equal(result.status, "completed", JSON.stringify({ message: result.message, status: result.status }));
  await expect(receipt(owner).getByRole("link")).toHaveCount(6);
  await expect(side.getByText("Reportar ação")).toHaveCount(0);
  await side.screenshot({ path: join(evidence, "recibo-claro.png"), animations: "disabled" });
  assert.equal(result.receipt.channel, "panel");
  assert.equal(result.receipt.communication, "not_requested");
  assert.deepEqual(result.receipt.batches.map(row => row.batch), [19, 20]);
  assert.equal((await rows()).length, 6);
  assert.deepEqual((await conversation(owner, request)).receipt, result.receipt);
  assert.deepEqual(await query(request.requestId), result.receipt);
  assert.equal((await rows()).length, 6);
  for (const row of result.receipt.batches) {
    assert.equal(row.assignee, team[5].name);
    assert.ok(row.explanation.includes(team[5].name));
    assert.equal(row.pieces.length, 2);
    for (const item of [row.parent, ...row.pieces]) {
      const detail = await owner.request.get(items + "?pipelineId=" + pipelineId + "&id=" + item.id);
      const [saved] = await detail.json();
      assert.equal(saved.title, item.title);
      assert.equal(saved.assigneeId, team[5].id);
      assert.equal(saved.events.length, 1);
      assert.equal(saved.events[0].snapshot.title, item.title);
    }
  }
  const current = await conversation(owner, { method: "GET", threadId: result.threadId });
  assert.deepEqual(current.receipt, result.receipt);
  const other = receipt(reopened);
  await reopened.goto(panel);
  await trigger(reopened).click();
  await expect(other.getByRole("link")).toHaveCount(6);
  await other.getByRole("button", { name: "Por que tomei essa decisão?" }).first().press("Enter");
  await expect(other).toContainText(result.receipt.batches[0].explanation);
  await reopened.getByRole("complementary", { name }).screenshot({ path: join(evidence, "recibo-escuro.png"), animations: "disabled" });
  for (const row of result.receipt.batches) {
    await expect(other.locator('[data-action-id="' + row.decisionId + '"]')).toHaveAttribute("data-version", String(row.parent.version));
    assert.deepEqual(row.reportTarget, { actionId: row.decisionId, itemId: row.parent.id, version: row.parent.version });
    for (const item of [row.parent, ...row.pieces]) {
      const link = other.locator('a[href="' + item.href + '"]');
      await expect(link).toHaveText(item.title);
      await link.click();
      await expect(reopened).toHaveURL(new RegExp("tarefa=" + item.id));
      await expect(reopened.getByRole("dialog").getByRole("button", { name: item.title + ". Editar título", exact: true })).toBeVisible();
      if (item === row.parent) {
        await reopened.getByRole("dialog").getByRole("tab", { name: "Atividade" }).click();
        await reopened.getByRole("dialog").getByText("Ações dos agentes", { exact: true }).click();
        await expect(reopened.getByRole("dialog").locator('[data-action-id="' + row.decisionId + '"]'))
          .toHaveAttribute("data-version", String(row.parent.version));
      }
      await reopened.goto(panel);
      await trigger(reopened).click();
    }
  }
  assert.equal((await rows()).length, 6);
  await owner.goto(result.receipt.batches[0].parent.href);
  await owner.reload();
  await expect(owner.getByRole("dialog").getByRole("button", { name: "Aurora · Leva 19. Editar título" })).toBeVisible();
  await owner.goto("/operacoes/esteiras?esteira=" + pipelineId);
  const format = owner.getByRole("combobox", { name: "Formato", exact: true });
  await expect(owner.getByText("Aurora · Leva 19", { exact: true }).first()).toBeVisible();
  await owner.getByRole("button", { name: "Configurações da visualização" }).click();
  await owner.getByRole("button", { name: "Visualização avançada" }).click();
  await format.click();
  await owner.getByRole("option", { name: "Kanban", exact: true }).click();
  await owner.getByRole("button", { name: "Aplicar", exact: true }).click();
  const region = owner.getByRole("region", { name: "Kanban por etapa" });
  await expect(region.getByText("Aurora · Leva 20", { exact: true }).first()).toBeVisible();
  await owner.reload();
  await expect(region.getByText("Aurora · Leva 19", { exact: true }).first()).toBeVisible();
  await owner.screenshot({ path: join(evidence, "pedido-kanban.png"), animations: "disabled" });
  const retry = ask(order);
  await failLastPiece(68);
  const interrupted = await conversation(owner, retry);
  assert.equal(interrupted.status, "partial");
  assert.equal(interrupted.receipt.next, 2);
  assert.equal((await rows()).length, 9);
  await failLastPiece(false);
  const recovery = owner.getByRole("region", { name: "Disponibilidade do Gestor" });
  await owner.evaluate(() => window.dispatchEvent(new Event("focus")));
  await recovery.locator("summary").press("Enter");
  await expect(recovery).toContainText(retry.requestId.slice(-8));
  await owner.screenshot({ path: join(evidence,"retomada-claro.png"), animations:"disabled" });
  const resume = { action: "resume", requestId: retry.requestId };
  await conversation(member, resume, 403);
  await recovery.getByRole("button", { name: "Retomar pedido" }).press("Enter");
  await expect(recovery).toContainText("Pedido concluído", { timeout: 15000 });
  const resumed = await conversation(owner, resume);
  assert.deepEqual((await conversation(owner,retry)).receipt, resumed.receipt);
  assert.equal(resumed.status, "completed");
  assert.deepEqual(resumed.receipt.batches[0], interrupted.receipt.batches[0]);
  assert.equal((await rows()).length, 12);
  const slack = await checkDelivery(order, query, pipelineId);
  assert.equal(slack.communication, "sent");
  assert.equal(slack.channel, "slack");
  assert.equal(slack.batches.length, 2);
  assert.equal((await rows()).length, 18);
  await setClassifier(false);
  console.log("Pedido claro, hipótese, pergunta, retomada, recibo e correspondência com tarefa, histórico, Lista e Kanban conferidos.");
  return [result.receipt, slack];
}

async function checkPreferences(owner, mobile, member, evidence) {
  const endpoint = "/api/operations/agents/preferences";
  const setup = owner.getByRole("region", { name: "Informes do Gestor" });
  await expect(setup).toContainText("Prévia com dados fictícios");
  await setup.getByRole("combobox").click();
  await owner.getByRole("option", { name: "Atualizações curtas" }).click();
  await expect(setup).toContainText("A narração chegou");
  await setup.getByRole("button", { name: "Salvar preferência" }).press("Enter");
  await expect(setup).toContainText("Preferência salva");
  await owner.reload();
  await expect(setup.getByRole("combobox")).toHaveText("Atualizações curtas");
  await setup.screenshot({ path: join(evidence, "informes.png"), animations: "disabled" });
  const company = "/configuracoes?secao=empresa";
  const work = owner.getByRole("region", { name: "Expediente", exact: true });
  const pattern = "**" + endpoint;
  await owner.route(pattern, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await owner.goto(company);
  await expect(work.getByRole("alert")).toContainText("Não foi possível carregar");
  await work.getByRole("button", { name: "Tentar novamente" }).click();
  await work.getByLabel("Início").fill("18:30");
  await work.getByRole("button", { name: "Salvar expediente" }).click();
  await expect(work.getByRole("alert")).toContainText("fim posterior");
  await work.getByLabel("Início").fill("09:30");
  await work.getByRole("button", { name: "Sábado", exact: true }).press("Space");
  await work.getByRole("button", { name: "Salvar expediente" }).press("Enter");
  await expect(work).toContainText("Preferência salva");
  await owner.reload();
  await expect(work.getByLabel("Início")).toHaveValue("09:30");
  await expect(work.getByRole("button", { name: "Sábado", exact: true })).toHaveAttribute("aria-pressed", "true");
  await work.screenshot({ path: join(evidence, "expediente.png"), animations: "disabled" });
  await mobile.goto(company);
  await expect(mobile.getByRole("region", { name: "Expediente", exact: true }).getByLabel("Fim")).toHaveValue("18:00");
  await mobile.getByRole("region", { name: "Expediente", exact: true }).screenshot({ path: join(evidence, "expediente-movel.png") });
  const nav = mobile.getByRole("button", { name: "Abrir navegação" });
  const bell = mobile.getByRole("button", { name: "Notificações", exact: true });
  const quiet = mobile.getByRole("region", { name: "Não perturbe" });
  await nav.tap();
  await bell.tap();
  await quiet.getByRole("switch").tap();
  await quiet.getByLabel("Fim").fill("10:00");
  await quiet.getByRole("button", { name: "Salvar silêncio" }).tap();
  await expect(quiet).toContainText("Preferência salva");
  await mobile.reload();
  await nav.tap();
  await bell.tap();
  await expect(quiet.getByLabel("Fim")).toHaveValue("10:00");
  for (const input of await quiet.locator('input[type="time"]').all()) {
    const box = await input.boundingBox();
    assert.ok(box.width >= 130 && box.x >= 0 && box.x + box.width <= 375);
  }
  await mobile.screenshot({ path: join(evidence, "silencio-movel.png"), animations: "disabled" });
  await member.goto("/inicio");
  await expect(member.getByRole("region", { name: "Suas prioridades" }).getByText("Você não tem tarefas abertas nas esteiras disponíveis.")).toBeVisible();
  await member.getByRole("button", { name: "Notificações" }).click();
  const personal = member.getByRole("region", { name: "Não perturbe" });
  await expect(personal.getByRole("switch")).not.toBeChecked();
  await personal.getByRole("switch").click();
  await personal.getByLabel("Fim").fill("10:00");
  await personal.getByRole("button", { name: "Salvar silêncio" }).click();
  await expect(personal).toContainText("Preferência salva");
  await member.screenshot({ path: join(evidence, "silencio.png"), animations: "disabled" });
  await owner.goto(panel);
  console.log("Expediente, prévia e silêncio individual em 375 e 1440 px, erro de consulta e recarga conferidos em", evidence);
}

async function checkToday(owner, member, leader, outside, hidden, second, evidence, mobile) {
  const api = "/api/operations/overview";
  const headers = async page => ({ "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] });
  async function read(page, status = 200) {
    const response = await page.request.get(api + "?today=1", { headers: await headers(page) });
    assert.equal(response.status(), status, await response.text());
    return response.json();
  }
  const original = (await workspace(owner)).rows.find(t => t.title === "Aurora · Leva 12");
  assert.ok(original.archived);
  const archived = await read(owner);
  assert.ok(!archived.offers.some(row => row.tasks.some(t => t.id === original.id)));
  await write(owner, items, [{ action: "restore", pipelineId: original.pipelineId, id: original.id, version: original.version }], "patch");
  const before = await read(owner);
  const aurora = before.offers.find(row => row.offer.title === "Aurora");
  assert.equal(aurora.commitments.length, 1);
  assert.equal(before.actions.filter(row => row.kind === "created").length, 6);
  assert.equal((await read(leader)).offers.find(row => row.offer.id === aurora.offer.id).commitments.length, 0);
  await read(member, 403);
  assert.ok(!(await read(outside)).offers.some(row => row.offer.id === aurora.offer.id));
  assert.equal((await outside.request.get(api + "?today=1", { headers: await headers(owner) })).status(), 409);
  const batch = (await workspace(owner)).rows.find(t => t.offerId === aurora.offer.id && t.title === "Aurora · Leva 12");
  const { pipelineId, stageId } = batch;
  await write(owner, items, Array.from({ length: 20 - before.offers.length }, (_, i) => ({
    action: "create", kind: "offer", pipelineId, stageId, title: "Portfólio " + (i + 1), code: "PF" + i, productId: null,
  })));
  const table = page => page.getByRole("table", { name: "Ofertas e combinados" });
  const visit = page => page.waitForResponse(r => r.url().endsWith(api) && r.request().method() === "POST");
  const entered = visit(owner);
  await owner.goto("/inicio");
  await expect(owner.getByRole("heading", { name: "Hoje", exact: true })).toBeVisible();
  const recorded = await entered;
  assert.equal(recorded.status(), 200, await recorded.text());
  await expect(table(owner).getByRole("row")).toHaveCount(21);
  await expect(owner.getByRole("button", { name: "Ofertas 20" })).toBeVisible();
  const select = async label => {
    await owner.getByRole("combobox", { name: "Filtrar por oferta" }).click();
    await owner.getByRole("option", { name: label, exact: true }).click();
  };
  await select("Portfólio 1 · PF0");
  await expect(table(owner).getByRole("row")).toHaveCount(2);
  await expect(owner.getByRole("button", { name: "Combinados 0" })).toBeVisible();
  await expect(table(owner)).toContainText("Dados insuficientes");
  await expect(owner.getByRole("region", { name: "Providências do Gestor" })).not.toContainText("Aurora");
  await select("Aurora · AUR");
  await expect(owner.getByRole("button", { name: "Combinados 1" })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Ofertas 1" })).toBeVisible();
  await expect(owner.getByRole("region", { name: "Providências do Gestor" }).getByRole("link")).toHaveCount(6);
  await table(owner).getByRole("button", { name: "Aurora", exact: true }).click();
  await expect(table(owner)).toContainText("Planejada");
  await table(owner).locator("summary").first().press("Enter");
  await owner.screenshot({ path: join(evidence, "hoje-claro.png"), animations: "disabled" });
  await owner.getByRole("button", { name: /Tarefas bloqueadas/ }).click();
  const source = owner.getByRole("region", { name: "Indicadores" }).getByRole("link", { name: batch.title, exact: true });
  await source.click();
  await expect(owner).toHaveURL(new RegExp("tarefa=" + batch.id));
  await expect(owner.getByRole("dialog", { name: batch.title, exact: true })).toBeVisible();
  const previous = await read(owner);
  assert.equal(previous.seen[batch.id], batch.version);
  await write(owner, items, reschedule(batch, "2025-01-07"), "patch");
  await hidden.addInitScript(() => Object.defineProperty(document, "visibilityState", { value: "hidden" }));
  const posts = [];
  hidden.on("request", r => { if (r.url().endsWith(api) && r.method() === "POST") posts.push(r); });
  await hidden.goto("/inicio");
  await expect(table(hidden)).toBeVisible();
  await expect(hidden.getByRole("button", { name: "Gestor de projetos", exact: true })).toBeVisible();
  assert.deepEqual(posts, []);
  assert.equal((await read(second)).seen[batch.id], batch.version);
  const secondVisit = visit(second);
  await second.goto("/inicio");
  await expect(second.getByRole("region", { name: "Desde sua última visita" })).toContainText(batch.title);
  await expect(second.getByRole("region", { name: "Desde sua última visita" })).toContainText("Novo prazo em 07/01/2025");
  await expect(table(second)).toContainText("Em atraso");
  assert.equal((await secondVisit).status(), 200);
  await second.screenshot({ path: join(evidence, "hoje-escuro.png"), animations: "disabled" });
  const stale = await owner.request.post(api, { headers: await headers(owner),
    data: { action: "seen", items: [{ id: batch.id, version: batch.version }] } });
  assert.equal(stale.status(), 200);
  assert.ok((await read(owner)).seen[batch.id] > batch.version);
  await second.reload();
  await expect(second.getByRole("region", { name: "Desde sua última visita" })).not.toContainText(batch.title);
  await second.getByRole("link", { name: "Analytics", exact: true }).click();
  await second.getByRole("tab", { name: "Operação", exact: true }).click();
  await second.getByRole("tab", { name: "Rotinas e ativos de gestão" }).click();
  await mobile.goto("/inicio");
  await table(mobile).getByRole("button", { name: "Aurora", exact: true }).tap();
  const identity = await table(mobile).getByRole("button", { name: "Aurora", exact: true }).boundingBox();
  assert.ok(identity.height < 40);
  await expect(table(mobile)).toContainText("Planejada");
  await mobile.screenshot({ path: join(evidence, "hoje-movel.png"), animations: "disabled" });
  await mobile.getByRole("button", { name: "Abrir navegação" }).tap();
  await mobile.getByRole("button", { name: "Gestor de projetos", exact: true }).tap();
  const topic = mobile.getByRole("combobox", { name: "Assunto da conversa" });
  await expect(topic).toContainText("Aurora · Leva 23");
  await topic.tap();
  await mobile.getByRole("option", { name: "Aurora", exact: true }).tap();
  const order = mobile.getByRole("region", { name: "Recibo do pedido" });
  await expect(order).toContainText("Leva 23");
  await order.getByRole("button", { name: "Por que tomei essa decisão?" }).first().tap();
  await expect(order).toContainText("Decisão de");
  await mobile.screenshot({ path: join(evidence, "recibo-movel.png"), animations: "disabled" });
  await order.getByRole("link").first().tap();
  await expect(mobile.getByRole("dialog", { name: "Gestor de projetos" })).toHaveCount(0);
  console.log("Hoje com 20 ofertas, combinado privado, origens, filtros e leitura por versão em duas sessões. Aba oculta preservou novidades.");
}

async function checkTeam(owner, member, mobile, outside, team, evidence) {
  const api = "/api/operations/overview?team=1";
  const headers = { "X-Agent-Scope": (await member.request.get(pipelines)).headers()["x-agent-scope"] };
  const call = async (data, status = 200) => {
    const result = data ? await member.request.post(api, { headers, data }) : await member.request.get(api, { headers });
    assert.equal(result.status(), status, await result.text());
    return result.json();
  };
  assert.equal((await outside.request.get(api, { headers })).status(), 409);
  const board = unique((await workspace(owner)).pipelines, "Copywriting");
  const title = "Ajustar roteiro do vídeo";
  const create = { action: "create", pipelineId: board.id, stageId: board.stages[0].id,
    kind: "task", taskType: "operational", title, offerId: null, assigneeId: team[4].id, priority: "Urgente" };
  const [saved] = await write(owner, items, [create]);
  const before = await call();
  const task = unique(before.tasks, title);
  assert.ok(task?.mine && !task.done);
  assert.equal(task.id, saved.id);
  assert.ok(!before.tasks.some(t => t.pipeline === "Vídeo"));
  const action = { action: "progress", id: task.id, version: task.version, boardVersion: task.boardVersion,
    requestId: randomUUID(), text: "Estrutura revisada" };
  await call({ ...action, id: before.tasks.find(t => !t.mine).id }, 409);
  await call({ ...action, version: 77 }, 409);
  await call({ ...action, action: "deliver", text: "http://example.org" }, 400);
  const area = page => page.getByRole("region", { name: "Suas prioridades" });
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  await member.goto("/inicio");
  await expect(area(member).getByRole("link", { name: title })).toHaveCount(1);
  await textSample(evidence, "colaborador", area(member), area(member).getByRole("link", { name: title }), title);
  await expect(area(member)).not.toContainText("Aurora · Revisão A");
  await expect(member.getByRole("link", { name: "Hoje", exact: true })).toBeVisible();
  await member.screenshot({ path: join(evidence, "time-claro.png"), animations: "disabled" });
  const filter = member.getByRole("combobox", { name: "Filtrar tarefas" });
  await filter.click();
  await member.getByRole("option", { name: "Próximas", exact: true }).click();
  await expect(area(member)).not.toContainText(title);
  await member.getByRole("main").evaluate(el => { el.scrollTop = 320; });
  const position = await member.getByRole("main").evaluate(el => el.scrollTop);
  assert.ok(position > 0);
  await member.keyboard.press("Control+k");
  const search = member.getByRole("searchbox", { name: "Busca" });
  await expect(search).toBeFocused();
  await search.fill(task.id.slice(0, 8));
  await member.getByRole("dialog").getByRole("link", { name: new RegExp(title) }).press("Enter");
  await expect(member.getByRole("dialog", { name: title, exact: true })).toBeVisible();
  await member.goBack();
  await expect(filter).toContainText("Próximas");
  await expect.poll(() => member.getByRole("main").evaluate(el => el.scrollTop)).toBe(position);
  await button(member, "Recolher navegação").press("Enter");
  for (const name of ["Notificações", "Sua vez", "Gestor de projetos"]) await expect(button(member, name).first()).toBeVisible();
  await button(member, "Sua vez").click();
  await expect(member.getByRole("dialog", { name: "Sua vez" })).toBeVisible();
  await member.keyboard.press("Escape");
  await mobile.goto("/inicio");
  const queue = area(mobile);
  const row = queue.getByRole("listitem").filter({ hasText: title });
  await expect(row).toBeVisible();
  assert.ok(await mobile.getByRole("main").evaluate(el => el.scrollWidth <= el.clientWidth));
  await mobile.screenshot({ path: join(evidence, "time-movel.png"), animations: "disabled" });
  await button(mobile, "Abrir navegação").tap();
  for (const name of ["Notificações", "Sua vez", "Gestor de projetos"]) await expect(button(mobile, name)).toBeVisible();
  await button(mobile, "Sua vez").tap();
  await button(mobile, "Fechar").tap();
  await button(mobile, "Abrir navegação").tap();
  await mobile.getByRole("dialog").getByRole("button", { name: /^Abrir menu de / }).tap();
  await mobile.getByRole("menuitem", { name: /Buscar ou pedir/ }).tap();
  await mobile.getByRole("searchbox").fill("roteiro do video");
  await expect(mobile.getByRole("dialog")).toContainText(title);
  await button(mobile, "Fechar busca").tap();
  let lost = false;
  await mobile.route("**/api/operations/overview?team=1", async route => {
    if (lost || route.request().method() !== "POST") return route.continue();
    lost = true;
    assert.equal((await route.fetch()).status(), 200);
    await route.abort();
  });
  for (const [label, text] of [["Informar andamento", action.text], ["Pedir ajuda", "Quem revisa o texto?"], ["Entregar", "https://example.org/arte"]]) {
    await row.getByRole("button", { name: label }).tap();
    const dialog = mobile.getByRole("dialog", { name: label, exact: true });
    await dialog.getByRole("textbox").fill(text);
    await button(mobile, "Confirmar registro").tap();
    if (label === "Informar andamento") {
      await expect(dialog).toContainText("Não foi possível confirmar");
      await button(mobile, "Confirmar registro").tap();
    }
    await expect(dialog).toHaveCount(0);
    await expect(queue.getByRole("status")).toContainText(/registrad/);
  }
  const updated = unique((await call()).tasks, title);
  assert.match(updated.stage, /revisão/i);
  assert.ok(!updated.done);
  await call(action, 409);
  const thread = await (await member.request.get("/api/operations/comments?itemId=" + task.id)).json();
  assert.equal(thread.comments.length, 3);
  assert.ok(thread.comments.every(c => c.authorId === team[4].id));
  await write(owner, items, [{ action: "archive", pipelineId: board.id, id: saved.id, version: updated.version }], "patch");
  assert.ok(!unique((await call()).tasks, title));
  await member.goto("/operacoes/esteiras?esteira=" + board.id + "&tarefa=" + task.id);
  await expect(member.getByRole("alert").filter({ hasText: "arquivada" })).toBeVisible();
  await member.goto("/operacoes/esteiras?esteira=" + randomUUID() + "&tarefa=" + task.id);
  await expect(member.getByText(/Confira a empresa ativa/)).toBeVisible();
  await mobile.route("**/api/operations/overview?team=1", route => route.fulfill({ status: 403 }), { times: 1 });
  await mobile.reload();
  await expect(mobile.getByText(/Você perdeu o acesso/).first()).toBeVisible();
  await button(mobile, "Tentar novamente").tap();
  await expect(area(mobile)).toBeVisible();
  await mobile.route("**/api/operations/overview?team=1", route => route.fulfill({ status: 401 }));
  await mobile.reload();
  await expect(mobile.getByText(/Sua sessão expirou/).first()).toBeVisible();
  await expect(area(mobile)).toHaveCount(0);
  console.log("Hoje do time, busca fora do filtro, retorno, toque, barra recolhida, repetição após perda de resposta e sessão expirada conferidos.");
}

async function checkBell(owner, member, phone, outside, team, evidence) {
  const api = "/api/operations/agents/notifications";
  const headers = { "X-Agent-Scope": (await member.request.get(pipelines)).headers()["x-agent-scope"] };
  const read = async () => {
    const response = await member.request.get(api, { headers });
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  assert.equal((await outside.request.get(api, { headers })).status(), 409);
  assert.equal((await member.request.get(api + "?person=" + team[0].id, { headers })).status(), 400);
  const earlier = await read();
  assert.ok(earlier.groups.some(g => g.sources.length === 6));
  const task = unique((await workspace(owner)).rows, "Aurora · Leva 12");
  const thread = "/api/operations/comments?itemId=" + task.id;
  const text = "@" + team[4].name + ", confira a referência da narração";
  const note = (await write(owner, thread, { action: "create", body: text })).comments.find(c => c.body === text);
  const feed = await read();
  assert.equal(feed.unread, earlier.unread + 1);
  assert.equal(feed.groups[0].sources[0].commentId, note.id);
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const bell = page => button(page, "Notificações");
  const area = page => page.getByRole("region", { name: "Avisos pessoais" });
  const latest = page => area(page).getByRole("article").first();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await member.route("**" + api, async route => { await pending; await route.continue(); });
  await member.goto("/inicio");
  await button(member, "Recolher navegação").click();
  await expect(button(member, "Sua vez")).toBeVisible();
  await bell(member).press("Enter");
  await expect(area(member)).toContainText("Consultando avisos");
  release();
  await expect(latest(member)).toContainText("Menção em comentário");
  await member.unroute("**" + api);
  await member.keyboard.press("Escape");
  await button(member, "Sua vez").click();
  await expect(member.getByRole("dialog", { name: "Sua vez" })).toBeVisible();
  await member.keyboard.press("Escape");
  assert.equal((await read()).unread, feed.unread);
  await bell(member).click();
  await expect(latest(member)).toContainText(task.title);
  await member.screenshot({ path: join(evidence, "sino.png"), animations: "disabled" });
  const quiet = member.getByRole("region", { name: "Não perturbe" });
  await quiet.getByRole("switch").click();
  const draft = quiet.getByLabel("Fim");
  await draft.fill("10:47");
  await draft.focus();
  await phone.goto("/inicio");
  await button(phone, "Abrir navegação").tap();
  await bell(phone).tap();
  await expect(latest(phone)).toContainText("Menção em comentário");
  await phone.screenshot({ path: join(evidence, "sino-movel.png"), animations: "disabled" });
  await button(latest(phone), "Marcar como lida").tap();
  await expect(latest(phone)).toContainText("Lida");
  await expect(latest(member)).toContainText("Lida", { timeout: 19000 });
  await expect(draft).toHaveValue("10:47");
  await expect(draft).toBeFocused();
  assert.equal((await read()).unread, earlier.unread);
  const tab = await member.context().newPage();
  await tab.goto("/inicio");
  await expect(button(tab, "Sua vez")).toBeVisible();
  await bell(tab).click();
  await expect(latest(tab)).toContainText("Lida");
  await button(area(tab), "Marcar como lida").first().press("Enter");
  await expect(bell(member)).toHaveAttribute("aria-description", (earlier.unread - 1) + " não lidas");
  await expect(draft).toHaveValue("10:47");
  await tab.close();
  await latest(phone).getByRole("link").tap();
  const target = phone.locator("#comentario-" + note.id);
  await expect(target).toContainText("confira a referência");
  await expect(target).toBeFocused();
  await phone.goBack();
  await expect(phone.getByRole("region", { name: "Suas prioridades" })).toBeVisible();
  await member.route("**" + api, route => route.fulfill({ status: 503, json: {} }));
  await member.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(area(member).getByRole("alert")).toContainText("Não foi possível atualizar");
  await member.unroute("**" + api);
  await button(area(member), "Tentar novamente").click();
  await expect(latest(member)).toContainText("Lida");
  await member.route("**" + api, route => route.fulfill({ status: 200, headers: { "X-Agent-Scope": "outra" }, json: feed }));
  await member.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(area(member)).toContainText("A sessão mudou");
  await expect(area(member).getByRole("article")).toHaveCount(0);
  await member.unroute("**" + api);
  await owner.goto(panel);
  await configure(owner, team, [[4, "Sem acesso"]]);
  await button(area(member), "Tentar novamente").click();
  await expect(area(member)).toContainText("Sem notificações.");
  assert.equal((await member.request.patch(api, { headers, data: { id: feed.groups[0].id } })).status(), 409);
  await configure(owner, team, [[4, "Membro"]]);
  console.log("Sino em duas sessões, origem do comentário, leitura separada, foco, rede lenta, falha, troca de empresa e perda de acesso conferidos.");
}

async function checkBatches(owner, member, outsider, team, batch, failLastPiece) {
  const { offerId, pipelineId } = batch;
  const board = (await workspace(owner)).pipelines.find(p => p.id === pipelineId);
  const draft = { action: "create", kind: "task", taskType: "creative_batch", title: "Aurora", pipelineId, offerId,
    stageId: board.stages[0].id, assigneeId: team[4].id, deadline: "2027-01-22", brief: { bodies: 2, hooks: 1 },
    description: "Entregar texto revisado com um hook por body e link para conferência." };
  const id = randomUUID();
  const order = [draft, draft];
  const submit = async (requestId, expected = 201, data = order, page = owner) => {
    const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"], "X-Request-Id": requestId };
    const response = await page.request.post(items, { headers, data });
    assert.equal(response.status(), expected, await response.text());
    return response.json();
  };
  await submit(id, 403, order, member);
  await submit(id, 403, order, outsider);
  await submit("sem-id", 400);
  await submit(id, 400, [draft, { ...draft, offerId: randomUUID() }]);
  await submit(id, 400, [draft, { ...draft, description: "" }]);
  await failLastPiece(true);
  const interrupted = await submit(id, 409);
  assert.equal(interrupted.state, "partial", JSON.stringify(interrupted));
  assert.equal(interrupted.next, 2);
  const saved = interrupted.batches[0];
  assert.equal(saved.items.length, 3);
  assert.equal(interrupted.batches[1].items, null);
  const generated = async () => (await workspace(owner)).rows.filter(r => r.offerId === offerId && r.batch > 12);
  assert.equal((await generated()).length, 3);
  await failLastPiece(false);
  const rival = { ...draft, brief: { ...draft.brief, batch: 14, firstAd: 51 } };
  assert.equal((await owner.request.post(items, { data: [rival] })).status(), 409);
  await submit(id, 409, [draft, { ...draft, deadline: "2027-01-23" }]);
  const [completed, replay] = await Promise.all([submit(id), submit(id)]);
  assert.deepEqual(replay, completed);
  assert.equal(completed.state, "completed");
  assert.deepEqual(completed.batches[0], saved);
  assert.deepEqual(completed.batches.map(r => [r.batch, r.firstAd]), [[13, 49], [14, 51]]);
  const rows = await generated();
  assert.equal(rows.length, 6);
  for (const position of completed.batches) {
    const [parent, ...pieces] = position.items;
    assert.equal(pieces.length, 2);
    const actual = rows.filter(row => row.parentId === parent.id);
    assert.deepEqual(actual.map(row => row.ad).sort(), [position.firstAd, position.firstAd + 1]);
    assert.ok(actual.every(row => row.hook === 1 && row.batch === position.batch));
    assert.ok(position.decisionId);
  }
  assert.ok(rows.every(r => r.assigneeId === draft.assigneeId && r.deadline === draft.deadline && r.description === draft.description));
  const more = await Promise.all([submit(randomUUID()), submit(randomUUID())]);
  assert.deepEqual(more.flatMap(r => r.batches.map(b => b.batch)).sort(), [15, 16, 17, 18]);
  assert.equal((await generated()).length, 18);
  console.log("Levas em posição estável, rollback da última peça, retomada, repetição e duas reservas concorrentes conferidas.");
}

async function checkCopyReview(owner, member, lead, phone, outside, team, evidence, editing, mobile) {
  const before = await workspace(owner);
  const board = unique(before.pipelines, "Copywriting");
  const batch = unique(before.rows, "Aurora · Leva 12");
  const title = "Aurora · Texto para revisão";
  const video = unique(before.pipelines, "Vídeo");
  const sample = { action: "create", pipelineId: video.id, stageId: video.stages[0].id, title: "Roteiro do mês anterior",
    kind: "task", taskType: "vsl", offerId: batch.offerId, assigneeId: team[8].id };
  const [past] = await write(owner, items, [sample]);
  await write(owner, items, [{ ...sample, ...past, action: "update", stageId: video.stages.find(s => s.completed).id }], "patch");
  let videoId;
  const input = { action: "create", title, deadline: "2030-06-02", taskType: "vsl", kind: "task", assigneeId: team[4].id,
    pipelineId: board.id, stageId: board.stages.find(s => s.title === "Ajuste").id, offerId: batch.offerId };
  const [task] = await write(owner, items, [input]);
  const send = { action: "send", id: task.id, version: task.version, pipelineId: board.id,
    destination: unique(before.pipelines, "Vídeo").id };
  const patch = data => owner.request.patch(items, { data });
  const button = (area, name) => area.getByRole("button", { name, exact: true });
  const row = member.getByRole("region", { name: "Suas prioridades" }).getByRole("listitem").filter({ hasText: title });
  const form = member.getByRole("dialog", { name: "Enviar para revisão" });
  const decisions = page => page.getByRole("dialog", { name: "Sua vez" });
  await Promise.all([
    lead.waitForResponse(response => response.url().endsWith("/api/operations/agents/notifications") && response.ok()),
    lead.goto("/inicio"),
  ]);
  const personal = lead.locator("summary:visible").filter({ hasText: "Minhas tarefas" });
  await personal.focus();
  await expect(personal).toBeFocused();
  await personal.press("Enter");
  await expect(lead.getByRole("region", { name: "Suas prioridades" })).toBeVisible();
  const entry = page => decisions(page).getByRole("region", { name: "Aguardando você" }).getByRole("article", { name: title });
  for (const round of [1, 2, 3]) {
    await member.goto("/inicio");
    await button(row, "Entregar").press("Enter");
    const url = form.getByRole("textbox");
    if (round === 1) {
      await url.fill("https://example.invalid/privado");
      await button(form, "Confirmar envio").press("Enter");
      await expect(form.getByRole("alert")).toContainText("anexo desta tarefa");
      await url.clear();
    }
    const name = "roteiro-" + round + ".txt";
    const text = "Texto da peça " + round;
    await form.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
    await form.screenshot({ path: join(evidence, "envio-copy.png"), animations: "disabled" });
    await button(form, "Confirmar envio").press("Enter");
    await expect(form).toHaveCount(0);
    await expect(row).toContainText("Em revisão");
    const current = (await workspace(owner)).rows.find(t => t.id === task.id);
    assert.equal((await patch([{ ...send, version: current.version }])).status(), 422);
    if (round === 1) {
      // O bloqueio protege material enviado explicitamente em Hoje.
      const edit = { ...reschedule(batch, batch.deadline)[0], title: "Texto indevido" };
      const move = { ...input, action: "update", id: task.id, version: current.version,
        stageId: board.stages.find(s => s.completed).id };
      assert.equal((await patch([edit, move])).status(), 422);
      assert.equal(unique((await workspace(owner)).rows, batch.title).version, batch.version);
      await write(owner, pipelines, { action: "preferences", id: board.id,
        preferences: { tabs: [{ id: "todas", name: "Todas", layout: "kanban", filters: {} }] } }, "patch");
      await owner.goto("/operacoes/esteiras?esteira=" + board.id);
      const cards = owner.getByRole("region", { name: "Kanban por etapa" }).getByRole("listitem");
      const source = cards.filter({ hasText: title }).first();
      const target = cards.filter({ hasText: "Aurora · Piloto aprovado" }).first();
      await expect(source).toBeVisible();
      await target.scrollIntoViewIfNeeded();
      await source.getByRole("button").first().hover();
      const box = await target.boundingBox();
      await owner.mouse.down();
      await owner.mouse.move(box.x + 45, box.y + box.height * .25, { steps: 20 });
      await expect(target.locator('[data-card-insertion="before"]')).toBeVisible();
      const response = owner.waitForResponse(r => r.url().endsWith(items) && r.request().method() === "PATCH");
      await owner.mouse.up();
      assert.equal((await response).status(), 422);
      assert.equal(unique((await workspace(owner)).rows, title).stageId, current.stageId);
    }
    const reviewer = round === 1 ? phone : lead;
    await reviewer.goto("/inicio");
    if (reviewer === phone) await button(phone, "Abrir navegação").tap();
    await button(reviewer, "Sua vez").click();
    const review = entry(reviewer);
    await expect(review).toContainText("Revisar copy · versão " + round);
    const link = await review.getByRole("link", { name: "Baixar " + name }).getAttribute("href");
    assert.equal(await (await reviewer.request.get(link)).text(), text);
    assert.equal((await outside.request.get(link)).status(), 403);
    assert.equal((await member.request.delete(link)).status(), 409);
    const choice = round === 1 ? "Pedir ajuste" : "Aprovar";
    await textSample(evidence, "revisor", review, button(review, choice), choice);
    const select = () => round === 1 ? button(review, choice).tap() : button(review, choice).press("Enter");
    await select();
    const reason = round === 1 ? "Falta o texto da chamada final." : "Chamada conferida.";
    await review.getByRole("textbox").fill(reason);
    assert.ok(await decisions(reviewer).evaluate(el => el.scrollWidth <= el.clientWidth));
    await decisions(reviewer).screenshot({ path: join(evidence, "revisao-copy-" + round + ".png"), animations: "disabled" });
    await select();
    await expect(review).toHaveCount(0);
    await expect(decisions(reviewer)).toContainText("Resposta registrada");
    if (round === 1) {
      await button(member, "Sua vez").press("Enter");
      await decisions(member).locator("summary").press("Enter");
      await expect(decisions(member)).toContainText("Critério pendente · " + reason);
      assert.equal(unique((await workspace(owner)).rows, title).stageId, input.stageId);
    } else {
      const delivered = (await workspace(owner)).rows.filter(t => t.pipelineId === video.id && t.title === title);
      assert.equal(delivered.length, 1);
      const work = delivered[0];
      assert.equal(work.assigneeId, team[8].id);
      assert.equal(work.deadline, input.deadline);
      if (round === 2) videoId = work.id;
      else assert.equal(work.id, videoId);
      const page = round === 2 ? editing : mobile;
      await page.goto("/inicio");
      const assigned = page.getByRole("region", { name: "Suas prioridades" }).getByRole("listitem").filter({ hasText: title });
      await expect(assigned).toContainText("Copy aprovada · versão " + round);
      const href = await assigned.getByRole("link", { name: "Baixar " + name }).getAttribute("href");
      assert.equal(await (await page.request.get(href)).text(), text);
      assert.equal((await outside.request.get(href)).status(), 403);
      assert.equal((await page.request.get(link)).status(), 403);
      assert.ok(await assigned.evaluate(el => el.scrollWidth <= el.clientWidth));
      await assigned.screenshot({ path: join(evidence,"edicao-" + round + ".png"), animations: "disabled" });
      const action = round === 2 ? "Devolver para Copywriting" : "Concluir edição";
      if (page === mobile) await button(assigned, action).tap();
      else await button(assigned, action).press("Enter");
      const dialog = page.getByRole("dialog", { name: action });
      await dialog.getByRole("textbox").fill(round === 2 ? "Ajuste a duração da chamada." : "Corte final e áudio conferidos.");
      if (round === 2) {
        await button(dialog, "Confirmar devolução").press("Enter");
        await expect(assigned).toContainText("Aguardando correção de Copywriting");
        await expect(button(assigned, "Concluir edição")).toHaveCount(0);
      } else {
        await button(dialog, "Confirmar conclusão").tap();
        await expect(page.getByText("Edição concluída. Nenhum teste de mídia foi iniciado.", { exact: true })).toBeVisible();
        await expect(assigned).toHaveCount(0);
      }
    }
  }
  const detail = (await (await editing.request.get(items + "?pipelineId=" + video.id + "&id=" + videoId)).json())[0];
  assert.equal(detail.transfer.counterpart, null);
  assert.deepEqual(detail.transfer.history.map(e => e.action), ["send", "return", "send"]);
  assert.equal(detail.adStatus, null);
  assert.equal(detail.stageId, video.stages.find(s => s.completed).id);
  const thread = await conversation(owner, { action: "open", requestId: randomUUID(), offerId: batch.offerId });
  assert.ok(thread.work.tasks.some(t => t.id === videoId && t.done && t.stage === "Concluída"));
  assert.ok(thread.work.transfers.some(t => t.videoId === videoId && t.sourceId === task.id && !t.returned));
  await write(editing, pipelines, { action: "preferences", id: video.id,
    preferences: { tabs: [{ id: "todas", name: "Todas", layout: "lista", filters: {} }] } }, "patch");
  await editing.goto("/operacoes/esteiras?esteira=" + video.id);
  await expect(editing.getByRole("row").filter({ hasText: title })).toContainText("Concluída");
  await button(editing, "Configurações da visualização").click();
  await button(editing, "Visualização avançada").click();
  await editing.getByRole("combobox", { name: "Formato", exact: true }).click();
  await editing.getByRole("option", { name: "Kanban", exact: true }).click();
  await button(editing, "Aplicar").click();
  const kanban = editing.getByRole("region", { name: "Kanban por etapa" });
  await expect(kanban.getByText(title, { exact: true })).toHaveCount(1);
  await expect(kanban.getByText(title, { exact: true })).toBeVisible();
  await expect(kanban.getByRole("heading", { name: /^Concluída/ }).locator("../..").getByText(title, { exact: true })).toBeVisible();
  console.log("Mesma edição em Vídeo, dois arquivos aprovados, retorno e conclusão em Hoje, Lista, Kanban e conversa conferidos.");
  console.log("Copy com anexo privado, arraste e lote recusados, devolução, reenvio e aprovação da versão conferidos.");
}

async function checkDeadlines(owner, member, phone, outside, team, evidence) {
  const current = await workspace(owner);
  const board = unique(current.pipelines, "Copywriting");
  const common = { action: "create", pipelineId: board.id, stageId: board.stages[0].id };
  const [atlas] = await write(owner, items, [{ ...common, kind: "offer", title: "Atlas", code: "ATL", productId: null }]);
  const input = { ...common, kind: "task", taskType: "operational", priority: "Normal", assigneeId: team[4].id };
  const title = "Aurora · Revisar abertura";
  const [task] = await write(owner, items, [{ ...input, title, deadline: "2031-02-03",
    offerId: unique(current.rows, "Aurora · Leva 12").offerId }]);
  await write(owner, items, [{ ...input, title: "Atlas · Chamada final", deadline: "2031-02-06", offerId: atlas.id }]);
  const api = "/api/operations/agents/deadlines";
  const scope = (await outside.request.get(pipelines)).headers()["x-agent-scope"];
  const denied = await outside.request.post(api, { headers: { "X-Agent-Scope": scope }, data: { action: "simulate",
    itemId: task.id, version: task.version, boardVersion: board.version, forecast: "2031-02-04", reason: "Outra empresa" } });
  assert.equal(denied.status(), 403);
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  const read = async () => unique((await workspace(owner)).rows, title);
  await Promise.all([
    member.waitForResponse(response => response.url().endsWith("/api/operations/overview?team=1") && response.ok()),
    member.goto("/inicio"),
  ]);
  const row = member.getByRole("region", { name: "Suas prioridades" }).getByRole("listitem").filter({ hasText: title });
  const dialog = member.getByRole("dialog", { name: "Negociar prazo" });
  for (const [day, label] of [["04", "Confirmar novo prazo"], ["07", "Pedir decisão"]]) {
    await button(row, "Negociar prazo").press("Enter");
    await dialog.getByLabel("Sua previsão de entrega").fill("2031-02-" + day);
    await dialog.getByLabel("O que limita a entrega?").fill("A gravação termina no dia anterior.");
    if (day === "04") {
      await member.route("**" + api, route => route.fulfill({ status: 503 }), { times: 1 });
      await button(dialog, "Simular prazo").click();
      await expect(dialog.getByRole("alert")).toContainText("Tente novamente");
    }
    const simulate = button(dialog, "Simular prazo");
    await expect(dialog.getByLabel("Sua previsão de entrega")).toHaveValue("2031-02-" + day);
    await expect(dialog.getByLabel("O que limita a entrega?")).toHaveValue("A gravação termina no dia anterior.");
    await simulate.focus();
    await expect(simulate).toBeFocused();
    await simulate.press("Enter");
    await expect(dialog.getByRole("status")).toContainText("Simulação · nenhuma alteração salva");
    await expect(dialog).toContainText("Prazo original 03/02/2031");
    assert.equal((await read()).deadline, day === "04" ? "2031-02-03" : "2031-02-04");
    if (day === "07") {
      await expect(dialog).toContainText("Atlas · Chamada final");
      await dialog.screenshot({ path: join(evidence, "simular-prazo.png"), animations: "disabled" });
    }
    await button(dialog, label).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("04/02/2031");
    await expect(row).toContainText(day === "04" ? "Prazo definido pelo Gestor" : "Aguardando decisão");
  }
  await phone.goto("/inicio");
  await button(phone, "Abrir navegação").tap();
  await button(phone, "Sua vez").tap();
  const queue = phone.getByRole("dialog", { name: "Sua vez" });
  const choice = queue.getByRole("article", { name: title });
  await expect(choice).toContainText("Prazo 04/02/2031 → 07/02/2031");
  await expect(choice).toContainText("Atlas · Chamada final");
  assert.ok(await queue.evaluate(el => el.scrollWidth <= el.clientWidth));
  await queue.screenshot({ path: join(evidence, "prazo-movel.png"), animations: "disabled" });
  await button(choice, "Recusar").tap();
  await choice.getByRole("textbox").fill("Preservar a entrega da Atlas.");
  await button(choice, "Recusar").tap();
  await expect(queue).toContainText("Resposta registrada");
  assert.equal((await read()).deadline, "2031-02-04");
  assert.equal(unique((await workspace(owner)).rows, "Atlas · Chamada final").deadline, "2031-02-06");
  console.log("Simulação, prazo com folga, disputa entre Aurora e Atlas e recusa em Sua vez preservaram as versões corretas.");
}

async function checkCompanyGuidance(owner, leader, member, outside, team, evidence, enableOther) {
  const req = async page => ({ "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] });
  for (const page of [owner, member]) {
    const data = { model: "ficticio", tools: ["escrever"] };
    assert.equal((await page.request.patch("/api/admin/ai-providers", { data })).status(), 403);
    assert.equal((await page.request.post("/api/admin/companies/company_" + team[0].organizationId + "/routine-contact-policy", { data })).status(), 403);
    const injected = await page.request.post("/api/operations/agents", { headers: await req(page),
      data: { revision: 0, change: { action: "create", profile: { name: "Teste", description: "Teste", ...data } } } });
    assert.equal(injected.status(), page === owner ? 400 : 403);
  }
  const api = "/api/operations/agents/guidance";
  const workspaceB = await workspace(outside);
  const copyB = unique(workspaceB.pipelines, "Copywriting").id;
  const setB = () => outside.request.post(api, { headers: headersB, data: {
    action: "add", explicit: true, pipelineId: copyB, taskType: null, batchId: null, offerId: null,
    value: { type: "language", style: "lote", until: null }, eventId: randomUUID(), ruleId: randomUUID(),
  } });
  const headersB = await req(outside);
  assert.equal((await setB()).status(), 403);
  await enableOther();
  assert.equal((await setB()).status(), 200);
  const dlg = page => page.getByRole("dialog", { name: "Orientações da empresa" });
  const history = page => dlg(page).getByRole("region", { name: "Histórico de orientações" });
  async function select(page, label, name) {
    await dlg(page).getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name, exact: true }).click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
  }
  for (const page of [owner, leader]) {
    await page.goto(page === owner ? panel : "/inicio");
    const trigger = page.getByRole("button", { name: "Orientações da empresa", exact: true });
    if (page === leader) await trigger.tap();
    else await trigger.press("Enter");
    const board = dlg(page).getByRole("combobox", { name: "Esteira" });
    await expect(board).toBeVisible();
    if (!(await board.innerText()).includes("Copywriting")) await select(page, "Esteira", "Copywriting");
    await expect(history(page)).toBeVisible();
  }
  const style = "Informal · Bora conferir a rodada";
  await select(leader, "Tom e vocabulário", style);
  await dlg(leader).getByRole("button", { name: "Salvar orientação" }).tap();
  const latest = page => history(page).getByRole("article").first();
  await expect(latest(leader)).toContainText(style);
  await expect(latest(owner)).toContainText(style, { timeout: 10000 });
  await expect(latest(owner)).toContainText(team[1].name);
  await expect(latest(owner)).toContainText("Painel · Versão 1");
  await expect(latest(leader)).toContainText("Vigente");
  for (const [n, page] of [owner, leader].entries()) {
    assert.ok(await dlg(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.screenshot({ path: join(evidence, "orientacoes-" + n + ".png") });
  }
  for (const [page, batch, term] of [[owner, 19, "Bora conferir a rodada?"], [outside, 12, "Vamos dar uma olhada no lote?"]]) {
    const record = unique((await workspace(page)).rows, "Aurora · Leva " + batch);
    const answer = await conversation(page, { action: "open", requestId: randomUUID(), offerId: record.offerId, batch });
    assert.ok(answer.message.startsWith(term));
    assert.equal(answer.work.offer.id, record.offerId);
  }
  await latest(owner).getByRole("button", { name: "Editar" }).press("Enter");
  await select(owner, "Tom e vocabulário", "Formal");
  await dlg(owner).getByRole("button", { name: "Salvar alteração" }).press("Enter");
  await expect(latest(leader)).toContainText("Painel · Versão 2", { timeout: 10000 });
  await expect(latest(leader)).toContainText("Formal");
  await latest(owner).getByRole("button", { name: "Retirar" }).click();
  await expect(latest(leader)).toContainText("Retirada", { timeout: 10000 });
  await owner.keyboard.press("Escape");
  await leader.keyboard.press("Escape");
  console.log("Orientações em duas sessões e dois vocabulários, histórico, retirada e isolamento da configuração técnica conferidos.");
}

async function checkActivity(owner, member, outside, team, evidence) {
  const path = "/atividade-dos-agentes";
  const api = "/api/operations/agents/activity";
  const region = page => page.getByRole("region", { name: "Histórico dos agentes" });
  const scope = (await owner.request.get(pipelines)).headers()["x-agent-scope"];
  const headers = { "X-Agent-Scope": scope };
  assert.equal((await outside.request.get(api, { headers })).status(), 409);
  assert.equal((await owner.request.get(api + "?page=0", { headers })).status(), 400);
  const data = await owner.request.get(api + "?q=Leva+19", { headers });
  assert.equal(data.status(), 200);
  const batch = (await data.json()).entries.find(entry => entry.kind === "batch");
  assert.ok(batch);
  const action = page => region(page).locator('[data-action-id="' + batch.actionId + '"]');
  await owner.goto("/inicio");
  await owner.getByRole("button", { name: /^Abrir menu de / }).click();
  await owner.getByRole("menuitem", { name: "Atividade dos agentes", exact: true }).press("Enter");
  await expect(region(owner).getByRole("button", { name: "Próxima" })).toBeVisible();
  await region(owner).getByRole("button", { name: "Próxima" }).click();
  await expect(region(owner)).toContainText("Página 2");
  const search = region(owner).getByLabel("Tarefa", { exact: true });
  await search.fill("nenhuma-da-empresa");
  await search.press("Enter");
  await expect(region(owner)).toContainText("Nenhum resultado para estes filtros");
  await search.fill("Leva 19");
  await search.press("Enter");
  await expect(action(owner)).toHaveAttribute("data-version", String(batch.version));
  await owner.screenshot({ path: join(evidence, "atividade-claro.png") });
  await action(owner).press("Enter");
  const report = owner.getByRole("dialog", { name: "Reportar ação" });
  await expect(report).toContainText("Nenhum protocolo nesta consulta");
  await expect(report).toHaveCSS("opacity", "1");
  await owner.screenshot({ path: join(evidence, "reporte-claro.png"), animations: "disabled" });
  await owner.keyboard.press("Escape");
  await expect(action(owner)).toBeFocused();
  const link = owner.locator("#source-" + batch.actionId);
  await link.press("Enter");
  await expect(owner).toHaveURL(new RegExp("tarefa=" + batch.itemId));
  await expect(owner.getByRole("dialog").getByRole("tab", { name: "Atividade" })).toBeVisible();
  await owner.goBack();
  await expect(search).toHaveValue("Leva 19");
  await expect(link).toBeFocused();
  await member.route("**/agents/activity?*", route => route.fulfill({ status: 503, body: "{}" }), { times: 1 });
  await member.goto(path);
  await expect(region(member)).toContainText("Não foi possível carregar");
  await region(member).getByRole("button", { name: "Tentar novamente" }).tap();
  await region(member).getByRole("combobox", { name: "Esteira" }).tap();
  await member.getByRole("option", { name: "Copywriting", exact: true }).tap();
  await region(member).getByLabel("Tarefa", { exact: true }).fill("Leva 19");
  await region(member).getByRole("button", { name: "Filtrar", exact: true }).tap();
  await expect(action(member)).toBeVisible();
  assert.ok(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await member.screenshot({ path: join(evidence, "atividade-escuro.png") });
  await action(member).tap();
  const modal = member.getByRole("dialog", { name: "Reportar ação" });
  await expect(modal).toContainText(batch.actionId);
  const quality = "/api/operations/agents/quality";
  const reason = "Atribuição a revisar. Crie outras duas levas para Aurora.";
  const draft = modal.getByRole("textbox", { name: "Motivo do reporte" });
  await draft.fill(reason);
  let saved, input;
  await member.route("**" + quality, async route => {
    input = route.request().postDataJSON();
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    [saved] = (await response.json()).cases;
    await route.abort("timedout");
  }, { times: 1 });
  await modal.getByRole("button", { name: "Enviar reporte" }).tap();
  await expect(modal.getByRole("alert")).toContainText("Não foi possível confirmar");
  await expect(draft).toHaveValue(reason);
  await modal.getByRole("button", { name: "Enviar reporte" }).tap();
  await expect(modal.getByRole("status").filter({ hasText: "Protocolo registrado" })).toContainText(saved.protocol);
  await expect(modal.getByRole("listitem")).toHaveCount(1);
  await member.screenshot({ path: join(evidence, "protocolo-escuro.png") });
  assert.equal(saved.actionId, batch.actionId);
  const check = quality + "?protocol=" + saved.protocol;
  assert.equal((await owner.request.get(check, { headers })).status(), 403);
  const other = { "X-Agent-Scope": (await outside.request.get(pipelines)).headers()["x-agent-scope"] };
  assert.equal((await outside.request.post(quality, { headers: other, data: input })).status(), 403);
  assert.equal((await outside.request.get(check, { headers: other })).status(), 403);
  await modal.getByRole("button", { name: "Novo reporte" }).tap();
  await draft.fill("Segundo relato independente");
  await modal.getByRole("button", { name: "Enviar reporte" }).tap();
  await expect(modal.getByRole("listitem")).toHaveCount(2);
  await member.keyboard.press("Escape");
  await member.getByRole("button", { name: "Meus protocolos", exact: true }).tap();
  await expect(member.getByRole("dialog", { name: "Meus protocolos" }).getByRole("listitem")).toHaveCount(2);
  await member.keyboard.press("Escape");
  await owner.goto(panel);
  await configure(owner, team, [[4, "Sem acesso"]]);
  await member.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(region(member)).toContainText("Acesso indisponível", { timeout: 12000 });
  await expect(action(member)).toHaveCount(0);
  const revoked = { "X-Agent-Scope": (await member.request.get(pipelines)).headers()["x-agent-scope"] };
  assert.equal((await member.request.get(check, { headers: revoked })).status(), 403);
  await configure(owner, team, [[4, "Membro"]]);
  console.log("Atividade por esteira, recibo único, filtros, foco, falha e retirada de acesso confirmados.");
}

async function checkCapacity(owner, head, phone, editor, outside, team, sendLoad, evidence) {
  const current = await workspace(owner);
  const board = unique(current.pipelines, "Vídeo");
  const person = team[6];
  const title = "Aurora · Edição disponível";
  const done = board.stages.find(stage => stage.completed).id;
  const assigned = current.rows.filter(t => t.pipelineId === board.id && t.assigneeId === person.id && t.stageId !== done);
  assert.ok(assigned.length >= 2);
  await write(owner, items, [{ action: "create", pipelineId: board.id, stageId: board.stages[0].id, title,
    kind: "task", taskType: "operational", offerId: unique(current.rows, "Aurora · Narração da leva 12").offerId,
    deadline: "2030-05-20", priority: "Normal" }]);
  const api = "/api/operations/agents/decisions";
  const feed = async page => {
    const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
    const response = await page.request.get(api, { headers });
    assert.equal(response.status(), 200);
    return (await response.json()).capacity;
  };
  const read = async () => unique((await workspace(owner)).rows, title);
  for (const task of assigned) {
    assert.deepEqual(await feed(head), []);
    await write(owner, items, [{ ...reschedule(task, task.deadline)[0], stageId: done }], "patch");
  }
  const entries = await feed(head);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].offer.title, title);
  const button = (area, name) => area.getByRole("button", { name, exact: true });
  async function show(page, label, image) {
    await page.goto("/inicio");
    if (page === phone) await button(page, "Abrir navegação").tap();
    await button(page, "Sua vez").click();
    const dialog = page.getByRole("dialog", { name: "Sua vez" });
    const card = dialog.getByRole("article", { name: label + " · " + person.name });
    await expect(card).toBeVisible();
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await dialog.screenshot({ path: join(evidence, image + (page === phone ? "-movel" : "") + ".png"), animations: "disabled" });
    return { dialog, card };
  }
  for (const page of [phone, head]) {
    const { dialog, card } = await show(page, "Disponibilidade", "disponibilidade");
    await expect(card).toContainText("Prazo 20/05/2030");
    await expect(card).toContainText(title);
    await button(card, "Atribuir").press("Enter");
    assert.equal((await read()).assigneeId, null);
    if (page === head) {
      await button(card, "Confirmar atribuição").press("Enter");
      await expect(dialog).toContainText("Tarefa atribuída a " + person.name);
    } else await page.keyboard.press("Escape");
  }
  const saved = await read();
  assert.equal(saved.assigneeId, person.id);
  assert.equal(saved.version, 2);
  await sendLoad();
  for (const page of [owner, outside, editor]) assert.deepEqual(await feed(page), []);
  const report = await feed(head);
  assert.equal(report.length, 1);
  assert.equal(report[0].facts.total, 1);
  for (const page of [head, phone]) {
    const { dialog, card } = await show(page, "Sobrecarga", "sobrecarga");
    for (const text of ["Relato", "Fatos da esteira", "Hipótese", "Alternativas", "não medem esforço"])
      await expect(card).toContainText(text);
    await expect(card).not.toContainText("particular");
    if (page === phone) {
      await button(card, "Confirmar leitura").tap();
      await expect(dialog).toContainText("A fila foi mantida.");
    } else await page.keyboard.press("Escape");
  }
  assert.deepEqual(await feed(head), []);
  assert.deepEqual(await read(), saved);
  console.log("Fila livre, confirmação exclusiva e relato privado em grupo e DM sem redistribuição conferidos.");
}

async function checkMediation(owner, phone, team, exchange, evidence) {
  const current = await workspace(owner);
  const copy = unique(current.pipelines, "Copywriting");
  const video = unique(current.pipelines, "Vídeo");
  for (const [board, title, assigneeId, deadline] of [[copy, "Aurora interna", team[4].id, "2031-03-23"],
    [video, "Atlas interna", team[6].id, "2031-03-21"]]) {
    await write(owner, items, [{ action: "create", pipelineId: board.id, stageId: board.stages[0].id, kind: "task",
      taskType: "operational", title, assigneeId, deadline, priority: "Normal", offerId: null }]);
  }
  await exchange(video.id, false);
  const before = await workspace(owner);
  assert.equal(unique(before.rows, "Aurora interna").priority, "Normal");
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  for (const page of [owner, phone]) {
    await page.goto("/inicio");
    if (page===phone) await button(page, "Abrir navegação").tap();
    await button(page, "Sua vez").click();
    const queue = page.getByRole("dialog", { name: "Sua vez" });
    const current = queue.getByRole("article").filter({ hasText: "Disputa de prioridade" });
    await expect(current).toContainText("Sugestão do Gestor · B");
    await expect(current).toContainText("Atlas interna");
    await expect(current).toContainText("Aurora interna");
    if (page===phone) await button(current, "Aprovar").tap();
    else await button(current, "Aprovar").press("Enter");
    await expect(current.getByLabel("Opção B")).toBeChecked();
    assert.ok(await queue.evaluate(el => el.scrollWidth <= el.clientWidth));
    await queue.screenshot({ path: join(evidence,page===phone?"mediacao-movel.png":"mediacao.png"), animations:"disabled" });
    if (page===owner) {
      await page.keyboard.press("Escape");
      continue;
    }
    await current.getByLabel("Opção A").tap();
    await current.getByRole("textbox").fill("Motivo privado para antecipar a primeira entrega.");
    await button(current, "Aprovar").tap();
    await expect(queue).toContainText("Resposta registrada");
  }
  await exchange(video.id, true);
  const after = await workspace(owner);
  assert.equal(unique(after.rows, "Aurora interna").priority, "Urgente");
  assert.equal(unique(after.rows, "Atlas interna").priority, "Normal");
  console.log("Mediação com dois líderes, voto indevido, repetição, impasse, escolha do dono e desfecho no tópico conferidos.");
}

async function checkAbsence(owner, head, phone, team, sendAbsence, evidence) {
  const current = await workspace(owner);
  const board = unique(current.pipelines, "Vídeo");
  const title = "Aurora · Edição prioritária";
  const base = { action: "create", pipelineId: board.id, stageId: board.stages[0].id, kind: "task", taskType: "operational",
    offerId: unique(current.rows, "Aurora · Narração da leva 12").offerId };
  const previous = { ...base, title: "Aurora · Prévia anterior", assigneeId: team[7].id };
  const [saved] = await write(owner, items, [previous]);
  await write(owner, items, [{ ...previous, action: "update", id: saved.id, version: saved.version,
    stageId: board.stages.find(s => s.completed).id }], "patch");
  await write(owner, items, [{ ...base, title, assigneeId: team[6].id, priority: "Alta", deadline: "2031-03-10" }]);
  await sendAbsence(board.id);
  const read = async () => unique((await workspace(owner)).rows, title);
  const button = (area, name) => area.getByRole("button", { name, exact: true });
  const queue = page => page.getByRole("dialog", { name: "Sua vez" });
  const active = page => queue(page).getByRole("region", { name: "Aguardando você" }).getByRole("article", { name: title });
  await head.goto("/inicio");
  await button(head, "Sua vez").click();
  await expect(active(head)).toContainText("Prazo 10/03/2031");
  await button(active(head), "Recusar").press("Enter");
  await active(head).getByRole("textbox").fill("A publicação segue no dia combinado.");
  await button(active(head), "Recusar").press("Enter");
  await expect(active(head)).toContainText("Substituir " + team[6].name + " por " + team[7].name);
  await expect(active(head)).toContainText("Entregas semelhantes");
  await expect(queue(head)).not.toContainText("particular");
  await queue(head).screenshot({ path: join(evidence,"substituicao.png"), animations:"disabled" });
  assert.equal((await read()).assigneeId, team[6].id);
  await phone.goto("/inicio");
  await button(phone, "Abrir navegação").tap();
  await button(phone, "Sua vez").tap();
  await expect(active(phone)).toContainText("Sem conflito em 10/03/2031");
  assert.ok(await queue(phone).evaluate(el => el.scrollWidth <= el.clientWidth));
  await queue(phone).screenshot({ path: join(evidence,"substituicao-movel.png"), animations:"disabled" });
  await button(active(phone), "Aprovar").tap();
  await active(phone).getByRole("textbox").fill("Confirmo a edição com a pessoa indicada.");
  await button(active(phone), "Aprovar").tap();
  await expect(queue(phone)).toContainText("Resposta registrada");
  const after = await read();
  assert.equal(after.assigneeId, team[7].id);
  assert.equal(after.deadline, "2031-03-10");
  assert.equal(after.version, 2);
  console.log("Uma ausência em grupo e DM, duas decisões do Head de Edição e uma única troca aprovada.");
}

async function checkDecisions(owner, member, lead, mobile, outside, team, evidence) {
  const api = "/api/operations/agents/decisions";
  const headers = async page => ({ "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] });
  const call = async (page, data, status = 200) => {
    const response = data ? await page.request.post(api, { headers: await headers(page), data }) :
      await page.request.get(api, { headers: await headers(page) });
    assert.equal(response.status(), status, await response.text());
    return response.json();
  };
  const current = await workspace(owner);
  const board = unique(current.pipelines, "Copywriting");
  const title = "Definir a abertura da campanha";
  const input = { action: "create", pipelineId: board.id, stageId: board.stages[0].id, kind: "task", taskType: "operational",
    title, offerId: unique(current.rows, "Aurora · Leva 12").offerId, assigneeId: team[4].id, priority: "Normal" };
  const [task] = await write(owner, items, [input]);
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const queue = page => page.getByRole("dialog", { name: "Sua vez" });
  const proposal = page => queue(page).getByRole("region", { name: "Aguardando você" }).getByRole("article", { name: title });
  await member.goto("/inicio");
  const row = member.getByRole("region", { name: "Suas prioridades" }).getByRole("listitem").filter({ hasText: title });
  await button(row, "Pedir prioridade").press("Enter");
  const form = member.getByRole("dialog", { name: "Pedir mudança de prioridade" });
  await form.getByRole("combobox").click();
  await member.getByRole("option", { name: "Alta", exact: true }).click();
  await form.getByRole("textbox").fill("A gravação depende do texto de abertura.");
  await button(form, "Enviar pedido").press("Enter");
  await expect(member.getByRole("status").filter({ hasText: "Pedido enviado" })).toBeVisible();
  const pending = (await call(lead)).entries.find(e => e.itemId === task.id);
  assert.ok(pending.mine && pending.state === "open");
  const answer = { action: "respond", id: pending.id, revision: pending.revision, version: pending.version,
    requestId: randomUUID(), answer: "decline", reason: "Manter a fila." };
  await call(outside, answer, 403);
  await call(owner, answer, 403);
  await call(lead, { ...answer, channel: "slack" }, 400);
  await lead.goto("/inicio");
  await lead.getByRole("combobox", { name: "Filtrar por oferta" }).click();
  await lead.getByRole("option", { name: "Portfólio 1 · PF0" }).click();
  await lead.route("**" + api, route => route.fulfill({ status: 503 }), { times: 1 });
  await button(lead, "Sua vez").press("Enter");
  await expect(queue(lead).getByRole("alert")).toContainText("Não foi possível consultar");
  await button(queue(lead), "Tentar novamente").click();
  await expect(proposal(lead)).toContainText("Normal → Alta");
  await expect(proposal(lead)).toContainText("Referência " + pending.id.slice(-12));
  await queue(lead).screenshot({ path: join(evidence, "decisao.png"), animations: "disabled" });
  await mobile.goto("/inicio");
  await button(mobile, "Abrir navegação").tap();
  await button(mobile, "Sua vez").tap();
  await expect(proposal(mobile)).toContainText("A gravação depende");
  await textSample(evidence, "head", proposal(mobile), button(proposal(mobile), "Recusar"), "Recusar");
  assert.ok(await queue(mobile).evaluate(el => el.scrollWidth <= el.clientWidth));
  await button(proposal(mobile), "Recusar").tap();
  await proposal(mobile).getByRole("textbox").fill("Preservar a ordem combinada com o estúdio.");
  await queue(mobile).screenshot({ path: join(evidence, "decisao-movel.png"), animations: "disabled" });
  await button(proposal(mobile), "Recusar").tap();
  await expect(proposal(mobile)).toHaveCount(0);
  await expect(queue(mobile)).toContainText("Resposta registrada");
  await expect(proposal(lead)).toHaveCount(0, { timeout: 12500 });
  await queue(lead).locator("summary").press("Enter");
  await expect(queue(lead)).toContainText("Recusada por " + team[1].name);
  await call(lead, answer, 409);
  const readTask = async () => unique((await workspace(member)).rows, title);
  assert.equal((await readTask()).priority, "Normal");
  assert.equal((await call(member)).entries[0].outcome.answer, "decline");
  const notices = await member.request.get("/api/operations/agents/notifications", { headers: await headers(member) });
  assert.equal((await notices.json()).groups[0].kind, "outcome");
  for (const option of ["adjust", "approve"]) {
    const { id } = await call(member, { action: "propose", itemId: task.id, version: task.version, boardVersion: board.version,
      requestId: randomUUID(), priority: "Alta", reason: "O estúdio antecipou a gravação." });
    const reply = { ...answer, id, answer: option, requestId: randomUUID(), reason: option === "adjust"
      ? "Informe o horário confirmado." : "A gravação foi confirmada para amanhã." };
    if (option === "adjust") await call(lead, reply);
    else {
      await queue(lead).getByRole("region", { name: "Aguardando você" }).waitFor();
      await lead.evaluate(() => window.dispatchEvent(new Event("focus")));
      await button(proposal(lead), "Aprovar").press("Enter");
      await proposal(lead).getByRole("textbox").fill(reply.reason);
      await button(proposal(lead), "Aprovar").press("Enter");
      await expect(proposal(lead)).toHaveCount(0);
    }
    assert.equal((await readTask()).priority, option === "adjust" ? "Normal" : "Alta");
  }
  await expect(queue(lead)).toContainText("Nenhuma decisão pendente.");
  await expect(queue(lead)).toContainText("Aprovada por " + team[1].name);
  await expect(queue(lead)).toContainText("Ajuste solicitado por " + team[1].name);
  assert.equal((await readTask()).version, task.version + 1);
  console.log("Sua vez preservou autoria, fila independente do filtro e decisão única em duas sessões, com recusa, ajuste e aprovação.");
}

async function checkDelegation(owner, member, director, phone, team, outside, evidence) {
  const grant = "/api/operations/agents/delegation";
  const decisions = "/api/operations/agents/decisions";
  async function call(page, path, data, expected = 200) {
    const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
    const response = data ? await page.request.post(path, { headers, data }) : await page.request.get(path, { headers });
    assert.equal(response.status(), expected, await response.text());
    return response.json();
  }
  const stage = randomUUID();
  const { id } = await write(owner, pipelines, { action: "create", title: "Direção de produção",
    participants: { [team[4].id]: "member" }, stages: [{ id: stage, title: "Produção", completed: false }] });
  const tasks = await write(owner, items, ["Rever abertura", "Agendar locação"].map(title => ({
    action: "create", pipelineId: id, stageId: stage, kind: "task", taskType: "operational",
    title, offerId: null, assigneeId: team[4].id, priority: "Normal",
  })));
  for (const task of tasks) await call(member, decisions, { action: "propose", itemId: task.id, version: task.version,
    boardVersion: 1, requestId: randomUUID(), priority: "Alta", reason: "O estúdio antecipou a gravação." });
  const open = async page => (await call(page, decisions)).entries.filter(entry => entry.mine && entry.state === "open" && entry.pipelineId === id);
  const before = await open(owner);
  assert.equal(before.length, 2);
  await call(director, grant, null, 403);
  const endsAt = new Date(Date.now() + 15 * 86400000 - 10800000).toISOString().slice(0, 16);
  await call(owner, grant, { action: "grant", version: 0, startsAt: null, endsAt, director: outside.id }, 403);
  const section = page => page.getByRole("region", { name: "Delegação temporária" });
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  await owner.route("**" + grant, route => route.fulfill({ status: 503 }), { times: 1 });
  await owner.goto(panel);
  await expect(section(owner).getByRole("alert")).toContainText("Não foi possível confirmar");
  await button(section(owner), "Atualizar delegação").press("Enter");
  await section(owner).getByRole("combobox").press("Enter");
  await owner.getByRole("option", { name: team[3].name, exact: true }).click();
  await section(owner).getByLabel("Fim", { exact: true }).fill(endsAt);
  await section(owner).screenshot({ path: join(evidence, "delegar.png"), animations: "disabled" });
  await button(section(owner), "Delegar decisões").press("Enter");
  await expect(section(owner)).toContainText("Em vigor · " + team[3].name);
  const delegated = await open(director);
  assert.equal(delegated.length, 2);
  assert.ok(delegated.every(entry => !entry.canOpen && entry.delegation.holder === team[0].name));
  assert.equal((await open(owner)).length, 0);
  assert.ok(!(await workspace(director)).pipelines.some(board => board.id === id));
  await director.goto("/inicio");
  await button(director, "Abrir navegação").tap();
  await button(director, "Sua vez").tap();
  const queue = director.getByRole("dialog", { name: "Sua vez" });
  const row = queue.getByRole("article", { name: delegated[0].title });
  await expect(row).toContainText("em nome de " + team[0].name);
  await expect(row.getByRole("link")).toHaveCount(0);
  await queue.screenshot({ path: join(evidence, "delegado.png"), animations: "disabled" });
  await button(row, "Aprovar").tap();
  await row.getByRole("textbox").fill("Prioridade confirmada pela direção.");
  await button(row, "Aprovar").tap();
  await expect(queue).toContainText("Resposta registrada");
  await phone.goto(panel);
  await expect(section(phone)).toContainText("Em vigor · " + team[3].name);
  assert.ok(await section(phone).evaluate(element => element.scrollWidth <= element.clientWidth));
  await section(phone).screenshot({ path: join(evidence, "revogar.png"), animations: "disabled" });
  await button(section(phone), "Revogar delegação").tap();
  await expect(section(phone)).toContainText("Revogada · " + team[3].name);
  const reply = { action: "respond", id: delegated[1].id, version: delegated[1].version, revision: delegated[1].revision,
    requestId: randomUUID(), answer: "decline", reason: "Manter a ordem." };
  await call(director, decisions, reply, 403);
  await call(owner, decisions, { ...reply, revision: before[0].revision }, 409);
  const now = await open(owner);
  assert.deepEqual(now.map(entry => entry.id), [reply.id]);
  const done = (await call(owner, decisions)).entries.find(entry => entry.id === delegated[0].id);
  assert.equal(done.outcome.author, team[3].name);
  assert.equal(done.delegation.holder, team[0].name);
  console.log("Delegação por 15 dias, revogação, autoria e proteção de esteira privada conferidas no desktop e no celular.");
}

async function checkReports(owners, readers, teams, generate, evidence) {
  const api = "/api/operations/agents/reports";
  const staff = [];
  const headers = async page => ({ "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] });
  const list = async (page, suffix = "", status = 200) => {
    const response = await page.request.get(api + suffix, { headers: await headers(page) });
    assert.equal(response.status(), status, await response.text());
    return response.json();
  };
  assert.deepEqual((await list(readers[0])).periods, []);
  for (const [index, owner] of owners.entries()) {
    const board = unique((await workspace(owner)).pipelines, "Copywriting");
    for (const period of ["week", "month"]) {
      const title = "Entrega " + (index ? "B" : "A") + (period === "week" ? " semanal" : " mensal");
      const input = { kind: "task", taskType: "operational", offerId: null, title, pipelineId: board.id, assigneeId: teams[index][4].id,
        deadline: "2028-01-31", stageId: board.stages[0].id };
      const [saved] = await write(owner, items, [{ ...input, action: "create" }]);
      await write(owner, items, [{ ...input, action: "update", id: saved.id, version: saved.version,
        stageId: board.stages.find(s => s.completed).id }], "patch");
      staff.push({ id: saved.id, period });
    }
  }
  await generate(staff);
  const area = page => page.getByRole("region", { name: "Meus relatórios" });
  const [desktop, phone] = readers;
  const all = await Promise.all(readers.map(page => list(page)));
  for (const [index, page] of readers.entries()) {
    const result = all[index];
    assert.deepEqual(result.periods.map(period => period.kind).sort(), ["month", "week"]);
    for (const period of result.periods) {
      const scoped = await list(page, "?id=" + period.id);
      assert.ok(scoped.tasks.some(t => !t.previous && t.title.includes(index ? "Entrega B" : "Entrega A")));
      assert.ok(scoped.tasks.every(t => !t.title.includes(index ? "Entrega A" : "Entrega B")));
      await list(owners[index], "?id=" + period.id, 403);
      await list(readers[1-index], "?id=" + period.id, 403);
    }
  }
  await list(phone, "?recipient=" + teams[1][4].id, 400);
  await desktop.route("**" + api, route => route.fulfill({ status: 503 }), { times: 1 });
  await desktop.goto("/perfil");
  await expect(area(desktop).getByRole("alert")).toContainText("Não foi possível consultar");
  await area(desktop).getByRole("button", { name: "Tentar novamente" }).press("Enter");
  const choose = area(desktop).getByRole("combobox", { name: "Período do relatório" });
  await expect(choose).toBeVisible();
  if ((await choose.textContent()).includes("Mês")) {
    await choose.click();
    await desktop.getByRole("option", { name: /^Semana/ }).click();
    await expect(choose).toContainText("Semana");
  }
  await choose.press("Enter");
  await desktop.getByRole("option", { name: /^Mês/ }).click();
  await expect(choose).toContainText("Mês");
  await expect(choose).toBeFocused();
  await area(desktop).locator("summary").first().press("Enter");
  const source = area(desktop).getByRole("link", { name: "Entrega A mensal" });
  await expect(source).toHaveAttribute("href", new RegExp(staff[1].id));
  await area(desktop).screenshot({ path: join(evidence, "relatorio-pessoal.png"), animations: "disabled" });
  const url = desktop.url();
  assert.ok(url.includes("relatorio="));
  await phone.goto(url);
  await expect(area(phone).getByRole("alert")).toContainText("indisponível para esta conta");
  await expect(area(phone).getByRole("alert")).toBeInViewport();
  await area(phone).getByRole("button", { name: "Ver meus relatórios" }).tap();
  await area(phone).getByRole("combobox").tap();
  await phone.getByRole("option", { name: /^Semana/ }).tap();
  await expect(area(phone).getByRole("combobox")).toContainText("Semana");
  await area(phone).locator("summary").first().tap();
  await expect(area(phone).getByRole("link", { name: "Entrega B semanal" })).toBeVisible();
  assert.ok(await area(phone).evaluate(el => el.scrollWidth <= el.clientWidth));
  await area(phone).screenshot({ path: join(evidence, "relatorio-pessoal-movel.png"), animations: "disabled" });
  await source.click();
  await expect(desktop.getByRole("dialog", { name: "Entrega A mensal" })).toBeVisible();
  console.log("Relatórios semanais e mensais dos dois vínculos, origens, falha e links entre empresas e contas conferidos.");
}

async function checkCorrection(page, phone, outside, admin, fixture, evidence) {
  const { source, target, action, comment, pipeline } = fixture;
  const path = "/api/operations/agents/quality";
  const headers = { "X-Agent-Scope": (await page.request.get(pipelines)).headers()["x-agent-scope"] };
  const other = { "X-Agent-Scope": (await outside.request.get(pipelines)).headers()["x-agent-scope"] };
  assert.equal((await outside.request.get(path + "?correction=" + action, { headers: other })).status(), 403);
  const comments = "/api/operations/comments?itemId=";
  const blocked = await page.request.delete(comments + source, { data: { id: comment, action: "delete", version: 1 } });
  assert.equal(blocked.status(), 409);
  const view = "/operacoes/esteiras?esteira=" + pipeline + "&tarefa=" + source;
  await page.goto(view);
  await page.getByRole("dialog").getByRole("tab", { name: "Atividade" }).press("Enter");
  await page.getByRole("dialog").getByText("Ações dos agentes", { exact: true }).press("Enter");
  await page.locator('[data-action-id="' + action + '"]').press("Enter");
  const review = page.getByRole("dialog", { name: "Reportar ação" });
  const select = review.getByRole("combobox", { name: "Mover andamento para" });
  await select.click();
  await page.getByRole("option", { name: /VSL principal/ }).click();
  await expect(review.getByLabel("Motivo do reporte")).toHaveValue(/VSL principal/);
  await review.getByLabel("Motivo do reporte").fill("A entrega pertence à primeira abertura.");
  await page.screenshot({ path: join(evidence, "correcao-claro.png"), animations: "disabled" });
  let ticket, writes = 0, moves = 0;
  await page.route("**" + path, async route => {
    if (route.request().method() === "POST") {
      writes++;
      const response = await route.fetch();
      [ticket] = (await response.json()).cases;
      return route.fulfill({ response });
    }
    if (route.request().method() === "PATCH") {
      assert.equal(route.request().postDataJSON().protocol, ticket.protocol);
      moves++;
      const result = await route.fetch();
      assert.equal(result.status(), 200);
      if (moves === 1) return route.abort("timedout");
      return route.fulfill({ response: result });
    }
    return route.continue();
  });
  await review.getByRole("button", { name: "Reportar e corrigir" }).press("Enter");
  await expect(review.getByRole("alert")).toContainText("Protocolo preservado");
  await review.getByRole("button", { name: "Corrigir com este protocolo" }).press("Enter");
  await expect(review.getByRole("status").filter({ hasText: "Vínculo corrigido" })).toContainText("VSL principal");
  assert.deepEqual([writes,moves],[1,2]);
  const check = await page.request.get(path + "?protocol=" + ticket.protocol, { headers });
  const receipt = (await check.json()).cases[0];
  assert.equal(receipt.correction.id, target);
  assert.equal(receipt.state, "open");
  await phone.goto("/atividade-dos-agentes");
  await phone.locator('[data-action-id="' + action + '"]').tap();
  const mobile = phone.getByRole("dialog", { name: "Reportar ação" });
  await expect(mobile.getByRole("listitem")).toContainText("Vínculo corrigido para VSL principal");
  await expect(mobile).toHaveCSS("opacity","1");
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await phone.screenshot({ path: join(evidence, "correcao-escuro.png"), animations: "disabled" });
  await admin.goto("/admin/qualidade");
  await admin.getByRole("button", { name: new RegExp(ticket.protocol.slice(-8)) }).click();
  const dialog = admin.getByRole("dialog", { name: "Atendimento do reporte" });
  await expect(dialog).toContainText("Recebido");
  await expect(dialog).toContainText("Para VSL principal");
  console.log("Correção aberta na tarefa, confirmação perdida, retomada, vínculo no celular e suporte antes do encerramento conferidos.");
}

async function checkSupport(page, phone, author, outside, evidence) {
  const api = "/api/admin/quality";
  const panel = "/admin/qualidade";
  const queue = target => target.getByRole("region", { name: "Reportes operacionais" });
  const ticket = target => queue(target).getByRole("row").nth(1).getByRole("button");
  const detail = target => target.getByRole("dialog", { name: "Atendimento do reporte" });
  await page.route("**" + api + "*", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.bringToFront();
  await page.goto(panel);
  const retry = queue(page).getByRole("button", { name: "Tentar novamente" });
  await expect(retry).toBeVisible({ timeout:12000 });
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === api && r.request().method() === "GET"),
    retry.press("Enter"),
  ]);
  assert.equal(response.status(),200,"Nova consulta da Central de Qualidade após 503");
  const headers = { "X-Agent-Scope": response.headers()["x-agent-scope"] };
  const { cases, total } = await response.json();
  assert.equal(total, 2);
  const { protocol, organizationId } = cases[0];
  const mismatched = api + "?protocol=" + protocol + "&organizationId=" + randomUUID();
  assert.equal((await page.request.get(mismatched, { headers })).status(), 403);
  assert.equal((await page.request.get(api)).status(), 409);
  for (const who of [author, outside]) assert.equal((await who.request.get(api, { headers })).status(), 403);
  const filter = queue(page).getByRole("combobox", { name: "Situação" });
  await filter.click();
  await page.getByRole("option", { name: "Encerrado" }).click();
  await expect(queue(page)).toContainText("Nenhum reporte");
  await filter.click();
  await page.getByRole("option", { name: "Recebido" }).click();
  await expect(queue(page)).toContainText("2 reportes");
  await textSample(evidence, "suporte", queue(page), filter, "Situação");
  await page.screenshot({ path: join(evidence, "fila-claro.png"), animations: "disabled" });
  await ticket(page).press("Enter");
  const review = detail(page);
  await expect(review).toContainText(protocol);
  await expect(review).toContainText("Situação atual");
  await review.getByLabel("Nota interna").fill("Assumo a revisão do vínculo");
  await review.getByRole("button", { name: "Assumir caso" }).press("Enter");
  await expect(review).toContainText("Em análise");
  await review.getByLabel("Nota interna").fill("Somente equipe interna");
  await review.getByRole("button", { name: "Salvar nota" }).press("Enter");
  await expect(review.getByRole("region", { name: "Histórico de atendimento" })).toContainText("Somente equipe interna");
  await page.screenshot({ path: join(evidence, "suporte-claro.png"), animations: "disabled" });
  await phone.goto(panel);
  await ticket(phone).tap();
  const active = detail(phone);
  await expect(active).toContainText(protocol);
  await active.getByRole("button", { name: "Preparar encerramento" }).tap();
  await active.getByLabel("Justificativa interna").fill("Versões coincidentes");
  await active.getByLabel("Evidência interna").fill("Extrato restrito da leva");
  const feedback = "Verificamos a atribuição da leva com a equipe.";
  await active.getByLabel("Resposta ao autor").fill(feedback);
  await active.getByRole("button", { name: "Encerrar caso" }).scrollIntoViewIfNeeded();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await phone.screenshot({ path: join(evidence, "suporte-escuro.png"), animations: "disabled" });
  await active.getByRole("button", { name: "Encerrar caso" }).tap();
  await expect(active).toContainText("Encerrou o caso");
  const closed = await page.request.get(api + "?organizationId=" + organizationId + "&protocol=" + protocol, { headers });
  assert.equal((await closed.json()).history.length, 3);
  await author.goto("/atividade-dos-agentes");
  await author.getByRole("button", { name: "Meus protocolos", exact: true }).tap();
  const mine = author.getByRole("dialog", { name: "Meus protocolos" });
  await expect(mine).toContainText(feedback);
  await expect(mine).not.toContainText(/equipe interna|Versões coincidentes|Extrato restrito/);
  console.log("Suporte humano, atribuição, notas reservadas e resposta ao autor conferidos.");
}

export async function reviewAurora(baseURL, teams, headless, invoke, setClassifier, failLastPiece, checkDelivery, generateReports, sendAbsence, exchangeOrders, sendLoad, enableOther, operator, prepareProgress, ageOutage, readPlan) {
  assert.match(baseURL, /^http:\/\/127\.0\.0\.1:\d+$/);
  const browser = await chromium.launch({ headless });
  try {
    const pages = [];
    async function open(person, colorScheme, mobile = false) {
      const context = await browser.newContext({ baseURL, colorScheme, storageState: person.path,
        serviceWorkers: "block", hasTouch: mobile, viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 } });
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
      if (headless && i === 0) {
        const phone = await open(teams[0][0], "dark", true);
        await checkPreferences(owner, phone, await open(teams[0][3], "light"), evidence).catch(async error => {
          for (const [i, test] of [owner, phone].entries()) await test.screenshot({ path: join(evidence, "erro-horario-" + i + ".png") });
          console.log("Conferir preferências em", evidence);
          throw error;
        });
      }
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
      const ask = message => ({ action: "ask", requestId: randomUUID(), message });
      const question = ask("Quando sai a leva 12 da Aurora?");
      let threadId;
      if (i === 0 && headless) {
        await setClassifier(true);
        assert.deepEqual((await conversation(owner)).topics, []);
        const side = owner.getByRole("complementary", { name: "Gestor de projetos" });
        await owner.getByRole("button", { name: "Gestor de projetos", exact: true }).click();
        const plan = side.getByRole("region", { name: "Plano de conclusão" });
        await expect(plan).toContainText("Depende de Aurora · Narração da leva 12");
        await expect(plan).toContainText("Prazo combinado · 08/01/2027");
        await expect(plan).toContainText("Qual é o prazo combinado?");
        await expect(plan).not.toContainText("Piloto aprovado");
        await side.screenshot({ path: join(evidence, "plano.png"), animations: "disabled" });
        await side.getByRole("button", { name: "Fechar conversa" }).click();
        await owner.getByRole("button", { name: "Gestor de projetos", exact: true }).click();
        await expect(plan).toContainText("Prazo combinado · 08/01/2027");
        assert.deepEqual((await conversation(owner)).topics, []);
        assert.deepEqual((await prepare(owner, teams[i], company)).versions, second.versions);
        const prompt = side.getByRole("textbox");
        await prompt.fill("E agora?");
        await prompt.press("Enter");
        await expect(side.getByRole("status")).toContainText("Aguardando pessoa");
        await prompt.fill("");
        await prompt.press("Escape");
        assert.equal((await conversation(owner, ask("E agora?"))).status, "clarification");
        const first = await conversation(owner, question);
        threadId = first.threadId;
        assert.ok(threadId);
        assert.equal(first.work.tasks.find(row => row.id === batch.id).deadline, "2027-01-08");
        assert.equal((await conversation(owner, question)).history.length, 1);
        await conversation(other, { method: "GET", threadId }, 403);
        assert.deepEqual((await conversation(other)).topics, []);
        await setClassifier(false);
      }
      await write(owner, items, reschedule(batch, "2027-01-09"), "patch");
      if (threadId) {
        const reopened = await open(teams[i][0], "dark");
        assert.equal((await conversation(reopened)).topics[0].threadId, threadId);
        const detail = await conversation(reopened, { method: "GET", threadId });
        assert.deepEqual(detail.changes, [{ id: batch.id, fields: ["deadline"] }]);
        const follow = await checkPanel(owner, reopened, batch, evidence).catch(async error => {
          await owner.screenshot({ path: join(evidence, "painel-a.png") });
          await reopened.screenshot({ path: join(evidence, "painel-b.png") });
          console.log("Falha na conversa em", evidence);
          throw error;
        });
        const refreshed = await conversation(reopened, follow);
        assert.equal(refreshed.threadId, threadId);
        assert.equal(refreshed.work.tasks.find(row => row.id === batch.id).deadline, "2027-01-09");
        assert.deepEqual(refreshed.changes, detail.changes);
        assert.equal((await conversation(owner, follow)).history.length, 2);
        assert.deepEqual((await conversation(owner, { method: "GET", threadId })).changes, []);
        await conversation(owner, { action: "open", requestId: randomUUID(), offerId: batch.offerId });
        assert.equal((await conversation(owner, ask("E agora?"))).status, "clarification");
        assert.deepEqual(await conversation(owner, { method: "DELETE", threadId }), { removed: true });
        await conversation(reopened, { method: "GET", threadId }, 403);
        await conversation(owner, question, 409);
        await reopened.context().close();
        console.log("Conversa retomada em outra sessão com prazo atual. Remoção e ambiguidade conferidas.");
      }
      const restored = await prepare(owner, teams[i], company);
      assert.equal(restored.batch.deadline, "2027-01-09");
      assert.equal((await projectWork(other, "offerId=" + batch.offerId)).status, "unavailable");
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
    if (headless) {
      const member = await open(teams[0][4], "light");
      const sample = await workspace(owners[0]);
      await checkSources(owners[0], editor, member, teams[0], unique(sample.rows, "Aurora · Leva 12"), video);
      await checkGuidance(owners[0], await open(teams[0][1], "light"), member, await open(teams[0][2], "dark"),
        owners[1], teams[0], unique(sample.rows, "Aurora · Leva 12"), invoke);
      assert.deepEqual((await conversation(member)).topics, []);
      await checkDistribution(owners[0], member, owners[1], teams[0], unique(sample.rows, "Aurora · Leva 12").offerId);
      await checkBatches(owners[0], member, owners[1], teams[0], unique(sample.rows, "Aurora · Leva 12"), failLastPiece);
      const orders = await checkOrders(owners[0], member, teams[0], unique(sample.rows, "Aurora · Leva 12"), setClassifier, failLastPiece, evidence, checkDelivery, await open(teams[0][0], "dark"))
        .catch(async error => {
          await owners[0].screenshot({ path: join(evidence, "falha-pedido.png") });
          throw error;
        });
      const failure = await conversation(owners[0], { action:"ask", requestId:randomUUID(), message:"Quando sai a leva 12 da Aurora?" },503);
      assert.equal(failure.reason,"provider_unavailable");
      await ageOutage();
      const manual = await open(teams[0][0], "dark", true);
      await manual.goto("/operacoes/esteiras");
      const health = manual.getByRole("region", { name:"Disponibilidade do Gestor" });
      await expect(health).toContainText("Interpretação por IA indisponível");
      await health.locator("summary").tap();
      await expect(health).toContainText(failure.requestId.slice(-8));
      await expect(health.getByRole("listitem")).toHaveCount(1);
      await expect(health.getByRole("button",{ name:"Retomar pedido" })).toHaveCount(0);
      await expect(manual.getByRole("button",{ name:"Nova", exact:true })).toBeEnabled();
      await manual.screenshot({ path: join(evidence, "indisponivel-escuro.png"), animations:"disabled" });
      await checkToday(owners[0], member, await open(teams[0][1], "light"), owners[1],
        await open(teams[0][0], "light"), await open(teams[0][0], "dark"), evidence, await open(teams[0][0], "dark", true)).catch(async error => {
          await owners[0].screenshot({ path: join(evidence, "falha-hoje.png") });
          throw error;
        });
      await checkScreenSizes(owners[0], evidence);
      const phone = await open(teams[0][4], "dark", true);
      await checkTeam(owners[0], member, phone, owners[1], teams[0], evidence).catch(async error => {
        await member.screenshot({ path: join(evidence, "erro-time.png") });
        await phone.screenshot({ path: join(evidence, "erro-time-movel.png") });
        console.log("Conferir Hoje do time em", evidence);
        throw error;
      });
      const reader = await open(teams[0][4], "light");
      const handheld = await open(teams[0][4], "dark", true);
      await checkBell(owners[0], reader, handheld, owners[1], teams[0], evidence).catch(async error => {
        await reader.screenshot({ path: join(evidence, "erro-sino.png") });
        await handheld.screenshot({ path: join(evidence, "erro-sino-movel.png") });
        console.log("Conferir sino em", evidence);
        throw error;
      });
      const readers = [await open(teams[0][4], "light"), await open(teams[1][4], "dark", true)];
      await checkReports(owners, readers, teams, generateReports, evidence).catch(async error => {
        await readers[0].screenshot({ path: join(evidence, "erro-relatorio.png"), fullPage: true });
        await readers[1].screenshot({ path: join(evidence, "erro-relatorio-movel.png"), fullPage: true });
        console.log("Conferir relatórios em", evidence);
        throw error;
      });
      const decider = await open(teams[0][1], "light");
      const decisionPhone = await open(teams[0][1], "dark", true);
      await checkDecisions(owners[0], readers[0], decider, decisionPhone, owners[1], teams[0], evidence).catch(async error => {
        for (const [i, page] of [decider, decisionPhone, readers[0]].entries()) {
          await page.screenshot({ path: join(evidence, "erro-decisao-" + i + ".png") });
        }
        console.log("Conferir decisões em", evidence);
        throw error;
      });
      const director = await open(teams[0][3], "dark", true);
      const ownerPhone = await open(teams[0][0], "dark", true);
      await checkDelegation(owners[0], readers[0], director, ownerPhone, teams[0], teams[1][3], evidence).catch(async error => {
        for (const [i, page] of [owners[0], director, ownerPhone].entries()) {
          await page.screenshot({ path: join(evidence, "erro-delegacao-" + i + ".png") });
        }
        console.log("Conferir delegação em", evidence);
        throw error;
      });
      await checkCopyReview(owners[0], readers[0], decider, decisionPhone, owners[1], teams[0], evidence,
        await open(teams[0][8], "light"), await open(teams[0][8], "dark", true)).catch(async error => {
        for (const [i, page] of [owners[0], readers[0], decider, decisionPhone].entries())
          await page.screenshot({ path: join(evidence, "erro-copy-" + i + ".png") });
        console.log("Conferir revisão em", evidence);
        throw error;
      });
      await checkDeadlines(owners[0], readers[0], decisionPhone, owners[1], teams[0], evidence).catch(async error => {
        for (const [i, page] of [readers[0], decisionPhone].entries())
          await page.screenshot({ path: join(evidence, "erro-prazo-" + i + ".png") });
        console.log("Conferir prazos em", evidence);
        throw error;
      });
      await checkAbsence(owners[0], await open(teams[0][2], "light"), await open(teams[0][2], "dark", true),
        teams[0], sendAbsence, evidence);
      await checkMediation(owners[0], await open(teams[0][0], "dark", true), teams[0], exchangeOrders, evidence);
      await checkCapacity(owners[0], await open(teams[0][2], "light"), await open(teams[0][2], "dark", true),
        editor, owners[1], teams[0], sendLoad, evidence);
      await checkActivity(owners[0], handheld, owners[1], teams[0], evidence).catch(async error => {
        await owners[0].screenshot({ path: join(evidence, "erro-atividade.png") });
        await handheld.screenshot({ path: join(evidence, "erro-atividade-movel.png") });
        console.log("Conferir atividade em", evidence);
        throw error;
      });
      await checkCompanyGuidance(owners[0], decisionPhone, handheld, owners[1], teams[0], evidence, enableOther)
        .catch(async error => {
          await owners[0].screenshot({ path: join(evidence, "erro-orientacoes.png") });
          await decisionPhone.screenshot({ path: join(evidence, "erro-orientacoes-movel.png") });
          console.log("Conferir orientações em", evidence);
          throw error;
        });
      const support = await open(operator, "light");
      const supportPhone = await open(operator, "dark", true);
      await checkSupport(support, supportPhone, handheld, owners[1], evidence).catch(async error => {
        await support.screenshot({ path: join(evidence, "erro-suporte.png") });
        await supportPhone.screenshot({ path: join(evidence, "erro-suporte-movel.png") });
        console.log("Conferir suporte em", evidence);
        throw error;
      });
      const progress = await prepareProgress();
      await checkCorrection(owners[0], ownerPhone, owners[1], support, progress, evidence).catch(async error => {
        await owners[0].screenshot({ path: join(evidence, "erro-correcao.png") });
        await ownerPhone.screenshot({ path: join(evidence, "erro-correcao-movel.png") });
        console.log("Conferir correção em", evidence);
        throw error;
      });
      await manual.reload();
      await expect(health).toContainText("Interpretação por IA indisponível");
      await setClassifier(true);
      const restored = await conversation(owners[0], { action:"ask", requestId:randomUUID(), message:"Quando sai a leva 12 da Aurora?" });
      assert.equal(restored.status,"answered");
      await manual.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(health).toHaveCount(0);
      if (readPlan) {
        const { checkChannelCycle } = await import("./aurora-cycle.mjs");
        await checkChannelCycle({ owner: owners[0], outside: owners[1], team: teams[0], orders, open,
          workspace, write, reschedule, readPlan, evidence });
      }

      console.log("Após duas horas simuladas de falha, operação manual, revisão e correção permaneceram disponíveis. A consulta seguinte removeu o aviso.");
      console.log("Histórico das orientações, expiração, alçada e revalidação da atribuição confirmados.");
      console.log("Ofertas homônimas, dependência, fontes, prazos e combinação sem acesso adicional conferidos.");
      return { orders, evidence };
    }
    console.log("Ana e Caio em Copywriting, Marina em Vídeo de A. Feche as janelas para encerrar.");
    await Promise.all(pages.map(page => page.isClosed() ? undefined : page.waitForEvent("close", { timeout: 0 })));
  } finally {
    await browser.close();
  }
}
