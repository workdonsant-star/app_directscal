import { costQuery, costWorkspace, costWrite } from "@/lib/contracts/monthly-costs";
import { checkWorkError, getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const params = new URL(request.url).searchParams;
    if (request.method === "PUT" && request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const input = request.method === "GET" ? costQuery.safeParse(Object.fromEntries(params)) :
      costWrite.safeParse(await request.json().catch(() => null));
    if (!input.success || params.size !== (request.method === "GET" ? 1 : 0)) throw new WorkError(400, "Confira o mês, os valores e os lançamentos repetidos.");
    const { data,error } = await createSupabaseAdminClient().schema("app_private").rpc("monthly_costs", { ...context, p_input: input.data });
    checkWorkError(error);
    return Response.json(costWorkspace.parse(data), { headers });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Custos indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as PUT };
