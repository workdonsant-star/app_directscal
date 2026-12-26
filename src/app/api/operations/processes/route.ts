import { processCommand, processSource } from "@/lib/contracts/process-workspace";
import { accessProcesses } from "@/lib/data/process-workspace";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const params = new URL(request.url).searchParams;
    const expected = request.headers.get("X-Process-Scope");
    const scope = squadScope(context.p_org, context.p_actor);
    if ((request.method === "POST" || params.size || expected !== null) && expected !== scope)
      throw new WorkError(403, "A conta ou a empresa mudou. Recarregue os processos.");
    if (request.method === "GET") {
      if (!params.size) return Response.json(await accessProcesses(context, { action: "list" }), {
        headers: { ...headers, "X-Process-Scope": scope },
      });
      const query = processSource.safeParse(Object.fromEntries(params));
      if (!query.success || params.size !== 1) throw new WorkError(400, "Selecione uma transcrição.");
      return Response.json(await accessProcesses(context, { action: "source", source: query.data.source }), { headers });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const command = processCommand.safeParse(await request.json().catch(() => null));
    if (!command.success) throw new WorkError(400, "Confira os campos, os trechos de origem e as entrevistas repetidas.");
    return Response.json(await accessProcesses(context, command.data), { headers });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Processos indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
