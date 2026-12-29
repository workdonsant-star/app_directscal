import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
    if (previous.stageId !== board.stages[2].id) {
      await write(page, items, [{ ...approved, action: "update", id: previous.id, version: previous.version,
        pipelineId: board.id, stageId: board.stages[2].id }], "patch");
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
      pages.push(page);
      return page;
    }
    const owners = [await open(teams[0][0], "light"), await open(teams[1][0], "dark")];
    for (const [i, owner] of owners.entries()) {
      const company = i ? "B" : "A";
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
    if (headless) return;
    console.log("Ana e Caio em Copywriting, Marina em Vídeo de A. Feche as janelas para encerrar.");
    await Promise.all(pages.map(page => page.isClosed() ? undefined : page.waitForEvent("close", { timeout: 0 })));
  } finally {
    await browser.close();
  }
}
