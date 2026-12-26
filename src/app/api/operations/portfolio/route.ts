import { portfolioQuery, portfolioSchema } from "@/lib/contracts/work-overview";
import { checkWorkError, getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  try {
    const context = await getWorkContext();
    const params = new URL(request.url).searchParams;
    const input = portfolioQuery.safeParse(Object.fromEntries(params));
    if (!input.success || params.size !== Object.keys(input.data).length) throw new WorkError(400,"Confira a esteira e a oferta.");
    const { data,error } = await createSupabaseAdminClient().schema("app_private").rpc("work_portfolio", { ...context, p_input:input.data });
    checkWorkError(error);
    return Response.json(portfolioSchema.parse(data), { headers });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Portfólio indisponível.");
    return Response.json({ message:failure.message }, { status:failure.status, headers });
  }
}
