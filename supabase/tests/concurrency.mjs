import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Entradas fixas do banco descartável. Nenhum dado externo é aceito.
export async function checkConcurrency(db, baseline) {
  const { organization_id: org, user_id: owner, id: asset, current_published_version_id: version } =
    baseline.find(row => row.content);
  const { user_id: stranger } = baseline.find(row => row.organization_id !== org);
  const admin = randomUUID();
  const member = randomUUID();
  const point = randomUUID();
  const time = "2026-12-25T12:00:00Z";
  const server = sql => db.exec("set role service_role; " + sql + ";");
  db.exec(`
    insert into next_auth.users(id,email)
      values ('${admin}','operador@example.invalid'),('${member}','membro@example.invalid');
    insert into public.organization_members(organization_id,user_id,role)
      values ('${org}','${admin}','superadmin'),('${org}','${member}','admin');
    insert into app_private.slack_installations(team_id,organization_id,bot_token)
      values ('T1','${org}','ficticio');
    insert into app_private.admin_company_action_points(id,organization_id,asset_id,asset_version_id,
      slack_team_id,slack_user_id,title,reason,action,continuity,created_by,updated_by,updated_at)
      values ('${point}','${org}','${asset}','${version}','T1','U1','Teste','Verificar','Revisar',
        'Repetir','${admin}','${admin}','${time}');
    insert into app_private.meet_connections(organization_id,user_id,credential,connected_at)
      values ('${org}','${owner}','ficticio','${time}');
  `);

  await db.race("insert into next_auth.users(email) values('Teste@example.invalid')",
    "insert into next_auth.users(email) values(' teste@example.invalid ')", "23505");
  assert.equal(db.exec("select count(*) from next_auth.users where lower(btrim(email))='teste@example.invalid';"), "1");
  console.log("✓ Cadastro concorrente preserva uma conta por e-mail normalizado");

  const stageId = randomUUID();
  const board = { action: "create", title: "Vídeo", participants: { [member]: "member" },
    stages: [{ id: stageId, title: "Entrada" }] };
  const configure = input => `select app_private.configure_work_pipeline('${org}','${owner}','${JSON.stringify(input)}')`;
  const pipelineId = server(configure(board));
  const task = { action: "create", kind: "task", taskType: "operational", title: "Vídeo",
    stageId, pipelineId, description: "", offerId: null, assigneeId: member };
  const write = (actor, command) =>
    `select app_private.write_editing_items('${org}','${actor}','${JSON.stringify([command])}')`;
  const [{ id }] = JSON.parse(server(write(owner, task)));
  const edit = (actor, title, version) => write(actor, { ...task, id, title, version, action: "update" });
  await db.race(edit(owner, "Primeira", 1), edit(member, "Conflito", 1), "PT409");
  const history = () => db.exec(`select string_agg(snapshot->>'title',',' order by version)
    from app_private.work_events where item_id='${id}';`);
  assert.equal(history(), "Vídeo,Primeira");
  server(edit(member, "Retomada", 2));
  await db.race(configure({ ...board, action: "update", id: pipelineId, version: 1, participants: {} }),
    edit(member, "Sem acesso", 3), "PT403");
  assert.equal(history(), "Vídeo,Primeira,Retomada");
  assert.throws(() => server(edit(stranger, "Outra empresa", 3)), /PT403/);
  console.log("✓ Versão concorrente recusada, retomada confirmada e acesso revogado durante a edição");

  const campaign = (name, updatedAt) => {
    const form = { id: "beta", slug: "beta", moduleId: "module_omdx", source: "Site", name,
      status: "pausado", updatedAt, fields: [{ id: "nome", label: name, type: "text", required: true }] };
    return `select app_private.save_acquisition_campaign('${admin}',${!updatedAt},'${JSON.stringify(form)}')`;
  };
  const { updatedAt } = JSON.parse(server(campaign("Beta")));
  await db.race(campaign("Primeira", updatedAt), campaign("Segunda", updatedAt), "PT409");
  assert.equal(db.exec(`select c.name,f.label from public.acquisition_campaigns c
    join public.acquisition_campaign_fields f on c.id=f.campaign_id where c.id='beta';`), "Primeira|Primeira");
  console.log("✓ Conflito de campanha preserva nome e formulário da mesma versão");

  const reserve = () => `select app_private.reserve_manual_followup(gen_random_uuid(),'${org}',
    '${admin}','${point}','${time}',null,null,'Teste')`;
  await db.race(reserve(), reserve(), "PT409");
  assert.equal(server(`select count(*) from app_private.manual_action_point_followups
    where action_point_id='${point}' and status='preparado'`), "1");
  const enqueue = `select app_private.enqueue_slack_delivery('fixture','T1','{"kind":"direct","teamId":"T1"}')`;
  await db.race(enqueue, enqueue);
  const job = server(enqueue);
  const claim = `select app_private.claim_slack_delivery('${job}')`;
  await db.race(claim, claim + " is null", null, true);
  assert.equal(server(`select status,attempts from app_private.slack_delivery_jobs where event_id='fixture'`),
    "processando|1");
  console.log("✓ Uma reserva, um evento e uma tentativa entre dois consumidores, sem transporte Slack");
  const pending = Array.from({ length: 4 }, (_, i) => server(enqueue.replace("'fixture'", "'slot-" + i + "'")));
  for (const id of pending.slice(0,2)) server(claim.replace(job,id));
  await db.race(claim.replace(job,pending[2]), claim.replace(job,pending[3]) + " is null", null, true);
  assert.equal(server(`select count(*) from app_private.slack_delivery_jobs where organization_id='${org}' and status='processando'`), "4");
  assert.equal(server(claim.replace(job,pending[3]) + " is null"), "t");
  console.log("✓ A última vaga da empresa só admite um consumidor entre dois eventos distintos");

  const save = title => `select app_private.meet_sync_guard('${org}','${owner}','${time}','save',
    '{"source":"fixture","title":"${title}","started_at":"${time}","minutes":5,"content":"Teste","participants":[]}')`;
  await db.race(save("Original"), save("Segunda"));
  await db.race(`update app_private.meet_connections set connected_at=now() where organization_id='${org}'`,
    `select app_private.meet_sync_guard('${org}','${owner}','${time}','finish',null)`, "PT403");
  assert.equal(server("select title from app_private.meet_transcripts"), "Original");
  assert.equal(server("select last_success is null from app_private.meet_connections"), "t");
  console.log("✓ Importação concorrente conserva uma reunião e descarta conclusão da conexão antiga");

  const profiles = name => `select app_private.agent_profiles('${org}','${owner}',
    '{"revision":0,"catalog":{"profiles":[],"routines":{},"imports":["${name}"]}}')`;
  await db.race(profiles("A"), profiles("B"), "PT409");
  assert.equal(server(`select revision,catalog#>>'{imports,0}' from app_private.company_agent_profiles`), "1|A");
  console.log("✓ Configuração simultânea de agentes mantém a primeira revisão");

  const copy = server(configure({ ...board, title: "Copywriting",
    stages: [...board.stages, { id: randomUUID(), title: "Revisão" }, { id: randomUUID(), title: "Aprovada", completed: true }] }));
  const [{ id: offerId }] = JSON.parse(server(write(owner, { action: "create", kind: "offer",
    title: "Aurora", stageId, pipelineId: copy, description: "", productId: null })));
  server(`select app_private.project_pilot('${org}','${admin}',
    '{"mode":"admin","revision":0,"flags":["panel","read","write"]}')`);
  const draft = { ...task, taskType: "creative_batch", pipelineId: copy, offerId, title: "Aurora",
    description: "Entregar os textos revisados.", brief: { hooks: 1, bodies: 2 } };
  const reserveBatches = requestId => `select app_private.project_batches('${org}','${owner}',
    '${JSON.stringify({ action: "reserve", requestId, commands: [draft, draft] })}')`;
  const first = reserveBatches(randomUUID());
  await db.race(first, first);
  const ranges = () => server(`select string_agg(batch||'/'||first_ad,',' order by batch)
    from app_private.project_batch_positions where organization_id='${org}' and offer_id='${offerId}'`);
  assert.equal(ranges(), "1/1,2/3");
  await db.race(reserveBatches(randomUUID()), reserveBatches(randomUUID()));
  assert.equal(ranges(), "1/1,2/3,3/5,4/7,5/9,6/11");
  console.log("✓ Reservas simultâneas da mesma oferta preservam repetição e faixas contínuas por pedido");

  const [requestTask] = JSON.parse(server(write(owner, { ...task, pipelineId: copy, offerId, priority: "Normal" })));
  const decisions = (actor, input) => `select app_private.project_decisions('${org}','${actor}','${JSON.stringify({ channel: "panel", ...input })}')`;
  const proposal = JSON.parse(server(decisions(member, { action: "propose", itemId: requestTask.id, version: 1,
    boardVersion: 1, priority: "Alta", requestId: randomUUID(), reason: "A narração depende desta tarefa." })));
  const respond = answer => decisions(owner, { action: "respond", id: proposal.id, revision: 1, version: 1, answer,
    requestId: randomUUID(), reason: "Conferi a fila." });
  const approval = respond("approve");
  await db.race(approval, respond("decline"), "PT409");
  assert.equal(JSON.parse(server(approval)).state, "answered");
  assert.equal(server(`select priority,version from app_private.work_items where id='${requestTask.id}'`), "Alta|2");
  assert.equal(server(`select count(*) from app_private.work_comments where item_id='${requestTask.id}' and author_id='${owner}'`), "1");
  assert.equal(server(`select count(*) from app_private.project_notices where item_id='${requestTask.id}' and kind='outcome'`), "1");
  console.log("✓ Uma decisão concorrente altera somente a prioridade exibida e deixa um comentário e um aviso");

  const [script] = JSON.parse(server(write(owner, { ...task, taskType: "vsl", pipelineId: copy, offerId })));
  const [file] = JSON.parse(server(`select app_private.work_files('${org}','${member}','${script.id}',
    '{"action":"upload","filename":"texto.txt","mediaType":"text/plain","bytes":"YWJj"}')`));
  const submission = { action: "review", requestId: randomUUID(), attachmentId: file.id, id: script.id, version: 1, boardVersion: 1 };
  const { reviewId } = JSON.parse(server(`select app_private.project_copy_review('${org}','${member}','${JSON.stringify(submission)}')`));
  const review = answer => decisions(owner, { action: "respond", id: reviewId, revision: 1, version: 2, answer,
    requestId: randomUUID(), reason: "Conferi a abertura." });
  await db.race(review("approve"), review("adjust"), "PT409");
  assert.equal(server(`select app_private.copy_approval(i) from app_private.work_items i where id='${script.id}'`), reviewId);
  assert.equal(server(`select count(*) from app_private.work_comments where item_id='${script.id}' and author_id='${owner}'`), "1");
  console.log("✓ Aprovação e ajuste simultâneos resultam em uma única revisão humana da versão enviada");

  const editor = randomUUID();
  const finished = randomUUID();
  db.exec(`insert into next_auth.users(id,name) values('${editor}','Editor');
    insert into public.organization_members(organization_id,user_id,role) values('${org}','${editor}','admin')`);
  server(configure({ ...board, action: "update", id: pipelineId, version: 2, participants: { [editor]: "member" },
    stages: [...board.stages, { id: finished, title: "Concluída", completed: true }] }));
  const sample = { ...task, title: "Roteiro piloto", taskType: "vsl", offerId, assigneeId: editor };
  const [example] = JSON.parse(server(write(owner, sample)));
  server(write(owner, { ...sample, action: "update", ...example, stageId: finished }));
  const [draftCopy] = JSON.parse(server(write(owner, { ...sample, title: "Roteiro final", pipelineId: copy,
    deadline: new Date(Date.now() + 604800000).toISOString().slice(0, 10), assigneeId: member })));
  const [evidence] = JSON.parse(server(`select app_private.work_files('${org}','${member}','${draftCopy.id}',
    '{"action":"upload","filename":"texto.txt","mediaType":"text/plain","bytes":"YWJj"}')`));
  const approvedVersion = { ...submission, id: draftCopy.id, requestId: randomUUID(), attachmentId: evidence.id };
  const nextReview = JSON.parse(server(`select app_private.project_copy_review('${org}','${member}','${JSON.stringify(approvedVersion)}')`));
  const release = decisions(owner, { action: "respond", id: nextReview.reviewId, revision: 1, version: 2, answer: "approve",
    requestId: randomUUID(), reason: "Versão conferida." });
  await db.race(release, release);
  const target = server(`select video_id from app_private.work_transfers where source_id='${draftCopy.id}'`);
  assert.match(target, /^[0-9a-f-]{36}$/);
  assert.equal(server(`select count(*) from app_private.project_handoffs where video_id='${target}' and editor='${editor}'`), "1");
  assert.equal(server(`select count(*) from app_private.work_attachments where item_id='${target}'`), "1");
  for (const [item, recipient] of [[draftCopy.id, member], [target, editor]]) {
    assert.equal(server(`select count(*) from app_private.project_notices where channel='bell' and item_id='${item}'
      and recipient='${recipient}' and kind in ('outcome','assigned','handoff','approved') and cancelled_at is null`), "1");
  }
  console.log("✓ Duas aprovações da mesma versão geram uma edição, um anexo e um aviso por responsável");

  const peer = randomUUID();
  db.exec(`insert into next_auth.users(id,email) values ('${peer}','outro-atendimento@example.invalid');
    insert into public.organization_members(organization_id,user_id,role) values('${org}','${peer}','superadmin')`);
  const action = { actionId: proposal.id, itemId: requestTask.id, version: 1, channel: "panel", operation: "report",
    requestId: randomUUID(), reason: "Conferir prioridade solicitada" };
  const report = `select app_private.project_quality('${org}','${member}','${JSON.stringify(action)}')`;
  const { protocol } = JSON.parse(server(report)).cases[0];
  const support = (actor, input) => `select app_private.project_support('${org}','${actor}','${JSON.stringify(input)}')`;
  const takeCase = { protocol, action: "claim", previous: null, id: randomUUID(), note: "Conferindo o pedido" };
  await db.race(support(admin, takeCase), support(peer, { ...takeCase, id: randomUUID() }), "PT409");
  const view = JSON.parse(server(support(admin, takeCase)));
  assert.equal(view.history.length, 1);
  assert.equal(view.mine, true);
  assert.throws(() => server(support(peer, { protocol, action: "close", previous: takeCase.id, id: randomUUID(),
    note: "Encerramento por terceiro", response: "Retorno", evidence: "Conferência do pedido" })));
  console.log("✓ Dois atendentes, uma atribuição e encerramento recusado ao segundo operador");
}
