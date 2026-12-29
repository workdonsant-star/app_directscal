import "server-only";
import { privateReadiness, projectReadiness, type ProjectReadiness } from "@/lib/contracts/project-contacts";
import { checkWorkError, WorkError } from "@/lib/data/work-pipelines";
import { getSlackBotTokenForOrganization, getSlackWorkspaceUser, isSlackOAuthConfigured } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function recordProjectWorker(worker: "schedule" | "delivery") {
  // A ausência da telemetria não pode repetir um lote ou uma entrega concluída.
  try {
    await createSupabaseAdminClient().schema("app_private").rpc("project_worker_seen", { p_worker: worker });
  } catch {
    return;
  }
}

export async function readProjectReadiness(context: { p_org: string; p_actor: string }, person?: string): Promise<ProjectReadiness> {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_readiness", context);
  checkWorkError(error);
  const { teamId, people, ...flags } = privateReadiness.parse(data);
  const target = people.find(row => row.id === person);
  let checked: ProjectReadiness["people"][number]["identity"] = "unavailable";
  if (person) {
    if (!target?.slackUser || !teamId || target.teamId !== teamId || !flags.integration || !flags.scopes)
      throw new WorkError(403, "Confira a conexão e o vínculo antes de verificar a pessoa.");
    try {
      const current = await getSlackBotTokenForOrganization(context.p_org);
      if (current?.teamId === teamId) {
        const user = await getSlackWorkspaceUser(current.botToken, target.slackUser);
        checked = user?.userId === target.slackUser ? "active" : "inactive";
      } else checked = "mismatch";
    } catch {
      checked = "unavailable";
    }
  }
  return projectReadiness.parse({
    ...flags, connected: Boolean(teamId), oauth: isSlackOAuthConfigured(),
    workerConfigured: (process.env.SLACK_DELIVERY_WORKER_SECRET?.length ?? 0) >= 32,
    people: people.map(({ teamId: linkedTeam, slackUser, ...row }) => ({
      ...row, identity: !slackUser ? "missing" : linkedTeam !== teamId ? "mismatch" :
        row.id === person ? checked : "linked",
    })),
  });
}
