import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { intentRequest } from "@/lib/contracts/project-intent";
import { executeProjectIntent } from "@/lib/data/project-intent";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const input = intentRequest.safeParse(await request.json().catch(() => null));
    if (!input.success || new URL(request.url).search) throw new WorkError(400, "Revise a mensagem e o identificador.");
    const result = await executeProjectIntent(context, input.data);
    return Response.json(result, {
      status: result.status === "pending" ? 202 : result.status === "failed" ? 503 : 200,
      headers: { ...headers, "X-Agent-Scope": scope },
    });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Não foi possível interpretar o pedido.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
