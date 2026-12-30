import { profileScope } from "@/lib/data/profile-scope";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { IntegrationSettings } from "./integration-settings";
import { integrationBreadcrumb, settingsSection } from "@/components/settings/settings-navigation";
import { MetaSettings } from "./meta-settings";
import { MeetSettings } from "./meet-settings";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { ProjectPreference } from "@/components/operations/project-preferences";
import { CompanySettings } from "@/components/settings/company-settings";
import { OrganizationStructureSettings } from "@/components/settings/organization-structure-settings";
import { SlackIntegrationSettings } from "@/components/settings/slack-integration-settings";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { getProfileSettingsData } from "@/lib/data/profile-data-source";
import { getOrganizationStructure } from "@/lib/data/organization-structure-data-source";
import {
  getSlackInstallationForOrganization,
  isSlackOAuthConfigured,
} from "@/lib/integrations/slack";
import {
  hasSlackScopes,
  SLACK_ACTION_POINT_SCOPES,
} from "@/lib/integrations/slack-format";

export const metadata: Metadata = {
  title: "Configurações — Directscal",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ slack?: string; meet?: string; meta?: string; conta?: string; app?: string; secao?: string }>;
}) {
  const session = await getCurrentAuthSession();

  if (!session) {
    redirect("/entrar");
  }

  if (!canManageOrganization(session.user)) {
    redirect(session.user.role === "superadmin" ? "/admin/operacao" : "/omdx");
  }

  const [profile, { slack, secao, meet, meta, conta, app }] = await Promise.all([
    getProfileSettingsData(session.user),
    searchParams,
  ]);
  const section = settingsSection(secao, slack);
  const [sectors, slackConnection] = await Promise.all([
    section === "setores" ? getOrganizationStructure(profile.organizationId) : [],
    section === "slack" ? getSlackInstallationForOrganization(profile.organizationId).catch(() => {
      console.error("[slack] installation lookup failed");
      return null;
    }) : null,
  ]);

  const companyScope = profileScope(session.user, profile.organizationId);
  return (
    <AppPage className="min-w-0 overflow-x-clip">
      <div className="flex min-w-0 w-full flex-col gap-6">
        {section === "setores" ? <OrganizationStructureSettings sectors={sectors} /> : null}
        {section === "empresa" ? (
          <>
            <AppPageHeader title="Empresa" description="Consulte os dados cadastrais e atualize as informações comerciais." />
            <CompanySettings key={companyScope} companyScope={companyScope} profile={profile} />
            <ProjectPreference mode="workday" />
          </>
        ) : null}
        {section === "integracoes" ? <IntegrationSettings key={companyScope + ":" + (app ?? "")} app={app} organizationId={profile.organizationId} /> : null}
        {section === "meta" ? <MetaSettings accountId={conta} result={meta} /> : null}
        {section === "meet" ? <MeetSettings result={meet} /> : null}
        {section === "slack" ? (
          <>
            <AppPageHeader breadcrumb={integrationBreadcrumb("Slack")} title="Slack" description="Gerencie a conexão com o workspace da empresa." />
            <SlackIntegrationSettings
              available={isSlackOAuthConfigured()}
              connection={slackConnection}
              needsReconnect={
                slackConnection !== null &&
                !hasSlackScopes(slackConnection.scope, SLACK_ACTION_POINT_SCOPES)
              }
              result={slack ?? null}
            />
          </>
        ) : null}
      </div>
    </AppPage>
  );
}
