import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { bellFeed, bellPage, bellRead } from "@/lib/contracts/project-bell";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const params = new URL(request.url).searchParams;
    const page = bellPage.safeParse(Object.fromEntries(params));
    if (!page.success || params.size > 1) throw new WorkError(400, "Consulta inválida.");
    let input: Json = { action: "list", ...page.data };
    if (request.method === "PATCH") {
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
        throw new WorkError(415, "Envie os dados em JSON.");
      const result = bellRead.safeParse(await request.json().catch(() => null));
      if (!result.success) throw new WorkError(400, "Confira a notificação.");
      input = { action: "seen", ...page.data, ...result.data };
    }
    const { data, error } = await createSupabaseAdminClient().schema("app_private")
      .rpc("project_bell", { ...context, p_input: input });
    if (error?.code === "PT409") throw new WorkError(409, "O aviso mudou ou saiu da fila. Atualize as notificações.");
    checkWorkError(error);
    return Response.json(bellFeed.parse(data), { headers: { ...headers, "X-Agent-Scope": scope } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Notificações indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as PATCH };
