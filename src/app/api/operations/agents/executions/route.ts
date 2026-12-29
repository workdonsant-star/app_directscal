import { projectInquiry, receiptQuery } from "@/lib/contracts/agent-operations";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { executeProjectRequest } from "@/lib/data/agent-operations-data-source";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const query = new URL(request.url).searchParams;
    const respond = (receipt: unknown) => Response.json(receipt, { headers: { ...headers, "X-Agent-Scope": scope } });
    if (request.method === "GET") {
      const parsed = receiptQuery.safeParse(Object.fromEntries(query));
      if (!parsed.success || query.size !== 1) throw new WorkError(400, "Informe um único pedido.");
      return respond((await executeProjectRequest(context, parsed.data.requestId, { action: "receipt" })).receipt);
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const parsed = projectInquiry.safeParse(await request.json().catch(() => null));
    if (!parsed.success || query.size) throw new WorkError(400, "Revise o pedido e a versão da tarefa.");
    const { requestId, ...command } = parsed.data;
    return respond((await executeProjectRequest(context, requestId, command)).receipt);
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Execução indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}

export { handle as GET, handle as POST };
