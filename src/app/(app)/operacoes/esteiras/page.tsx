import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPublicAppUrl } from "@/lib/env";
import { AppPage } from "@/components/app-page";
import { WorkWorkspace } from "@/components/operations/workspace";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";

export const metadata: Metadata = { title: "Esteiras" };

export default async function PipelinesPage() {
  const context = await getCurrentAppAccessContext();
  if (!context) redirect("/entrar");
  if (context.session.user.role === "superadmin") redirect("/admin/empresas");
  const localOrigin = context.session.user.role==="cliente" && process.env.NODE_ENV==="development" &&
    process.env.META_APP_ID && process.env.META_APP_SECRET && ["localhost","127.0.0.1"].includes(new URL(getPublicAppUrl()).hostname)
    ? new URL(getPublicAppUrl()).origin : undefined;
  return <AppPage className="min-w-0"><WorkWorkspace localOrigin={localOrigin} key={context.session.user.id} /></AppPage>;
}
