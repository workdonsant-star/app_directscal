import { notFound } from "next/navigation";

import { AppPage } from "@/components/app-page";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ManagementAssetEditableReader } from "@/components/management-assets/management-asset-editable-reader";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { canAccessCustomerApp, canManageOrganization } from "@/lib/auth/access-control";
import type { ManagementAssetType } from "@/lib/contracts";
import { getManagementAssetDocument, getPublishedManagementAssetFolders } from "@/lib/data/management-assets-data-source";
import { getOrganizationStructure } from "@/lib/data/organization-structure-data-source";
import { getManagementAssetCategoryFolder, normalizeManagementAssetCategory } from "@/lib/data/management-asset-categories";

export async function ManagementAssetReaderPage({
  id,
  type,
}: {
  id: string;
  libraryLabel: string;
  type: ManagementAssetType;
}) {
  const asset = await getManagementAssetDocument(type, id);

  if (!asset) {
    notFound();
  }
  const [folders, session, sectors] = await Promise.all([
    getPublishedManagementAssetFolders(),
    getCurrentAuthSession(),
    getOrganizationStructure(asset.organizationId).catch(() => []),
  ]);
  const ownerMatches = sectors.filter(sector => sector.leader.name === asset.operationalOwner);
  const operationalOwnerAvatarUrl = ownerMatches.length === 1 ? ownerMatches[0].leader.avatarUrl ?? undefined : undefined;
  const folder = folders.find(item => normalizeManagementAssetCategory(item.title) === normalizeManagementAssetCategory(asset.category)) ?? getManagementAssetCategoryFolder(asset.category);
  const canEdit = !!session && canManageOrganization(session.user) && !session.acquisition && !session.leadershipInvitation;

  return (
    <>
      <AppPage className="min-w-0">
        <ManagementAssetEditableReader cover={{
          breadcrumb:[{ label: folder.title, href: folder.href }, { label: asset.title }],
          controls:<SidebarTrigger className="md:hidden" />,
        }} asset={{ ...asset, operationalOwnerAvatarUrl }} canEdit={canEdit} chatUser={session && canAccessCustomerApp(session.user) ? { id: session.user.id, name: session.user.name, avatar: session.user.avatarUrl ?? undefined } : undefined} />
      </AppPage>
    </>
  );
}
