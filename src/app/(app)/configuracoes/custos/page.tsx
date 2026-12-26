import { redirect } from "next/navigation";
import { AppPage } from "@/components/app-page";
import { CostWorkspace } from "@/components/operations/cost-workspace";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";

export const metadata = { title: "Custos e produtividade · Symbach" };

export default async function CostsPage() {
  const context = await getCurrentAppAccessContext();
  if (!context) redirect("/entrar");
  if (context.session.user.role !== "cliente") redirect("/inicio");
  return <AppPage><CostWorkspace key={context.session.user.id} /></AppPage>;
}
