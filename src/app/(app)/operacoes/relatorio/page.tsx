import { redirect } from "next/navigation";
import { AppPage } from "@/components/app-page";
import { ManagementDigest } from "@/components/reports/management-digest";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";

export const metadata = { title: "Relatório gerencial · Symbach" };

export default async function DigestPage() {
  const context = await getCurrentAppAccessContext();
  if (!context) redirect("/entrar");
  if (context.session.user.role !== "cliente") redirect("/inicio");
  return <AppPage><ManagementDigest key={context.session.user.id} /></AppPage>;
}
