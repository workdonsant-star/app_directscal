import { decode, encode } from "next-auth/jwt";
import { getRequiredServerEnv } from "@/lib/env";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const metaConfigured = () => Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET);
export const additionalMetaCookie = "symbach-meta-local";
export const metaCookie = "symbach-meta";
export const nonceCookie = "symbach-meta-state";

export async function metaOwner() {
  const context = await getCurrentAppAccessContext();
  const org = context?.access?.primaryOrganizationId;
  const session = context?.session;
  if (!org || context?.access?.isSuperadmin || !session?.token.startsWith("authjs:") ||
    session.user.role !== "cliente" || session.acquisition || session.leadershipInvitation) return null;
  const { data, error } = await createSupabaseAdminClient().from("organization_members")
    .select("role").eq("organization_id", org).eq("user_id", session.user.id).eq("role", "cliente").maybeSingle();
  return error || !data ? null : JSON.stringify([org, session.user.id]);
}

function options(owner: string, cookie: string) {
  return { secret: getRequiredServerEnv("AUTH_SECRET"), salt: cookie + ":" + owner };
}

export function sealMeta(owner: string, cookie: string, value: string, maxAge: number) {
  return encode({ ...options(owner, cookie), token: { value }, maxAge });
}

export async function openMeta(owner: string, cookie: string, token?: string) {
  if (!token) return null;
  const payload = await decode({ ...options(owner, cookie), token }).catch(() => null);
  return typeof payload?.value === "string" ? payload.value : null;
}
