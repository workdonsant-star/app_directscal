import "server-only";
import { workdayDisposition, workdayMessage } from "./project-workday";
import { noticeDisposition } from "./project-notices";
import { projectDisposition, prepareProjectContact, prepareProjectReply } from "./project-contacts";
import { prepareMediation } from "./project-mediation";
import { prepareCapacity } from "./project-capacity";
import { prepareProjectAbsence } from "./project-absence";
import { prepareProcessAnswer } from "./project-process";
import { prepareProjectProgress } from "./project-progress";
import { isQualityCommand } from "@/lib/contracts/project-quality";
import { prepareQualityReport } from "@/lib/integrations/project-quality";
import { prepareSlackOrder } from "./project-orders";
import { slackReplySchema } from "@/lib/contracts/slack-delivery";
import { claimSlackDelivery, transitionSlackDelivery } from "@/lib/integrations/slack-delivery-store";
import { getSlackInstallation, getSlackWorkspaceUser, openSlackDirectConversation, postSlackMessage, SlackDeliveryError, type SlackInstallation } from "@/lib/integrations/slack";
import { completeSlackIdentity } from "@/lib/data/slack-identity-data-source";
import { prepareSlackQuestion } from "@/lib/integrations/slack-question-service";
import type { Json } from "@/lib/supabase/database.types";
import { deferRoutineContact, getRoutineContactDisposition, prepareRoutineContact } from "@/lib/integrations/routine-contacts";
import { prepareRoutineReply } from "@/lib/integrations/routine-replies";
import { prepareManualActionPointReply } from "@/lib/data/manual-action-point-followups";
import { parseRoutineReply } from "@/lib/data/routine-reply-parser";

export async function processSlackDelivery(id?: string) {
  const job = await claimSlackDelivery(id);
  if (!job) return false;
  const transition = (operation: Parameters<typeof transitionSlackDelivery>[2], value?: Json) => transitionSlackDelivery(job.id, job.lease_id, operation, value);
  const activeInstallation = async (previous?: SlackInstallation) => {
    let current;
    try {
      current = await getSlackInstallation(job.team_id, { allowEnvFallback: false });
    } catch {
      await transition("falhar", { code: "instalacao_indisponivel", retryable: true });
      return null;
    }
    if (!current || current.organizationId !== job.organization_id || current.teamId !== job.team_id ||
        job.question.teamId !== current.teamId || (previous && previous.botUserId !== current.botUserId) ||
        (previous && !current.botUserId && previous.botToken !== current.botToken)) {
      await transition("falhar", { code: "instalacao_indisponivel", retryable: false });
      return null;
    }
    return current;
  };
  const installation = await activeInstallation();
  if (!installation) return true;
  const routine = job.question.kind === "rotina";
  const project = job.question.kind === "projeto";
  const notice = job.question.kind === "aviso";
  const workday = job.question.kind === "expediente";
  const outbound = routine || project || notice || workday;
  const daily = workday ? await workdayDisposition(job) : null;
  if (daily?.disposition === "cancelar") { await transition("ignorar"); return true; }
  if (daily?.disposition === "adiar") { await deferRoutineContact(job, daily.availableAt); return true; }
  const notification = notice ? await noticeDisposition(job) : null;
  if (notification?.disposition === "cancelar") { await transition("ignorar"); return true; }
  if (notification?.disposition === "adiar") { await deferRoutineContact(job, notification.availableAt); return true; }
  let projectContext;
  if (project) {
    projectContext = await projectDisposition(job);
    if (projectContext.disposition === "cancelar") { await transition("ignorar"); return true; }
    if (projectContext.disposition === "adiar") { await deferRoutineContact(job, projectContext.availableAt); return true; }
  }
  let context;
  if (routine) {
    context = await getRoutineContactDisposition(job);
    if (context.disposition === "cancelar") { await transition("ignorar"); return true; }
    if (context.disposition === "adiar") { await deferRoutineContact(job, context.availableAt); return true; }
  }
  let reply = job.reply;
  if (!reply || job.question.kind === "mediacao") {
    try {
      let prepared;
      if (job.question.kind === "mediacao") {
        prepared = await prepareMediation(job, installation);
      } else if (job.question.kind === "expediente") {
        if (daily?.disposition !== "enviar") throw new Error("Expediente sem contexto.");
        const person = await getSlackWorkspaceUser(installation.botToken, job.question.userId);
        if (!person || person.userId !== job.question.userId) { await transition("ignorar"); return true; }
        const channel = await openSlackDirectConversation(installation.botToken, person.userId);
        prepared = { channel, text: workdayMessage(daily.summary) };
      } else if (job.question.kind === "aviso") {
        if (notification?.disposition !== "enviar") throw new Error("Aviso sem contexto.");
        const person = await getSlackWorkspaceUser(installation.botToken, job.question.userId);
        if (!person || person.userId !== job.question.userId) { await transition("ignorar"); return true; }
        const channel = await openSlackDirectConversation(installation.botToken, person.userId);
        prepared = { channel, text: notification.kind === "decision"
          ? "Decisão " + notification.reference + " em Sua vez no Symbach. Confira a proposta no painel e responda nesta thread com Aprovar, Recusar ou Pedir ajuste, seguido de um traço e do motivo."
          : notification.kind === "capacity"
          ? "Há uma atualização privada da equipe. Consulte Sua vez no Symbach."
          : notification.kind === "reminder"
          ? "Há trabalho com prazo próximo ou vencido. Abra Hoje no Symbach para conferir suas tarefas e informar o andamento."
          : "Você recebeu trabalho no Symbach. Abra Hoje para consultar suas tarefas, prazos e dependências." };
      } else if (job.question.kind === "projeto") {
        if (projectContext?.disposition !== "enviar") throw new Error("Projeto sem contexto.");
        prepared = await prepareProjectContact(job, installation, projectContext);
      } else if (job.question.kind === "rotina" && context?.disposition === "enviar") {
        prepared = await prepareRoutineContact(job, installation, context);
      } else if ("text" in job.question && isQualityCommand(job.question.text)) {
        prepared = await prepareQualityReport(job, installation);
      } else if (job.question.kind === "direct" && /^vincular\b/i.test(job.question.text.trim())) {
        const person = await getSlackWorkspaceUser(installation.botToken, job.question.userId);
        const confirmed = person && await completeSlackIdentity(job.id, job.lease_id);
        prepared = { text: confirmed ? "Sua identidade no app e no Slack foi confirmada. Volte ao perfil e verifique a confirmação." : "Não foi possível confirmar este código. Gere um novo no seu perfil e envie nesta conversa privada. Um vínculo anterior precisa ser desvinculado pelo próprio perfil." };
      } else if (job.question.kind === "direct" && !job.question.threadTs &&
        parseRoutineReply(job.question.text).kind === "decisao") {
        // O botão de um acordo chega sem thread, mesmo com um acompanhamento manual aberto na DM.
        prepared = await prepareRoutineReply(job, installation);
      } else {
        if (job.question.kind === "rotina") throw new Error("Contato sem contexto.");
        prepared = await prepareMediation(job, installation) ?? await prepareProjectAbsence(job, installation)
          ?? await prepareCapacity(job, installation)
          ?? await prepareProjectReply(job, installation) ?? await prepareManualActionPointReply(job, installation)
          ?? await prepareRoutineReply(job, installation) ?? await prepareProcessAnswer(job, installation)
          ?? await prepareProjectProgress(job, installation)
          ?? await prepareSlackOrder(job, installation)
          ?? await prepareSlackQuestion(job.question, installation, job);
      }
      if (!prepared) { await transition("ignorar"); return true; }
      reply = slackReplySchema.parse(prepared);
    } catch (error) {
      const failure = error instanceof SlackDeliveryError ? error : null;
      await transition("falhar", failure ? { code: failure.code, retryable: failure.retryable, retryAfter: failure.retryAfter } : { code: "provedor_indisponivel", retryable: true });
      return true;
    }
    // A persistência precisa terminar antes de qualquer tentativa de envio.
    if (!workday) await transition("preparar", reply as Json);
  }
  if (outbound) {
    const person = await getSlackWorkspaceUser(installation.botToken, job.question.userId);
    if (!person || person.userId !== job.question.userId) { await transition("ignorar"); return true; }
    if (job.reply) {
      // Uma resposta recuperada só pode seguir para a mesma DM que foi preparada.
      try {
        const channel = await openSlackDirectConversation(installation.botToken, job.question.userId);
        if (channel !== reply.channel) throw new SlackDeliveryError("contexto_indisponivel", false);
      } catch (error) {
        const failure = error instanceof SlackDeliveryError ? error : new SlackDeliveryError("contexto_indisponivel", true);
        await transition("falhar", { code: failure.code, retryable: failure.retryable, retryAfter: failure.retryAfter });
        return true;
      }
    }
    const latest = workday ? await workdayDisposition(job, true) : notice ? await noticeDisposition(job, true) : project ? await projectDisposition(job, true) : await getRoutineContactDisposition(job, true);
    if (latest.disposition === "cancelar") { await transition("ignorar"); return true; }
    if (latest.disposition === "adiar") { await deferRoutineContact(job, latest.availableAt); return true; }
    if ("summary" in latest) {
      reply = slackReplySchema.parse({ channel: reply.channel, text: workdayMessage(latest.summary) });
      await transition("preparar", reply as Json);
    }
  }
  if (reply.process && job.reply &&
    (await getSlackWorkspaceUser(installation.botToken, job.question.userId))?.userId !== job.question.userId) {
    await transition("ignorar");
    return true;
  }
  const channel = outbound ? reply.channel : job.question.channel;
  if (!channel || (outbound && !channel.startsWith("D"))) throw new Error("Conversa privada indisponível.");
  const current = await activeInstallation(installation);
  if (!current) return true;
  if (await transition("enviar") === false) { await transition("ignorar"); return true; }
  let delivered;
  try {
    delivered = await postSlackMessage(current.botToken, { channel, threadTs: ("threadTs" in job.question ? job.question.threadTs : undefined) ??
      (reply.threadTs === job.question.ts ? reply.threadTs : undefined), clientMsgId: job.id, text: reply.text, blocks: reply.blocks });
    if (delivered.channel !== channel || !/^\d+\.\d+$/.test(delivered.ts)) throw new SlackDeliveryError("envio_sem_confirmacao", false, true);
  } catch (error) {
    const failure = error instanceof SlackDeliveryError ? error : new SlackDeliveryError("envio_sem_confirmacao", false, true);
    await transition(failure.uncertain ? "incerto" : "falhar", { code: failure.code, retryable: failure.retryable, retryAfter: failure.retryAfter });
    return true;
  }
  // Se esta confirmação falhar, o lease expira como incerto. Não repetir o envio.
  await transition("concluir", { ts: delivered.ts });
  return true;
}
