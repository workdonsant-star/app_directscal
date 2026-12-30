import "server-only";
import { z } from "zod";
import { noticeContext, inspection, type SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import {
  fetchSlackConversation, getSlackBotUserId, getSlackInstallation, getSlackWorkspaceUser, openSlackDirectConversation,
} from "./slack";

async function dispatch(p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_notice_dispatch", { p_input });
  if (error) throw new Error("Aviso indisponível.");
  return data;
}

export async function scheduleProjectNotices() {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("schedule_project_notices");
  if (error) throw new Error("Fila de avisos indisponível.");
  return z.int().min(0).max(25).parse(data);
}

export async function noticeDisposition(job: SlackDeliveryJob, reserve = false) {
  return noticeContext.parse(await dispatch({ action: reserve ? "reserve" : "check", id: job.id, lease: job.lease_id }));
}

// Uma busca incompleta nunca prova ausência. Só a mensagem exata do bot na DM pode concluir a entrega.
export async function reconcileProjectNotice() {
  const pending = inspection.nullable().parse(await dispatch({ action: "inspect" }));
  if (!pending) return false;
  const { id, team, org, channel, updatedAt } = pending;
  const installation = await getSlackInstallation(team, { allowEnvFallback: false });
  if (!installation || installation.teamId !== team || installation.organizationId !== org) return false;
  const person = await getSlackWorkspaceUser(installation.botToken, pending.user);
  if (!person || person.userId !== pending.user ||
    await openSlackDirectConversation(installation.botToken, person.userId) !== channel) return false;
  const bot = await getSlackBotUserId(installation);
  const messages = await fetchSlackConversation(installation.botToken, channel);
  const matches = messages.filter(m => m.user === bot && m.client_msg_id === id && m.ts && /^\d+\.\d+$/.test(m.ts));
  if (matches.length !== 1 || !matches[0].ts) return false;
  return z.literal(true).parse(await dispatch({ action: "confirm", id, channel, updatedAt, ts: matches[0].ts }));
}
