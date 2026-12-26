import { z } from "zod";
import { workCommentInput } from "@/lib/contracts/work-comments";
import { getConversation } from "@/lib/data/work-items";
import { getWorkContext, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };
const methods = {
  add: "POST",
  finish: "PATCH",
  reopen: "PATCH",
  remove: "DELETE",
  react: "PATCH",
  create: "POST",
  edit: "PATCH",
  delete: "DELETE",
};

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const query = new URL(request.url).searchParams;
    const item = z.uuid().safeParse(query.get("itemId"));
    if (!item.success || query.size !== 1) throw new WorkError(400, "Informe o item.");
    if (request.method === "GET")
      return Response.json(await getConversation(context, item.data, null), { headers });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new WorkError(415, "Envie os dados em JSON.");
    }
    const input = workCommentInput.safeParse(await request.json().catch(() => null));
    if (!input.success || methods[input.data.action] !== request.method)
      throw new WorkError(400, "Revise o comentário.");
    return Response.json(await getConversation(context, item.data, input.data), {
      status: request.method === "POST" ? 201 : 200,
      headers,
    });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Comentários indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
