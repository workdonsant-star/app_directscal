import "server-only";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { getSlackWorkspaceUser, openSlackDirectConversation, type SlackInstallation } from "./slack";
import { escapeSlackText as plain } from "./slack-format";

const disposition = z.discriminatedUnion("disposition", [
  z.object({ disposition: z.literal("cancelar") }),
  z.object({ disposition: z.literal("adiar"), availableAt: z.iso.datetime({ offset: true }) }),
  z.object({ disposition: z.literal("enviar"), title: z.string(), question: z.string(),
    deadline: z.string().nullable(), destination: z.string().nullable() }),
]);

export async function scheduleProjects() {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("schedule_projects");
  if (error) throw new Error("Falha na agenda de projetos.");
  return z.int().min(0).max(25).parse(data);
}

export async function projectDisposition(job: SlackDeliveryJob, reserve = false) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_contact_context",
    { p_job: job.id, p_lease: job.lease_id, p_reserve: reserve });
  if (error) throw new Error("Não foi possível consultar a política.");
  return disposition.parse(data);
}

export async function prepareProjectContact(job: SlackDeliveryJob, installation: SlackInstallation,
  context: Extract<z.infer<typeof disposition>, { disposition: "enviar" }>) {
  const person = await getSlackWorkspaceUser(installation.botToken, job.question.userId);
  if (!person) return null;
  const channel = await openSlackDirectConversation(installation.botToken, person.userId);
  const transition = context.destination ? "Uma entrega confirmada passa para " + plain(context.destination) + "." : "A etapa será mantida.";
  return { channel, text: [
    "Gestor de projetos · " + plain(context.title) + " · Prazo " + (context.deadline ?? "indefinido"),
    plain(context.question), transition,
    "Responda nesta thread com ANDAMENTO e o relato, BLOQUEIO e o motivo ou REVISÃO e o link HTTPS da entrega. Vou pedir confirmação antes de registrar.",
  ].join("\n") };
}

export async function prepareProjectReply(job: SlackDeliveryJob, installation: SlackInstallation) {
  if (job.question.kind !== "direct" || !job.question.threadTs) return null;
  async function reply(active: boolean) {
    const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_reply",
      { p_job: job.id, p_lease: job.lease_id, p_active: active });
    if (error) throw new Error("Não foi possível verificar a conversa.");
    return data;
  }
  const match = await reply(false);
  if (match === null) return null;
  if (match === "paused") return false;
  if (!await getSlackWorkspaceUser(installation.botToken, job.question.userId)) return false;
  const text = await reply(true);
  return text ? { text: plain(text) } : false;
}
