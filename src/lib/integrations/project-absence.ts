import "server-only";
import { absenceReceipt } from "@/lib/contracts/project-absence";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function prepareProjectAbsence(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if (!("text" in q) || !/^Ausência \d{4}-\d{2}-\d{2} \d{4}-\d{2}-\d{2}$/u.test(q.text)) return null;
  if (installation.organizationId !== job.organization_id || installation.teamId !== job.team_id || q.teamId !== job.team_id ||
      (await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_absence", {
    p_org: job.organization_id, p_actor: null, p_input: { job: job.id, lease: job.lease_id },
  });
  if (error?.code === "PT403") return false;
  if (error) throw new Error("Não foi possível registrar a ausência.");
  absenceReceipt.parse(data);
  // Só os destinatários das decisões e mudanças de prazo recebem avisos.
  return false;
}
