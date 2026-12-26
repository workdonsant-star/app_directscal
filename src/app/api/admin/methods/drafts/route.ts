import { getCurrentAuthSession } from "@/lib/auth/session";
import { editorialCommand } from "@/lib/contracts/editorial-generation";
import { loadEditorialRows, MethodError } from "@/lib/data/method-catalog";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const session = await getCurrentAuthSession();
    if (!session) throw new MethodError(401, "Entre para continuar.");
    if (session.user.role !== "superadmin" || session.acquisition || session.leadershipInvitation ||
      session.token !== "authjs:" + session.user.id) throw new MethodError(403, "Acesso restrito à DirectScal.");
    if (request.method === "GET") return Response.json(await loadEditorialRows(session.user.id), { headers });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new MethodError(415, "Envie os dados em JSON.");
    const command = editorialCommand.safeParse(await request.json().catch(() => null));
    if (!command.success) throw new MethodError(400, "Confira os dados do documento.");
    return Response.json(await loadEditorialRows(session.user.id, command.data), { headers });
  } catch (error) {
    const failure = error instanceof MethodError ? error : new MethodError(503, "Geração indisponível.");
    return Response.json({ message: failure.message }, { headers, status: failure.status });
  }
}
export { handle as GET, handle as POST };
