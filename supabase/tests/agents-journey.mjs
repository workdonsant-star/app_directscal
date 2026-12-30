import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium, request } from "@playwright/test";

const path = "/api/integrations/google-meet";
const record = "conferenceRecords/entrevista";
const permissions = ["userinfo.email", "calendar.events.owned.readonly", "meetings.space.readonly"]
  .map(name => "https://www.googleapis.com/auth/" + name);
const ownerEmail = "cliente@example.invalid";
const speaker = ["Luísa Teste", "Bruno Teste"];

export async function prepareAgents(db, baseline, issue) {
  const { organization_id: org, user_id: owner } = baseline.find(row => row.content);
  const other = baseline.find(row => !row.content);
  const peer = randomUUID();
  const member = randomUUID();
  db.exec(`
    insert into next_auth.users(id,name,email)
      values('${peer}','Outra dona','dona@example.invalid'),('${member}','Membro','membro@example.invalid');
    insert into public.organization_members(organization_id,user_id,role)
      values('${org}','${peer}','cliente'),('${org}','${member}','admin');
    insert into app_private.project_pilots(organization_id,revision,granted,updated_by)
      values('${org}',1,array['panel','read'],'${owner}');
    update next_auth.users set name='Dona' where id in ('${owner}','${other.user_id}');
    insert into app_private.client_onboarding_completions(organization_id,completed_by)
      values('${org}','${owner}'),('${other.organization_id}','${other.user_id}');
  `);
  const session = (id, email, name, organizationId = org) => issue({
    id, sub: id, userId: id, email, name, role: id === member ? "admin" : "cliente", organizationId,
    company: organizationId === org ? "Empresa fictícia" : "Outra empresa fictícia",
  });
  const testEnv = {
    DIRECTSCAL_E2E_OWNER_STATE: await session(owner, ownerEmail, "Dona"),
    DIRECTSCAL_E2E_MEMBER_STATE: await session(member, "membro@example.invalid", "Membro"),
    DIRECTSCAL_E2E_MEMBER_NAME: "Membro",
    DIRECTSCAL_E2E_COOWNER_STATE: await session(peer, "dona@example.invalid", "Outra dona"),
    DIRECTSCAL_E2E_OTHER_ORG_STATE: await session(other.user_id, "outra@example.invalid", "Dona", other.organization_id),
    DIRECTSCAL_E2E_AGENT_LEGACY: JSON.stringify([owner, "Empresa fictícia"]),
  };
  const serverEnv = {
    AUTH_GOOGLE_ID: randomUUID(), AUTH_GOOGLE_SECRET: randomUUID(),
    MEET_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  };
  const access = randomUUID();
  const refresh = randomUUID();
  const start = new Date(Date.now() - 1200000).toISOString();
  const end = new Date(Date.now() - 300000).toISOString();
  const event = code => ({
    status: "confirmed", organizer: { self: true }, summary: "Entrevista de Vídeo",
    conferenceData: { conferenceId: code, conferenceSolution: { key: { type: "hangoutsMeet" } } },
    start: { dateTime: start }, end: { dateTime: end },
  });
  const entries = ["Minha etapa é editar vídeo. Recebo roteiro. Entrego arquivo.", "2 devoluções por mês."];
  let stage = "unavailable";
  let unexpected = false;
  let renewals = 0;
  let reads = 0;
  let disconnect;
  async function handle(req, res) {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = value => res.end(JSON.stringify(value));
    res.setHeader("content-type", "application/json");
    if (url.pathname === "/google/token") {
      assert.equal(req.method, "POST");
      let raw = "";
      for await (const part of req) raw += part;
      const body = new URLSearchParams(raw);
      assert.ok(body.get("client_id") === serverEnv.AUTH_GOOGLE_ID && body.get("client_secret") === serverEnv.AUTH_GOOGLE_SECRET);
      if (body.get("grant_type") === "authorization_code") {
        assert.ok(body.get("code_verifier") && body.get("code") === "ficticio");
        return send({ access_token: access, refresh_token: refresh, scope: permissions.join(" ") });
      }
      assert.ok(body.get("grant_type") === "refresh_token" && body.get("refresh_token") === refresh);
      renewals++;
      return send({ access_token: access });
    }
    assert.ok(req.method === "GET" && req.headers.authorization === "Bearer " + access);
    if (url.pathname === "/google/account") return send({ email: ownerEmail, email_verified: true });
    if (url.pathname === "/google/events" && stage === "unavailable") return res.writeHead(503).end();
    if (url.pathname === "/google/events") return send({ items: [
      { ...event("pri-vate-abc"), visibility: "private" }, event("abc-defg-hij"),
    ] });
    if (url.pathname === "/google/meet/conferenceRecords") {
      assert.ok(url.searchParams.get("filter")?.includes("abc-defg-hij"));
      return send({ conferenceRecords: [{ name: record, startTime: start, endTime: end }] });
    }
    const base = "/google/meet/" + record;
    const item = id => ({ name: record + "/transcripts/" + id, state: "FILE_GENERATED", startTime: start });
    const pending = stage === "disconnect";
    if (url.pathname === base + "/transcripts" && stage === "processing")
      return send({ transcripts: [{ ...item("original"), state: "ENDED" }] });
    if (url.pathname === base + "/transcripts")
      return send({ transcripts: pending ? [item("original"), item("tardia")] : [item("original")] });
    if (url.pathname === base + "/participants") return send({ participants: speaker.map((displayName, i) =>
      ({ name: record + "/participants/" + i, signedinUser: { displayName } })) });
    if (url.pathname === base + "/transcripts/" + (pending ? "tardia" : "original") + "/entries") {
      reads++;
      if (pending) await disconnect();
      return send({ transcriptEntries: entries.map((text, i) =>
        ({ text, participant: record + "/participants/" + i, startTime: i ? end : start })) });
    }
    throw new Error("Pedido inesperado");
  }

  async function switchAccount(baseURL, outputDir) {
    const browser = await chromium.launch();
    try {
      for (const [user, company, storageState, theme] of [
        [peer, org, testEnv.DIRECTSCAL_E2E_COOWNER_STATE, "light"],
        [other.user_id, other.organization_id, testEnv.DIRECTSCAL_E2E_OTHER_ORG_STATE, "dark"],
      ]) {
        db.exec(`insert into app_private.meet_connections(organization_id,user_id,credential)
          values('${company}','${user}','ficticia');`);
        const page = await browser.newPage({ baseURL, storageState: testEnv.DIRECTSCAL_E2E_OWNER_STATE,
          colorScheme: theme, viewport: { width: 1440, height: 900 } });
        await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
        await page.goto("/configuracoes?secao=meet");
        const disconnect = page.getByRole("button", { name: "Desconectar", exact: true });
        await disconnect.waitFor({ timeout: 8000 });
        const next = await browser.newContext({ storageState });
        await page.context().clearCookies();
        await page.context().addCookies(await next.cookies());
        await next.close();
        const posted = page.waitForResponse(response => response.url().endsWith(path) && response.request().method() === "POST");
        await disconnect.press("Enter");
        const response = await posted;
        assert.equal(response.status(), 303);
        assert.equal(db.exec("select count(*) from app_private.meet_connections;"), "2", "A tela anterior desconectou outra conta");
        assert.equal(new URL(response.headers().location).searchParams.get("meet"), "sessao");
        await page.waitForURL(url => url.searchParams.get("meet") === "sessao", { timeout: 6000 });
        await page.getByRole("status").filter({ hasText: /A conta ou a empresa mudou/ }).waitFor({ timeout: 6000 });
        await page.screenshot({ path: outputDir + "/meet-" + theme + ".png", animations: "disabled" });
        await page.context().close();
        db.exec(`delete from app_private.meet_connections where user_id='${user}';`);
      }
    } finally { await browser.close(); }
  }

  async function importMeet(baseURL, outputDir) {
    const api = await request.newContext({ baseURL, storageState: testEnv.DIRECTSCAL_E2E_OWNER_STATE });
    const check = (response, expected) => {
      assert.equal(response.status(), 303);
      assert.equal(new URL(response.headers().location).searchParams.get("meet"), expected);
    };
    const count = () => db.exec("select count(*) from app_private.meet_transcripts;");
    try {
      const html = await (await api.get("/configuracoes?secao=meet")).text();
      const profileScope = html.match(/<input[^>]*name="profileScope"[^>]*value="([a-f0-9]{64})"/)?.[1];
      assert.ok(profileScope, "Escopo ausente no formulário do Meet");
      const post = action => api.post(path, { headers: { Origin: baseURL }, form: { action, profileScope }, maxRedirects: 0 });
      const init = await post("connect");
      assert.equal(init.status(), 303);
      const target = new URL(init.headers().location);
      assert.equal(target.origin, "https://accounts.google.com");
      assert.deepEqual(target.searchParams.get("scope").split(" "), permissions);
      const state = target.searchParams.get("state");
      assert.ok(state);
      check(await api.get(path, { params: { state, code: "ficticio" }, maxRedirects: 0 }), "conectado");
      await switchAccount(baseURL, outputDir);
      console.log("✓ Formulário antigo preservou a conexão de outra dona e de outra empresa");
      // A reunião fictícia ocorreu vinte minutos atrás, após o consentimento simulado.
      assert.equal(db.exec(`update app_private.meet_connections set connected_at=now()-interval '1 hour'
        where user_id='${owner}' and organization_id='${org}' and not automatic and not ai_notes returning true;`), "t");
      check(await post("sync"), "falha");
      assert.equal(db.exec("select failed and last_success is null from app_private.meet_connections;"), "t");
      stage = "processing";
      check(await post("sync"), "atualizado");
      assert.equal(db.exec("select not failed and last_success is not null from app_private.meet_connections;"), "t");
      assert.equal(count(), "0");
      assert.equal(reads, 0);
      console.log("✓ Falha temporária recuperada. Sem texto enquanto o arquivo está em processamento");
      stage = "ready";
      for (let i = 0; i < 2; i++) {
        check(await post("sync"), "atualizado");
        assert.equal(count(), "1");
        assert.equal(reads, 1);
      }
      assert.equal(renewals, 4);
      assert.equal(db.exec(`select source from app_private.meet_transcripts
        where organization_id='${org}' and user_id='${owner}' and notes is null;`), record + "/transcripts/original");
      console.log("✓ Duas sincronizações, uma leitura das falas e uma transcrição privada");
      stage = "disconnect";
      disconnect = async () => check(await post("disconnect"), "desconectado");
      check(await post("sync"), "falha");
      assert.equal(reads, 2);
      assert.equal(db.exec("select count(*) from app_private.meet_connections;"), "0");
      check(await post("sync"), "falha");
      assert.equal(renewals, 5);
      assert.equal(count(), "1");
      console.log("✓ Desconexão com leitura em andamento impediu a gravação tardia e a renovação seguinte");
    } finally {
      await api.dispose();
    }
  }

  return {
    serverEnv, testEnv, importMeet,
    verifyProvider() { assert.equal(unexpected, false); },
    async handle(req, res) {
      try { await handle(req, res); }
      catch { unexpected = true; res.writeHead(400).end(); }
    },
    async verify(url, outputDir, calls) {
      this.verifyProvider();
      for (const call of ["agent_profiles 200", "agent_profiles 403", "project_settings 200",
        "memory_search 200", "meet_sync_guard 200", "meet_sync_guard 403"]) {
        assert.ok(calls.has("/rpc/" + call), call);
      }
      assert.equal(db.exec(`select count(*) from app_private.company_agent_profiles;`), "1");
      assert.equal(db.exec(`select jsonb_array_length(catalog->'profiles'),jsonb_array_length(catalog->'imports')
        from app_private.company_agent_profiles where organization_id='${org}';`), "2|2");
      const coowner = await request.newContext({ baseURL: url, storageState: testEnv.DIRECTSCAL_E2E_COOWNER_STATE });
      try {
        const response = await coowner.get("/api/operations/agents");
        assert.equal(response.status(), 200);
        const { catalog } = await response.json();
        assert.deepEqual(catalog.imports, []);
        assert.equal(catalog.profiles.length, 2);
        assert.equal(catalog.profiles.find(profile => profile.name === "Conferência local").active, false);
      } finally { await coowner.dispose(); }
      for (const table of ["project_contact_schedules", "project_contacts", "slack_delivery_jobs", "slack_identity_links"])
        assert.equal(db.exec("select count(*) from app_private." + table + ";"), "0", table);
      console.log("✓ Perfis persistidos somente na empresa A. Sem contatos, agendas, vínculos ou mensagens");
    },
  };
}
