import { redirect } from "next/navigation";
import { CompanyAgentSettings } from "./company-agent-settings";
import { squadScope } from "@/lib/data/work-pipelines";
import { getUserAccessSnapshot } from "@/lib/auth/access-snapshot";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getCurrentAuthSession } from "@/lib/auth/session";

export default async function AgentPage() {
  const session = await getCurrentAuthSession();
  if (!session || session.acquisition || session.leadershipInvitation) redirect("/entrar");
  if (!canManageOrganization(session.user)) redirect(session.user.role === "superadmin" ? "/admin" : "/inicio");
  const snapshot = await getUserAccessSnapshot(session.user.id);
  const org = snapshot?.organization;
  if (!org || !snapshot.memberships.some(member => member.organization_id === org.id && member.role === "cliente"))
    redirect("/inicio");
  const context = squadScope(org.id,session.user.id);
  return <CompanyAgentSettings key={context} context={context} companyName={org.name}
    slackConnected={snapshot.slackConnected} scope={JSON.stringify([session.user.id, session.user.company])} />;
}
