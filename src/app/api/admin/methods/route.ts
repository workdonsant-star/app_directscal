import { getCurrentAuthSession } from "@/lib/auth/session";
import { methodCommand } from "@/lib/contracts/method-catalog";
import { loadMethods, MethodError } from "@/lib/data/method-catalog";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const session = await getCurrentAuthSession();
    if (!session) throw new MethodError(401, "Entre para continuar.");
    if (session.user.role !== "superadmin" || session.acquisition || session.leadershipInvitation ||
      session.token !== "authjs:" + session.user.id) throw new MethodError(403, "Acesso restrito à DirectScal.");
    if (request.method === "GET") return Response.json(await loadMethods(session.user.id), { headers });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new MethodError(415, "Envie os dados em JSON.");
    }
    const command = methodCommand.safeParse(await request.json().catch(() => null));
    if (!command.success) throw new MethodError(400, "Preencha título, categoria e conteúdo do modelo.");
    return Response.json(await loadMethods(session.user.id, command.data), {
      headers, status: command.data.action === "create" ? 201 : 200,
    });
  } catch (error) {
    const failure = error instanceof MethodError ? error : new MethodError(503, "Biblioteca indisponível.");
    return Response.json({ message: failure.message }, { headers, status: failure.status });
  }
}

export { handle as GET, handle as POST };
