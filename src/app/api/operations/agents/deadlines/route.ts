import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { deadlineChange } from "@/lib/contracts/project-deadlines";
import { negotiateDeadline } from "@/lib/data/project-deadlines";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (new URL(request.url).search) throw new WorkError(400, "Consulta inválida.");
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const command = deadlineChange.safeParse(await request.json().catch(() => null));
    if (!command.success) throw new WorkError(400, "Confira a data e a restrição.");
    const result = await negotiateDeadline(context, command.data);
    return Response.json(result, { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Negociação indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
