import "server-only";
import { parseQualityCommand, qualityStates } from "@/lib/contracts/project-quality";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { slackOrderSender } from "@/lib/data/project-order";
import { projectQuality } from "@/lib/data/project-quality";
import { WorkError } from "@/lib/data/work-pipelines";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";

export async function prepareQualityReport(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if (q.kind !== "direct" || !/^D[A-Za-z0-9]+$/.test(q.channel)) return false;
  const command = parseQualityCommand(q.text);
  if (!command) return { text: "Envie Reportar ação, o identificador e a versão, seguidos de um traço e do motivo. Para acompanhar, envie Consultar protocolo e o número." };
  try {
    const actor = await slackOrderSender(job.organization_id, job.id, job.lease_id);
    if (actor.message !== q.text.trim() || actor.pipelines ||
      (await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
    const { cases: [record] } = await projectQuality({ p_org: job.organization_id, p_actor: actor.actorId },
      { ...command, requestId: job.id, leaseId: job.lease_id, channel: "slack" });
    const next = record.response ? "Há uma devolutiva em Atividade dos agentes, em Meus protocolos." :
      "Para acompanhar, envie Consultar protocolo " + record.protocol + ".";
    return { text: "Protocolo " + record.protocol + " · " + qualityStates[record.state] + ". " + next };
  } catch (error) {
    if (error instanceof WorkError && [400, 403, 409].includes(error.status)) return false;
    throw error;
  }
}
