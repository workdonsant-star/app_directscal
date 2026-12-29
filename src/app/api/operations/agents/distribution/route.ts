import { receiptQuery } from "@/lib/contracts/agent-operations";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { distributionInput } from "@/lib/contracts/project-distribution";
import { distributeProjectWork } from "@/lib/data/project-distribution";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const params = new URL(request.url).searchParams;
    const respond = (result: unknown) => Response.json(result, { headers: { ...headers, "X-Agent-Scope": scope } });
    if (request.method === "GET") {
      const input = receiptQuery.safeParse(Object.fromEntries(params));
      if (!input.success || params.size !== 1) throw new WorkError(400, "Indique um pedido.");
      return respond(await distributeProjectWork(context, { action: "read", ...input.data }));
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const input = distributionInput.safeParse(await request.json().catch(() => null));
    if (!input.success || params.size) throw new WorkError(400, "Confira a esteira e os dados da distribuição.");
    return respond(await distributeProjectWork(context, input.data));
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Distribuição indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
