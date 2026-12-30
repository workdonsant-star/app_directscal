import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { conversationRequest, recoveryQuery, threadQuery } from "@/lib/contracts/project-conversation";
import { receiptQuery } from "@/lib/contracts/agent-operations";
import { readOrderReceipt } from "@/lib/data/project-order";
import { projectPlanQuery } from "@/lib/contracts/project-work";
import { readProjectPortfolio } from "@/lib/data/project-work";
import { continueConversation, forgetConversation, listConversations, readConversation, readRecovery } from "@/lib/data/project-conversation";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    if (request.headers.get("X-Agent-Scope") !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const params = new URL(request.url).searchParams;
    const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { ...headers, "X-Agent-Scope": scope } });
    if (request.method === "POST") {
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
        throw new WorkError(415, "Envie os dados em JSON.");
      const input = conversationRequest.safeParse(await request.json().catch(() => null));
      if (!input.success || params.size) throw new WorkError(400, "Confira a pergunta e o assunto.");
      const reply = await continueConversation(context, input.data);
      return respond(reply, reply.status === "failed" ? 503 : reply.status === "pending" ? 202 : 200);
    }
    if (request.method === "GET" && !params.size) return respond(await listConversations(context));
    if (request.method === "GET" && params.has("recovery")) {
      if (params.size !== 1 || !recoveryQuery.safeParse(Object.fromEntries(params)).success)
        throw new WorkError(400, "Confira a consulta de pendências.");
      return respond(await readRecovery(context));
    }
    if (request.method === "GET" && params.has("plan")) {
      if (params.size !== 1 || !projectPlanQuery.safeParse(Object.fromEntries(params)).success)
        throw new WorkError(400, "Confira o pedido de plano.");
      return respond(await readProjectPortfolio(context));
    }
    if (request.method === "GET" && params.has("requestId")) {
      const query = receiptQuery.safeParse(Object.fromEntries(params));
      if (!query.success || params.size !== 1) throw new WorkError(400, "Indique um pedido.");
      const receipt = await readOrderReceipt(context, query.data.requestId);
      if (!receipt) throw new WorkError(403, "Recibo indisponível.");
      return respond(receipt);
    }
    const query = threadQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.size !== 1) throw new WorkError(400, "Indique uma conversa.");
    const { threadId } = query.data;
    return respond(request.method === "DELETE" ? await forgetConversation(context, threadId) : await readConversation(context, threadId));
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Conversa indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST, handle as DELETE };
