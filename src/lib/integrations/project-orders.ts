import "server-only";

import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { continueConversation } from "@/lib/data/project-conversation";
import { slackOrderSender } from "@/lib/data/project-order";
import { recordDecision } from "@/lib/data/project-decisions";
import type { ProjectWorkResult } from "@/lib/contracts/project-work";
import { WorkError } from "@/lib/data/work-pipelines";
import { getPublicAppUrl } from "@/lib/env";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { escapeSlackText } from "@/lib/integrations/slack-format";

const batchOrder = /^(?:por favor[, ]+)?(?:crie|cria|gere|faça|monte|abra|quero criar|simule|simula|e se)\s.+?\blevas?\b/iu;

export function isDirectBatchOrder(job: SlackDeliveryJob) {
  const q = job.question;
  return q.kind === "direct" && !q.threadTs && /^D[A-Za-z0-9]+$/.test(q.channel) && q.text.length <= 2000 &&
    batchOrder.test(q.text.trim());
}

function projectText(text: string) {
  if (/\b(?:sops?|playbooks?|procedimento|governança|política|manual|documento|ativo de gestão)\b/iu.test(text)) return false;
  return batchOrder.test(text) || /^(?:como está|como anda)\s+.{2,}\?$/iu.test(text)
    || (/^(?:quando|como está|como anda|qual|quanto|quais|me mostre|consulte|verifique|status|prazo|onde está)\b/iu.test(text) &&
      /\b(?:levas?|ofertas?|tarefas?|criativos?|prazos?|campanhas?|andamento|previsão|status|sai|entrega)\b/iu.test(text));
}

function summarize(work: Extract<ProjectWorkResult, { status: "found" }>, pipelines: string[] | null) {
  const visible = work.tasks.filter(task => task.inOffer && (!pipelines || pipelines.includes(task.pipelineId)));
  const rows = visible.filter(task => !task.parentId);
  if ((pipelines && !pipelines.includes(work.offer.pipelineId)) || !visible.length)
    return "Não há dados disponíveis para compartilhar nesta conversa.";
  const selected = rows.length ? rows : visible;
  const lines = selected.slice(0, 8).map(task => {
    const name = task.kind === "creative_batch" ? "Leva " + task.batch : escapeSlackText(task.title);
    const date = task.deadline ? "prazo " + task.deadline.split("-").reverse().join("/") : "sem prazo combinado";
    const base = [name, escapeSlackText(task.stage), date];
    if (!pipelines) {
      if (task.assignee) base.push(escapeSlackText(task.assignee));
      if (task.forecast.at) base.push("previsão " + new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
      }).format(new Date(task.forecast.at)) + " (Brasília)");
      else if (!task.done) base.push(task.forecast.explanation);
    }
    return base.join(" · ");
  });
  const prefix = pipelines ? "Neste canal" : "Na sua consulta";
  const count = visible.filter(task => task.done).length + " de " + visible.length + " tarefas concluídas.";
  return [escapeSlackText(work.offer.title), prefix + ", " + count, ...lines,
    ...(selected.length > 8 ? ["Consulte as demais tarefas no Symbach."] : [])].join("\n");
}

export async function prepareSlackOrder(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if ((q.kind !== "direct" && q.kind !== "mention") || q.text.length > 2000) return null;
  const shared = q.kind === "mention";
  const mention = "<@" + installation.botUserId + ">";
  if (shared && (!installation.botUserId || !q.threadTs || !q.text.trimStart().startsWith(mention))) return null;
  const text = shared ? q.text.trimStart().slice(mention.length).trim() : q.text.trim();
  const candidate = /^(aprovar|aprovo|recusar|recuso|pedir ajuste|peço ajuste)\b/iu.test(text);
  if (!candidate && !projectText(text)) return null;
  if (candidate && (shared || !q.threadTs)) return false;
  if (job.organization_id !== installation.organizationId || job.team_id !== installation.teamId) return false;
  try {
    const actor = await slackOrderSender(job.organization_id, job.id, job.lease_id);
    if (actor.message !== q.text.trim() || shared !== Boolean(actor.pipelines) ||
      (await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
    const context = { p_org: job.organization_id, p_actor: actor.actorId };
    if (actor.decision) {
      const command = /^(aprovar|aprovo|recusar|recuso|pedir ajuste|peço ajuste)\s*[:—-]\s*(.{3,800})$/iu.exec(text);
      if (!command || command[2].trim().length < 3 || text.includes("?")) {
        return { text: "Responda nesta conversa com Aprovar, Recusar ou Pedir ajuste, seguido de um traço e do motivo." };
      }
      const answer = /^apro/iu.test(command[1]) ? "approve" : /^rec/iu.test(command[1]) ? "decline" : "adjust";
      try {
        await recordDecision(context, { action: "respond", ...actor.decision, requestId: job.id, answer,
          reason: command[2].trim() }, { channel: "slack", leaseId: job.lease_id });
        return { text: "Resposta registrada em Sua vez. Referência " + actor.decision.id.slice(-12) + "." };
      } catch (error) {
        if (error instanceof WorkError && [403, 409].includes(error.status))
          return { text: "Essa decisão mudou ou foi encerrada. Confira Sua vez no Symbach." };
        throw error;
      }
    }
    if (candidate) return false;
    const result = await continueConversation(context, { action: "ask", requestId: job.id, message: text }, job.lease_id);
    if (result.status === "pending" || result.status === "partial") throw new Error("Pedido em andamento.");
    if (result.status === "answered" && result.work?.status === "found")
      return { text: (!shared && result.message && result.message !== "Consulta atualizada." ? escapeSlackText(result.message) + "\n" : "") +
        summarize(result.work, actor.pipelines) };
    if (shared) {
      if ("receipt" in result && result.receipt)
        return { text: "Pedido registrado. Consulte o recibo na sua conversa com o Gestor no Symbach." };
      return { text: "Confira os dados da oferta na conversa privada com o Gestor." };
    }
    if (!("receipt" in result) || !result.receipt) return { text: escapeSlackText(result.message) };
    const lines = result.receipt.batches.map(batch => {
      const url = batch.parent && new URL(batch.parent.href, getPublicAppUrl()).href;
      const title = url ? "<" + url + "|Leva " + batch.batch + ">" : "Leva " + batch.batch;
      const pieces = batch.pieces.length === 1 ? "1 peça" : batch.pieces.length + " peças";
      const ref = batch.reportTarget;
      const report = ref ? "\nReportar ação " + ref.actionId + " v" + ref.version + " — seu motivo" : "";
      return title + " · " + pieces + " · " + escapeSlackText(batch.assignee ?? "Ver no painel") + report;
    });
    return { text: [result.message, ...lines, ...result.receipt.pending].join("\n") };
  } catch (error) {
    if (error instanceof WorkError && [401, 403, 409].includes(error.status)) return false;
    throw error;
  }
}
