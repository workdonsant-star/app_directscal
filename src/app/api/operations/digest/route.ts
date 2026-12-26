import { digestQuery, digestSchema, digestSettings, readerQuery, readerAccess, releaseCommand, releaseState, releaseAnswer } from "@/lib/contracts/management-digest";
import { checkWorkError, getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const params = new URL(request.url).searchParams;
    const query = digestQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.size > 1) throw new WorkError(400, "Revise a data.");
    let input;
    if (request.method !== "GET") {
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
        throw new WorkError(415, "Envie os dados em JSON.");
      const body = await request.json().catch(() => null);
      if (request.method === "POST") {
        const access = readerQuery.safeParse(body);
        if (!params.size && access.success) {
          const { data, error } = await createSupabaseAdminClient().schema("app_private")
            .rpc("digest_release", { ...context, p_input: access.data });
          checkWorkError(error);
          return Response.json(readerAccess.parse(data), { headers });
        }
        const command = releaseCommand.safeParse(body);
        if (params.size || !command.success) throw new WorkError(400, "Revise o período, o fuso e o gestor.");
        const { recipient, period, zone, action } = command.data;
        const { data, error } = await createSupabaseAdminClient().schema("app_private")
          .rpc("digest_release", { ...context, p_input: { recipient, period, zone, action } });
        checkWorkError(error);
        const state = releaseState.parse(data);
        const answer = command.data.action === "ask" && state.enabled && state.status === "Lido"
          ? releaseAnswer(state.records, command.data.question) : undefined;
        return Response.json({ state, answer }, { headers });
      }
      const result = digestSettings.safeParse(body);
      if (!result.success) throw new WorkError(400, "Revise a frequência e o horário.");
      input = result.data;
    }
    const { data, error } = await createSupabaseAdminClient().schema("app_private")
      .rpc("management_digest", { ...context, p_input: input ? { action: "configure", ...input, ...query.data } : { action: "read", ...query.data } });
    checkWorkError(error);
    return Response.json(digestSchema.parse(data), { headers });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Relatório indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as PUT, handle as POST };
