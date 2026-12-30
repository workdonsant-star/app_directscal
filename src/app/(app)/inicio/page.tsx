import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AppPageHeader } from "@/components/app-page-header";
import { AppPage } from "@/components/app-page";
import { WorkPerformance } from "@/components/operations/performance";
import { TeamToday } from "@/components/operations/project-team";
import { LeaderToday } from "@/components/operations/project-today";
import { OperationsOverview } from "@/components/operations-overview";
import { canAccessCustomerApp } from "@/lib/auth/access-control";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";
import type { AuthSession } from "@/lib/contracts";
import { getActionPointExecution } from "@/lib/data/action-point-execution-data-source";
import { getCustomerCompanyActionPoints } from "@/lib/data/customer-company-action-points";
import { getCustomerRoutineRecords } from "@/lib/data/customer-routine-records";
import { buildManualActionPointsBoard } from "@/lib/data/manual-action-points-board";
import { getProcessUsageOverview } from "@/lib/data/process-usage-data-source";
import { readProjectToday, readTeamWork } from "@/lib/data/project-today";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { buildPublishedActionPointsBoard } from "@/lib/data/published-action-points-board";
import { getPublishedActionPointsWorkspace } from "@/lib/data/published-action-points";

export const metadata: Metadata = { title: "Hoje" };

async function loadRoutineBoard(session: AuthSession) {
  const [{ workspace, organizationId }, manual] = await Promise.all([
    getPublishedActionPointsWorkspace(),
    getCustomerCompanyActionPoints(session),
  ]);
  const [execution, records] = workspace.source && organizationId
    ? await Promise.all([
        getActionPointExecution({ diagnosticId: workspace.source.diagnosticId, organizationId }),
        getCustomerRoutineRecords(session, organizationId, workspace.source.diagnosticId),
      ])
    : [{ assignments: [] }, []];
  const publishedBoard = buildPublishedActionPointsBoard(workspace, execution.assignments, records);
  const manualBoard = buildManualActionPointsBoard(manual);

  return {
    ...publishedBoard,
    company: publishedBoard.company || manualBoard.company,
    categories: [...publishedBoard.categories, ...manualBoard.categories],
  };
}

async function loadToday(actor: string, organization: string | null | undefined, personal: boolean, firstName: string) {
  if (!organization) return;
  try {
    const context = await getWorkContext();
    if (context.p_org !== organization || context.p_actor !== actor) return;
    const data = personal ? await readTeamWork(context) : await readProjectToday(context).catch(error => {
      if (error instanceof WorkError && error.status === 403) return readTeamWork(context);
      throw error;
    });
    const scope = squadScope(organization, actor);
    const date = new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, dateStyle: "full" }).format(new Date(data.readAt));
    if ("tasks" in data) return <>
      <AppPageHeader title={personal ? "Seu trabalho" : "Hoje"} description={date} />
      <TeamToday key={scope} initial={data} scope={scope} />
    </>;
    return <LeaderToday key={scope} initial={data} scope={scope} date={date} firstName={firstName} />;
  } catch (error) {
    if (!(error instanceof WorkError && [401, 403].includes(error.status))) console.error("[inicio] today unavailable");
  }
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ painel?: string }> }) {
  const accessContext = await getCurrentAppAccessContext();
  if (!accessContext) redirect("/entrar");
  const { session } = accessContext;
  if (!canAccessCustomerApp(session.user)) redirect("/admin/empresas");

  const firstName = session.user.name.trim().split(/\s+/)[0];
  const { painel } = await searchParams;
  const analytics = painel === "analytics";
  if (!analytics) {
    const today = await loadToday(session.user.id, accessContext.access?.primaryOrganizationId, painel === "trabalho", firstName);
    if (today) return <AppPage>{today}</AppPage>;
  }
  const [board, usage] = await Promise.all([
    loadRoutineBoard(session).catch(() => {
      console.error("[inicio] routines unavailable");
      return null;
    }),
    getProcessUsageOverview().catch(() => {
      console.error("[inicio] asset usage unavailable");
      return null;
    }),
  ]);

  return (
    <AppPage>
      <OperationsOverview
        greeting={analytics ? "Analytics" : "Hoje"}
        firstName={analytics ? undefined : firstName}
        board={board}
        usage={usage}
        routinesHref="/action-points"
      >
        {analytics && accessContext.access?.primaryOrganizationId && (
          <WorkPerformance key={session.user.id + accessContext.access.primaryOrganizationId} />
        )}
      </OperationsOverview>
    </AppPage>
  );
}
