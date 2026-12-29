import { workCommandsSchema, workQuerySchema } from "@/lib/contracts/work-items";
import { executionId } from "@/lib/contracts/agent-operations";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { readWorkItems, writeProjectBatches, writeWorkItems } from "@/lib/data/work-items";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    if (request.method === "GET") {
      const query = new URL(request.url).searchParams;
      const params = workQuerySchema.safeParse(Object.fromEntries(query));
      if (!params.success || new Set(query.keys()).size !== query.size) {
        throw new WorkError(400, "Informe a esteira e, para abrir o detalhe, o item.");
      }
      return Response.json(await readWorkItems(context, params.data.pipelineId, params.data.id), { headers });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new WorkError(415, "Envie os dados em JSON.");
    }
    const commands = workCommandsSchema.safeParse(await request.json().catch(() => null));
    if (!commands.success || commands.data.some(cmd => (cmd.action === "create") !== (request.method === "POST"))) {
      throw new WorkError(400, "Revise as alterações.");
    }
    const first = commands.data[0];
    if (commands.data.length > 1 && "brief" in first && first.brief) {
      const scope = squadScope(context.p_org, context.p_actor);
      if (request.headers.get("X-Agent-Scope") !== scope) return Response.json(agentSessionChanged, { status: 409, headers });
      const id = executionId.safeParse(request.headers.get("X-Request-Id"));
      if (!id.success) throw new WorkError(400, "Informe o identificador do pedido de levas.");
      const result = await writeProjectBatches(context, id.data, commands.data);
      return Response.json(result, { status: result.state === "partial" ? 409 : 201, headers: {
        ...headers, "X-Agent-Scope": scope, "X-Request-Id": id.data,
      } });
    }
    return Response.json(await writeWorkItems(context, commands.data), {
      status: request.method === "POST" ? 201 : 200, headers,
    });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Operação indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}

export { handle as GET, handle as POST, handle as PATCH };
