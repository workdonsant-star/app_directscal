import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  access: vi.fn(),
  documents: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: mocks.session }));
vi.mock("@/lib/auth/access-control", () => ({ canAccessCustomerApp: mocks.access }));
vi.mock("@/lib/data/customer-documents-data-source", () => ({ listCustomerDocumentsForUser: mocks.documents }));
vi.mock("@/components/app-topbar", () => ({ AppTopbar: () => null }));

import ReportsPage from "@/app/(app)/relatorios/page";

describe("relatórios de uma conta nova", () => {
  it("mostra o estado vazio sem acrescentar um relatório fictício", async () => {
    mocks.session.mockResolvedValue({ user: { id: "novo-cliente", role: "cliente" } });
    mocks.access.mockReturnValue(true);
    mocks.documents.mockResolvedValue([]);

    const html = renderToStaticMarkup(await ReportsPage());

    expect(html).toContain("Nenhum diagnóstico disponível");
    expect(html).not.toContain("Acme");
    expect(mocks.documents).toHaveBeenCalledWith("novo-cliente", "report");
    expect(html).not.toContain("href=");
  });
});
