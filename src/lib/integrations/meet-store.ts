import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";
import type { ImportedTranscript } from "@/lib/contracts/google-meet";
import { getRequiredServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { collectMeet, googleJson, summarizeMeeting } from "./google-meet";

export type MeetOwner = { user_id: string; organization_id: string };
export function meetDb() {
  return createSupabaseAdminClient().schema("app_private");
}

export async function meetOwner() {
  const context = await getCurrentAppAccessContext();
  const org = context?.access?.primaryOrganizationId;
  const session = context?.session;
  if (!org || !session || session.acquisition || session.leadershipInvitation ||
      session.user.role !== "cliente" || !session.token.startsWith("authjs:")) return null;
  const owner = { organization_id: org, user_id: session.user.id };
  return await isOwner(owner) ? { owner, email: session.user.email } : null;
}

async function isOwner(owner: MeetOwner) {
  const { data, error } = await createSupabaseAdminClient().from("organization_members")
    .select("role,organization_id").eq("user_id", owner.user_id);
  if (error) throw error;
  if (data.some(row => row.role === "superadmin")) return false;
  return data.some(row => row.organization_id === owner.organization_id && row.role === "cliente");

}

export function meetConfigured() {
  return Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET &&
    /^[a-f0-9]{64}$/i.test(process.env.MEET_ENCRYPTION_KEY ?? ""));
}

function key() {
  return Buffer.from(getRequiredServerEnv("MEET_ENCRYPTION_KEY"), "hex");
}

export function seal(value: string, owner: MeetOwner, purpose: "grant" | "state") {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(`${purpose}:${owner.organization_id}:${owner.user_id}`));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function open(value: string, owner: MeetOwner, purpose: "grant" | "state") {
  const data = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(`${purpose}:${owner.organization_id}:${owner.user_id}`));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
}

export function googleToken(params: Record<string, string>) {
  return googleJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: getRequiredServerEnv("AUTH_GOOGLE_ID"),
      client_secret: getRequiredServerEnv("AUTH_GOOGLE_SECRET"),
      ...params,
    }),
  });
}

export async function syncMeet(owner: MeetOwner) {
  const db = meetDb();
  const now = Date.now();
  const { data: row, error } = await db.from("meet_connections")
    .update({ last_attempt: new Date(now).toISOString() }).match(owner).select().single();
  if (error) throw error;
  const guard = async (action: "check" | "save" | "finish", item?: ImportedTranscript) => {
    const result = await db.rpc("meet_sync_guard", {
      p_org: owner.organization_id, p_actor: owner.user_id, p_connected_at: row.connected_at,
      p_action: action, p_item: item ?? null,
    });
    if (result.error || result.data !== true) throw new Error("Conexão alterada");
  };
  try {
    await guard("check");
    const token = z.object({ access_token: z.string().min(1) }).parse(await googleToken({
      grant_type: "refresh_token", refresh_token: open(row.credential, owner, "grant"),
    }));
    const since = Math.max(Date.parse(row.connected_at), now - 7 * 86400_000);
    const existing = await db.from("meet_transcripts").select("source").match(owner).gte("started_at", new Date(since).toISOString());
    if (existing.error) throw existing.error;
    await collectMeet({
      token: token.access_token, automatic: row.automatic, now, since,
      known: new Set(existing.data.map(item => item.source)),
      checkAccess: () => guard("check"),
      async save(item) {
        if (row.ai_notes) {
          await guard("check");
          item.notes = await summarizeMeeting(item.content).catch(() => null);
        }
        await guard("save", item);
      },
    });
    await guard("finish");
  } catch {
    await db.from("meet_connections").update({ failed: true }).match(owner).eq("connected_at", row.connected_at);
    throw new Error("Sincronização não concluída");
  }
}
