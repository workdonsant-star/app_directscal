import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { MeetSettings } from "@/app/(app)/configuracoes/meet-settings";
import Memory from "@/app/(app)/memoria-organizacional/page";
import { profileScope } from "@/lib/data/profile-scope";
vi.mock("server-only", () => ({}));
vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));
vi.mock("@/lib/integrations/meet-store", () => {
  const query = {
    select: () => query, match: () => query, order: () => query, range: () => query,
    maybeSingle: () => ({ data: { automatic: true, ai_notes: true, failed: false, last_success: "2026-12-01T18:00:00Z" } }),
    data: [{ source: "one", started_at: "2026-12-01T18:00:00Z", minutes: 30, title: "Planejamento semanal", content: "Ana: Revisar as campanhas." }],
  };
  return { meetConfigured: () => true, meetOwner: () => ({ owner: { organization_id: "o", user_id: "u" }, email: "ana@example.org" }), meetDb: () => ({ from: () => query, rpc: () => query }) };
});
it("mostra a conexão e o conteúdo da reunião com dados fictícios", async () => {
  vi.stubEnv("GROQ_API_KEY","test");
  const html = renderToStaticMarkup(await MeetSettings({}));
  const memory = renderToStaticMarkup(await Memory({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("Início automático autorizado");
  expect(html).toContain("Sincronizar agora");
  expect(html).toContain('name="profileScope"');
  expect(html).toContain(profileScope({ id: "u", role: "cliente" }, "o"));
  expect(memory).toContain("Planejamento semanal");
  expect(memory).toContain("Concluída");
  expect(memory).not.toContain("Ana: Revisar as campanhas.");
  vi.unstubAllEnvs();
});

it("mantém o gravador local oculto sem configuração e em produção", async () => {
  async function render() {
    return renderToStaticMarkup(await Memory({ searchParams: Promise.resolve({}) }));
  }
  try {
    vi.stubEnv("NODE_ENV","development");
    vi.stubEnv("GROQ_API_KEY"," ");
    expect(await render()).not.toContain("Gravar reunião");
    vi.stubEnv("GROQ_API_KEY","test-configured");
    const local = await render();
    expect(local).toContain("Gravar reunião");
    expect(local).not.toContain("test-configured");
    vi.stubEnv("NODE_ENV","production");
    expect(await render()).not.toContain("Gravar reunião");
  } finally { vi.unstubAllEnvs(); }
});
