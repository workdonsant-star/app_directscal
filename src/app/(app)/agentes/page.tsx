import { redirect } from "next/navigation";
import { CompanyAgentSettings } from "./company-agent-settings";
import { squadScope } from "@/lib/data/work-pipelines";
import { getUserAccessSnapshot } from "@/lib/auth/access-snapshot";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getCurrentAuthSession } from "@/lib/auth/session";

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ agente?: string | string[] }> }) {
  const session = await getCurrentAuthSession();
  if (!session || session.acquisition || session.leadershipInvitation) redirect("/entrar");
  if (!canManageOrganization(session.user)) redirect(session.user.role === "superadmin" ? "/admin" : "/inicio");
  const org = (await getUserAccessSnapshot(session.user.id))?.organization;
  if (!org) redirect("/inicio");
  const context = squadScope(org.id,session.user.id);
  return <CompanyAgentSettings key={context} context={context} selected={(await searchParams).agente} scope={JSON.stringify([session.user.id, session.user.company])} />;
}
