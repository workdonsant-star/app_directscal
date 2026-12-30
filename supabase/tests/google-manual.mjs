import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";

export function validateManual() {
  const emails = [process.env.SYMBACH_TEST_EMAIL_A, process.env.SYMBACH_TEST_EMAIL_B]
    .map(value => value?.trim().toLowerCase());
  if (!emails.every(email => email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) || emails[0] === emails[1]
      || !process.env.AUTH_GOOGLE_ID?.trim() || !process.env.AUTH_GOOGLE_SECRET?.trim())
    throw new Error("O login acompanhado exige duas contas distintas e o cliente OAuth do aplicativo.");
  if (readdirSync(".").some(file => /^\.env($|\.)/.test(file) && file !== ".env.example"))
    throw new Error("Use uma compilação limpa, sem .env.");
  return emails;
}

export async function prepareGoogle(db, dir, baseline, manual) {
  assert.equal(db.exec("select current_database()='copia' and current_setting('listen_addresses')=''"), "t");
  const owners = [true, false].map(hasAsset => baseline.find(row => Boolean(row.content) === hasAsset));
  const emails = manual ? validateManual() : ["cliente@example.invalid", "outra@example.invalid"];
  const client = new Client({ host: dir, port: 5432, database: "copia", user: "postgres", ssl: false });
  try {
    await client.connect();
    // A base descartável precisa apenas da associação, nunca dos tokens do provedor.
    await client.query(`
      create function next_auth.clear_test_tokens() returns trigger language plpgsql as $$
      begin
        new.access_token := null;
        new.refresh_token := null;
        new.id_token := null;
        return new;
      end $$;
      create trigger clear_test_tokens before insert or update on next_auth.accounts
        for each row execute function next_auth.clear_test_tokens();`);
    for (const [index, owner] of owners.entries()) {
      const result = await client.query("update next_auth.users set email=$1 where id=$2", [emails[index], owner.user_id]);
      assert.equal(result.rowCount, 1);
    }
  } catch {
    throw new Error("Falha ao preparar os dois vínculos locais.");
  } finally {
    await client.end();
  }

  const test = manual ? null : (await import("./oauth-journey.mjs")).prepareOAuth(db, baseline);
  const config = test?.serverEnv ?? process.env;
  const visits = new Set();
  function observe(method, path, status) {
    if (method !== "HEAD" || status !== 200 || !path.startsWith("/organization_sectors?")) return;
    const filter = new URL(path, "http://localhost").searchParams.get("organization_id");
    const index = owners.findIndex(owner => filter === "eq." + owner.organization_id);
    visits.add(index);
  }

  async function verify(url, calls) {
    if (test) await test.checkLogins(url);
    else {
      console.log("Em janela privada, abra http://localhost:3000/entrar e entre na conta A. Na configuração inicial, saia e entre na conta B.");
      const deadline = Date.now() + 300000;
      const stop = new AbortController();
      const cancel = () => stop.abort();
      process.once("SIGINT", cancel);
      process.once("SIGTERM", cancel);
      try {
        while (visits.size < 2 && Date.now() < deadline) await delay(500, undefined, { signal: stop.signal });
        if (visits.size === 2) await delay(1500, undefined, { signal: stop.signal });
      } catch {
        throw new Error("Conferência de login interrompida.");
      } finally {
        process.off("SIGINT", cancel);
        process.off("SIGTERM", cancel);
      }
    }
    assert.deepEqual([...visits], [0, 1], "Faltou conferir a configuração de A e depois de B.");
    for (const rpc of ["project_today", "project_team"]) {
      assert.ok(calls.has("/rpc/" + rpc + " 403") && !calls.has("/rpc/" + rpc + " 200"),
        "As duas empresas do ensaio de login devem continuar sem acesso ao Gestor.");
    }
    const linked = db.query(`select m.user_id, m.organization_id from public.organization_members m
      join next_auth.accounts a on a."userId"=m.user_id where a.provider='google' and m.role='cliente'
        and a.access_token is null and a.refresh_token is null and a.id_token is null`).rows;
    assert.ok(linked.length === 2 && owners.every(owner => linked.some(row =>
      row.user_id === owner.user_id && row.organization_id === owner.organization_id)));
    assert.equal(db.exec(`select (select count(*) from next_auth.accounts)=2 and (select count(*) from next_auth.users)=2
      and not exists(select from app_private.project_pilots)
      and not exists(select from app_private.slack_installations)
      and not exists(select from app_private.slack_delivery_jobs)
      and not exists(select from cron.job where active)`), "t");
    console.log(test ? "✓ Dois retornos simulados com saída entre contas" : "✓ Dois vínculos Google conferidos na cópia local");
  }

  return { observe, verify, handle: test?.handle ?? (async (_, res) => res.writeHead(403).end()),
    serverEnv: { AUTH_GOOGLE_ID: config.AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET: config.AUTH_GOOGLE_SECRET } };
}
