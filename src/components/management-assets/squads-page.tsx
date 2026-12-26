import { squadScope } from "@/lib/data/work-pipelines";
import { redirect } from "next/navigation";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getAccessibleOrganizationIdsForUser } from "@/lib/auth/authorization";
import { getSlackBotTokenForOrganization, listSlackWorkspaceUsers } from "@/lib/integrations/slack";
import { SharedSquads } from "./shared-squads";

async function directory(organizationId: string) {
  try {
    const installation = await getSlackBotTokenForOrganization(organizationId);
    if (!installation) return { people: [], warning: "Conecte o Slack da empresa para incluir pessoas." };
    const users = await listSlackWorkspaceUsers(installation.botToken, true);
    return {
      people: users.map(({ userId, name, position }) => ({
        id: installation.teamId + "/" + userId,
        name,
        position,
      })),
    };
  } catch {
    return {
      people: [],
      warning: "Não foi possível consultar o Slack. Recarregue a página para tentar novamente.",
    };
  }
}

export async function SquadsPage() {
  const session = await getCurrentAuthSession();
  if (!session) redirect("/entrar");
  if (!canManageOrganization(session.user) || session.acquisition || session.leadershipInvitation)
    redirect("/ativos-de-gestao");
  const { primaryOrganizationId } = await getAccessibleOrganizationIdsForUser(session.user.id);
  if (!primaryOrganizationId) redirect("/ativos-de-gestao");
  const { people, warning } = await directory(primaryOrganizationId);
  const storageKey = `symbach:squads:v1:${primaryOrganizationId}:${session.user.id}`;
  return (
    <SharedSquads
      scope={squadScope(primaryOrganizationId, session.user.id)}
      key={storageKey}
      storageKey={storageKey}
      people={people}
      warning={warning}
    />
  );
}
