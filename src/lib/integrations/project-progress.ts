import "server-only";
import { progressContext, progressMatches, progressStatement } from "@/lib/contracts/project-slack-progress";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export async function prepareProjectProgress(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if (!("text" in q)) return null;
  const shared = q.kind !== "direct";
  const prefix = "<@" + installation.botUserId + ">";
  if (q.kind === "mention" && (!installation.botUserId || !q.text.trimStart().startsWith(prefix))) return null;
  if (q.kind === "thread_reply" && q.text.includes(prefix)) return false;
  const text = q.kind === "mention" ? q.text.trimStart().slice(prefix.length).trim() : q.text.trim();
  const statement = progressStatement(text);
  const reply = Boolean(q.threadTs && q.threadTs !== q.ts);
  if (!statement && /^(?:aprovar|aprovo|recusar|recuso|pedir ajuste|peço ajuste)\b/iu.test(text)) return null;
  if (!statement && !reply) return q.kind === "ambient" ? false : null;
  if (job.organization_id !== installation.organizationId || job.team_id !== installation.teamId ||
    q.teamId !== job.team_id || !/^[A-Z0-9]+$/.test(q.userId)) return false;
  async function run(actor: string | null, input: Record<string, Json>) {
    const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_slack_progress", {
      p_org: job.organization_id, p_actor: actor, p_input: { job: job.id, lease: job.lease_id, ...input },
    });
    if (error) {
      if (error.code === "PT403" || error.code === "PT409") return { state: "ignored" as const };
      throw new Error("Não foi possível verificar o andamento.");
    }
    return progressContext.parse(data);
  }

  let result = await run(null, { action: "read", statement });
  if (result.state === "skip") return statement || q.kind === "ambient" ? false : null;
  if (result.state === "match") {
    if (!result.pending && !statement) return null;
    const matches = progressMatches(result.pending ? text : statement ?? "", result.items, Boolean(result.pending));
    if (!matches.length || (result.pending && matches.length !== 1)) return false;
    if ((await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
    result = await run(result.actor, { action: "save", statement, pending: result.pending,
      items: matches.map(({ id, version, boardVersion }) => ({ id, version, boardVersion })) });
  }
  if (result.state !== "ask") return false;
  const author = shared ? "<@" + q.userId + ">, " : "";
  return { text: author + "a qual tarefa você se refere? Responda nesta thread com o título ou o código da tarefa.",
    ...(!q.threadTs && { threadTs: q.ts }) };
}
