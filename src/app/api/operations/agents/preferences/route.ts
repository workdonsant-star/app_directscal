import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { projectPreferenceChange, projectPreferences } from "@/lib/contracts/project-preferences";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (new URL(request.url).search) throw new WorkError(400, "Consulta inválida.");
    let input: Json = { action: "read" };
    if (request.method === "PATCH") {
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
        throw new WorkError(415, "Envie os dados em JSON.");
      const result = projectPreferenceChange.safeParse(await request.json().catch(() => null));
      if (!result.success) throw new WorkError(400, "Confira a preferência e os horários.");
      input = result.data;
    }
    const { data, error } = await createSupabaseAdminClient().schema("app_private")
      .rpc("project_preferences", { ...context, p_input: input });
    checkWorkError(error);
    return Response.json(projectPreferences.parse(data), { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Preferências indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as PATCH };
