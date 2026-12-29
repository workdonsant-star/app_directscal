import { agentSessionChanged, blockerQuestion, defaults } from "@/lib/contracts/local-agents";
import { pilotChange } from "@/lib/contracts/agent-operations";
import { manageProjectPilot } from "@/lib/data/agent-operations-data-source";
import { AssetAdherenceError } from "@/lib/data/asset-adherence-data-source";
import { projectCommand, projectSettings, readinessQuery } from "@/lib/contracts/project-contacts";
import { readProjectReadiness } from "@/lib/data/project-readiness";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    const expected = request.headers.get("X-Agent-Scope");
    if ((request.method !== "GET" || expected !== null) && expected !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (request.method !== "GET" && request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const { search, searchParams } = new URL(request.url);
    if (request.method === "GET" && searchParams.has("readiness")) {
      const query = readinessQuery.safeParse(Object.fromEntries(searchParams));
      if (!query.success || new Set(searchParams.keys()).size !== searchParams.size)
        throw new WorkError(400, "Revise a consulta de contatos.");
      if (expected !== scope) return Response.json(agentSessionChanged, { status: 409, headers });
      return Response.json(await readProjectReadiness(context, query.data.person), {
        headers: { ...headers, "X-Agent-Scope": scope },
      });
    }
    if (search && (search !== "?pilot=1" || request.method !== "GET"))
      throw new WorkError(400, "Consulta inválida.");
    if (request.method === "PATCH" || search === "?pilot=1") {
      const input = request.method === "PATCH" ? pilotChange.safeParse(await request.json().catch(() => null)) : null;
      if (input && !input.success) throw new WorkError(400, "Revise as restrições do piloto.");
      const pilot = await manageProjectPilot(context, input?.data);
      return Response.json(pilot, { headers: { ...headers, "X-Agent-Scope": scope } });
    }
    const result = request.method === "GET" ? null : projectCommand.safeParse(await request.json().catch(() => null));
    if (result && !result.success) throw new WorkError(400, "Confira a tarefa e o horário.");
    const input = result?.data ?? { action: "list" };
    const { data, error } = await createSupabaseAdminClient().schema("app_private")
      .rpc("project_settings", { ...context, p_input: input.action === "repeat" ? { ...input, defaultRoutine: defaults(true), blockerQuestion } : input });
    checkWorkError(error);
    return Response.json(projectSettings.parse(data), { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError || error instanceof AssetAdherenceError ? error : new WorkError(503, "Acompanhamento indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST, handle as PATCH };
