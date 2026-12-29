"use client";
import { LocalMetaSettings } from "./local-meta-ads";
import { MetaProfiles } from "./demo-meta";
import { DemoIntegrations } from "./demo-integrations";
import { integrationBreadcrumb, settingsSection } from "@/components/settings/settings-navigation";
import { useDemo } from "./demo-store";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { CompanySettings } from "@/components/settings/company-settings";
import { OrganizationStructureSettings } from "@/components/settings/organization-structure-settings";
import { SlackIntegrationSettings } from "@/components/settings/slack-integration-settings";
import { ProfileSettings } from "@/components/profile/profile-settings";
import { demoProfile, demoSectors } from "@/lib/data/demo/demo-workspaces";
import { DEMO_DATE } from "@/lib/data/demo/demo-data";
export function DemoSettings({ section, personal = false, localOrigin, result }: { localOrigin?: string; result?: string; section?: string; personal?: boolean }) {
 const { state } = useDemo();
 const current = settingsSection(section);
 const integrations = current !== "setores" && current !== "empresa";
 const profile = state.profile ?? demoProfile;
 return (
  <>
   <AppPage className="min-w-0 gap-6 overflow-x-clip">
    {personal ? (
     <>
      <AppPageHeader title="Perfil" description="Edite seu nome e sua foto de perfil." />
      <ProfileSettings profile={profile} passwordEnabled={false} />
     </>
    ) : section === "empresa" ? (
     <>
      <AppPageHeader title="Empresa" description="Consulte os dados cadastrais e atualize as informações comerciais." />
      <CompanySettings profile={profile} />
     </>
    ) : integrations && state.previewPersonId ? (
     <AppPageHeader title="Integrações" description="Área restrita ao dono da empresa. Saia da prévia para continuar." />
    ) : current === "meta" ? (
     <>
      <AppPageHeader breadcrumb={integrationBreadcrumb("Meta Ads")} title="Meta Ads" description={localOrigin ? "Gerencie as contas disponíveis em Ads prontos." : "Gerencie perfis e contas fictícias da demo."} />
      {localOrigin ? <LocalMetaSettings origin={localOrigin} result={result} /> : <MetaProfiles />}
     </>
    ) : current === "slack" && state.slackConnected ? (
     <>
      <AppPageHeader breadcrumb={integrationBreadcrumb("Slack")} title="Slack" description="Consulte o estado da conexão com o workspace da empresa." />
      <SlackIntegrationSettings available={false} connection={{ teamName: "Vertex Logistics", installedAt: DEMO_DATE }} needsReconnect={false} result={null} />
     </>
    ) : integrations ? (
     <DemoIntegrations localOrigin={localOrigin} />
    ) : <OrganizationStructureSettings sectors={state.sectors ?? demoSectors} />}
   </AppPage>
  </>
 );
}
