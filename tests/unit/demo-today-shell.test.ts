import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DemoShell } from "@/components/demo/demo-shell";
import { DemoOverview } from "@/components/demo/demo-overview";

const route = vi.hoisted(() => ({ path: "/demo", query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(route.query),
  usePathname: () => route.path,
}));

it("monta a navegação da demo com as esteiras e preserva Analytics", () => {
  function render(query = "") {
    route.query = query;
    return renderToStaticMarkup(createElement(DemoShell, null, createElement(DemoOverview)));
  }
  const html = render();
  expect(html).not.toContain("Buscar ou pedir");
  expect(html).toContain("Sua vez");
  expect(html).toContain("/demo/operacoes/esteiras/copywriting");
  expect(html).toContain("Combinados por oferta");
  expect(html).not.toContain("Visão do fundador");
  expect(html).not.toContain("Hoje, versão 2");
  expect(render("painel=hoje-2")).toContain("Combinados por oferta");
  expect(render("iniciativa=leva3")).toContain("Combinados por oferta");
  const portfolio = render("iniciativa=m2");
  expect(portfolio).toContain("Ofertas de hoje");
  expect(portfolio).not.toContain("Visão do fundador");
  const analytics = render("painel=analytics");
  expect(analytics).toContain("Rotinas e ativos");
  expect(analytics).toContain("Pessoas");
  expect(analytics).not.toContain("Combinados por oferta");
  expect(analytics).not.toContain("Todas as 23 ofertas");
});
