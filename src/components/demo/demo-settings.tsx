"use client";
import { LocalMetaSettings } from "./local-meta-ads";
import { MetaProfiles } from "./demo-meta";
import { useDemo } from "./demo-store";
import { AppTopbar } from "@/components/app-topbar";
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
 const profile = state.profile ?? demoProfile;
 return (
  <>
   <AppTopbar />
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
    ) : section === "meta" ? (
     <>
      <AppPageHeader title="Meta Ads" description={localOrigin ? "Gerencie as contas disponíveis em Ads prontos." : "Gerencie perfis e contas fictícias da demo."} />
      {localOrigin ? <LocalMetaSettings origin={localOrigin} result={result} /> : <MetaProfiles />}
     </>
    ) : section === "slack" ? (
     <>
      <AppPageHeader title="Slack" description="Consulte o estado da conexão com o workspace da empresa." />
      <SlackIntegrationSettings available={false} connection={state.slackConnected ? { teamName: "Vertex Logistics", installedAt: DEMO_DATE } : null} needsReconnect={false} result={null} />
     </>
    ) : <OrganizationStructureSettings sectors={state.sectors ?? demoSectors} />}
   </AppPage>
  </>
 );
}
