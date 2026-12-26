import { overviewQuery, overviewSchema, overviewWrite } from "@/lib/contracts/work-overview";
import { checkWorkError, getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const params = new URL(request.url).searchParams;
    if (request.method === "PUT" && request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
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
export { handle as GET, handle as PUT };
