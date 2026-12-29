import { getCurrentAuthSession } from "@/lib/auth/session";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getPublishedManagementAssetFolders } from "@/lib/data/management-assets-data-source";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { ManagementAssetsLibrary } from "@/components/management-assets/management-assets-library";
import { getManagementAssetsByType } from "@/lib/data/management-assets-data-source";
import type { ManagementAssetType } from "@/lib/types";

export async function ManagementAssetsPage({
  categoryFilter,
  description,
  title,
  type,
}: {
  categoryFilter: boolean;
  description: string;
  title: string;
  type: ManagementAssetType;
}) {
  const [assets, folders, session] = await Promise.all([getManagementAssetsByType(type), getPublishedManagementAssetFolders(), getCurrentAuthSession()]);

  return (
    <AppPage>
      <section aria-labelledby="management-assets-title" className="space-y-6">
        <AppPageHeader variant="cover" title={title} titleId="management-assets-title" description={description} />

        <ManagementAssetsLibrary
          assets={assets}
          folders={folders}
          canEdit={!!session && canManageOrganization(session.user) && !session.acquisition && !session.leadershipInvitation}
          categoryFilter={categoryFilter}
        />
      </section>
    </AppPage>
  );
}
