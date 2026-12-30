import { caseReference, caseUpdate, queueFilter, supportCase, supportQueue } from "@/lib/contracts/project-support";
import { AssetAdherenceError } from "@/lib/data/asset-adherence-data-source";
import { supportOperation, supportOperator } from "@/lib/data/project-support";
import { WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request) {
  try {
    const { actor, scope } = await supportOperator();
    if (request.headers.get("X-Agent-Scope") !== scope) throw new WorkError(409, "Recarregue a sessão de suporte.");
    const scoped = { ...headers, "X-Agent-Scope": scope };
    const params = new URL(request.url).searchParams;
    if (new Set(params.keys()).size !== params.size) throw new WorkError(400, "Filtro repetido.");
    if (request.method === "GET") {
      const values = Object.fromEntries(params);
      if (params.has("protocol")) {
        const ref = caseReference.safeParse(values);
        if (!ref.success) throw new WorkError(400, "Confira a empresa e o protocolo.");
        const detail = await supportOperation(actor, ref.data.organizationId, { action: "read", protocol: ref.data.protocol });
        return Response.json(supportCase.parse(detail), { headers: scoped });
      }
      const filter = queueFilter.safeParse(values);
      if (!filter.success) throw new WorkError(400, "Confira os filtros.");
      const { organizationId, ...query } = filter.data;
      const queue = await supportOperation(actor, organizationId ?? null, { action: "list", ...query });
      return Response.json(supportQueue.parse(queue), { headers: scoped });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const command = caseUpdate.safeParse(await request.json().catch(() => null));
    if (params.size || !command.success) throw new WorkError(400, "Revise os dados do atendimento.");
    const { organizationId, ...input } = command.data;
    const result = await supportOperation(actor, organizationId, input);
    return Response.json(supportCase.parse(result), { headers: scoped });
  } catch (error) {
    const status = error instanceof WorkError || error instanceof AssetAdherenceError ? error.status : 503;
    const message = status === 409 ? "O caso ou a sessão mudou. Atualize antes de continuar." :
      status === 403 ? "Atendimento não autorizado." : status === 401 ? "Entre para continuar." :
        status === 400 || status === 415 ? "Revise os dados enviados." : "Atendimento indisponível.";
    return Response.json({ message }, { status, headers });
  }
}
export { handle as GET, handle as POST };
