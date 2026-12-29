import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";
import { monthCapacity, monthTotals, postponement } from "@/components/demo/today-schedule-data";
import { AgentActivity, AgentAutonomy } from "@/components/demo/agent-overview";
import { Today } from "@/components/demo/today";
import { TodayProvider } from "@/components/demo/today-context";
import { initiatives, production, todayScenario, todaySummary } from "@/components/demo/today-data";

const preview = vi.hoisted(() => ({ drTaskStatuses: {} as Record<string, DemoDrStatus>, previewPersonId: "", profile: { name: "Hugo Santos" } }));
vi.mock("@/components/demo/demo-store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/components/demo/demo-store")>(),
  useDemo: () => ({ state: preview }),
}));

function render(person = "", selected: string | null = null, work = false) {
  preview.previewPersonId = person;
  return renderToStaticMarkup(createElement(TodayProvider, null, createElement(Today, { selected, work })));
}

it("confere volume, indicadores e filtro por oferta", () => {
  expect(initiatives).toHaveLength(37);
  expect(new Set(initiatives.map(row => row.offer))).toEqual(new Set(Object.keys(production)));
  expect(Object.keys(production)).toHaveLength(23);
  expect(todaySummary(initiatives)).toEqual({ finished: 17, late: 3, running: 17, due: 21 });
  const all = render();
  expect(all).toContain("Todas as 23 ofertas");
  expect(all).toContain("Olá, Hugo</h1>");
  expect(all).not.toContain("Quinta, 17 de dezembro");
  expect(all).toContain("81%");
  expect(all).not.toContain("Decisões");
  expect(render("demo-camila")).not.toContain("Decisões de hoje");
  expect(all).toContain("Em dia</dt>");
  expect(all).toContain("Em atraso</dt>");
  expect(all).toContain("20 iniciativas em curso");
  expect(all).toContain('aria-label="Ofertas de hoje"');
  expect(all).toContain('data-variant="operational"');
  expect(all.match(/aria-expanded="false"[^>]*class="flex items-center gap-1.5 text-left font-medium"/g)).toHaveLength(23);
  expect(all).toContain("O que o Symbach resolveu hoje");
  for (const removed of ["Próximas entregas", "Suas prioridades", "Pergunte ao Symbach", "Em acompanhamento"])
    expect(all).not.toContain(removed);
  const filtered = render("", "vsl");
  expect(filtered).toContain("Atlas Essencial");
  expect(filtered).toContain("100%");
  expect(filtered).not.toContain("Horizonte Pro");
  const finished = render("", "leva4");
  expect(finished).toContain("Leva 4 de criativos");
  expect(finished).toContain("O que vem agora");
});

it("mostra os três indicadores antes da tabela do dono", () => {
  const page = render();
  const order = ["Produção de dezembro", "Taxa de conclusão", "Iniciativas em curso", "Ofertas de hoje", "O que o Symbach resolveu hoje"]
    .map(label => page.indexOf(label));
  expect(order.every(index => index >= 0)).toBe(true);
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

it("mantém a tabela do time com a etapa de Ofertas", () => {
  const row = (html: string, name: string) => html.split("</tr>").find((line) => line.includes('aria-label="' + name + '"'));
  const table = render("demo-camila");
  expect(table).toContain('data-variant="operational"');
  expect(table).not.toContain("Sem etapa");
  expect(table).not.toContain("Próximas entregas");
  expect(row(table, "Atlas Essencial")).toContain("Em produção");
  expect(row(table, "Horizonte Pro")).toContain("Em teste");
  expect(render("demo-diego", "leva3")).toContain('Vídeo<span class="sr-only"> em atraso');
  try {
    preview.drTaskStatuses.t20 = "Ajuste";
    expect(row(render("demo-camila"), "Horizonte Pro")).toContain("Pausada");
  } finally {
    delete preview.drTaskStatuses.t20;
  }
});

it("isola a prévia e mostra a entrega do time ao gestor", () => {
  expect(render("external")).not.toContain("Atlas Essencial");
  const camila = render("demo-camila");
  expect(camila).toContain("Olá, Camila</h1>");
  expect(camila).toContain("Ajustar dois hooks");
  expect(render("demo-diego")).not.toContain("Ajustar dois hooks");
  const manager = todayScenario(undefined, ["vsl", "m9"], {});
  expect(manager.rows.find(row => row.id === "vsl")?.step).toBe(1);
  // O atraso individual dos hooks não torna a iniciativa da Aquarela atrasada.
  expect(todaySummary(manager.rows).late).toBe(3);
  expect(todaySummary(todayScenario(undefined, ["leva3"], {}).rows).late).toBe(2);
});

it("retira a decisão respondida e restaura ao desfazer sem afetar o time", () => {
  const answers = { m2: "Revisão solicitada" };
  expect(todayScenario(undefined, [], answers).pending.map(q => q.row)).toEqual(["rota"]);
  expect(todayScenario("demo-camila", [], answers).pending.map(q => q.row)).toEqual(["m30"]);
  expect(todayScenario(undefined, [], { m2: "" }).pending).toHaveLength(2);
});

it("vincula cada decisão a uma iniciativa visível no perfil e mantém a régua válida após a entrega", () => {
  for (const person of [undefined, "demo-camila", "demo-diego", "demo-rafael", "external"]) {
    const { queue, rows, tasks } = todayScenario(person, [], {});
    for (const item of [...queue, ...tasks]) expect(rows.some((row) => row.id === item.row)).toBe(true);
    const sent = todayScenario(person, tasks.map((task) => task.row), {});
    for (const row of sent.rows) expect(row.step).toBeLessThanOrEqual(row.stages.length);
  }
});

it("propõe exatamente o excedente do mês, dentro do saldo de cada oferta", () => {
  const { made, plan } = monthTotals();
  expect([made, plan]).toEqual([55, 123]);
  expect(postponement.reduce((sum, item) => sum + item.amount, 0)).toBe(plan - monthCapacity);
  expect(monthTotals(true)).toEqual({ made: 55, plan: monthCapacity });
  for (const { row, offer, amount, unit } of postponement) {
    const [done, planned] = production[offer][["criativos", "página", "VSL"].indexOf(unit)];
    expect(amount).toBeLessThanOrEqual(planned - done);
    expect(initiatives.find((item) => item.id === row)).toMatchObject({ offer, status: "run" });
  }
});

it("mostra autoria, amostras e entregas por pessoa em Seu trabalho", () => {
  const camila = render("demo-camila", null, true);
  expect(camila).toContain("9.400 visitas em cada versão");
  expect(camila).toContain("Camila escreveu a copy e Diego montou a página");
  expect(camila).toContain("Contestar registro");
  expect(camila).toContain("Aprovadas de primeira");
  expect(camila).toContain("Nenhuma entrega enviada para revisão");
  expect(camila).not.toContain("Prioridades de hoje");
  const diego = render("demo-diego", null, true);
  expect(diego).toContain("9.400 visitas");
  expect(diego).not.toContain("Aprovadas de primeira");
  const rafael = render("demo-rafael", null, true);
  expect(rafael).toContain("VSL curta em produção");
  expect(rafael).not.toContain("9.400 visitas");
  expect(render("external", null, true)).not.toContain("Copiar resumo");
});

it("separa o nível de cada ação e os limites fixos na prévia de agentes", () => {
  preview.previewPersonId = "";
  const show = (agent: string) => renderToStaticMarkup(createElement(TodayProvider, null,
    createElement(AgentAutonomy, { agent }), createElement(AgentActivity, { agent })));
  for (const [agent, actions] of [["projetos", 4], ["rotinas", 3], ["consulta", 3]] as const) {
    const html = show(agent);
    expect(html.match(/type="radio"/g)).toHaveLength(actions * 3);
    expect(html.match(/checked=""/g)).toHaveLength(actions);
    expect(html).toContain("Sempre com uma pessoa");
    expect(html).toContain("Hoje</h3>");
  }
  expect(show("personalizado")).toBe("");
});
