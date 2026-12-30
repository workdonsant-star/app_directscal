import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { personalReportQuery } from "@/lib/contracts/project-reports";
import { readPersonalReports } from "@/lib/data/project-reports";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const params = new URL(request.url).searchParams;
    const query = personalReportQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.size > 1) throw new WorkError(400, "Confira o período solicitado.");
    const result = await readPersonalReports(context, query.data.id);
    return Response.json(result, { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Relatório indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
