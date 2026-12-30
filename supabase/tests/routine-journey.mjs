import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, request } from "@playwright/test";
import { checkProjectContacts } from "./project-journey.mjs";

const team = "TLOCAL";
const user = "UPESSOA";
const channel = "DLOCAL";
const identity = "/api/profile/slack-identity";
const events = "/api/integrations/slack/events";
const interactions = "/api/integrations/slack/interactions";
const jobs = "app_private.slack_delivery_jobs";

async function json(response, expected = 200) {
  assert.equal(response.status(), expected, new URL(response.url()).pathname);
  return response.json();
}

function localSlack() {
  const token = randomUUID();
  const serverEnv = { SLACK_SIGNING_SECRET: randomUUID(), SLACK_DELIVERY_WORKER_SECRET: randomUUID() };
  const messages = [];
  let invalid = false;
  let sequence = 0;
  const nextTs = () => "1800000000." + String(++sequence).padStart(6, "0");
  const provider = {
    token, serverEnv, messages, uncertainJob: null, directoryEnabled: true, directoryReads: 0,
    async handle(req, res) {
      const url = new URL(req.url, "http://127.0.0.1");
      const send = data => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: true, ...data }));
      };
      try {
        assert.ok(req.headers.authorization === "Bearer " + token);
        if (url.pathname === "/slack/users.list") {
          provider.directoryReads++;
          if (!provider.directoryEnabled) return send({ ok: false, error: "missing_scope" });
          return send({ members: [
            { id: "ULIDER", real_name: "Liderança sem conta" },
            { id: "UOUTRA", real_name: "Outra liderança" },
            { id: "UINATIVA", real_name: "Pessoa inativa", deleted: true },
          ] });
        }
        if (url.pathname === "/slack/users.info") {
          assert.equal(url.searchParams.get("user"), user);
          return send({ user: { id: user, real_name: "Pessoa fictícia" } });
        }
        if (url.pathname === "/slack/conversations.replies") {
          assert.equal(url.searchParams.get("channel"), channel);
          return send({ messages: [] });
        }
        if (url.pathname === "/slack/reactions.add") return send({});
        assert.equal(req.method, "POST");
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw);
        if (url.pathname === "/slack/conversations.open") {
          assert.equal(body.users, user);
          assert.equal(body.return_im, true);
          return send({ channel: { id: channel, is_im: true, user } });
        }
        assert.equal(url.pathname, "/slack/chat.postMessage");
        assert.equal(body.channel, channel);
        assert.ok(body.client_msg_id && !messages.some(m => m.client_msg_id === body.client_msg_id));
        const ts = nextTs();
        messages.push({ ...body, ts });
        if (body.client_msg_id === provider.uncertainJob) return send({ channel });
        send({ ts, channel });
      } catch {
        invalid = true;
        res.writeHead(400).end();
      }
    },
    verifyTransport() { assert.equal(invalid, false, "Transporte inesperado ou repetido"); },
    async receive(db, client, input, thread, expectReply = true) {
      const ts = nextTs();
      const action = typeof input !== "string";
      const body = action ? new URLSearchParams({ payload: JSON.stringify({
        type: "block_actions", team: { id: team }, user: { id: user }, channel: { id: channel },
        actions: [{ ...input, action_ts: ts }],
      }) }).toString() : JSON.stringify({
        type: "event_callback", event_id: "Ev" + sequence, team_id: team,
        event: { type: "message", channel_type: "im", user, channel, text: input, ts, thread_ts: thread },
      });
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const signature = createHmac("sha256", serverEnv.SLACK_SIGNING_SECRET)
        .update("v0:" + timestamp + ":" + body).digest("hex");
      const headers = {
        "content-type": action ? "application/x-www-form-urlencoded" : "application/json",
        "x-slack-request-timestamp": timestamp, "x-slack-signature": "v0=" + signature,
      };
      const before = messages.length;
      const send = () => client.post(action ? interactions : events, { headers, data: body });
      for (const result of await Promise.all([send(), send()])) assert.equal(result.status(), 200);
      // after() só processa a fila depois de confirmar o recebimento do webhook.
      const lookup = () => db.query(`select id,status,error_code from ${jobs}
        where question->>'ts'='${ts}' and team_id='${team}'`).rows;
      let rows = lookup();
      for (let n=0; n<100 && ["recebido","processando"].includes(rows[0]?.status); n++) {
        await wait(50);
        rows = lookup();
      }
      provider.verifyTransport();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, "concluido", rows[0].error_code ?? "Evento sem conclusão");
      assert.equal(messages.length, before + Number(expectReply));
      if (!expectReply) return;
      assert.equal(messages.at(-1).client_msg_id, rows[0].id);
      return messages.at(-1);
    },
  };
  return provider;
}

// Somente a hora civil da janela varia. O lease, as assinaturas e os recibos usam o relógio real.
function simulateBusinessHour(db) {
  const definition = () => db.exec("select pg_get_functiondef('app_private.get_routine_contact_context(uuid,uuid,boolean)'::regprocedure)");
  const original = definition();
  const source = "v_local:=clock_timestamp() at time zone v_policy.time_zone;";
  assert.equal(original.split(source).length, 2);
  const day = db.exec(`select d::date from generate_series(
    (now() at time zone 'America/Sao_Paulo')::date + 1,
    (now() at time zone 'America/Sao_Paulo')::date + 4, interval '1 day') d
    where extract(isodow from d)<=5 order by d limit 1`);
  assert.match(day, /^\d{4}-\d\d-\d\d$/);
  db.exec(original.replace(source, `v_local:=timestamptz '${day} 12:00:00+00' at time zone v_policy.time_zone;`));
  return () => {
    db.exec(original);
    assert.equal(definition(), original);
  };
}

export async function prepareRoutines(db, baseline, issue) {
  assert.equal(db.exec("select current_database(),current_setting('listen_addresses')"), "copia|");
  const { organization_id: org, user_id: owner, id: asset, current_published_version_id: version } =
    baseline.find(row => row.content);
  const other = baseline.find(row => !row.content);
  const slack = localSlack();
  const admin = randomUUID(), sector = randomUUID(), diag = randomUUID(), rule = randomUUID();
  const peer = randomUUID();
  db.exec(`
    insert into next_auth.users(id,name,email) values('${peer}','Outro dono','dono@example.invalid');
    insert into public.organization_members(organization_id,user_id,role) values('${org}','${peer}','cliente');
    insert into next_auth.users(id,name,email) values('${admin}','Operação','operacao@example.invalid');
    insert into public.organization_members(organization_id,user_id,role) values('${org}','${admin}','superadmin');
    insert into app_private.client_onboarding_completions(organization_id,completed_by)
      values('${org}','${owner}'),('${other.organization_id}','${other.user_id}');
    insert into public.organization_sectors(id,organization_id,name) values('${sector}','${org}','Edição');
    insert into app_private.slack_installations(team_id,organization_id,bot_token,bot_user_id,scope)
      values('${team}','${org}','${slack.token}','UBOT','users:read,im:write,im:history,chat:write');
    insert into public.diagnostics(id,organization_id,template_id,name,status)
      select '${diag}','${org}',template_id,'Rotinas de teste','encerrado' from public.questions limit 1;
    with link as (
      insert into public.diagnostic_share_links(diagnostic_id,group_id,token)
        values('${diag}','lideranca',gen_random_uuid()::text) returning id
    ), answer as (
      insert into public.response_sessions(diagnostic_id,share_link_id,group_id,status,submitted_at)
        select '${diag}',id,'lideranca','concluido',now() from link returning id
    )
    insert into public.likert_answers(response_session_id,question_id,value)
      select answer.id,q.id,3 from answer cross join public.questions q
        join public.diagnostics d on d.template_id=q.template_id where d.id='${diag}';
    select app_private.save_admin_delivery_revision('${diag}','${admin}',jsonb_build_object(
      'intent','publish','specialistId','fixture','selectedActionPointIds',jsonb_build_array('action_processos_ritual'),
      'dimensionReadings','{}'::jsonb, 'report',jsonb_build_object(
        'executiveSummary','Conferência de roteiros da empresa de teste','generalReading','Rotinas publicadas pela operação',
        'vulnerabilities','Atraso na revisão dos roteiros','structuralCauses','Ausência de registros da conferência',
        'recommendations','Revisar cada roteiro recebido','conclusion','Monitorar os registros de execução')));
    with point as (
      insert into app_private.admin_company_action_points
        (organization_id,asset_id,asset_version_id,slack_team_id,slack_user_id,title,reason,action,continuity,created_by,updated_by)
        values('${org}','${asset}','${version}','${team}','${user}','Outra rotina','Controle','Conferir','Repetir','${admin}','${admin}')
        returning id
    )
    insert into app_private.manual_action_point_followups(action_point_id,organization_id,asset_version_id,
      slack_team_id,slack_user_id,title,action,question,status,channel_id,message_ts,started_by)
      select id,'${org}','${version}','${team}','${user}','Outra rotina','Conferir','Tudo certo?',
        'enviado','${channel}','1799999999.000001','${admin}' from point;
  `);
  return {
    handle: slack.handle, serverEnv: slack.serverEnv,
    async verify(baseURL, calls) {
      const clients = [];
      async function client(id, email, organizationId = org) {
        const storageState = id ? await issue({ id, sub: id, userId: id, email, organizationId,
          name: "Teste", role: id === admin ? "superadmin" : "cliente", company: "Empresa fictícia" }) : undefined;
        const api = await request.newContext({ baseURL, storageState, maxRedirects: 0 });
        clients.push(api);
        return api;
      }
      try {
        const app = await client(owner, "cliente@example.invalid");
        const second = await client(other.user_id, "outra@example.invalid", other.organization_id);
        const ops = await client(admin, "operacao@example.invalid");
        const worker = await client();
        await checkRoutines({ db, app, second, ops, worker, slack, org, other, sector, rule, diag, asset, version });
        const sent = slack.messages.length;
        await checkCustomerRoutines({ baseURL, app, second, ops, worker, diag });
        assert.equal(slack.messages.length, sent);
        assert.ok(calls.has("diagnostics RLS 200"));
        assert.ok(calls.has("/rpc/get_customer_adherence_agreements 200"));
        assert.ok(calls.has("/rpc/get_customer_routine_records 200"));
        const coowner = await client(peer, "dono@example.invalid");
        await checkSquads(db, slack, app, coowner, second);
        const pilot = "/api/admin/companies/company_" + org + "/agent-operations";
        assert.equal((await app.get(pilot)).status(),403);
        assert.equal((await app.get("/api/operations/project-contacts")).status(),403);
        const initial = await json(await ops.get(pilot));
        assert.deepEqual(initial, { revision:0, granted:[], blocked:[] });
        const flags = ["panel","read","write","contact","integration"];
        assert.deepEqual(await json(await ops.patch(pilot,{data:{revision:0,flags}})),{revision:1,granted:flags,blocked:[]});
        assert.equal((await ops.get("/api/operations/project-contacts")).status(),403);
        await checkProjectContacts({ db, org, sector, owner, app, coowner, second, worker, slack, team, user, json, baseURL });
        slack.verifyTransport();
        for (const rpc of ["complete_slack_identity","open_routine_event_contact","get_routine_contact_context",
          "claim_slack_delivery","propose_routine_reply","resolve_routine_reply","save_admin_adherence_routine","work_squads_board",
          "project_settings","schedule_projects","project_contact_context","project_reply"])
          assert.ok(calls.has("/rpc/" + rpc + " 200"), rpc);
        assert.ok(calls.has("/rpc/transition_slack_delivery 204"));
      } finally {
        await Promise.all(clients.map(api => api.dispose()));
      }
    },
  };
}

async function checkSquads(db, slack, app, peer, outside) {
  const path = "/api/operations/squads";
  const access = () => db.query(`select u.id, m.organization_id, m.role from next_auth.users u
    left join public.organization_members m on m.user_id=u.id order by u.id, m.organization_id, m.role`).rows;
  const original = access();
  const deliveries = db.exec("select count(*) from " + jobs);
  const read = async client => {
    const response = await client.get(path);
    const scope = response.headers()["x-squad-scope"];
    assert.ok(scope);
    return { headers: { "X-Squad-Scope": scope }, data: await json(response) };
  };
  const a = await read(app), stale = await read(peer), b = await read(outside);
  const save = (client, snapshot, ids, status) => client.put(path, {
    headers: snapshot.headers, data: { revision: snapshot.data.revision, board: {
      tribes: [{ id: "editorial", name: "Criação" }],
      squads: [{ id: "copy", tribeId: "editorial", name: "Copy", charter: "Produzir roteiros" }],
      chapters: [], guilds: [], assignments: ids.map(id => ({ squadId: "copy", personId: team + "/" + id, chapterId: null })),
    } },
  }).then(response => json(response, status));
  await save(app, a, ["UINATIVA"], 400);
  const saved = await save(app, a, ["ULIDER"], 200);
  await save(peer, stale, ["UOUTRA"], 409);
  await json(await outside.get(path, { headers: a.headers }), 409);
  await json(await outside.get(path + "?id=editorial"), 400);
  const current = await read(peer);
  assert.deepEqual(current.data, saved);
  slack.directoryEnabled = false;
  const reads = slack.directoryReads;
  await save(peer, current, ["ULIDER", "UOUTRA"], 503);
  assert.equal(slack.directoryReads, reads + 1);
  assert.deepEqual((await read(app)).data, saved);
  assert.deepEqual((await read(peer)).data, saved);
  assert.deepEqual((await read(outside)).data, b.data);
  slack.directoryEnabled = true;
  const resumed = await save(peer, current, ["ULIDER", "UOUTRA"], 200);
  assert.equal(resumed.revision, saved.revision + 1);
  assert.equal(resumed.board.assignments.length, 2);
  assert.deepEqual((await read(app)).data, resumed);
  assert.deepEqual(access(), original);
  assert.equal(db.exec("select count(*) from " + jobs), deliveries);
  console.log("✓ Squads preservou a revisão sem permissão de diretório e retomou sem criar contas, acessos ou entregas");
}

async function checkRoutines({ db, app, second, ops, worker, slack, org, other, sector, rule, diag, asset, version }) {
  const root = "/api/admin/companies/company_" + org;
  const policies = root + "/routine-contact-policy";
  const deliveries = root + "/slack-deliveries";
  const occurrence = root + "/routine-events";
  const auth = { headers: { authorization: "Bearer " + slack.serverEnv.SLACK_DELIVERY_WORKER_SECRET } };
  const run = async () => (await json(await worker.post("/api/internal/slack-deliveries", auth))).processed;
  const receive = (body, thread) => slack.receive(db, worker, body, thread);
  const state = id => db.query(`select status,attempts,delivered_ts,retryable,error_code,available_at>now() as deferred
    from ${jobs} where id='${id}'`).rows[0];
  const facts = cycle => db.query(`select f.payload, p.operation->>'kind' as kind from app_private.asset_adherence_facts f
    join app_private.routine_reply_proposals p on p.fact_id=f.id and p.status='confirmada'
    where f.cycle_id='${cycle}' and f.organization_id='${org}' and f.origin='slack'`).rows;
  for (const path of [events, interactions, "/api/internal/slack-deliveries", "/api/internal/routine-contacts"])
    await json(await worker.post(path, { data: {} }), 401);
  assert.equal(db.exec("select count(*) from " + jobs), "0");
  assert.equal((await json(await app.get(identity))).connected, false);
  const { command } = await json(await app.post(identity));
  assert.ok(command.startsWith("vincular "));
  assert.match((await receive(command)).text, /identidade.*confirmada/);
  assert.equal((await json(await app.get(identity))).connected, true);
  assert.equal((await json(await second.get(identity))).connected, false);
  assert.equal(db.exec("select count(*) from app_private.slack_identity_links"), "1");
  console.log("✓ Perfil vinculado pelo webhook simulado. Repetição, segunda empresa e credencial ausente conferidas");

  const routines = root + "/routines";
  const { workspace } = await json(await ops.get(routines));
  const agreement = { operation: "salvar", id: rule, routineId: randomUUID(), expectedRuleId: null,
    diagnosticId: diag, actionPointId: "action_processos_ritual", expectedAssignmentUpdatedAt: null,
    title: "Revisão de roteiro", assetId: asset, assetVersionId: version,
    questionId: workspace.questions.find(item => item.diagnosticId === diag).id,
    sectorId: sector, assigneeUserId: user, expectation: "Conferir o roteiro",
    schedule: { kind: "por_evento", eventKey: "entrega_confirmada", timeZone: "America/Sao_Paulo" },
    successIndicator: "Link para a ata", reason: "Validação local" };
  await json(await app.post(routines, { data: agreement }), 403);
  for (let i=0; i<2; i++) {
    const { result } = await json(await ops.post(routines, { data: agreement }));
    assert.equal(result.ruleId, rule);
  }
  const saved = (await json(await ops.get(routines))).workspace;
  assert.equal(saved.rules.length, 1);
  assert.equal(saved.rules[0].assetVersionId, version);
  assert.equal(saved.actions[0].assignment.userId, user);

  const today = Number(db.exec("select extract(isodow from now() at time zone 'America/Sao_Paulo')"));
  const policy = { id: randomUUID(), expectedRevision: 0, enabled: true, sectorIds: [sector],
    weekdays: [today === 1 || today === 7 ? 3 : 1], startHour: 9, endHour: 17, timeZone: "America/Sao_Paulo",
    maxCompanyPerDay: 5, maxPersonPerDay: 4, reason: "Acordo interno de teste" };
  await json(await app.post(policies, { data: policy }), 403);
  const save = (data, status) => ops.post(policies, { data }).then(res => json(res, status));
  assert.equal((await save(policy)).revision, 1);
  assert.equal((await save(policy)).revision, 1);
  await save({ ...policy, id: randomUUID() }, 409);
  const open = async (sourceKey, revision = 2) => {
    const [dates] = db.query(`select to_char(now() at time zone 'America/Sao_Paulo','YYYY-MM-DD"T"HH24:MI:SS') as "happenedLocal",
      to_char((now()+interval '5 days') at time zone 'America/Sao_Paulo','YYYY-MM-DD"T"HH24:MI:SS') as "dueLocal"`).rows;
    const data = { ...dates, id: randomUUID(), ruleId: rule, expectedPolicyRevision: revision, sourceKey,
      referenceUrl: "https://example.invalid/" + sourceKey, description: "Entrega fictícia" };
    const post = (input, status) => ops.post(occurrence, { data: input }).then(res => json(res, status));
    const result = await post(data);
    assert.deepEqual(await post({ ...data, id: randomUUID() }), result);
    await post({ ...data, id: randomUUID(), description: "Divergente" }, 409);
    return result;
  };
  const first = await open("entrega-1", 1);
  const count = slack.messages.length;
  assert.equal(await run(), true);
  assert.equal(state(first.jobId).deferred, true);
  assert.equal(state(first.jobId).attempts, 0);
  assert.equal(slack.messages.length, count);
  assert.equal(db.exec("select count(*) from app_private.routine_contact_reservations"), "0");
  assert.equal((await save({ ...policy, id: randomUUID(), expectedRevision: 1, weekdays: [1,2,3,4,5] })).revision, 2);
  const restore = simulateBusinessHour(db);
  try {
    const dispatch = async item => {
      const before = slack.messages.length;
      assert.equal(await run(), true);
      assert.equal(slack.messages.length, before + 1);
      const message = slack.messages.at(-1);
      assert.equal(message.client_msg_id, item.jobId);
      assert.ok(message.text.includes(item.cycleId));
      assert.match(message.text, /Procedimento [12] · versão 1/);
      assert.match(message.text, /Conferir o roteiro/);
      assert.match(message.text, /Link para a ata/);
      if (slack.uncertainJob !== item.jobId) assert.equal(state(item.jobId).delivered_ts, message.ts);
      return message.ts;
    };
    const start = await dispatch(first);
    const refusal = await receive("Qual a franquia do seguro marítimo?", start);
    assert.match(refusal.text, /Não encontrei nenhuma informação/);
    assert.equal(db.exec("select count(*) from app_private.routine_reply_proposals"), "0");
    const withdrawn = await receive("Não fiz a conferência", start);
    const cancel = withdrawn.blocks.at(-1).elements[1];
    assert.equal(cancel.action_id, "routine_reply_cancel");
    assert.match((await receive(cancel)).text, /Proposta cancelada/);
    assert.match((await receive("confirmar " + cancel.value)).text, /Proposta cancelada/);
    assert.match((await receive("confirmar " + randomUUID())).text, /não está disponível/);
    const proposal = await receive("Fiz a conferência https://example.invalid/ata", start);
    assert.equal(proposal.thread_ts, start);
    assert.match(proposal.text, /Execução relatada/);
    assert.equal(db.exec("select count(*) from app_private.asset_adherence_facts"), "0");
    const button = proposal.blocks.at(-1).elements[0];
    assert.equal(button.action_id, "routine_reply_confirm");
    assert.match((await receive("confirmar")).text, /responda na thread/);
    assert.match((await receive("confirmar " + button.value, "1799999999.000001")).text, /Ainda não há um resumo/);
    assert.deepEqual(facts(first.cycleId), []);
    assert.match((await receive(button)).text, /Registro confirmado/);
    assert.match((await receive("confirmar " + button.value)).text, /Registro confirmado/);
    assert.deepEqual(facts(first.cycleId), [{ kind: "execucao", payload: {
      kind: "execucao_relatada", performed: true, evidence: ["https://example.invalid/ata"],
    } }]);
    console.log("✓ Janela fechada sem tentativa. Às 9h de Brasília simuladas, recusa sem fonte e confirmação única com evidência");

    const blocked = await open("entrega-2");
    const explanation = await receive("Bloqueio: falta o vídeo", await dispatch(blocked));
    assert.match(explanation.text, /Bloqueio relatado/);
    assert.deepEqual(facts(blocked.cycleId), []);
    assert.match((await receive("confirmar " + explanation.blocks.at(-1).elements[0].value)).text, /Registro confirmado/);
    assert.deepEqual(facts(blocked.cycleId), [{ kind: "bloqueio", payload: {
      kind: "execucao_relatada", performed: false, evidence: [],
    } }]);
    const silence = await open("entrega-3");
    await dispatch(silence);
    const uncertain = await open("entrega-4");
    slack.uncertainJob = uncertain.jobId;
    await dispatch(uncertain);
    assert.equal(state(uncertain.jobId).status, "incerto");
    const history = await json(await ops.get(deliveries));
    const receipt = history.items.find(job => job.id === uncertain.jobId);
    assert.equal(receipt.status, "incerto");
    assert.equal(receipt.retryable, false);
    assert.equal(receipt.deliveredTs, null);
    assert.equal(receipt.cycleId, uncertain.cycleId);
    assert.ok(!JSON.stringify(history).includes("example.invalid/ata"));
    await json(await ops.post(deliveries, { data: { id: receipt.id, expectedUpdatedAt: receipt.updatedAt } }), 409);
    await json(await second.get(deliveries), 403);
    assert.deepEqual((await json(await ops.get(deliveries.replace(org, other.organization_id)))).items, []);
    const before = slack.messages.length;
    const extra = await open("entrega-5");
    assert.equal(await run(), true);
    assert.equal(state(extra.jobId).deferred, true);
    assert.equal(state(extra.jobId).attempts, 0);
    for (let i = 0; i < 2; i++) {
      const sweep = await json(await worker.post("/api/internal/routine-contacts", auth));
      assert.equal(sweep.checked, 1);
      assert.equal(sweep.ensured, 0);
      assert.equal(sweep.failed, 0);
      assert.equal(sweep.reminders.ensured, 0);
      assert.equal(sweep.reminders.failed, 0);
      assert.equal(sweep.projects, 0);
    }
    assert.equal(await run(), false);
    assert.equal(slack.messages.length, before);
    assert.equal(db.exec("select count(*) from app_private.routine_contact_reservations"), "4");
    assert.equal(db.exec("select count(*) from app_private.asset_adherence_cycles"), "5");
    assert.equal(db.exec("select count(*) from app_private.asset_adherence_facts"), "2");
    assert.equal(db.exec("select count(*) from public.action_point_events where kind<>'atribuicao' and diagnostic_id='" + diag + "'"), "2");
    assert.deepEqual(facts(silence.cycleId), []);
    assert.deepEqual(facts(uncertain.cycleId), []);
    assert.equal(state(uncertain.jobId).attempts, 1);
    assert.equal(db.exec("select status from app_private.manual_action_point_followups"), "enviado");
    assert.equal(db.exec("select count(*) from app_private.manual_action_point_reports"), "0");
    const supervision = root + "/routine-supervision";
    await json(await app.get(supervision), 403);
    const list = async () => (await json(await ops.get(supervision))).items;
    const entries = await list();
    assert.equal(entries.length, 5);
    const find = item => entries.find(entry => entry.cycle.id === item.cycleId);
    assert.equal(find(silence).cycle.facts.length, 0);
    assert.ok(find(silence).deliveredAt);
    assert.equal(find(uncertain).deliveredAt, null);
    assert.equal(find(blocked).proposals[0].operation.kind, "bloqueio");
    const review = { operation: "evidencia", cycleId: first.cycleId, id: randomUUID(), expectedEventId: null,
      factId: find(first).cycle.facts[0].id, accepted: true, reason: "Ata conferida na simulação" };
    assert.equal(find(first).reviews.length, 0);
    const postReview = data => ops.post(supervision, { data }).then(res => json(res));
    const reviewed = await postReview(review);
    assert.deepEqual(await postReview(review), reviewed);
    const current = (await list()).find(entry => entry.cycle.id === first.cycleId);
    assert.equal(current.reviews.length, 1);
    assert.equal(current.reviews[0].accepted, true);
    assert.equal(current.cycle.facts.length, 2);
    assert.equal(current.cycle.facts[1].payload.executionId, review.factId);
    assert.deepEqual((await json(await ops.get(supervision.replace(org, other.organization_id)))).items, []);
    console.log("✓ Revisão humana ligada ao relato original. Outra empresa sem acesso ao conteúdo");
    console.log("✓ Cinco ciclos, quatro reservas e dois relatos. Silêncio sem fato, envio incerto sem repetição e cota respeitada");
  } finally {
    restore();
  }
}

async function checkCustomerRoutines({ baseURL, app, second, ops, worker, diag }) {
  const output = mkdtempSync(join(tmpdir(), "symbach-rotinas-cliente-"));
  console.log("Evidências de Rotinas em", output);
  const path = "/action-points?diagnostico=" + diag;
  const pdf = "/omdx/" + diag + "/action-points";
  const browser = await chromium.launch();
  try {
    const open = async client => {
      const page = await browser.newPage({ baseURL, storageState: await client.storageState(),
        viewport: { width: 1440, height: 1280 }, colorScheme: "light", reducedMotion: "reduce" });
      page.setDefaultTimeout(10000);
      await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
      return page;
    };
    const page = await open(app);
    const outside = await open(second);
    const navigate = async (target, url) => {
      const response = await target.goto(url, { waitUntil: "load" });
      assert.equal(response.status(), 200);
      assert.equal(target.url(), baseURL + url);
      return response;
    };
    await navigate(page, "/action-points");
    const manual = page.getByRole("table", { name: "Rotinas por liderança" });
    const published = page.getByRole("table", { name: "Aderência por liderança" });
    await expect(manual).toBeVisible();
    await expect(published).toContainText("Pessoa fictícia");
    for (const table of [manual, published]) {
      const trigger = table.locator("button[aria-expanded]");
      await trigger.press("Enter");
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
    }
    await expect(manual).toContainText("Outra rotina");
    await expect(published).toContainText("Mapear os processos críticos da operação");
    const ids = [];
    for (const table of [manual, published]) {
      const id = await table.locator("button[aria-expanded]").getAttribute("aria-controls");
      assert.ok(id);
      await expect(table.locator("tbody[data-person-actions]")).toHaveAttribute("id", id);
      ids.push(id);
    }
    assert.notEqual(ids[0], ids[1]);
    const latest = await published.getByRole("row").filter({ hasText: "Pessoa fictícia" }).getByRole("cell").last().innerText();
    assert.match(latest, /\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/);
    await expect(published.getByRole("row").filter({ hasText: "Mapear os processos" }).getByRole("cell").last()).toHaveText(latest);
    const capture = async name => {
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
        await page.screenshot({ path: join(output, name + "-" + colorScheme + ".png"), animations: "disabled" });
      }
    };
    await capture("rotinas");
    await manual.locator("button[aria-expanded]").press("Space");
    await expect(manual.locator("tbody[data-person-actions]")).toHaveCount(0);
    await expect(published.locator("tbody[data-person-actions]")).toBeVisible();
    await navigate(page, path);
    await expect(manual).toHaveCount(0);
    const agreement = page.getByRole("region", { name: "Acordos de execução" });
    await agreement.locator("summary").filter({ hasText: "Revisão de roteiro" }).press("Enter");
    await expect(agreement).toContainText("Link para a ata");
    const history = page.getByRole("region", { name: "Registros de execução da rotina" });
    await expect(history).toContainText("5 com prazo em aberto");
    const cycles = history.locator("summary").filter({ hasText: "Ciclo de" });
    await expect(cycles).toHaveCount(5);
    await expect(cycles.filter({ hasText: "Sem execução relatada" })).toHaveCount(4);
    await cycles.filter({ hasText: "Evidência validada" }).press("Enter");
    await expect(history.getByText("Ata conferida na simulação", { exact: true })).toBeVisible();
    await expect(history.getByRole("link", { name: "https://example.invalid/ata" })).toHaveCount(1);
    await expect(history.getByText(/Evidência aceita$/)).toBeVisible();
    await expect(history.getByText(/Proposta cancelada$/)).toBeVisible();
    await history.getByText("Ata conferida na simulação", { exact: true }).evaluate(node => node.scrollIntoView({ block: "center" }));
    await capture("evidencia");
    const button = page.getByRole("button", { name: "Baixar rotinas" });
    await expect(button).toHaveAttribute("href", pdf);
    const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
    assert.equal(await file.failure(), null);
    assert.ok(file.suggestedFilename().endsWith(diag + ".pdf"));
    const download = await app.get(pdf);
    assert.equal(download.status(), 200);
    assert.match(download.headers()["content-type"], /application\/pdf/);
    assert.equal(download.headers()["cache-control"], "no-store");
    assert.equal((await download.body()).subarray(0, 5).toString(), "%PDF-");
    for (const [client, status] of [[second, 404], [ops, 403], [worker, 401]]) {
      const response = await client.get(pdf);
      assert.equal(response.status(), status);
    }
    for (const url of [path, "/action-points"]) {
      const response = await navigate(outside, url);
      await expect(outside.getByText("Nenhuma rotina disponível para esta empresa.", { exact: true }).filter({ visible: true })).toBeVisible();
      assert.doesNotMatch(await response.text(), /Revisão de roteiro|Outra rotina|example[.]invalid\/ata|Ata conferida na simulação/);
    }
    console.log("✓ Rotina manual, acordo publicado, confirmação, evidência e PDF conferidos no painel e isolados da outra empresa");
  } finally {
    await browser.close();
  }
}
