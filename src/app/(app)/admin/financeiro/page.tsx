import type { Metadata } from "next";

import { CashWorkspace } from "@/components/admin/finance/cash-workspace";
import { AppPage } from "@/components/app-page";
import { AppTopbar } from "@/components/app-topbar";
import { requireAdminPageSession } from "@/lib/data/admin-page-data";

export const metadata: Metadata = { title: "Caixa da DSC" };

export default async function FinancePage() {
  const { user } = await requireAdminPageSession();

  return (
    <>
      <AppTopbar />
      <AppPage>
        <CashWorkspace key={user.id} scope={user.id} />
      </AppPage>
    </>
  );
}
