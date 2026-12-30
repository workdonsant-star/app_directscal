import { integrationApps } from "@/components/settings/integration-apps";
import { cookies } from "next/headers";
import { IntegrationCatalog, type Integrations } from "@/components/settings/integration-catalog";
import { buttonVariants } from "@/components/ui/button";
import { metaConfigured, metaCookie, metaOwner, openMeta } from "@/lib/integrations/meta-session";
import { getSlackInstallationForOrganization, isSlackOAuthConfigured } from "@/lib/integrations/slack";
import { hasSlackScopes, SLACK_ACTION_POINT_SCOPES } from "@/lib/integrations/slack-format";
import { meetIntegration } from "./meet-settings";
import { MetaConnect } from "./meta-settings";

async function metaIntegration(): Promise<Integrations["meta"]> {
  const href = "/configuracoes?secao=meta";
  if (!metaConfigured()) return { status: "unavailable", href };
  const owner = await metaOwner();
  if (!owner) return { status: "unavailable", href };
  const stored = (await cookies()).get(metaCookie)?.value;
  return await openMeta(owner, metaCookie, stored)
    ? { status: "connected", href }
    : { status: "available", panel: <MetaConnect /> };
}

async function slackIntegration(organizationId: string): Promise<Integrations["slack"]> {
  const href = "/configuracoes?secao=slack";
  const installation = await getSlackInstallationForOrganization(organizationId);
  if (installation) {
    const valid = hasSlackScopes(installation.scope, SLACK_ACTION_POINT_SCOPES);
    return { status: valid ? "connected" : "attention", href };
  }
  if (!isSlackOAuthConfigured()) return { status: "unavailable", href };
  return {
    status: "available",
    panel: (
      <div className="space-y-4 text-sm">
        <p>Escolha o workspace da empresa e confira as permissões solicitadas pelo Symbach no Slack.</p>
        <a className={buttonVariants()} href="/api/integrations/slack/install">Conectar Slack</a>
      </div>
    ),
  };
}

export async function IntegrationSettings({ organizationId, app }: { organizationId: string; app?: string }) {
  const [meta, slack, meet] = await Promise.all([
    metaIntegration().catch(() => ({ status: "error" as const, href: "/configuracoes?secao=meta" })),
    slackIntegration(organizationId).catch(() => {
      console.error("[slack] installation lookup failed");
      return { status: "error" as const, href: "/configuracoes?secao=slack" };
    }),
    meetIntegration().catch(() => ({ status: "error" as const, href: "/configuracoes?secao=meet" })),
  ]);

  return <IntegrationCatalog
    initialQuery={integrationApps.find(entry => entry.id === app)?.name}
    description="Conecte os aplicativos da empresa e gerencie os acessos do Symbach."
    integrations={{
      meta, slack, meet,
      clickup: { status: "planned" },
      notion: { status: "planned" },
      drive: { status: "planned" },
    }}
  />;
}
