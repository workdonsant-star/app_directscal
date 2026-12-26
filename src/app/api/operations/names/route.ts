import { workNaming } from "@/lib/contracts/work-pipelines";
import { getWorkContext, saveNaming, WorkError } from "@/lib/data/work-pipelines";

const headers = { "Cache-Control": "private, no-store" };

export async function PUT(request: Request) {
  try {
    const context = await getWorkContext();
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new WorkError(415, "Envie as regras em JSON.");
    }
    const input = workNaming.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new WorkError(400, "Confira as regras de nomenclatura.");
    return Response.json(await saveNaming(context, input.data), { headers });
  } catch (error) {
    const failure = error instanceof WorkError ? error : new WorkError(503, "Regras indisponíveis.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
