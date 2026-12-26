import { workCommandsSchema, workQuerySchema } from "@/lib/contracts/work-items";
import { readWorkItems, writeWorkItems } from "@/lib/data/work-items";
import { getWorkContext, WorkError } from "@/lib/data/work-pipelines";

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
    return Response.json(await writeWorkItems(context, commands.data), {
      status: request.method === "POST" ? 201 : 200, headers,
    });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Operação indisponível.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}

export { handle as GET, handle as POST, handle as PATCH };
