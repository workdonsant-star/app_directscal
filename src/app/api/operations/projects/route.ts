import type { Json } from "@/lib/supabase/database.types";
import { projectCommand, projectQuery, projectResponse, projectSessionConflict } from "@/lib/contracts/initiative-projects";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

function sessionChanged() {
  return Response.json(projectSessionConflict.parse({
    code: "session_changed", message: "A sessão mudou. Recarregue a página.",
  }), { status: 409, headers });
}

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    const expected = request.headers.get("X-Initiative-Context");
    if (expected !== null && expected !== `${context.p_actor}:${context.p_org}`)
      return sessionChanged();
    const params = new URL(request.url).searchParams;
    const query = projectQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.size > 1 || (request.method === "POST" && params.size))
      throw new WorkError(400, "Consulta inválida.");
    let input: Json = { action: "read", ...query.data };
    if (request.method === "POST") {
      if (request.headers.get("X-Project-Scope") !== scope)
        return sessionChanged();
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
        throw new WorkError(415, "Envie os dados em JSON.");
      const command = projectCommand.safeParse(await request.json().catch(() => null));
      if (!command.success) throw new WorkError(400, "Revise os dados do projeto.");
      input = command.data;
    }
    const { data, error } = await createSupabaseAdminClient()
      .schema("app_private")
      .rpc("initiative_projects", { ...context, p_input: input });
    checkWorkError(error);
    return Response.json(projectResponse.parse(data), { headers: { ...headers, "X-Project-Scope": scope } });
  } catch (error) {
    const failure =
      error instanceof WorkError
        ? error
        : new WorkError(503, "Não foi possível acessar os projetos compartilhados.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
