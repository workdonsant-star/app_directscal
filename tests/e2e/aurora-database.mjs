import { startPostgres } from "../../supabase/tests/native-postgres.mjs";

// As fixtures alternam o papel e usam set_config na sessão. Não intercalar uma
// consulta da aplicação durante as transações que só o laboratório pode abrir.
export async function auroraDatabase() {
  const { Client } = await import("pg");
  const cluster = startPostgres();
  const client = new Client({
    host: cluster.dir, database: "postgres", user: "postgres", port: 5432,
    ssl: false, application_name: "aurora", options: "-c statement_timeout=15000",
  });
  async function close() {
    try { await client.end(); } finally { cluster.close(); }
  }
  try {
    await client.connect();
    await client.query("set time zone 'UTC'");
  } catch (error) {
    await close();
    throw error;
  }
  let last = Promise.resolve();
  function run(operation) {
    const result = last.then(operation);
    last = result.then(() => {}, () => {});
    return result;
  }
  const query = (sql, values) => client.query(sql, values);
  return {
    exec: sql => run(() => query(sql)),
    query: (sql, values) => run(() => query(sql, values)),
    transaction: callback => run(async () => {
      await query("begin");
      try {
        const result = await callback({ exec: query, query });
        await query("commit");
        return result;
      } catch (error) {
        await query("rollback");
        throw error;
      }
    }),
    close: () => run(close),
  };
}
