import type { Metadata } from "next";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { SupportQueue } from "@/components/admin/project-support";
import { supportOperator } from "@/lib/data/project-support";

export const metadata: Metadata = { title: "Central de Qualidade" };
export default async function QualityPage() {
  const access = await supportOperator().catch(() => null);
  return <AppPage>
    <AppPageHeader title="Central de Qualidade" variant="cover" description="Reportes sobre ações dos agentes. Horário de Brasília." />
    {access ? <SupportQueue key={access.scope} scope={access.scope} /> : <p role="alert">Acesso restrito ao suporte da DirectScal.</p>}
  </AppPage>;
}
