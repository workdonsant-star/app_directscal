import { overviewQuery, overviewSchema, overviewWrite } from "@/lib/contracts/work-overview";
import { teamQuery, teamUpdate } from "@/lib/contracts/project-team";
import { todayQuery, todayVisit } from "@/lib/contracts/project-today";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { acknowledgeToday, readProjectToday, readTeamWork, recordTeamUpdate } from "@/lib/data/project-today";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const params = new URL(request.url).searchParams;
    if (request.method !== "GET" && request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    if (request.method === "POST" || (request.method === "GET" && (params.has("today") || params.has("team")))) {
      const scope = squadScope(context.p_org, context.p_actor);
      if (request.headers.get("X-Agent-Scope") !== scope)
        return Response.json(agentSessionChanged, { status: 409, headers });
      const scoped = { ...headers, "X-Agent-Scope": scope };
      if (params.has("team")) {
        if (params.size !== 1 || !teamQuery.safeParse(Object.fromEntries(params)).success)
          throw new WorkError(400, "Confira a consulta de tarefas.");
        if (request.method === "GET") return Response.json(await readTeamWork(context), { headers: scoped });
        const input = teamUpdate.safeParse(await request.json().catch(() => null));
        if (!input.success) throw new WorkError(400, "Revise a atualização da tarefa.");
        return Response.json(await recordTeamUpdate(context, input.data), { headers: scoped });
      }
      if (request.method === "GET") {
        if (params.size !== 1 || !todayQuery.safeParse(Object.fromEntries(params)).success)
          throw new WorkError(400, "Confira a consulta de Hoje.");
        return Response.json(await readProjectToday(context), { headers: scoped });
      }
      const visit = todayVisit.safeParse(await request.json().catch(() => null));
      if (params.size || !visit.success) throw new WorkError(400, "Confira os itens da visita.");
      return Response.json(await acknowledgeToday(context, visit.data), { headers: scoped });
    }
    const input = request.method === "GET" ? overviewQuery.safeParse(Object.fromEntries(params)) :
      overviewWrite.safeParse(await request.json().catch(() => null));
    if (!input.success || params.size !== (request.method === "GET" ? 1 : 0)) throw new WorkError(400, "Confira o mês e a capacidade de teste.");
    const { data,error } = await createSupabaseAdminClient().schema("app_private").rpc("work_overview", { ...context, p_input: input.data });
    if (error?.code === "PT409") throw new WorkError(409, "A capacidade foi alterada. Recarregue a página antes de salvar.");
    checkWorkError(error);
    return Response.json(overviewSchema.parse(data), { headers });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Indicadores indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as PUT, handle as POST };
