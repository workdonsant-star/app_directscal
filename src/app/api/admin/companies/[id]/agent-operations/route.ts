import { NextResponse } from "next/server";
import { agentGapInputSchema, pilotChange } from "@/lib/contracts/agent-operations";
import { manageProjectPilot, requireAgentOperator, saveAgentGap } from "@/lib/data/agent-operations-data-source";
import { AssetAdherenceError } from "@/lib/data/asset-adherence-data-source";

async function pilot(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    await requireAgentOperator();
    if (request.method === "PATCH" && request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new AssetAdherenceError("Envie os dados em JSON.", 415);
    const input = request.method === "PATCH" ? pilotChange.safeParse(await request.json().catch(() => null)) : null;
    if (input && !input.success) throw new AssetAdherenceError("Revise as permissões do piloto.", 400);
    const result = await manageProjectPilot({ companyId: (await params).id }, input?.data);
    return NextResponse.json(result, { headers });
  } catch (error) {
    const failure = error instanceof AssetAdherenceError ? error : new AssetAdherenceError("Piloto indisponível.", 503);
    return NextResponse.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { pilot as GET, pilot as PATCH };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "no-store" };
  try {
    await requireAgentOperator();
    const input = agentGapInputSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return NextResponse.json({ message: "Revise responsável, status, justificativa e evidência." }, { status: 400, headers });
    const id = await saveAgentGap((await params).id, input.data);
    return NextResponse.json({ id }, { headers });
  } catch (error) {
    return NextResponse.json({ message: error instanceof AssetAdherenceError ? error.message : "Não foi possível registrar a revisão." }, { status: error instanceof AssetAdherenceError ? error.status : 500, headers });
  }
}
