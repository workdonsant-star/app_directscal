import { squadSnapshot, type SquadSnapshot } from "@/lib/contracts/squads";
import { checkWorkError, squadScope, getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { getSlackBotTokenForOrganization, listSlackWorkspaceUsers } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    if (new URL(request.url).search) throw new WorkError(400, "Consulta inválida.");
    const client = createSupabaseAdminClient().schema("app_private");
    async function call(input?: SquadSnapshot) {
      const { data, error } = await client.rpc("work_squads_board", { ...context, p_input: input ?? {} });
      checkWorkError(error);
      return squadSnapshot.parse(data);
    }
    const current = await call();
    const scope = request.headers.get("X-Squad-Scope");
    if ((request.method === "PUT" || scope !== null) && scope !== squadScope(context.p_org, context.p_actor))
      throw new WorkError(409, "A sessão mudou. Recarregue a página antes de continuar.");
    if (request.method === "GET")
      return Response.json(current, {
        headers: { ...headers, "X-Squad-Scope": squadScope(context.p_org, context.p_actor) },
      });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 1000000)
      throw new WorkError(413, "O quadro ultrapassa 1 MB.");
    const input = squadSnapshot.safeParse(await new Response(text).json().catch(() => null));
    if (!input.success) throw new WorkError(400, "Revise as equipes e os vínculos.");
    if (input.data.revision !== current.revision)
      throw new WorkError(409, "Outra pessoa alterou o quadro. Recarregue a página.");
    const existing = new Set(current.board.assignments.map((a) => a.personId));
    const added = input.data.board.assignments.filter((a) => !existing.has(a.personId));
    if (added.length) {
      const installation = await getSlackBotTokenForOrganization(context.p_org);
      if (!installation) throw new WorkError(409, "Conecte o Slack para validar as pessoas.");
      const users = await listSlackWorkspaceUsers(installation.botToken, true);
      const allowed = new Set(users.map((u) => installation.teamId + "/" + u.userId));
      if (added.some((a) => !allowed.has(a.personId)))
        throw new WorkError(400, "Há pessoas fora do diretório ativo.");
    }
    return Response.json(await call(input.data), { headers });
  } catch (error) {
    const failure =
      error instanceof WorkError ? error : new WorkError(503, "Não foi possível acessar o quadro de squads.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as PUT };
