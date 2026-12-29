import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { IntegrationSettings } from "@/app/(app)/configuracoes/integration-settings";
import SettingsPage from "@/app/(app)/configuracoes/page";
import { organizationLinks, settingsSection } from "@/components/settings/settings-navigation";
import { demoStateSchema, createDemoState } from "@/lib/data/demo/demo-state";

const services = vi.hoisted(() => ({
  slack: vi.fn(),
  meet: vi.fn(),
  meta: vi.fn(),
  session: vi.fn(),
  profile: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: () => ({ get: () => ({ value: "cookie-ficticio" }) }) }));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: services.session }));
vi.mock("@/lib/data/profile-data-source", () => ({ getProfileSettingsData: services.profile }));
vi.mock("@/lib/data/organization-structure-data-source", () => ({ getOrganizationStructure: vi.fn() }));
vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));
vi.mock("@/lib/integrations/slack", () => ({
  getSlackInstallationForOrganization: services.slack, isSlackOAuthConfigured: () => true,
}));
vi.mock("@/lib/integrations/meta-session", () => ({
  metaConfigured: () => true, metaCookie: "meta", metaOwner: () => "dono", openMeta: services.meta,
}));
vi.mock("@/lib/integrations/meet-store", () => {
  const query = { select: () => query, match: () => query, maybeSingle: services.meet };
  return {
    meetConfigured: () => true, meetOwner: () => ({ owner: { user_id: "pessoa", organization_id: "empresa" } }),
    meetDb: () => ({ from: () => query }),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  services.slack.mockResolvedValue(null);
  services.meet.mockResolvedValue({ data: null });
  services.meta.mockResolvedValue(null);
});

it("oferece autorização no catálogo apenas para aplicativos implementados", async () => {
  const catalog = await IntegrationSettings({ organizationId: "empresa" });
  const html = renderToStaticMarkup(catalog);
  expect(services.slack).toHaveBeenCalledWith("empresa");
  expect(services.meta).toHaveBeenCalledWith("dono", "meta", "cookie-ficticio");
  expect(html).toContain("Conectar Slack");
  expect(html).toContain("Conectar Google Meet");
  expect(html).toContain("Conectar Meta Ads");
  expect(html.match(/Planejada/g)).toHaveLength(3);
  expect(html).not.toMatch(/Conectar (Notion|ClickUp|Google Drive)/);
  const { meta, meet, slack } = catalog.props.integrations;
  expect(renderToStaticMarkup(meta.panel)).toContain('action="/api/integrations/meta"');
  expect(renderToStaticMarkup(meet.panel)).toContain('name="profileScope"');
  expect(renderToStaticMarkup(slack.panel)).toContain('href="/api/integrations/slack/install"');
});

it("isola uma falha de consulta e sinaliza permissões pendentes sem expor a sessão", async () => {
  services.slack.mockResolvedValue({ scope: "users:read" });
  services.meet.mockRejectedValue(new Error("mensagem interna"));
  services.meta.mockResolvedValue("chave-ficticia");
  const catalog = await IntegrationSettings({ organizationId: "empresa" });
  const html = renderToStaticMarkup(catalog);
  expect(html).toContain("Gerenciar Meta Ads");
  expect(html).toContain("Revisar Slack");
  expect(html).toContain("Falha na consulta");
  expect(JSON.stringify(catalog.props)).not.toMatch(/chave-ficticia|cookie-ficticio|mensagem interna/);
});

it("preserva o acesso exclusivo do dono e a navegação de retorno", async () => {
  for (const role of ["admin", "superadmin"]) {
    services.session.mockResolvedValue({ user: { role } });
    await expect(SettingsPage({ searchParams: Promise.resolve({ secao: "integracoes" }) })).rejects.toThrow("NEXT_REDIRECT");
  }
  expect(services.profile).not.toHaveBeenCalled();
  expect(services.slack).not.toHaveBeenCalled();
  for (const section of ["meta", "meet", "slack", "integracoes", undefined]) {
    const links = organizationLinks("/configuracoes", settingsSection(section, "conectado"));
    expect(links.filter(link => link.isActive).map(link => link.title)).toEqual(["Integrações"]);
  }
});

it("a demo aceita registros antigos e só armazena as opções previstas", () => {
  const state = createDemoState();
  expect(demoStateSchema.parse(state).simulatedConnections).toBeUndefined();
  const simulatedConnections = { notion: true, clickup: false, meet: false, drive: true };
  expect(demoStateSchema.parse({ ...state, simulatedConnections }).simulatedConnections).toEqual(simulatedConnections);
  expect(demoStateSchema.safeParse({ ...state, simulatedConnections: { notion: "abc" } }).success).toBe(false);
  expect(demoStateSchema.safeParse({ ...state, simulatedConnections: { other: true } }).success).toBe(false);
});
