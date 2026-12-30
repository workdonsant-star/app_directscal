import "server-only";
import { capacityReceipt } from "@/lib/contracts/project-capacity";
import type { SlackDeliveryJob } from "@/lib/contracts/slack-delivery";
import { getSlackWorkspaceUser, type SlackInstallation } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function prepareCapacity(job: SlackDeliveryJob, installation: SlackInstallation) {
  const q = job.question;
  if (!("text" in q) || !["Relato de sobrecarga", "Fila livre"].includes(q.text)) return null;
  if (installation.organizationId !== job.organization_id || installation.teamId !== job.team_id || q.teamId !== job.team_id ||
      (await getSlackWorkspaceUser(installation.botToken, q.userId))?.userId !== q.userId) return false;
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_capacity", {
    p_org: job.organization_id, p_actor: null, p_input: { job: job.id, lease: job.lease_id },
  });
  if (error?.code === "PT403") return false;
  if (error) throw new Error("Não foi possível registrar o aviso privado.");
  capacityReceipt.parse(data);
  // Nunca publique o relato ou a síntese no contexto de origem.
  return false;
}
