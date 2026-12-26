import { createHmac, timingSafeEqual } from "node:crypto";
import { meetDb, syncMeet } from "@/lib/integrations/meet-store";

export const maxDuration = 300;

export async function POST(request: Request) {
  const secret = process.env.MEET_CRON_SECRET;
  const stamp = request.headers.get("x-meet-time") ?? "";
  const signature = request.headers.get("x-meet-signature") ?? "";
  if (!secret || secret.length < 32 || !/^\d{10}$/.test(stamp) ||
      Math.abs(Date.now() / 1000 - Number(stamp)) > 300 || !/^[a-f0-9]{64}$/.test(signature) ||
      !timingSafeEqual(createHmac("sha256", secret).update("meet:" + stamp).digest(), Buffer.from(signature, "hex"))) {
    return new Response(null, { status: 401 });
  }
  const { data, error } = await meetDb().from("meet_connections").select("organization_id,user_id")
    .order("last_attempt", { nullsFirst: true }).limit(10);
  if (error) return Response.json({ ok: false }, { status: 503 });
  const results = await Promise.allSettled(data.map(syncMeet));
  const failed = results.filter(result => result.status === "rejected").length;
  return Response.json({ processed: results.length, failed }, { status: failed ? 503 : 200 });
}
