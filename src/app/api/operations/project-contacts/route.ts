import { agentSessionChanged, blockerQuestion, defaults } from "@/lib/contracts/local-agents";
import { projectCommand, projectSettings } from "@/lib/contracts/project-contacts";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    const expected = request.headers.get("X-Agent-Scope");
    if (expected !== null && expected !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (request.method !== "GET" && request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const result = request.method === "GET" ? null : projectCommand.safeParse(await request.json().catch(() => null));
    if (result && !result.success) throw new WorkError(400, "Confira a tarefa e o horário.");
    const input = result?.data ?? { action: "list" };
    const { data, error } = await createSupabaseAdminClient().schema("app_private")
      .rpc("project_settings", { ...context, p_input: input.action === "repeat" ? { ...input, defaultRoutine: defaults(true), blockerQuestion } : input });
    checkWorkError(error);
    return Response.json(projectSettings.parse(data), { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Acompanhamento indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
