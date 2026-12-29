import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { projectWorkQuery } from "@/lib/contracts/project-work";
import { readProjectWork } from "@/lib/data/project-work";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const query = new URL(request.url).searchParams;
    const input = projectWorkQuery.safeParse(Object.fromEntries(query));
    if (!input.success || query.size !== new Set(query.keys()).size)
      throw new WorkError(400, "Indique uma oferta e confira os filtros.");
    const answer = await readProjectWork(context, input.data);
    return Response.json(answer, { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Consulta indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
