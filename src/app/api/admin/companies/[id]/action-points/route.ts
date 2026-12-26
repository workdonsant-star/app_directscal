import { AssetAdherenceError } from "@/lib/data/asset-adherence-data-source";
import { NextResponse } from "next/server";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { adminCompanyActionPointInputSchema, manualFollowupInputSchema } from "@/lib/contracts/admin-company-action-points";
import { AdminCompanyActionPointError, getAdminCompanyActionPoints, saveAdminCompanyActionPoint } from "@/lib/data/admin-company-action-points";
import { startManualActionPointFollowup } from "@/lib/data/manual-action-point-followups";

type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "no-store" };

async function access() {
  const session = await getCurrentAuthSession();
  if (!session) return { error: NextResponse.json({ message: "Entre para continuar." }, { status: 401, headers }) };
  if (session.user.role !== "superadmin" || session.token !== "authjs:" + session.user.id || session.acquisition || session.leadershipInvitation) return { error: NextResponse.json({ message: "Acesso restrito à operação Directscal." }, { status: 403, headers }) };
  return { session };
}

function failure(error: unknown) {
  const known = error instanceof AdminCompanyActionPointError || error instanceof AssetAdherenceError;
  return NextResponse.json({ message: known ? error.message : "Não foi possível concluir a operação." }, { status: known ? error.status : 500, headers });
}

export async function GET(_request: Request, { params }: Context) {
  const result = await access();
  if (result.error) return result.error;
  try { return NextResponse.json(await getAdminCompanyActionPoints((await params).id), { headers }); }
  catch (error) { return failure(error); }
}

export async function POST(request: Request, { params }: Context) {
  const result = await access();
  if (result.error) return result.error;
  const parsed = adminCompanyActionPointInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Revise os campos da rotina." }, { status: 400, headers });
  try { return NextResponse.json(await saveAdminCompanyActionPoint((await params).id, result.session!.user.id, parsed.data), { headers }); }
  catch (error) { return failure(error); }
}

export async function PUT(request: Request, { params }: Context) {
  const result = await access();
  if (result.error) return result.error;
  const parsed = manualFollowupInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Selecione uma rotina válida." }, { status: 400, headers });
  try { return NextResponse.json(await startManualActionPointFollowup((await params).id, result.session!.user.id, parsed.data.actionPointId, parsed.data), { headers }); }
  catch (error) { return failure(error); }
}
