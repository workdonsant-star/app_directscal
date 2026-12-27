import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

// Nunca herdar PGHOST, PGSERVICE, PGOPTIONS ou as credenciais da aplicação.
export function startPostgres() {
  const dir = mkdtempSync("/tmp/symbach-sql-");
  const env = {
    PATH: process.env.PATH, HOME: dir, LC_ALL: "C", PGHOST: dir, PGUSER: "postgres",
    PGDATABASE: "postgres", PGCLIENTENCODING: "UTF8", PGOPTIONS: "-c statement_timeout=15000",
  };
  const run = (command, args, options) => execFileSync(command, args, {
    env, encoding: "utf8", stdio: "pipe", timeout: 60000, ...options,
  });
  const data = dir + "/cluster";
  const dump = dir + "/backup.dump";
  const flags = ["-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"];
  const sql = (input, database = "postgres") => run("psql", [...flags, "-d", database], { input }).trim();

  function connection(database) {
    return {
      exec: input => sql(input, database),
      query(input) {
        const select = input.trim().replace(/;$/, "");
        const json = sql(`select coalesce(json_agg(t), '[]') from (${select}) t;`, database);
        return { rows: JSON.parse(json) };
      },
    };
  }

  let started = false;
  function close() {
    if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
    rmSync(dir, { recursive: true });
  }
  try {
    run("initdb", ["-D", data, "-U", "postgres", "--locale=C", "-E", "UTF8",
      "--auth-local=trust", "--auth-host=reject"]);
    run("pg_ctl", ["-D", data, "-l", dir + "/server.log", "-o",
      `-c listen_addresses='' -c unix_socket_directories=${dir} -c unix_socket_permissions=0700`, "-w", "start"]);
    started = true;
    assert.equal(sql("show listen_addresses;"), "");
    assert.equal(sql("show data_directory;").replace(/^\/private\/tmp\//, "/tmp/"), data);
    console.log("PostgreSQL local", sql("show server_version;"));
  } catch (error) {
    close();
    throw error;
  }

  function session(name) {
    const client = spawn("psql", flags, { env: { ...env, PGAPPNAME: name }, timeout: 20000 });
    const output = createInterface({ input: client.stdout });
    let stderr = "";
    client.stderr.on("data", chunk => { stderr += chunk; });
    const done = new Promise(resolve => client.on("close", code => resolve({ code, stderr })));
    return { client, output, done };
  }

  // Comprove a espera no servidor antes de liberar a transação vencedora.
  async function race(first, second, expected, skipLocked = false) {
    const one = session("primeira");
    const two = session("segunda");
    try {
      one.client.stdin.write(`begin; set local role service_role; ${first};\n\\echo pronta\n`);
      let ready = false;
      for await (const line of one.output) {
        if (line === "pronta") { ready = true; break; }
      }
      if (!ready) throw new Error((await one.done).stderr);
      two.client.stdin.end(`set role service_role; ${second};\n`);
      if (skipLocked) {
        const lines = [];
        for await (const line of two.output) lines.push(line);
        assert.deepEqual(lines, ["t"]);
      } else {
        const limit = Date.now() + 2500;
        while (sql(`select exists(select from pg_stat_activity a, pg_stat_activity b
          where a.application_name='primeira' and b.application_name='segunda'
            and a.pid=any(pg_blocking_pids(b.pid)));`) !== "t") {
          if (two.client.exitCode !== null || Date.now() >= limit) {
            throw new Error("Segunda sessão não aguardou a primeira");
          }
          await delay(10);
        }
      }
      one.client.stdin.end("commit;\n");
      const [winner, other] = await Promise.all([one.done, two.done]);
      assert.equal(winner.code, 0, winner.stderr);
      if (expected) {
        assert.equal(other.code, 3, other.stderr);
        assert.match(other.stderr, new RegExp("ERROR: +"+expected+":"));
      } else assert.equal(other.code, 0, other.stderr);
    } finally {
      for (const { client } of [one, two]) if (!client.stdin.writableEnded) client.stdin.end();
      await Promise.all([one.done, two.done]);
    }
  }

  return {
    ...connection("postgres"),
    close, race, dir,
    standby() {
      // A versão anterior recebe somente uma cópia física sem ligação de retorno.
      const socket = dir + "/leitura";
      const replica = dir + "/replica";
      mkdirSync(socket, { mode: 0o700 });
      run("pg_basebackup", ["-D", replica, "-X", "stream", "-c", "fast"]);
      writeFileSync(replica + "/standby.signal", "");
      run("pg_ctl", ["-D", replica, "-l", dir + "/replica.log", "-o",
        `-c listen_addresses='' -c unix_socket_directories=${socket} -c unix_socket_permissions=0700`, "-w", "start"]);
      const stop = () => run("pg_ctl", ["-D", replica, "-m", "fast", "-w", "stop"]);
      const read = input => run("psql", [...flags, "-h", socket, "-d", "copia"], { input }).trim();
      try {
        assert.equal(read(`select pg_is_in_recovery() and current_setting('transaction_read_only')='on'
          and current_setting('primary_conninfo')='' and current_setting('listen_addresses')='';`), "t");
        return { dir: socket, exec: read, close: stop };
      } catch (error) {
        stop();
        throw error;
      }
    },
    backup() {
      run("pg_dump", ["-Fc", "-Z0", "-f", dump, "postgres"]);
    },
    restore() {
      run("createdb", ["copia"]);
      run("pg_restore", ["--exit-on-error", "--single-transaction", "-d", "copia", dump]);
      return connection("copia");
    },
  };
}
