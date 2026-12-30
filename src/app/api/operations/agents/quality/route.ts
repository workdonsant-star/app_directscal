import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { qualityFilter, qualityReport } from "@/lib/contracts/project-quality";
import { projectQuality } from "@/lib/data/project-quality";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const scoped = { ...headers, "X-Agent-Scope": scope };
    const params = new URL(request.url).searchParams;
    if (request.method === "GET") {
      const result = qualityFilter.safeParse(Object.fromEntries(params));
      if (!result.success || params.size !== 1) throw new WorkError(400, "Confira a referência do reporte.");
      const list = await projectQuality(context, { operation: "read", channel: "panel", ...result.data });
      return Response.json(list, { headers: scoped });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const report = qualityReport.safeParse(await request.json().catch(() => null));
    if (params.size || !report.success) throw new WorkError(400, "Confira a ação, a versão e o motivo.");
    const list = await projectQuality(context, { operation: "report", channel: "panel", ...report.data });
    return Response.json(list, { headers: scoped });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Não foi possível confirmar o protocolo.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
