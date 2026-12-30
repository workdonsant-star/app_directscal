import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { correctionFilter, moveProgress, qualityFilter, qualityReport } from "@/lib/contracts/project-quality";
import { projectCorrection, projectQuality } from "@/lib/data/project-quality";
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
      if (params.has("correction")) {
        const query = correctionFilter.safeParse(Object.fromEntries(params));
        if (!query.success || params.size !== 1) throw new WorkError(400, "Confira a referência da ação.");
        const state = await projectCorrection(context, { operation: "preview", channel: "panel", actionId: query.data.correction });
        return Response.json(state, { headers: scoped });
      }
      const result = qualityFilter.safeParse(Object.fromEntries(params));
      if (!result.success || params.size !== 1) throw new WorkError(400, "Confira a referência do reporte.");
      const list = await projectQuality(context, { operation: "read", channel: "panel", ...result.data });
      return Response.json(list, { headers: scoped });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    if (request.method === "PATCH") {
      const move = moveProgress.safeParse(await request.json().catch(() => null));
      if (!move.success || params.size) throw new WorkError(400, "Confira a ação, o protocolo e o destino.");
      const state = await projectCorrection(context, { operation: "move", channel: "panel", ...move.data });
      return Response.json(state, { headers: scoped });
    }
    const report = qualityReport.safeParse(await request.json().catch(() => null));
    if (params.size || !report.success) throw new WorkError(400, "Confira a ação, a versão e o motivo.");
    const list = await projectQuality(context, { operation: "report", channel: "panel", ...report.data });
    return Response.json(list, { headers: scoped });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Não foi possível confirmar o protocolo.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST, handle as PATCH };
