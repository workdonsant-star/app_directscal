import { costQuery, costWorkspace, costWrite, type CostSheet, type CostSources } from "@/lib/contracts/monthly-costs";
import { demoDrResolvedTasks } from "./demo-dr-offer-summary";
import { resolveDemoDrOffers } from "./demo-dr-operations";
import { demoDrPipelinePeople, type DemoState } from "./demo-state";
import { demoUser } from "./demo-workspaces";

function decemberExample(links: Record<string, string>): CostSheet {
  const expenses: CostSheet["expenses"] = [
    { type: "fixo", name: "Aluguel do estúdio", amount: 840_000, person: null, basisPoints: null },
    { type: "fixo", name: "Licenças de software", amount: 560_000, person: null, basisPoints: null },
    { type: "fixo", name: "Infraestrutura em nuvem", amount: 400_000, person: null, basisPoints: null },
    { type: "fixo", name: "Contabilidade", amount: 160_000, person: null, basisPoints: null },
    { type: "fixo", name: "Produção audiovisual terceirizada", amount: 1_200_000, person: null, basisPoints: null },
  ];
  const salaries = {
    [demoUser.id]: 1_800_000,
    "demo-camila": 1_500_000,
    "demo-diego": 1_300_000,
    "demo-rafael": 1_400_000,
  };
  for (const [id, salary] of Object.entries(salaries)) {
    const person = links["person/" + id];
    expenses.push(
      { type: "salario", name: "Salário base", amount: salary, person, basisPoints: null },
      { type: "encargos", name: "Encargos da folha", amount: salary * 0.4, person, basisPoints: null },
      { type: "beneficio", name: "Vale-alimentação", amount: 110_000, person, basisPoints: null },
    );
  }
  return { month: "2026-12", capacityHours: 360, expenses, options: [], intervals: [], productivity: null };
}

function editorialForMonth(state: DemoState, month: string) {
  const editorial: CostSources["editorial"] = {
    drafts: 0, generationMs: 0, reviews: 0, reviewMinutes: 0, corrections: 0,
  };
  for (const { generation } of state.demoInterventions ?? []) {
    if (!generation?.generatedAt) continue;
    const local = new Date(Date.parse(generation.generatedAt) - 3 * 3600000);
    if (local.toISOString().slice(0, 7) !== month) continue;
    editorial.drafts++;
    editorial.generationMs += generation.ms;
    if (generation.minutes !== null) {
      editorial.reviews++;
      editorial.reviewMinutes += generation.minutes;
      editorial.corrections += generation.corrections ?? 0;
    }
  }
  return editorial;
}

export function demoMonthlyCosts(state: DemoState, month: string, input?: unknown) {
  const fail = (status: number) => ({ state, status, body: { message: "Competência indisponível." } });
  if (state.previewPersonId) return fail(403);
  if (!costQuery.safeParse({ month }).success) return fail(400);
  const parsed = input === undefined ? undefined : costWrite.safeParse(input);
  if (parsed && (!parsed.success || parsed.data.sheet.month !== month)) return fail(400);
  const write = parsed?.data;
  const versions = state.costMonths?.[month] ?? [];

  // Os IDs curtos das esteiras precisam continuar válidos após reordenação e recarga.
  const ids: Record<string, string> = { ...state.costLinks };
  const key = (kind: string, value: string) => ids[kind + "/" + value] ??= crypto.randomUUID();
  const products = new Map<string, string>();
  const offers = resolveDemoDrOffers(state.drOfferEdits, state.drCreatedOffers).map(row => {
    const name = row.product.trim();
    const product = name ? key("product", name.toLocaleLowerCase("pt-BR")) : null;
    if (product) products.set(product, name);
    return { id: key("offer", row.id), name: row.name, product };
  });
  const sources = costWorkspace.shape.sources.parse({
    people: demoDrPipelinePeople.map(person => ({
      id: key("person", person.id), name: person === demoDrPipelinePeople[0] ? state.profile?.name || person.name : person.name,
    })),
    products: Array.from(products, ([id, name]) => ({ id, name })),
    offers,
    tasks: demoDrResolvedTasks(state)
      .filter(task => task.pipeline !== "kickoff" && !state.drDeletedPipelineIds?.includes(task.pipeline))
      .map(task => ({ id: key("task", task.id), name: task.title,
        offer: task.offerId ? key("offer", task.offerId) : null })),
    editorial: editorialForMonth(state, month),
  });
  if (write) {
    const latest = versions[0];
    // Como na RPC mensal, compare os dados normalizados antes de recusar uma repetição.
    if (latest && JSON.stringify(write.sheet) === JSON.stringify(latest.sheet) &&
        JSON.stringify(sources) === JSON.stringify(latest.sources)) {
      return { status: 200, body: { sources, versions }, state };
    }
    if (write.revision !== (latest?.version ?? 0)) return fail(409);
    const person = (id: string) => sources.people.some(p => p.id === id);
    if (write.sheet.expenses.some(row => row.person && !person(row.person)) ||
        write.sheet.options.some(row => !sources.products.some(p => p.id === row.product)) ||
        write.sheet.intervals.some(row => !person(row.person) || !sources.tasks.some(t => t.id === row.task)))
      return fail(400);
  }
  const seed = !write && month === "2026-12" && !versions.length;
  const next = write ? [{
    version: write.revision + 1, recordedAt: new Date().toISOString(), reason: write.reason, sheet: write.sheet, sources,
  }, ...versions] : seed ? [{
    version: 1, recordedAt: "2026-12-01T12:00:00.000Z", reason: "Custos de exemplo da operação",
    sheet: decemberExample(ids), sources,
  }] : versions;
  const body = costWorkspace.parse({ sources, versions: next });
  return { status: 200, body, state: {
    ...state, costLinks: ids,
    ...(write || seed ? { costMonths: { ...state.costMonths, [month]: body.versions } } : {}),
  } };
}
