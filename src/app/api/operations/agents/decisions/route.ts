import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { decisionChange } from "@/lib/contracts/project-decisions";
import { readDecisions, recordDecision } from "@/lib/data/project-decisions";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (new URL(request.url).search) throw new WorkError(400, "Consulta inválida.");
    const scoped = { ...headers, "X-Agent-Scope": scope };
    if (request.method === "GET") return Response.json(await readDecisions(context), { headers: scoped });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const command = decisionChange.safeParse(await request.json().catch(() => null));
    if (!command.success) throw new WorkError(400, "Revise o pedido e a justificativa.");
    const result = await recordDecision(context, command.data, { channel: "panel" });
    return Response.json(result, { headers: scoped });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Decisões indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
