import "server-only";
import { parseQualityCommand, qualityStates } from "@/lib/contracts/project-quality";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { slackOrderSender } from "@/lib/data/project-order";
import { projectCorrection, projectQuality } from "@/lib/data/project-quality";
import { WorkError } from "@/lib/data/work-pipelines";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { escapeSlackText } from "@/lib/integrations/slack-format";

export async function prepareQualityReport(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if (q.kind !== "direct" || !/^D[A-Za-z0-9]+$/.test(q.channel)) return false;
  const command = parseQualityCommand(q.text);
  if (!command) return { text: "Envie Reportar ação, o identificador e a versão, seguidos de um traço e do motivo. Para rever um vínculo, envie Consultar correção e o identificador da ação." };
  try {
    const actor = await slackOrderSender(job.organization_id, job.id, job.lease_id);
    if (actor.message !== q.text.trim() || actor.pipelines ||
      (await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
    const context = { p_org: job.organization_id, p_actor: actor.actorId };
    const origin = { requestId: job.id, leaseId: job.lease_id, channel: "slack" };
    if (command.operation === "preview" || command.operation === "correct") {
      const state = await projectCorrection(context, { ...origin, operation: "preview", actionId: command.actionId });
      if (state.state === "corrected")
        return { text: "Protocolo " + state.protocol + " · Vínculo corrigido para " + escapeSlackText(state.target.title) + "." };
      if (state.state === "changed" || (command.operation === "correct" && command.version !== state.source.version))
        return { text: "O vínculo mudou. Confira a versão atual da tarefa no painel antes de continuar." };
      if (command.operation === "preview") {
        const targets = state.targets.slice(0, 5).map(t => escapeSlackText(t.title).slice(0,120) + " · " + t.id + " v" + t.version);
        return { text: "Vínculo atual · " + escapeSlackText(state.source.title).slice(0,120) + " v" + state.source.version +
          (targets.length ? "\n" + targets.join("\n") + "\nReportar e corrigir " + command.actionId + " v" + state.source.version +
            " para ID_DO_DESTINO vVERSÃO — motivo" + (state.targets.length > 5 ? "\nVeja todos os destinos no painel." : "") :
            "\nSem outro destino disponível.") };
      }
    }
    const request = command.operation === "correct"
      ? { operation: "report", operationType: "correction", actionId: command.actionId, version: command.version, reason: command.reason }
      : command.operation === "retry" ? { operation: "read", protocol: command.protocol } : command;
    const { cases: [record] } = await projectQuality(context, { ...origin, ...request });
    if (command.operation === "correct" || command.operation === "retry") {
      try {
        const applied = await projectCorrection(context, { ...origin, operation: "move", protocol: record.protocol,
          actionId: record.actionId, itemId: record.itemId, version: record.version,
          targetId: command.targetId, targetVersion: command.targetVersion });
        if (applied.state === "corrected")
          return { text: "Protocolo " + record.protocol + " · Vínculo corrigido para " + escapeSlackText(applied.target.title) + "." };
      } catch (error) {
        if (!(error instanceof WorkError)) throw error;
      }
      return { text: "Protocolo " + record.protocol + " · Correção sem confirmação. Confira a tarefa e a versão. Para retomar, envie Corrigir protocolo " +
        record.protocol + " para ID_DO_DESTINO vVERSÃO." };
    }
    const next = record.response ? "Há uma devolutiva em Atividade dos agentes, em Meus protocolos." :
      "Para acompanhar, envie Consultar protocolo " + record.protocol + ".";
    return { text: "Protocolo " + record.protocol + " · " + qualityStates[record.state] + ". " +
      (record.correction ? "Vínculo corrigido para " + escapeSlackText(record.correction.title) + ". " : "") + next };
  } catch (error) {
    if (error instanceof WorkError && [400, 403, 409].includes(error.status)) return false;
    throw error;
  }
}
