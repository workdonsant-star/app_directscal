import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/app-sidebar";
import { SidebarTools } from "@/components/sidebar-tools";
import { ProjectPreference } from "@/components/operations/project-preferences";
import { AppShell } from "@/components/app-shell";
import { ProjectConversation, ProjectConversationButton, ProjectNavigation, WorkPanels } from "@/components/operations/project-conversation";
import { getWorkContext, squadScope } from "@/lib/data/work-pipelines";
import { ProfileConfirmationProvider } from "@/components/profile/profile-confirmation";
import { SymbachLogo } from "@/components/symbach-logo";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";
import { getClientOnboardingForUser } from "@/lib/data/client-onboarding-data-source";
import { profileScope } from "@/lib/data/profile-scope";
import { isFeatureAcquisitionEnabled } from "@/lib/env";
import { Skeleton } from "@/components/ui/skeleton";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AppShellFallback />}>
      <AuthenticatedAppLayout>{children}</AuthenticatedAppLayout>
    </Suspense>
  );
}

function AppShellFallback() {
  return (
    <div role="status" aria-label="Carregando aplicativo" className="flex h-svh overflow-hidden bg-background">
      <aside aria-hidden="true" className="dark hidden shrink-0 flex-col gap-5 bg-sidebar md:flex md:w-12 xl:w-64">
        <div className="flex h-20 items-center justify-center xl:justify-start xl:px-5">
          <div className="xl:hidden"><SymbachLogo compact /></div>
          <div className="hidden xl:block"><SymbachLogo /></div>
        </div>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex items-center justify-center gap-3 xl:justify-start xl:px-5">
            <Skeleton className="size-6 rounded-md" />
            <Skeleton className="hidden h-4 w-28 xl:block" />
          </div>
        ))}
      </aside>
      <div aria-hidden="true" className="min-w-0 flex-1">
        <div className="px-6 pt-[22px] lg:px-10">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="mt-3 h-4 w-96 max-w-full" />
          <div className="mt-10 grid gap-4 xl:grid-cols-2">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const accessContext = await getCurrentAppAccessContext();

  if (!accessContext) {
    redirect("/entrar");
  }

  if (accessContext.session.user.role === "cliente") {
    const onboarding = await getClientOnboardingForUser(accessContext.session.user.id);
    if (onboarding && onboarding.requiresOnboarding) redirect("/onboarding");
  }

  const sidebarUser = accessContext.session.user;
  const scope = profileScope(sidebarUser);
  const work = await getWorkContext().catch(() => null);
  const agentScope = work ? squadScope(work.p_org, work.p_actor) : null;

  return (
    <ProfileConfirmationProvider key={scope} scope={scope} name={sidebarUser.name} avatarUrl={sidebarUser.avatarUrl ?? null}>
      <WorkPanels key={agentScope} scope={agentScope}>
        <AppShell panel={agentScope && <ProjectConversation />} sidebar={(
          <AppSidebar
            acquisitionEnabled={isFeatureAcquisitionEnabled()}
            enabledModuleIds={accessContext.enabledModuleIds}
            user={sidebarUser}
            headerTools={<SidebarTools>{agentScope && <ProjectPreference mode="quiet" />}</SidebarTools>}
            homeNavigation={agentScope && <ProjectNavigation />}
            workspaceAction={agentScope && <ProjectConversationButton />}
          />
        )}>
          {children}
        </AppShell>
      </WorkPanels>
    </ProfileConfirmationProvider>
  );
}
