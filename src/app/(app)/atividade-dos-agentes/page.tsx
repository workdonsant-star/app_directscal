import type { Metadata } from "next";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { MyProtocols } from "@/components/operations/project-report-action";
import { AgentActivity } from "@/components/operations/project-activity";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";

export const metadata: Metadata = { title: "Atividade dos agentes" };

export default async function ActivityPage() {
  const context = await getWorkContext().catch(error => {
    if (error instanceof WorkError) return null;
    throw error;
  });
  return <AppPage>
    <AppPageHeader variant="cover" title="Atividade dos agentes" description="Histórico da empresa em horário de Brasília."
      actions={context && <MyProtocols scope={squadScope(context.p_org, context.p_actor)} />} />
    {context ? <AgentActivity scope={squadScope(context.p_org, context.p_actor)} /> :
      <p role="alert">Atividade indisponível nesta sessão.</p>}
  </AppPage>;
}
