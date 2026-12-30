import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const root = "/api/operations/";
const contacts = root + "project-contacts";
const items = root + "items";
const jobs = "app_private.slack_delivery_jobs";

// O relógio de negócio muda na cópia sem TCP. Assinaturas, leases e adiamentos continuam em tempo real.
async function simulateCalendar(db, verify) {
  assert.equal(db.exec("select current_database(),current_setting('listen_addresses')"), "copia|");
  const definitions = [
    ["project_settings(uuid,uuid,jsonb)", ["rule,clock_timestamp(),skip_days"]],
    ["schedule_projects()", ["tick timestamptz:=clock_timestamp()"]],
    ["project_contact_context(uuid,uuid,boolean)", ["(clock_timestamp() at time zone 'America/Sao_Paulo')",
      "clock_timestamp()>=app_private.next_project_slot", "local_now:=clock_timestamp()"]],
  ].map(([name, sources]) => {
    const read = () => db.exec(`select pg_get_functiondef('app_private.${name}'::regprocedure)`);
    const original = read();
    for (const source of sources) assert.equal(original.split(source).length, 2, source);
    return { read, original, sources };
  });
  function setClock(at) {
    assert.match(at, /^2030-01-0[78]T\d\d:\d\d:00Z$/);
    for (const { original, sources } of definitions) {
      let sql = original;
      for (const source of sources)
        sql = sql.replace(source, source.replace("clock_timestamp()", `timestamptz '${at}'`));
      db.exec(sql);
    }
  }
  try {
    setClock("2030-01-07T11:00:00Z");
    await verify(setClock);
  } finally {
    for (const { original } of definitions) db.exec(original);
    for (const { original, read } of definitions) assert.equal(read(), original);
  }
}

export async function checkProjectContacts({ db, org, sector, owner, app, coowner, second, worker, slack, team, user, json, baseURL }) {
  await simulateCalendar(db, async setClock => {
    db.exec(`insert into app_private.organization_sector_slack_leaders
      (organization_id,sector_id,slack_team_id,slack_user_id) values('${org}','${sector}','${team}','${user}')`);
    const auth = { headers: { authorization: "Bearer " + slack.serverEnv.SLACK_DELIVERY_WORKER_SECRET } };
    const sweep = async () => (await json(await worker.post("/api/internal/routine-contacts", auth))).projects;
    const run = async () => (await json(await worker.post("/api/internal/slack-deliveries", auth))).processed;
    const reply = (thread, text, expected = true) => slack.receive(db, worker, text, thread, expected);
    const stages = ["Em edição", "Revisão", "Concluída"].map((title, i) => ({ id: randomUUID(), title, completed: i === 2 }));
    const { id: pipelineId } = await json(await app.post(root + "pipelines", { data: {
      action: "create", title: "Produção editorial", stages, participants: {},
    } }), 201);
    const fields = { pipelineId, stageId: stages[0].id, kind: "task", taskType: "operational", offerId: null, assigneeId: owner };
    const create = async title => (await json(await app.post(items, { data: [{ ...fields, title, action: "create" }] }), 201))[0];
    const read = async (id, client = coowner) => (await json(await client.get(items + "?pipelineId=" + pipelineId + "&id=" + id)))[0];
    const comments = async id => (await json(await coowner.get(root + "comments?itemId=" + id))).comments;
    const settings = await app.get(contacts);
    await json(settings);
    const headers = { "X-Agent-Scope": settings.headers()["x-agent-scope"] };
    const save = (data, status = 200, client = app) => client.post(contacts, { data, headers }).then(res => json(res, status));
    const list = async () => (await json(await coowner.get(contacts))).contacts;
    const routine = { id: "initial", name: "Revisar peças", active: true, times: ["10:00", "16:00"], days: [0, 1],
      question: "Como está a edição?", confirm: true, blockers: true };
    const { revision } = await json(await app.post(root + "agents", { headers, data: {
      revision: 0, change: { action: "routine", id: "projetos", routine },
    } }));
    const edit = await create("Peça principal");
    const stop = await create("Peça suspensa");
    const stale = await create("Peça avulsa");
    const command = task => ({ itemId: task.id, version: task.version, boardVersion: 1, target: stages[1].id, escalate: true });
    const series = { action: "repeat", routineId: routine.id, catalogRevision: revision, exceptions: ["2030-01-08"] };
    const once = { action: "schedule", question: "E a peça avulsa?", scheduledAt: "2030-01-07T13:05:00Z" };
    await save({ ...command(stale), ...once });
    const repeat = { ...command(edit), ...series };
    await save(repeat, 409, second);
    await save({ ...repeat, target: stages[2].id }, 409);
    const execution = root + "agents/executions?requestId=";
    const requestId = randomUUID();
    const repeatRequest = () => app.post(contacts, { headers: { ...headers, "X-Request-Id": requestId }, data: repeat });
    const [first, replay] = await Promise.all([repeatRequest(), repeatRequest()]);
    for (const response of [first, replay]) {
      assert.equal(response.headers()["x-request-id"], requestId);
      assert.equal((await json(response)).contacts.filter(c => c.title === "Peça principal").length, 1);
    }
    const receipt = await json(await app.get(execution + requestId, { headers }));
    assert.equal(receipt.actorId, owner);
    assert.equal(receipt.result.code, "scheduled");
    assert.equal(receipt.evidence.itemId, edit.id);
    assert.equal(receipt.origin, "authenticated_session");
    const otherHeaders = { "X-Agent-Scope": (await coowner.get(contacts)).headers()["x-agent-scope"] };
    await json(await coowner.get(execution + requestId, { headers: otherHeaders }), 403);
    await json(await second.get(execution + requestId, { headers }), 409);
    await save(repeat, 409);
    const paired = await save({ ...command(stop), ...series, target: null });
    const toStop = paired.contacts.find(c => c.title === "Peça suspensa").scheduleId;
    assert.equal(await sweep(), 0);
    assert.equal(await run(), false);
    const start = slack.messages.length;
    setClock("2030-01-07T13:00:00Z");
    assert.equal(await sweep(), 2);
    assert.equal(await sweep(), 0);
    assert.equal(await run(), true);
    assert.equal(await run(), true);
    assert.equal(await run(), false);
    const morning = slack.messages.slice(start);
    assert.equal(morning.length, 2);
    const readiness = await json(await app.get(contacts + "?readiness=1", { headers }));
    assert.ok(readiness.scheduler && readiness.consumer && readiness.workerConfigured && readiness.connected);
    const recipient = readiness.people.find(person => person.id === owner);
    assert.equal(recipient.identity, "linked");
    assert.equal(recipient.delivery, "sent");
    assert.ok(recipient.lastContact && recipient.board && recipient.sector);
    assert.doesNotMatch(JSON.stringify(readiness), /slackUser|teamId|botToken/);
    await json(await second.get(contacts + "?readiness=1", { headers }), 409);
    assert.equal(slack.messages.length, start + 2);
    const main = morning.find(m => m.text.includes("Peça principal")).ts;
    const paused = morning.find(m => m.text.includes("Peça suspensa")).ts;
    assert.match((await reply(main, "Acho que sim")).text, /mais detalhes/);
    assert.match((await reply(main, "ANDAMENTO finalizando o corte")).text, /CONFIRMO/);
    assert.match((await reply(paused, "CONFIRMO")).text, /mais detalhes/);
    assert.deepEqual(await comments(edit.id), []);
    assert.deepEqual(await comments(stop.id), []);
    assert.match((await reply(main, "CONFIRMO")).text, /etapa foi mantida/);
    await reply(main, "CONFIRMO", false);
    assert.equal((await comments(edit.id)).length, 1);
    assert.equal((await read(edit.id)).version, 1);
    const confirmation = db.exec(`select request_id from app_private.project_executions
      where organization_id='${org}' and item_id='${edit.id}' and receipt->>'intent'='confirm'`);
    const confirmed = await json(await app.get(execution + confirmation, { headers }));
    assert.equal(confirmed.actorId, owner);
    assert.equal(confirmed.origin, "verified_thread");
    assert.equal(confirmed.result.code, "recorded");
    assert.equal(confirmed.result.commentId, (await comments(edit.id))[0].id);
    assert.doesNotMatch(JSON.stringify(confirmed), /finalizando o corte/);
    await save({ action: "stop", id: toStop });
    console.log("✓ Projetos isolou duas conversas na mesma DM. Só a confirmação na origem registrou o andamento");

    setClock("2030-01-07T13:05:00Z");
    assert.equal(await sweep(), 1);
    assert.equal(await run(), true);
    const single = slack.messages.at(-1);
    assert.match(single.text, /Peça avulsa/);
    assert.match((await reply(single.ts, "revisão https://example.invalid/antiga")).text, /CONFIRMO/);
    await json(await app.patch(items, { data: [{ ...fields, ...stale, action: "update", title: "Novo corte" }] }));
    assert.match((await reply(single.ts, "CONFIRMO")).text, /reavaliada/);
    await reply(single.ts, "CONFIRMO", false);
    assert.equal((await read(stale.id)).stageId, stages[0].id);
    assert.deepEqual(await comments(stale.id), []);
    assert.equal((await list()).find(c => c.title === "Novo corte").state, "reavaliar");

    setClock("2030-01-07T19:00:00Z");
    assert.equal(await sweep(), 1);
    assert.equal(await sweep(), 0);
    assert.equal(await run(), true);
    assert.equal(await run(), false);
    const last = slack.messages.at(-1);
    assert.match(last.text, /Peça principal/);
    assert.notEqual(main, last.ts);
    assert.match((await reply(last.ts, "REVISÃO http://example.invalid/final")).text, /mais detalhes/);
    assert.match((await reply(last.ts, "REVISÃO https:///sem-dominio")).text, /mais detalhes/);
    assert.match((await reply(last.ts, "CONFIRMO")).text, /mais detalhes/);
    assert.equal((await comments(edit.id)).length, 1);
    assert.match((await reply(last.ts, "REVISÃO https://example.invalid/final")).text, /mover para Revisão/);
    assert.equal((await read(edit.id)).version, 1);
    assert.match((await reply(last.ts, "CONFIRMO")).text, /etapa atualizada/);
    await reply(last.ts, "CONFIRMO", false);
    const moved = await read(edit.id);
    assert.deepEqual(moved, await read(edit.id, app));
    assert.equal(moved.stageId, stages[1].id);
    assert.equal(moved.version, 2);
    const changes = moved.events.filter(e => e.version > 1);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].currentStage, stages[1].id);
    assert.equal(changes[0].completed, false);
    const history = await comments(edit.id);
    assert.equal(history.length, 2);
    const evidence = history.filter(c => c.body.includes("https://example.invalid/final"));
    assert.equal(evidence.length, 1);
    assert.ok(evidence[0].body.includes("REVISÃO https://example.invalid/final"));
    assert.equal(evidence[0].authorId, changes[0].actorId);
    assert.equal((await list()).filter(c => c.scheduleId === toStop && c.state === "suspenso").length, 1);
    assert.equal((await second.get(contacts)).status(),403);
    await checkProjectViews(baseURL, coowner, pipelineId);
    console.log("✓ Às 16h só a série ativa avançou após confirmação. Outra sessão conferiu a evidência e a etapa. Versão antiga recusada");

    const delivery = task => {
      assert.match(task.id, /^[a-f0-9-]{36}$/);
      return db.query(`select j.id, j.status, j.attempts, j.available_at>now() as deferred
        from app_private.project_contacts c join ${jobs} j on j.id=c.job_id where c.item_id='${task.id}'`).rows[0];
    };
    const extra = await create("Além da cota");
    await save({ ...command(extra), ...once, scheduledAt: "2030-01-07T19:00:00Z" });
    const before = slack.messages.length;
    assert.equal(await sweep(), 1);
    assert.equal(await run(), true);
    assert.equal(delivery(extra).deferred, true);
    assert.equal(delivery(extra).attempts, 0);
    assert.equal(await run(), false);
    assert.equal(slack.messages.length, before);
    const silent = await create("Sem resposta");
    const uncertain = await create("Sem recibo");
    for (const task of [silent, uncertain])
      await save({ ...command(task), ...once, scheduledAt: "2030-01-08T13:00:00Z" });
    setClock("2030-01-08T13:00:00Z");
    assert.equal(await sweep(), 2);
    slack.uncertainJob = delivery(uncertain).id;
    assert.equal(await run(), true);
    assert.equal(await run(), true);
    assert.equal(await sweep(), 0);
    assert.equal(await run(), false);
    assert.equal(slack.messages.length, before + 2);
    assert.equal(delivery(uncertain).status, "incerto");
    assert.equal(delivery(uncertain).attempts, 1);
    assert.equal(delivery(silent).status, "concluido");
    db.exec(`update ${jobs} set updated_at=now()-interval '25 hours' where id='${delivery(silent).id}'`);
    const after = await list();
    assert.equal(after.find(c => c.title === "Sem resposta").state, "supervisão por silêncio");
    assert.equal(after.find(c => c.title === "Sem recibo").state, "incerto");
    const late = db.exec(`select delivered_ts from ${jobs} where id='${delivery(silent).id}'`);
    assert.match((await reply(late, "ANDAMENTO retomando a edição")).text, /CONFIRMO/);
    assert.deepEqual(await comments(silent.id), []);
    assert.match((await reply(late, "CANCELAR")).text, /cancelado/);
    await reply(late, "CONFIRMO", false);
    assert.equal((await read(silent.id)).assigneeId, owner);
    assert.equal((await list()).find(c => c.title === "Sem resposta").state, "cancelado");
    for (const task of [silent, uncertain, stop, extra]) {
      assert.equal((await read(task.id)).version, 1);
      assert.deepEqual(await comments(task.id), []);
    }
    assert.equal(db.exec("select count(*) from app_private.manual_action_point_reports"), "0");
    console.log("✓ Quinto contato adiado, silêncio em supervisão e entrega incerta sem reenvio. Nenhum avanço sem confirmação");

    const day = ["project_workday(uuid,uuid,jsonb)", "guard_project_day()"].map(signature =>
      db.exec(`select pg_get_functiondef('app_private.${signature}'::regprocedure)`));
    try {
      for (const sql of day) db.exec(sql.replaceAll("clock_timestamp()", "timestamptz '2030-01-08T13:10:00Z'"));
      await json(await app.patch(root + "agents/preferences", { headers, data: {
        action: "workday", version: 0, settings: { days: [1,2,3,4,5], start: "09:00", end: "18:00" },
      } }));
      const open = async () => (await json(await worker.post("/api/internal/routine-contacts", auth))).workday;
      assert.deepEqual(await open(), { queued: 1, silences: 0 });
      assert.deepEqual(await open(), { queued: 0, silences: 0 });
      db.exec(`update ${jobs} set available_at=now() where question->>'kind'='expediente'`);
      const sent = slack.messages.length;
      assert.equal(await run(), true);
      assert.equal(await run(), false);
      assert.equal(slack.messages.length, sent + 1);
      assert.match(slack.messages.at(-1).text, /Seu plano de trabalho · 08\/01\/2030/);
      assert.match(slack.messages.at(-1).text, /Além da cota/);
      assert.equal(db.exec(`select reply->>'text' from ${jobs} where question->>'kind'='expediente'`), slack.messages.at(-1).text);
      console.log("✓ Dois agendamentos geraram uma abertura privada com a mesma mensagem na fila e no Slack simulado");
    } finally {
      for (const sql of day) db.exec(sql);
    }
  });
}

async function checkProjectViews(baseURL, coowner, pipelineId) {
  const output = mkdtempSync(join(tmpdir(), "symbach-project-"));
  console.log("Evidências de Projetos em", output);
  const browser = await chromium.launch();
  try {
    const path = "/operacoes/esteiras?esteira=" + pipelineId;
    const storageState = await coowner.storageState();
    const page = await browser.newPage({ baseURL, storageState, colorScheme: "light", viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(10000);
    await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    const capture = name => page.screenshot({ path: join(output, name + ".png"), animations: "disabled" });
    const title = "Peça principal";
    await page.goto(path);
    const row = page.getByRole("row").filter({ hasText: title });
    await expect(row).toContainText("Revisão");
    await capture("lista");
    await row.getByRole("button", { name: title, exact: true }).click();
    const dialog = page.getByRole("dialog");
    const reports = dialog.getByRole("article");
    await expect(reports).toHaveCount(2);
    await expect(reports.filter({ hasText: "REVISÃO https://example.invalid/final" })).toHaveCount(1);
    await expect(reports.filter({ hasText: "ANDAMENTO finalizando o corte" })).toHaveCount(1);
    await capture("comentarios");
    await dialog.getByRole("tab", { name: "Atividade", exact: true }).click();
    const activity = dialog.getByRole("tabpanel", { name: "Atividade" });
    await expect(activity.getByText(/Moveu para Revisão/)).toHaveCount(1);
    await capture("atividade");
    const preferences = { tabs: [{ id: "todas", name: "Todas", layout: "kanban" }] };
    const result = await coowner.patch(root + "pipelines", { data: { action: "preferences", id: pipelineId, preferences } });
    assert.equal(result.status(), 200);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(path);
    const kanban = page.getByRole("region", { name: "Kanban por etapa" });
    const review = kanban.locator("section").filter({ has: page.getByRole("heading", { name: /Revisão/ }) });
    await expect(review.getByRole("listitem").filter({ hasText: title })).toHaveCount(1);
    await expect(kanban.getByRole("listitem").filter({ hasText: title })).toHaveCount(1);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await capture("kanban");
    console.log("✓ Lista e Kanban da segunda sessão mostram Revisão. Dois comentários confirmados e uma mudança de etapa");
  } finally {
    await browser.close();
  }
}
