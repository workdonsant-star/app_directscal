import { timingSafeEqual } from "node:crypto";
import { processDecisionAlert } from "@/lib/integrations/decision-alerts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.WHATSAPP_ALERT_WORKER_SECRET;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + (secret ?? ""));
  const headers = { "Cache-Control": "no-store" };
  if (!secret || secret.length < 32 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
    return Response.json({ ok: false }, { status: 401, headers });
  if (new URL(request.url).search || (request.body && !(await request.body.getReader().read()).done))
    return Response.json({ message: "O agendador não recebe parâmetros." }, { status: 400, headers });
  try {
    return Response.json({ result: await processDecisionAlert() }, { headers });
  } catch {
    return Response.json({ message: "Não foi possível confirmar o processamento do alerta." }, { status: 503, headers });
  }
}
