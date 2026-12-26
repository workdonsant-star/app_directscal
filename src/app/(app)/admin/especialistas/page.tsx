import { getSpecialists } from "@/lib/data/person-profiles-data-source";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentAuthSession } from "@/lib/auth/session";

import { AdminSpecialistsWorkspace } from "@/components/admin/admin-specialists-workspace";
import { AppPage } from "@/components/app-page";
import { AppTopbar } from "@/components/app-topbar";

export const metadata: Metadata = {
  title: "Especialistas — Admin Directscal",
};

export default async function AdminSpecialistsPage() {
  await connection();
  const session = await getCurrentAuthSession();
  if (!session || session.acquisition || session.leadershipInvitation) redirect("/entrar");
  if (session.user.role !== "superadmin") redirect("/omdx");
  const specialists = (await getSpecialists()).filter((item) => !item.deleted);
  return (
    <>
      <AppTopbar />
      <AppPage>
        <AdminSpecialistsWorkspace initialSpecialists={specialists} />
      </AppPage>
    </>
  );
}
