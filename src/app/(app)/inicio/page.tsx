import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AppPage } from "@/components/app-page";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { WorkPerformance } from "@/components/operations/performance";
import { OperationsOverview } from "@/components/operations-overview";
import { canAccessCustomerApp } from "@/lib/auth/access-control";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";
import type { AuthSession } from "@/lib/contracts";
import { getActionPointExecution } from "@/lib/data/action-point-execution-data-source";
import { getCustomerCompanyActionPoints } from "@/lib/data/customer-company-action-points";
import { getCustomerRoutineRecords } from "@/lib/data/customer-routine-records";
import { buildManualActionPointsBoard } from "@/lib/data/manual-action-points-board";
import { getProcessUsageOverview } from "@/lib/data/process-usage-data-source";
import { buildPublishedActionPointsBoard } from "@/lib/data/published-action-points-board";
import { getPublishedActionPointsWorkspace } from "@/lib/data/published-action-points";

export const metadata: Metadata = { title: "Visão geral" };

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

export default async function OverviewPage() {
  const accessContext = await getCurrentAppAccessContext();
  if (!accessContext) redirect("/entrar");
  const { session } = accessContext;
  if (!canAccessCustomerApp(session.user)) redirect("/admin/empresas");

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
  const firstName = session.user.name.trim().split(/\s+/)[0];

  return (
    <AppPage>
      <OperationsOverview
        greeting={firstName ? `Olá, ${firstName}` : "Olá"}
        board={board}
        usage={usage}
        routinesHref="/action-points"
        coverControls={<SidebarTrigger className="mb-2 md:hidden" aria-label="Abrir navegação" />}
      >
        {accessContext.access?.primaryOrganizationId && (
          <WorkPerformance key={session.user.id + accessContext.access.primaryOrganizationId} />
        )}
      </OperationsOverview>
    </AppPage>
  );
}
