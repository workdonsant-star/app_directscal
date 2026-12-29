"use client";

import { AppPageHeader } from "@/components/app-page-header";
import { AdminCompanyTabs } from "@/components/admin/admin-company-tabs";
import { CustomerDocumentsWorkspace } from "@/components/admin/customer-documents-workspace";
import { AppPage } from "@/components/app-page";
import type { AdminManagementAssetListItem } from "@/lib/contracts";
import type { CustomerDocument } from "@/lib/contracts/customer-documents";
import type { ManagementAssetCategoryFolder } from "@/lib/data/management-asset-categories";

export function CompanyFilesWorkspace({ company, assets, documents, folders, showActionPoints = false, actionsInTabs = false }: {
  company: { id: string; name: string };
  assets: AdminManagementAssetListItem[];
  documents: CustomerDocument[];
  folders: ManagementAssetCategoryFolder[];
  showActionPoints?: boolean;
  actionsInTabs?: boolean;
}) {
  return <>
    <AppPage>
      <div className="flex w-full flex-col gap-8">
        <AppPageHeader title={company.name} breadcrumb={[{ label: "Empresas", href: "/admin/empresas" }, { label: company.name }]} />
        {actionsInTabs ? null : <AdminCompanyTabs companyId={company.id} active="assets" hasOrganization showActionPoints={showActionPoints} showReport />}
        <CustomerDocumentsWorkspace companyId={company.id} initialDocuments={documents} initialFolders={folders} assets={assets} renderTabs={actionsInTabs ? actions => <AdminCompanyTabs companyId={company.id} active="assets" hasOrganization showActionPoints={showActionPoints} showReport actions={actions} /> : undefined} />
      </div>
    </AppPage>
  </>;
}
