import { SavedProcesses } from "@/components/management-assets/saved-processes";
import { squadScope } from "@/lib/data/work-pipelines";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getAccessibleOrganizationIdsForUser } from "@/lib/auth/authorization";
import { SquadsPage } from "@/components/management-assets/squads-page";
import { notFound, redirect } from "next/navigation";
import { ManagementAssetCategoryPage } from "@/components/management-assets/management-asset-category-page";
import { managementAssetDefaultCategories } from "@/lib/data/management-asset-categories";

export default async function ManagementAreaPage({ params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  if (area === "processos") {
    const session = await getCurrentAuthSession();
    if (!session) redirect("/entrar");
    if (!canManageOrganization(session.user) || session.acquisition || session.leadershipInvitation)
      redirect("/ativos-de-gestao");
    const { primaryOrganizationId } = await getAccessibleOrganizationIdsForUser(session.user.id);
    if (!primaryOrganizationId) redirect("/ativos-de-gestao");
    const scope = squadScope(primaryOrganizationId, session.user.id);
    return <SavedProcesses key={scope} scope={scope} />;
  }
  if (area === "squads") return <SquadsPage />;
  if (area === "nomenclaturas") return <ManagementAssetCategoryPage standaloneTitle="Nomenclaturas" />;
  const folder = managementAssetDefaultCategories.find(item => item.href === `/ativos-de-gestao/${area}`);
  if (!folder) notFound();
  return <ManagementAssetCategoryPage categoryKey={folder.key} />;
}
