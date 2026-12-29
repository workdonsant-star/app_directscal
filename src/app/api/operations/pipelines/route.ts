import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { dbWorkItemsSchema } from "@/lib/contracts/work-items";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { mapWorkItem } from "@/lib/contracts/mappers";
import { coverQuerySchema, pipelineCommandSchema, pipelineWorkspaceSchema, pipelineQuerySchema } from "@/lib/contracts/work-pipelines";
import { checkWorkError, getWorkContext, readWorkCover, readPipelines, squadScope, writePipeline, WorkError } from "@/lib/data/work-pipelines";

const workspace = pipelineWorkspaceSchema.extend({ rows: dbWorkItemsSchema });
const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    const expected = request.headers.get("X-Agent-Scope");
    if (expected !== null && expected !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    if (request.method === "GET") {
      const query = new URL(request.url).searchParams;
      if (query.has("cover")) {
        const parsed=coverQuerySchema.safeParse(Object.fromEntries(query));
        if (!parsed.success || query.size!==2) throw new WorkError(400,"Seleção de capa inválida.");
        const bytes=await readWorkCover(context,parsed.data.cover,parsed.data.version);
        return new Response(bytes,{headers:{...headers,"Content-Type":"image/jpeg",
          "X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
      }
      const ids = pipelineQuerySchema.safeParse(query.getAll("id"));
      const withItems = query.get("include") === "items" && query.getAll("include").length === 1;
      if (withItems) query.delete("include");
      if (!ids.success || [...query.keys()].some(key => key !== "id")) {
        throw new WorkError(400, "Seleção de esteiras inválida.");
      }
      if (withItems) {
        const {data,error} = await createSupabaseAdminClient().schema("app_private").rpc("read_editing_workspace",{ p_items:true,
          ...context, p_ids: ids.data.length ? ids.data : null,
        });
        checkWorkError(error);
        const result=workspace.parse(data);
        return Response.json({...result,rows:result.rows.map(mapWorkItem)},{headers:{...headers,"X-Agent-Scope":scope}});
      }
      return Response.json(await readPipelines(context, ids.data), { headers:{...headers,"X-Agent-Scope":scope} });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new WorkError(415, "Envie os dados em JSON.");
    }
    const input = pipelineCommandSchema.safeParse(await request.json().catch(() => null));
    if (!input.success || (request.method === "POST") !== (input.data.action === "create")) {
      throw new WorkError(400, "Revise os dados da esteira.");
    }
    return Response.json(await writePipeline(context, input.data), {
      status: request.method === "POST" ? 201 : 200, headers,
    });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Esteiras indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}

export { handle as GET, handle as POST, handle as PATCH };
