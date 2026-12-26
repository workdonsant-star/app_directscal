import type { Metadata } from "next";

import { redirect } from "next/navigation";
import { AdminAiCatalog, AdminAiProvidersWorkspace } from "@/components/admin/admin-ai-providers-workspace";
import { AppPage } from "@/components/app-page";
import { AppTopbar } from "@/components/app-topbar";
import { requireAdminPageSession } from "@/lib/data/admin-page-data";
import { adminAiCatalog, getAgentProviderOverview } from "@/lib/data/agent-provider-data-source";

export const metadata: Metadata = { title: "Motores de IA — Admin Directscal" };

export default async function AdminAiProvidersPage({
  searchParams,
}: {
  searchParams: Promise<{ conexoes?: string }>;
}) {
  const session = await requireAdminPageSession();
  if (session.token !== "authjs:" + session.user.id) redirect("/entrar");
  const connections = (await searchParams).conexoes === "1";
  return (
    <>
      <AppTopbar />
      <AppPage>
        {connections ? (
          <AdminAiProvidersWorkspace initialProviders={await getAgentProviderOverview()} />
        ) : (
          <AdminAiCatalog initial={await adminAiCatalog(session.user.id)} />
        )}
      </AppPage>
    </>
  );
}
