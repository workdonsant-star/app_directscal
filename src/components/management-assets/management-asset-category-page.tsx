import { LocalNomenclature } from "./nomenclature-editor";
import { notFound, redirect } from "next/navigation";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ManagementAssetsLibrary } from "@/components/management-assets/management-assets-library";
import { ManagementAssetCategoryTabs } from "@/components/management-assets/management-asset-navigation";
import { canManageOrganization } from "@/lib/auth/access-control";
import { canAccessCustomerApp } from "@/lib/auth/access-control";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { getManagementAssetsInCategory, normalizeManagementAssetCategory } from "@/lib/data/management-asset-categories";
import { getPublishedManagementAssetLibraryData } from "@/lib/data/management-assets-data-source";

export async function ManagementAssetCategoryPage({ categoryKey, standaloneTitle }: { categoryKey?: string; standaloneTitle?: string }) {
  const session = await getCurrentAuthSession();
  if (!session) redirect("/entrar");
  if (!canAccessCustomerApp(session.user)) redirect("/admin/operacao");
  const { assets, files, folders, preferences, organizationId } = await getPublishedManagementAssetLibraryData();
  const folder = folders.find(item => standaloneTitle
    ? normalizeManagementAssetCategory(item.title) === normalizeManagementAssetCategory(standaloneTitle)
    : item.key === categoryKey);
  if (categoryKey && !folder) notFound();
  const canEdit = canManageOrganization(session.user) && !session.acquisition && !session.leadershipInvitation;
  const showNomenclatureEditor = standaloneTitle === "Nomenclaturas" && canEdit && organizationId;
  const published = folder ? getManagementAssetsInCategory(assets, folder.key, folders) : standaloneTitle ? [] : assets;
  const documents = folder ? files.filter(file => (folders.find(entry => entry.key === file.categoryKey)?.key ?? "sem categoria") === folder.key) : standaloneTitle ? [] : files;
  const library = <ManagementAssetsLibrary key={folder?.key ?? "all"} assets={published} files={documents} categoryFilter={false} showCategory={!folder && !standaloneTitle} folders={folders} canEdit={canEdit} />;
  return (
    <>
      <AppPage>
        <section className="space-y-6">
          <AppPageHeader variant="cover" leading={<SidebarTrigger className="mb-4 md:hidden" />} className="bg-linear-to-b from-muted/75 to-background" title={standaloneTitle ?? "Ativos de gestão"} description={standaloneTitle ? "Consulte os padrões de nomenclatura da empresa." : "Consulte os ativos da empresa organizados por categoria."} />
          {showNomenclatureEditor && (
            <LocalNomenclature key={organizationId} storageKey={`symbach:names:${organizationId}:${session.user.id}`} />
          )}
          {standaloneTitle ? (!showNomenclatureEditor || published.length > 0 || documents.length > 0) && library : (
            <ManagementAssetCategoryTabs key={JSON.stringify(preferences)} folders={folders} initialPreferences={preferences} activeCategoryKey={folder?.key} canManage={canEdit}>
              {library}
            </ManagementAssetCategoryTabs>
          )}
        </section>
      </AppPage>
    </>
  );
}
