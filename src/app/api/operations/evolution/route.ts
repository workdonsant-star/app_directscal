import { evolutionData, evolutionScope, evolutionScopeHeader, evolutionWrite, nextEntry } from "@/lib/contracts/company-evolution";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    if (new URL(request.url).search) throw new WorkError(400, "Consulta inválida.");
    const scope = squadScope(context.p_org, context.p_actor);
    const expected = request.headers.get(evolutionScopeHeader);
    if ((request.method === "POST" || expected !== null) &&
        (!evolutionScope.safeParse(expected).success || expected !== scope))
      throw new WorkError(403, "A sessão mudou. Recarregue a página para conferir a conta e a empresa.");
    const scopedHeaders = { ...headers, [evolutionScopeHeader]: scope };
    const db = createSupabaseAdminClient().schema("app_private");
    async function access(p_input: Json) {
      const { data, error } = await db.rpc("evolution_workspace", { ...context, p_input });
      checkWorkError(error);
      return evolutionData.parse(data);
    }
    if (request.method === "GET") return Response.json(await access({}), { headers: scopedHeaders });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const input = evolutionWrite.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new WorkError(400, "Revise os campos, a fonte e a amostra.");
    const { revision, command } = input.data;
    if (command.action === "publishGuide")
      return Response.json(await access({ revision, action: command.action }), { headers: scopedHeaders });
    const previous = await access({});
    if (previous.revision !== revision)
      throw new WorkError(409, "Os dados mudaram. Recarregue antes de salvar.");
    const entry = nextEntry(previous, command, Date.now());
    if (!entry) throw new WorkError(409, "Revise a etapa, a autorização e o orçamento.");
    return Response.json(await access({ revision, entry }), { headers: scopedHeaders });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Evolução indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
