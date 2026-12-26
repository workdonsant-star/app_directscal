import { redirect } from "next/navigation";
import { MethodLibrary } from "@/components/admin/method-library";
import { AppPage } from "@/components/app-page";
import { requireAdminPageSession } from "@/lib/data/admin-page-data";
import { loadMethods } from "@/lib/data/method-catalog";

export const metadata = { title: "Metodologia · Symbach" };

export default async function MethodPage() {
  const session = await requireAdminPageSession();
  if (session.token !== "authjs:" + session.user.id) redirect("/entrar");
  const catalog = await loadMethods(session.user.id);
  return <AppPage><MethodLibrary initial={catalog} /></AppPage>;
}
