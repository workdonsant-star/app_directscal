import "server-only";
import { mediationCommand, mediationResult } from "@/lib/contracts/project-mediation";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function prepareMediation(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  const input = q.kind === "mediacao" ? { action: "render" } : "text" in q ? mediationCommand(q, installation.botUserId) : null;
  if (!input) return null;
  if (job.organization_id !== installation.organizationId || job.team_id !== installation.teamId || q.teamId !== job.team_id) return false;
  for (const user of q.kind === "mediacao" ? [q.userId, q.secondUser] : [q.userId]) {
    if ((await getSlackWorkspaceUser(installation.botToken, user))?.userId !== user) return false;
  }
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_mediation", {
    p_org: job.organization_id, p_actor: null, p_input: { job: job.id, lease: job.lease_id, ...input },
  });
  if (error?.code === "PT403" || error?.code === "PT409") return false;
  if (error) throw new Error("Mediação indisponível.");
  const result = mediationResult.parse(data);
  if (result.state === "unconfigured" && q.kind === "direct")
    return { text: "Falta um grupo de liderança comum autorizado. Peça ao dono para conferir as esteiras no Symbach. A prioridade continua igual." };
  if (q.kind !== "mediacao") return false;
  if (result.state === "result") {
    const label = result.agreed ? "Acordo das lideranças" : "Decisão em Sua vez";
    return { text: label + (result.winner === "keep" ? ". A ordem foi mantida."
      : ". A opção " + result.winner + " tem prioridade. Os prazos foram mantidos.") };
  }
  if (result.state !== "topic") return false;
  return { text: [
    "<@" + q.userId + "> e <@" + q.secondUser + ">, as duas entregas disputam o horário de " + result.when + " (Brasília).",
    "A · " + result.first + " primeiro ou B · " + result.second + " primeiro. A outra entrega aguarda. Os prazos continuam iguais.",
    "Sugiro " + result.suggestion + " pelo vencimento mais próximo ou pela ordem de chegada em caso de empate.",
    "Respondam nesta thread com A, B ou Impasse. A prioridade atual vale até o acordo ou a decisão em Sua vez.",
  ].join("\n") };
}
