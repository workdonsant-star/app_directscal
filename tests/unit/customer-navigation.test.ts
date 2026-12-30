import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppShell } from "@/components/app-shell";
import { CustomerNavigation } from "@/components/customer-navigation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/inicio",
}));

it.each(["cliente", "admin"] as const)("preserva a navegação de %s sem atalhos de esteiras", role => {
  const sidebar = createElement(CustomerNavigation, {
    user: { id: "teste", name: "Ana Teste", company: "Aurora", role },
  });
  // eslint-disable-next-line react/no-children-prop -- AppShell exige children mesmo no teste isolado da barra lateral.
  const html = renderToStaticMarkup(createElement(AppShell, { sidebar, children: null }));
  expect(html).toContain('href="/inicio"');
  expect(html).toContain('href="/action-points"');
  expect(html).not.toContain("/operacoes/esteiras");
  expect(html).not.toContain("Adicionar esteira");
});
