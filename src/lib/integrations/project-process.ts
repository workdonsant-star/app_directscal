import "server-only";
import { buildCitation } from "@/lib/agent/answer-policy";
import { processAnswer, processQuestion, processVersions } from "@/lib/contracts/project-process";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { prepareProjectProgress } from "@/lib/integrations/project-progress";
import { escapeSlackText } from "@/lib/integrations/slack-format";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function filterSlackVersions(job: SlackDeliveryJob, versions: string[]) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_process", {
    p_org: job.organization_id, p_actor: null,
    p_input: { action: "filter", job: job.id, lease: job.lease_id, versions },
  });
  if (error) throw new Error("Consulta de permissões indisponível.");
  const result = processVersions.parse(data);
  return "state" in result ? null : result;
}

function plain(text: string) {
  return escapeSlackText(text.replace(/\s+/gu, " ").replace(/@/g, "＠").trim());
}

export async function prepareProcessAnswer(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if (!("text" in q)) return null;
  const prefix = "<@" + installation.botUserId + ">";
  if (q.kind === "thread_reply" && q.text.includes(prefix)) return false;
  if (q.kind === "mention" && (!installation.botUserId || !q.text.trimStart().startsWith(prefix))) return null;
  const parts = processQuestion(q.kind === "mention" ? q.text.trimStart().slice(prefix.length) : q.text);
  if (!parts) return null;
  if (job.organization_id !== installation.organizationId || job.team_id !== installation.teamId || q.teamId !== job.team_id)
    return false;
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_process", {
    p_org: job.organization_id, p_actor: null,
    p_input: { action: "answer", job: job.id, lease: job.lease_id, question: parts.question },
  });
  if (error?.code === "PT403" || error?.code === "PT409") return false;
  if (error) throw new Error("Consulta de processo indisponível.");
  const answer = processAnswer.parse(data);
  if (answer.state === "legacy") return null;
  if (answer.state === "ignored") return false;
  if ((await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
  const clarification = parts.progress && await prepareProjectProgress(job, installation);
  const lines = ["Especialista de Processos"];
  if (answer.state === "source") {
    const source = buildCitation({ ...answer.source, publishedAt: new Date(answer.source.publishedAt).toISOString(),
      textRank: null, vectorSimilarity: null, score: 0 });
    const text = answer.source.content;
    lines.push("“" + plain(text.length > 900 ? text.slice(0, 899) + "…" : text) + "”");
    lines.push([plain(source.title), plain(source.section), "Versão " + plain(source.versionNumber)].filter(Boolean).join(" · "));
  } else {
    lines.push("Não encontrei orientação publicada para essa dúvida que possa compartilhar aqui. Consulte a liderança da área.");
  }
  if (clarification) lines.push("", clarification.text);
  return { text: lines.join("\n"), process: true as const, ...(!q.threadTs && { threadTs: q.ts }) };
}
