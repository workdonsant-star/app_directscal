import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/app-sidebar";
import { CustomerNavigation } from "@/components/customer-navigation";
import { AppShell } from "@/components/app-shell";
import { WorkPanels } from "@/components/operations/project-conversation";
import { getWorkContext, squadScope } from "@/lib/data/work-pipelines";
import { ProfileConfirmationProvider } from "@/components/profile/profile-confirmation";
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
      <aside aria-hidden="true" className="hidden shrink-0 flex-col gap-5 bg-card px-2 md:flex md:w-12 xl:w-[236px]">
        <div className="flex h-[72px] items-center gap-2 xl:px-2">
          <Skeleton className="size-8 rounded-full" />
          <Skeleton className="hidden h-4 w-28 xl:block" />
        </div>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="mx-auto h-4 w-5 xl:mx-2 xl:w-32" />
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
        <AppShell sidebar={sidebarUser.role === "superadmin"
          ? <AppSidebar acquisitionEnabled={isFeatureAcquisitionEnabled()} user={sidebarUser} />
          : <CustomerNavigation user={sidebarUser} enabledModuleIds={accessContext.enabledModuleIds} />
        }>
          {children}
        </AppShell>
      </WorkPanels>
    </ProfileConfirmationProvider>
  );
}
