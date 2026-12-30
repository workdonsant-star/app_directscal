import "server-only";
import { dayDisposition, projectSilences, workdayCounts, type ProjectDaySummary } from "@/lib/contracts/project-workday";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { getPublicAppUrl } from "@/lib/env";
import { taskLink } from "@/lib/project-team";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { escapeSlackText } from "./slack-format";

async function run(input: Json, org: string | null = null, actor: string | null = null) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_workday", { p_org: org, p_actor: actor, p_input: input });
  if (error) throw new Error("Não foi possível consultar o expediente.");
  return data;
}

export async function scheduleProjectWorkday() {
  return workdayCounts.parse(await run({ action: "tick" }));
}

export async function readProjectSilences(org: string, actor: string) {
  return projectSilences.parse(await run({ action: "history" }, org, actor));
}

export async function workdayDisposition(job: SlackDeliveryJob, reserve = false) {
  return dayDisposition.parse(await run({ action: reserve ? "reserve" : "check", id: job.id, lease: job.lease_id }));
}

const day = (date: string) => date.split("-").reverse().join("/");
function plain(text: string) {
  return escapeSlackText(text.replace(/[\r\n|]/g, " ").replace(/@/g, "＠").slice(0, 130));
}

export function workdayMessage(summary: ProjectDaySummary) {
  const origin = new URL(getPublicAppUrl());
  if (origin.username || origin.password || (origin.protocol !== "https:" && !["127.0.0.1","localhost"].includes(origin.hostname)))
    throw new Error("Origem do painel indisponível.");
  const intro = summary.slot === "open" ? "Seu plano de trabalho"
    : summary.slot === "close" ? "O que ficou pendente? Informe o andamento em Hoje"
    : summary.slot === "daily" ? "Resumo do dia" : "Atualização do Gestor";
  const lines = [intro + " · " + day(summary.day)];
  if (summary.slot !== "close" && summary.slot !== "open")
    lines.push("Tarefas concluídas no dia · " + summary.done + "   Em aberto · " + summary.total);
  for (const item of summary.items) {
    const href = new URL(taskLink(item), origin).href;
    const details = [item.priority || "Normal", item.deadline
      ? day(item.deadline) + (item.dueTime ? " às " + item.dueTime : "") : "Sem prazo"];
    if (item.dependency) details.push("Depende de " + plain(item.dependency));
    if (item.commitment) details.push("Compromisso em " + day(item.commitment));
    lines.push("<" + href + "|" + plain(item.title) + "> · " + details.join(" · "));
  }
  if (summary.total > summary.items.length)
    lines.push("Mais " + (summary.total - summary.items.length) + " em <" + new URL("/inicio", origin).href + "|Hoje>.");
  return lines.join("\n");
}
