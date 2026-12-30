import { attachmentQuery } from "@/lib/contracts/work-attachments";
import { readAttachmentBody, readFieldFiles, workFiles } from "@/lib/data/work-attachments";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = request.headers.get("X-Agent-Scope");
    if (scope !== null && scope !== squadScope(context.p_org, context.p_actor))
      throw new WorkError(409, "Confira a empresa e a sessão antes de anexar o arquivo.");
    const query = new URL(request.url).searchParams;
    const parsed = attachmentQuery.safeParse(Object.fromEntries(query));
    if (!parsed.success || new Set(query.keys()).size !== query.size) throw new WorkError(400, "Informe a tarefa.");
    const { itemId, id, fieldId } = parsed.data;
    if (request.method === "POST") {
      if (id) throw new WorkError(400, "Não informe o identificador do anexo.");
      const result = await workFiles(context, itemId, fieldId ? await readFieldFiles(request,itemId,fieldId) : await readAttachmentBody(request));
      return Response.json(result, { status: 201, headers });
    }
    if (request.method === "DELETE") {
      if (!id) throw new WorkError(400, "Informe o anexo.");
      return Response.json(await workFiles(context, itemId, { action: "remove", id, fieldId }), { headers });
    }
    if (!id) return Response.json(await workFiles(context, itemId, { action: "list", fieldId }), { headers });
    const file = await workFiles(context, itemId, { action: "download", id, fieldId });
    if (!("bytes" in file)) throw new WorkError(503, "Arquivo indisponível.");
    return new Response(Buffer.from(file.bytes, "base64"), { headers: {
      ...headers, "Content-Type": file.mediaType,
      "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16)),
    } });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Não foi possível acessar os anexos.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}

export { handle as GET, handle as POST, handle as DELETE };
