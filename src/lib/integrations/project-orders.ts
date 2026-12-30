import "server-only";

import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { continueConversation } from "@/lib/data/project-conversation";
import { slackOrderSender } from "@/lib/data/project-order";
import { WorkError } from "@/lib/data/work-pipelines";
import { getPublicAppUrl } from "@/lib/env";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { escapeSlackText } from "@/lib/integrations/slack-format";

export function isDirectBatchOrder(job: SlackDeliveryJob) {
  const q = job.question;
  return q.kind === "direct" && !q.threadTs && /^D[A-Za-z0-9]+$/.test(q.channel) && q.text.length <= 2000 &&
    /^(?:por favor[, ]+)?(?:crie|cria|gere|faça|monte|abra|quero criar|simule|simula|e se)\s.+?\blevas?\b/iu.test(q.text.trim());
}

export async function prepareSlackOrder(job: SlackDeliveryJob, installation: SlackInstallation) {
  if (!isDirectBatchOrder(job) || job.question.kind !== "direct") return null;
  if (job.organization_id !== installation.organizationId || job.team_id !== installation.teamId) return false;
  try {
    const actor = await slackOrderSender(job.organization_id, job.id, job.lease_id);
    if (actor.message !== job.question.text.trim() ||
      !await getSlackWorkspaceUser(installation.botToken, job.question.userId)) return false;
    const context = { p_org: job.organization_id, p_actor: actor.actorId };
    const result = await continueConversation(context, { action: "ask", requestId: job.id, message: actor.message }, job.lease_id);
    if (result.status === "pending" || result.status === "partial") throw new Error("Pedido em andamento.");
    if (!("receipt" in result) || !result.receipt) return { text: escapeSlackText(result.message) };
    const lines = result.receipt.batches.map(batch => {
      const url = batch.parent && new URL(batch.parent.href, getPublicAppUrl()).href;
      const title = url ? "<" + url + "|Leva " + batch.batch + ">" : "Leva " + batch.batch;
      const pieces = batch.pieces.length === 1 ? "1 peça" : batch.pieces.length + " peças";
      return title + " · " + pieces + " · " + escapeSlackText(batch.assignee ?? "Ver no painel");
    });
    return { text: [result.message, ...lines, ...result.receipt.pending].join("\n") };
  } catch (error) {
    if (error instanceof WorkError && [401, 403, 409].includes(error.status)) return false;
    throw error;
  }
}
