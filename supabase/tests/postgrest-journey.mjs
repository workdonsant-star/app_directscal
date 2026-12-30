import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import jwt from "jsonwebtoken";
import { encode } from "next-auth/jwt";

async function issueSession(dir, secret, token) {
  const salt = "authjs.session-token";
  const value = await encode({ secret, salt, token });
  const path = join(dir, randomUUID()+".json");
  writeFileSync(path, JSON.stringify({ cookies: [{ name: salt, value, domain: "127.0.0.1",
    path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }), { mode: 0o600 });
  return path;
}

async function prepareTeams(db, dir, baseline, secret, evolution) {
  const teams = [];
  for (const [i, hasAsset] of [true, false].entries()) {
    const { organization_id: org, user_id: owner } = baseline.find(row => Boolean(row.content) === hasAsset);
    const company = i ? "Empresa B" : "Empresa A";
    const title = i ? "Manual da equipe B" : "Conferir roteiro";
    const label = i ? "Conferência da equipe B" : "Revisão semanal";
    db.exec(`
      update public.organizations set name='${company}' where id='${org}';
      insert into app_private.client_onboarding_completions(organization_id,completed_by) values('${org}','${owner}');
      insert into app_private.slack_installations(team_id,organization_id,bot_token) values('TE${i}','${org}','exemplo');
      do $$
      declare
        asset uuid; draft uuid; point uuid; followup uuid; job uuid;
      begin
        insert into public.management_assets(organization_id,type,title,category,created_by_user_id)
          values('${org}','sop','${title}','Comunicação','${owner}') returning id into asset;
        insert into public.management_asset_versions(organization_id,asset_id,version_number,content_format,content,created_by_user_id)
          values('${org}',asset,'1','json','{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Teste"}]}]}','${owner}')
          returning id into draft;
        perform app_private.publish_management_asset_version('${owner}',draft,
          '[{"heading_path":"Teste","content":"Teste","token_count":1}]',now());
        insert into app_private.admin_company_action_points(organization_id,asset_id,asset_version_id,slack_team_id,
          slack_user_id,title,reason,action,continuity,created_by,updated_by)
          values('${org}',asset,draft,'TE${i}','U1','${label}','Revisão','Verificar','Repetir','${owner}','${owner}')
          returning id into point;
        for n in 1..${i ? 1 : 2} loop
          insert into app_private.manual_action_point_followups(action_point_id,organization_id,asset_version_id,
            slack_team_id,slack_user_id,title,action,question,status,channel_id,message_ts,started_by,created_at)
            values(point,'${org}',draft,'TE${i}','U1','${label}','Revisar','Teste','respondido','D1',n::text,'${owner}','2026-12-21')
            returning id into followup;
          insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question,status)
            values(gen_random_uuid()::text,'${org}','TE${i}','{}','concluido') returning id into job;
          insert into app_private.manual_action_point_reports(organization_id,followup_id,slack_event_job_id,
            status,summary,confirmed_at) values('${org}',followup,job,'${i ? "parcial" : "bloqueado"}',
            'dado privado',timestamptz '2026-12-23T08:00Z' + n*interval '1 hour');
        end loop;
      end $$;
    `);
    const people = [];
    for (let n = 0; n <= 8; n++) {
      const id = n ? randomUUID() : owner;
      const name = "Pessoa " + i + n;
      const role = n === 0 || (evolution && i === 0 && n === 8) ? "cliente" : "admin";
      const email = n ? "p" + i + n + "@example.invalid" : i ? "outra@example.invalid" : "cliente@example.invalid";
      if (n) db.exec(`insert into next_auth.users(id,email,name) values('${id}','${email}','${name}');
        insert into public.organization_members(organization_id,user_id,role) values('${org}','${id}','${role}');`);
      else db.exec(`update next_auth.users set name='${name}' where id='${id}';`);
      const issue = () => issueSession(dir, secret, { sub: id, id, userId: id, name, email, company,
        role, organizationId: org });
      people.push({ id, name, path: await issue(), fresh: n === 4 ? await issue() : undefined });
    }
    teams.push(people);
  }
  return teams;
}

async function listen(server, port = 0) {
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

export async function runJourney(db, dir, baseline, { fallback, accounts, oauth, google, manual, storage, phase, agents, processes, routines, evolution }) {
  const cwd = phase?.legacy ?? ".";
  assert.ok(!readdirSync(cwd).some(file => /^\.env($|\.)/.test(file) && file !== ".env.example"),
    "Use uma compilação limpa, sem .env");
  execFileSync("postgrest", ["--version"], { stdio: "inherit" });
  const secret = randomUUID() + randomUUID();
  const key = randomUUID() + randomUUID();
  const service = jwt.sign({ role: "service_role" }, key, { expiresIn: "10m" });
  const readerKey = routines ? randomUUID() : null;
  const issue = token => issueSession(dir, secret, token);
  const account = accounts
    ? await (await import("./account-journey.mjs")).prepareAccounts(db, baseline, issue)
    : null;
  const workspace = processes
    ? await (await import("./process-journey.mjs")).prepareProcesses(db, baseline, issue)
    : agents
    ? await (await import("./agents-journey.mjs")).prepareAgents(db, baseline, issue)
    : null;
  const provider = google
    ? await (await import("./google-manual.mjs")).prepareGoogle(db, dir, baseline, manual)
    : oauth
    ? (await import("./oauth-journey.mjs")).prepareOAuth(db, baseline)
    : routines
    ? await (await import("./routine-journey.mjs")).prepareRoutines(db, baseline, issue)
    : workspace ?? account;
  const teams = provider || storage || phase ? [] : await prepareTeams(db, dir, baseline, secret, evolution);
  let documents;
  const socketPath = join(dir, "rest.sock");
  const calls = new Set();
  const postgrestErrors = new Map();
  // Só remove o prefixo do gateway. PostgREST recebe corpo, JWT e cabeçalhos originais.
  const proxy = createServer((req, res) => {
    if (provider && !req.url.startsWith("/rest/v1/")) {
      provider.handle(req, res).catch(() => res.writeHead(400).end());
      return;
    }
    const object = documents && req.url.startsWith("/storage/v1/");
    const customerRead = readerKey && req.headers.apikey === readerKey &&
      req.method === "GET" && req.url.split("?")[0] === "/rest/v1/diagnostics";
    if ((!object && !req.url.startsWith("/rest/v1/")) || (req.headers.apikey !== service && !customerRead)) {
      res.writeHead(403).end();
      return;
    }
    const path = req.url.slice(object ? "/storage/v1".length : "/rest/v1".length);
    const target = object ? { host: "127.0.0.1", port: documents.port } : { socketPath };
    const upstream = request({ ...target, path, method: req.method, headers: req.headers }, response => {
      if (customerRead) calls.add("diagnostics RLS " + response.statusCode);
      if (object) documents.record(req.method, response.statusCode);
      else if (response.statusCode >= 400) {
        const status = response.statusCode;
        postgrestErrors.set(status, (postgrestErrors.get(status) ?? 0) + 1);
      }
      calls.add(path.split("?")[0] + " " + response.statusCode);
      if (provider?.observe) provider.observe(req.method, path, response.statusCode);
      if (phase?.legacy && path.startsWith("/acquisition_campaigns?") && req.method === "POST") {
        let body = "";
        response.on("data", chunk => { body += chunk; });
        response.on("end", () => {
          // O PostgREST pede uma transação READ WRITE antes mesmo de executar o INSERT.
          if (response.statusCode === 400 && /"code"\s*:\s*"0A000"/.test(body)
            && body.includes("cannot set transaction read-write mode during recovery")) {
            calls.add("recovery 0A000");
          }
        });
      }
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on("error", () => res.writeHead(503).end());
    req.pipe(upstream);
  });
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), NEXT_TELEMETRY_DISABLED: "1" };
  const children = [];
  function start(binary, args, extra, cwd) {
    const processChild = spawn(binary, args, { cwd, stdio: manual ? "ignore" : "inherit", env: { ...env, ...extra }, timeout: 390000 });
    children.push(processChild);
    return processChild;
  }
  try {
    if (storage) {
      const { prepareStorage } = await import("./storage-journey.mjs");
      documents = await prepareStorage(db, dir, baseline, key, start, token => issueSession(dir, secret, token));
    }
    const api = await listen(proxy);
    const probe = createServer();
    const url = await listen(probe, manual ? 3000 : 0);
    probe.close();
    const rest = start("postgrest", [], {
      DYLD_LIBRARY_PATH: process.env.DYLD_LIBRARY_PATH,
      PGRST_DB_URI: "postgresql://authenticator@/copia?host=" + encodeURIComponent(dir),
      PGRST_DB_SCHEMAS: "public, next_auth, app_private", PGRST_DB_EXTRA_SEARCH_PATH: "public, extensions",
      PGRST_SERVER_UNIX_SOCKET: socketPath, PGRST_SERVER_UNIX_SOCKET_MODE: "600",
      PGRST_SERVER_HOST: "127.0.0.1", PGRST_JWT_SECRET: key,
      // O log HTTP inclui filtros com IDs. A ponte contabiliza as respostas sem registrar URLs.
      PGRST_LOG_LEVEL: "crit",
      ...(phase?.legacy && { PGRST_DB_CHANNEL_ENABLED: "false" }),
    });
    for (let n=0; n<100 && !existsSync(socketPath); n++) {
      assert.equal(rest.exitCode, null);
      await delay(100);
    }
    assert.ok(existsSync(socketPath));
    const serverEnv = {
      AUTH_URL: url, AUTH_SECRET: secret, AUTH_TRUST_HOST: "true", SUPABASE_URL: api,
      SUPABASE_SERVICE_ROLE_KEY: service, SUPABASE_ANON_KEY: readerKey ?? "local", ...provider?.serverEnv,
      ...((routines || evolution || oauth) && { SUPABASE_JWT_SECRET: key }),
      ...(oauth && { PUBLIC_APP_URL: url.replace("127.0.0.1", "localhost") }),
      ...(phase && { FEATURE_ACQUISITION: "true" }),
    };
    const binary = "node_modules/next/dist/bin/next";
    if (phase?.legacy) {
      const build = start(process.execPath, [binary, "build", "--webpack"], serverEnv, cwd);
      assert.equal((await once(build, "exit"))[0], 0, "Falha ao compilar a versão de retorno");
    }
    console.log("Build", readFileSync(join(cwd, ".next/BUILD_ID"), "utf8").trim());
    const next = start(process.execPath, [
      ...(!manual ? ["--require", realpathSync("tests/e2e/sprint-fetch.cjs")] : []),
      ...(oauth && !manual ? ["--require", realpathSync("supabase/tests/oauth-fetch.cjs")] : []),
      ...(google ? ["--require", realpathSync("supabase/tests/google-only.cjs")] : []),
      binary, "start", "--hostname", "127.0.0.1", "--port", new URL(url).port], serverEnv, cwd);
    for (let n=0; n<100; n++) {
      assert.equal(next.exitCode, null);
      const response = await fetch(url + (phase ? "/api/admin/acquisition" : "/api/operations/pipelines")).catch(() => null);
      if (response?.status === 401) break;
      if (n === 99) throw new Error("Aplicativo indisponível");
      await delay(150);
    }
    if (routines || oauth) await provider.verify(url, calls);
    else if (phase?.run) await phase.run(url, issue, calls);
    else {
      const outputDir = mkdtempSync(join(tmpdir(), "symbach-native-"));
      const config = join(dir, "play.cjs");
      console.log("Evidências em", outputDir);
      writeFileSync(config, "module.exports=" + JSON.stringify({ testDir: realpathSync("tests/e2e"),
        workers: 1, outputDir: workspace ? join(outputDir, "playwright") : outputDir, use: { baseURL: url,
          ...(workspace && { actionTimeout: 12000, screenshot: "only-on-failure" }),
        }, expect: { timeout: 15000 } }));
      if (workspace) await workspace.importMeet(url, outputDir);
      let specs = ["company-journey.spec.ts"];
      if (evolution) specs = ["work-pipelines.spec.ts",
        "--grep=Visão geral acompanha|evolução compara fontes|resumo gerencial conserva|evolução recusa proposta|evolução confere autoria"];
      if (phase) specs = ["rollback.spec.ts"];
      if (documents) specs = ["account-parity.spec.ts", "--grep=PDF administrativo"];
      if (account) specs = ["acquisition-beta.spec.ts"];
      if (agents) specs = ["work-pipelines.spec.ts", "--grep=Memória pesquisa|Agente personalizado|Agentes isolam"];
      if (processes) specs = ["method-catalog.spec.ts", "process-workspace.spec.ts",
        "--grep=modelos internos e versões anteriores no painel|cancelar a entrevista|entrevistas de Copy e Vídeo|compartilha intervenções"];
      const tests = start(process.execPath, ["node_modules/@playwright/test/cli.js", "test", "--config="+config, ...specs],
      { DIRECTSCAL_E2E_DISPOSABLE: "true", DIRECTSCAL_E2E_TEAMS: JSON.stringify(teams),
        ...(evolution && { DIRECTSCAL_E2E_OWNER_STATE: teams[0][0].path, DIRECTSCAL_E2E_MEMBER_STATE: teams[0][1].path,
          DIRECTSCAL_E2E_MEMBER_NAME: teams[0][1].name, DIRECTSCAL_E2E_COOWNER_STATE: teams[0][8].path,
          DIRECTSCAL_E2E_OTHER_ORG_STATE: teams[1][0].path }),
        ...provider?.testEnv, ...documents?.testEnv, ...await phase?.testEnv(issue) });
      const [status] = await once(tests, "exit");
      if (evolution) {
        assert.equal(db.exec("select creatives from app_private.work_capacity"), "10");
        console.log("✓ PostgreSQL confirmou a capacidade de dez criativos gravada pelo painel");
      }
      assert.equal(status, 0);
      if (phase) assert.ok(calls.has("recovery 0A000"), "A réplica deve recusar a transação de escrita");
      else if (documents) await documents.verify(url);
      else if (provider) await provider.verify(url, outputDir, calls);
      else if (evolution) {
        const { verifyEvolution } = await import("./evolution-journey.mjs");
        await verifyEvolution(db, url, teams, outputDir);
        for (const rpc of ["work_overview", "evolution_workspace", "digest_release", "management_digest", "monthly_costs"])
          assert.ok(calls.has("/rpc/" + rpc + " 200"), rpc);
      }
      else for (const name of ["write_editing_items", "read_work_items", "work_collaboration", "work_files"]) {
        assert.ok(calls.has("/rpc/" + name + " 200"), name);
        if (name !== "write_editing_items") assert.ok(calls.has("/rpc/" + name + " 403"), name);
      }
    }
    if (fallback) {
      assert.ok(calls.has("/rpc/get_user_access_snapshot 404"));
      assert.ok(calls.has("/rpc/get_user_session_version 200"));
      assert.ok(calls.has("/organization_members 200"));
    } else assert.ok(calls.has("/rpc/get_user_access_snapshot 200"));
    console.log(fallback ? "✓ Leitura alternativa no PostgREST" : "✓ Leitura consolidada no PostgREST");
  } finally {
    for (const child of children.reverse()) if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "exit");
    }
    proxy.close();
    if (postgrestErrors.size) console.log("PostgREST local, respostas por status", Object.fromEntries(postgrestErrors));
  }
}
