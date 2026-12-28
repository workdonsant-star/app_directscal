import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, request } from "@playwright/test";
import { prepareAgents } from "./agents-journey.mjs";

const processes = "/api/operations/processes";
const methods = "/api/admin/methods";
const drafts = methods + "/drafts";
const proposals = ["Ajustar checklist", "Conferir originais", "Validar locução"];
const privateData = /Recebo roteiro|Amostra de novembro|Falta a última semana|Luísa Teste|Entrevista de Vídeo|conferenceRecords/;

async function body(response, status = 200) {
  assert.equal(response.status(), status, new URL(response.url()).pathname);
  return response.json();
}

async function checkInterviews(clients) {
  const { OWNER: owner, SUPERADMIN: admin } = clients;
  const response = await owner.get(processes);
  const workspace = await body(response);
  const headers = { "X-Process-Scope": response.headers()["x-process-scope"] };
  const post = (data, status) => owner.post(processes, { headers, data }).then(res => body(res, status));
  const imported = workspace.maps.filter(map => map.meeting);
  assert.equal(imported.length, 1);
  const [map] = imported;
  const params = { source: map.meeting };
  assert.equal(map.meeting, workspace.meetings[0].source);
  assert.equal((await body(await owner.get(processes, { headers, params }))).content, map.transcript);
  assert.equal(map.stages.length, 2);
  const [edited, pending] = map.stages;
  assert.equal(edited.name, "Editar material");
  assert.equal(edited.owner, "Equipe de edição");
  assert.equal(edited.reviewed, true);
  assert.equal(pending.reviewed, false);
  assert.equal(pending.owner, "");
  assert.equal(pending.returns, 2);
  assert.deepEqual(map.stages.map(stage => stage.excerpt), map.transcript.split(/\n+/));
  const initial = workspace.diagnoses.find(row => row.snapshot.id === map.id);
  assert.equal(initial.version, 1);
  assert.equal(initial.evidence.value, 15);
  assert.deepEqual(initial.snapshot, map);
  const save = { action: "save", revision: workspace.revision, maps: workspace.maps };
  await post({ ...save, maps: [...save.maps, { ...map, id: randomUUID() }] }, 400);
  await post({ ...save, revision: save.revision - 1 }, 409);
  for (const client of [clients.COOWNER, clients.OTHER_ORG]) {
    const listing = await client.get(processes);
    const own = await body(listing);
    for (const key of ["maps", "meetings", "diagnoses", "interventions"]) assert.deepEqual(own[key], []);
    const scoped = { "X-Process-Scope": listing.headers()["x-process-scope"] };
    await body(await client.get(processes, { headers, params }), 403);
    await body(await client.get(processes, { headers: scoped, params }), 403);
    await body(await client.post(processes, { headers: scoped, data: { ...save, revision: 0, maps: [map] } }), 403);
    await body(await client.post(processes, { headers: scoped, data: { action: "release", revision: 0,
      diagnosisId: initial.id, proposal: proposals[0], reference: "Sem acesso" } }), 403);
  }
  for (const client of [clients.MEMBER, admin]) await body(await client.get(processes), 403);
  for (const client of [owner, clients.MEMBER, clients.OTHER_ORG]) {
    for (const url of [methods, drafts]) {
      await body(await client.get(url), 403);
      await body(await client.post(url, { data: {} }), 403);
    }
  }
  console.log("✓ Fonte privada, uma importação, trecho confirmado e segunda fala em revisão");

  const diagnose = (revision, evidence) => post({ action: "diagnose", revision, processId: map.id, evidence });
  const corrected = await diagnose(workspace.revision, { ...initial.evidence, quality: "reconstruído",
    value: 18, gaps: "Última semana reconstruída pelas entregas", observation: "Amostra ampliada" });
  const revised = corrected.diagnoses[0];
  assert.equal(revised.version, 2);
  const later = await diagnose(corrected.revision, { ...initial.evidence, quality: "medido", value: 12,
    intervention: "2026-12-01", start: "2026-12-02", end: "2026-12-20", record: "Dezembro", gaps: "" });
  const history = later.diagnoses.filter(row => row.snapshot.id === map.id);
  assert.deepEqual(history.map(row => row.version), [3, 2, 1]);
  assert.deepEqual(history[2], initial);
  assert.deepEqual(history[1], revised);
  assert.equal(history[1].evidence.value - history[0].evidence.value, 6);
  assert.equal(history[2].evidence.value - history[0].evidence.value, 3);
  assert.equal((await body(await admin.get(drafts))).length, 2);
  let revision = later.revision;
  for (const proposal of proposals) {
    const result = await post({ action: "release", revision, diagnosisId: revised.id, proposal, reference: "Amostra agregada" });
    revision = result.revision;
  }
  const rows = await body(await admin.get(drafts));
  assert.doesNotMatch(JSON.stringify(rows), privateData);
  const shared = rows.filter(row => row.diagnosisId === revised.id);
  assert.deepEqual(shared.map(row => row.proposal), proposals);
  assert.ok(shared.every(row => row.reference === "Amostra agregada" && row.asset === null));
  console.log("✓ Histórico 15, 18 e 12 minutos preservado. Só a proposta e a referência saíram da entrevista");
  return shared;
}

async function checkBatch(db, url, storageState, outputDir, admin, shared) {
  // A sequência não volta com o rollback. A segunda gravação falha uma única vez,
  // depois de criar o vínculo, o ativo e a versão na mesma transação.
  db.exec(`create sequence public.temporary_editorial_attempt;
    grant usage on sequence public.temporary_editorial_attempt to service_role;
    create function public.interrupt_second_draft() returns trigger language plpgsql as $$
    begin
      if nextval('public.temporary_editorial_attempt') = 2 then raise sqlstate 'PT503'; end if;
      return new;
    end $$;
    create trigger interrupt_second after insert on app_private.editorial_generation
      for each row execute function public.interrupt_second_draft();`);
  const browser = await chromium.launch();
  const inspect = async () => {
    const rows = await body(await admin.get(drafts));
    assert.doesNotMatch(JSON.stringify(rows), privateData);
    return rows.filter(row => row.diagnosisId === shared[0].diagnosisId);
  };
  const counts = () => db.exec(`select (select count(*) from app_private.method_uses),
    (select count(*) from app_private.editorial_generation), (select count(*) from public.management_assets),
    (select count(*) from public.management_asset_versions),
    (select count(*) from public.management_asset_chunks c join app_private.editorial_generation g using(asset_id)
      where not exists(select from public.management_asset_versions v where v.id=c.version_id and v.published_at is not null));`);
  try {
    const page = await browser.newPage({ baseURL: url, storageState, viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(12000);
    await page.route("**/*", route => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
    const attempts = [];
    page.on("response", res => {
      if (res.url().endsWith(drafts) && res.request().method() === "POST")
        attempts.push([res.request().postDataJSON().id, res.status()]);
    });
    const button = name => page.getByRole("button", { name, exact: true });
    await page.goto("/admin/metodologia");
    await button("Atualizar intervenções").click();
    for (const proposal of proposals) {
      const select = page.getByRole("combobox", { name: "Modelo para " + proposal });
      await select.click();
      await page.getByRole("option", { name: "Protocolo · v1", exact: true }).click();
      await page.getByRole("listbox").waitFor({ state: "hidden" });
    }
    await button("Gerar rascunhos (3)").click();
    await page.getByText(/1 operação.*pendente/).waitFor();
    const retry = button("Gerar rascunhos (1)");
    await retry.waitFor();
    const partial = await inspect();
    assert.deepEqual(attempts, shared.map((row, i) => [row.id, i === 1 ? 503 : 200]));
    assert.deepEqual(partial.map(row => Boolean(row.asset)), [true, false, true]);
    assert.equal(counts(), "4|4|6|7|0");
    await page.screenshot({ path: outputDir + "/lote-parcial.png", fullPage: true, animations: "disabled" });
    await page.emulateMedia({ colorScheme: "dark" });
    await retry.click();
    await page.getByText("Rascunhos disponíveis no editor.").waitFor();
    assert.deepEqual(attempts.slice(3), [[shared[1].id, 200]]);
    const completed = await inspect();
    assert.equal(counts(), "5|5|7|8|0");
    for (const i of [0, 2]) assert.deepEqual(completed[i], partial[i]);
    assert.ok(completed.every(row => row.asset.status === "rascunho" && row.asset.ms >= 0 && row.asset.version === 1));
    await page.screenshot({ path: outputDir + "/lote-retomado.png", fullPage: true, animations: "disabled" });
    console.log("✓ Falha 503 no segundo de três documentos. Retomada apenas do ausente, sem duplicar nem indexar");
    return completed;
  } finally { await browser.close(); }
}

async function checkVersion(admin, completed, otherOrg) {
  const { id, organizationId, asset } = completed[0];
  const { frameworkId } = asset;
  const { items } = await body(await admin.get(methods));
  const model = items.find(item => item.id === frameworkId);
  const original = model.versions[0];
  assert.equal(original.version, 1);
  const save = { action: "save", id: frameworkId, revision: model.revision,
    document: { ...original.document, title: "Protocolo atualizado" } };
  await body(await admin.post(methods, { data: save }));
  await body(await admin.post(methods, { data: save }), 409);
  const published = await body(await admin.post(methods, {
    data: { action: "publish", id: frameworkId, revision: save.revision + 1 },
  }));
  const versions = published.items.find(item => item.id === frameworkId).versions;
  assert.equal(versions[0].version, 2);
  assert.deepEqual(versions[1], original);
  assert.doesNotMatch(JSON.stringify(published), privateData);
  const command = { action: "generate", id, organizationId, frameworkId, version: 1 };
  const generate = data => admin.post(drafts, { data });
  await body(await generate({ ...command, organizationId: otherOrg }), 404);
  await body(await generate({ ...command, version: 2 }), 409);
  assert.deepEqual(await body(await generate(command)), [completed[0]]);
  for (const [i, row] of completed.entries()) {
    const review = { action: "review", organizationId, id: row.id, assetId: row.asset.id,
      updatedAt: row.asset.updatedAt, minutes: 5 + i, corrections: i };
    const [saved] = await body(await admin.post(drafts, { data: review }));
    assert.equal(saved.asset.minutes, 5 + i);
    assert.equal(saved.asset.corrections, i);
    assert.equal(saved.asset.version, 1);
    assert.deepEqual(saved.asset.initial, row.asset.initial);
  }
  console.log("✓ Modelo v2 preservou os documentos da v1. Conflito, outra empresa e esforço individual verificados");
}

async function checkGuidePublication(db, url, testEnv, { asset, organizationId, proposal }) {
  const browser = await chromium.launch();
  try {
    const pageFor = async role => {
      const page = await browser.newPage({ baseURL: url, storageState: testEnv["DIRECTSCAL_E2E_" + role + "_STATE"] });
      await page.route("**/*", route => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
      return page;
    };
    const owner = await pageFor("OWNER");
    const admin = await pageFor("SUPERADMIN");
    const guides = owner.getByRole("list", { name: "Guias das intervenções" });
    await owner.goto("/evolucao?secao=resultados");
    const item = guides.getByRole("listitem").filter({ has: owner.getByText(proposal, { exact: true }) });
    await item.getByText(/· Rascunho/).waitFor();
    assert.equal(await guides.getByRole("link").count(), 0);
    await admin.goto("/admin/empresas/company_" + organizationId + "/criacao-dos-ativos/" + asset.id);
    await admin.getByLabel("Líder responsável").fill("Produção");
    const requests = [];
    admin.on("request", req => {
      if (req.method() === "POST" && new URL(req.url()).pathname.endsWith("/transition")) requests.push(req);
    });
    await admin.getByRole("button", { name: "Publicar versão 1", exact: true }).dblclick();
    await admin.getByText(/Versão publicada/).first().waitFor();
    await owner.reload();
    const link = item.getByRole("link", { name: "Protocolo · " + proposal + " · v1" });
    await link.waitFor();
    assert.equal(await guides.getByRole("link").count(), 1);
    assert.equal(await link.getAttribute("href"), "/ativos-de-gestao/sops/" + asset.id);
    const label = await link.innerText();
    await link.click();
    const document = owner.getByRole("main").filter({ hasText: "Conferir o vídeo." });
    await document.waitFor();
    const timestamp = await document.locator("time[datetime]").first().getAttribute("datetime");
    assert.ok(timestamp && label.includes(new Date(timestamp).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })));
    assert.doesNotMatch(await document.innerText(), privateData);
    assert.equal(requests.length, 1);
    assert.equal((await requests[0].response())?.status(), 200);
    assert.equal(db.exec(`select count(*), count(*) filter (where v.id = a.current_published_version_id
      and v.review_status = 'publicado' and v.version_number = '1' and v.published_at is not null)
      from public.management_assets a join public.management_asset_versions v on v.asset_id = a.id
      where a.id = '${asset.id}' and a.organization_id = '${organizationId}'`), "1|1");
  } finally { await browser.close(); }
}

export async function prepareProcesses(db, baseline, issue) {
  const meet = await prepareAgents(db, baseline, issue);
  const { organization_id: org } = baseline.find(row => row.content);
  const id = randomUUID();
  const email = "editorial@example.invalid";
  const diagnostic = randomUUID();
  db.exec(`insert into public.diagnostics(id,organization_id,template_id,name,status,general_score)
    select '${diagnostic}','${org}',template_id,'Referência editorial','encerrado',3.75 from public.questions limit 1;`);
  const readScore = () => db.exec(`select general_score from public.diagnostics
    where organization_id = '${org}' and id = '${diagnostic}'`);
  assert.equal(readScore(), "3.75");
  db.exec(`insert into next_auth.users(id,name,email) values('${id}','Editorial','${email}');
    insert into public.organization_members(organization_id,user_id,role)
      values('${org}','${id}','superadmin');`);
  return {
    ...meet,
    testEnv: {
      ...meet.testEnv,
      DIRECTSCAL_E2E_PROCESS: "true",
      DIRECTSCAL_E2E_NATIVE_PROCESS: "true",
      DIRECTSCAL_E2E_SUPERADMIN_STATE: await issue({ sub: id, id, userId: id, name: "Editorial",
        email, role: "superadmin", company: "Empresa fictícia", organizationId: org }),
    },
    async verify(url, outputDir, calls) {
      meet.verifyProvider();
      for (const rpc of ["process_workspace", "method_catalog", "editorial_generation"])
        assert.ok(calls.has("/rpc/" + rpc + " 200"), rpc);
      assert.equal(db.exec("select count(*) from app_private.editorial_generation;"), "2");
      assert.equal(db.exec("select count(*) from public.management_assets;"), "4");
      const clients = {};
      try {
        for (const role of ["OWNER", "MEMBER", "COOWNER", "OTHER_ORG", "SUPERADMIN"])
          clients[role] = await request.newContext({ baseURL: url, storageState: this.testEnv["DIRECTSCAL_E2E_" + role + "_STATE"] });
        const shared = await checkInterviews(clients);
        const completed = await checkBatch(db, url, this.testEnv.DIRECTSCAL_E2E_SUPERADMIN_STATE,
          outputDir, clients.SUPERADMIN, shared);
        await checkVersion(clients.SUPERADMIN, completed, baseline.find(row => !row.content).organization_id);
        assert.equal(readScore(), "3.75");
        await checkGuidePublication(db, url, this.testEnv, completed[0]);
        assert.equal(readScore(), "3.75");
        console.log("✓ Clique duplo publicou uma versão, com a mesma data na Biblioteca e em Evolução e nota de Maturidade preservada");
        assert.equal(db.exec(`select count(*), sum(review_minutes), sum(corrections)
          from app_private.editorial_generation where organization_id='${org}' and reviewer='${id}'`), "4|26|4");
        assert.equal(db.exec("select count(*) from public.management_assets;"), "7");
        assert.equal(db.exec("select count(*) from app_private.slack_delivery_jobs;"), "0");
        meet.verifyProvider();
      } finally {
        await Promise.all(Object.values(clients).map(client => client.dispose()));
      }
    },
  };
}
