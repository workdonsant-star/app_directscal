import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { readActivityQuery } from "@/lib/contracts/project-activity";
import { readActivity } from "@/lib/data/project-activity";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const query = readActivityQuery(new URL(request.url).searchParams);
    if (!query) throw new WorkError(400, "Confira os filtros da atividade.");
    return Response.json(await readActivity(context, query), { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Atividade indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
