import { z } from "zod";
import { costMonthSchema } from "./administrative-cost";
import { grades, metrics, processes, tools } from "./demo-evolution";

export const issues = [
  "Referências ausentes",
  "Responsabilidade indefinida",
  "Falta de recursos",
  "Relato isolado",
] as const;
export const outcomes = ["Aprovada", "Rejeitada", "Esclarecimento solicitado"] as const;
const revision = z.int().nonnegative();
const text = z.string().trim().max(1000);
const reference = z
  .strictObject({
    action: z.literal("reference"),
    process: z.enum(processes),
    month: costMonthSchema,
    metric: z.enum(metrics),
    value: z.number().nonnegative().nullable(),
    sample: z.int().nonnegative(),
    grade: z.enum(grades),
    source: text,
    limit: text,
  })
  .refine((r) =>
    r.grade === "Indisponível"
      ? r.value === null && !r.sample
      : r.value !== null &&
        r.sample > 0 &&
        !!r.source &&
        (!["No prazo", "Retrabalho"].includes(r.metric) || r.value <= 100),
  );
const decision = z
  .strictObject({
    action: z.literal("decision"),
    issue: z.enum(issues),
    evidence: text.min(1),
    method: z.enum(tools).nullable(),
    result: z.enum(outcomes),
  })
  .refine((d) =>
    d.issue === "Relato isolado"
      ? !d.method && d.result === "Esclarecimento solicitado"
      : !!d.method && !(d.issue === "Falta de recursos" && d.method === tools[0]),
  );
const settings = { offer: z.uuid(), recipient: z.uuid(), budget: z.int().min(0).max(10000) };
const plan = z.strictObject({
  ...settings,
  action: z.literal("plan"),
  event: z.enum(["start", "edit", "grant", "deny", "pause", "resume", "revoke", "cancel", "execute"]),
  step: z.int().min(0).max(3),
  spent: z.int().nonnegative(),
  status: z.enum(["Ativo", "Pausado", "Cancelado", "Concluído"]),
  expires: z.iso.datetime().nullable(),
});
const command = z.union([
  reference,
  decision,
  z.strictObject({ action: z.literal("start"), ...settings }),
  z.strictObject({ action: z.literal("edit"), ...settings, offer: settings.offer.optional() }),
  z.strictObject({ action: z.literal("grant"), seconds: z.union([z.literal(5), z.literal(300), z.literal(900)]) }),
  z.strictObject({ action: z.enum(["deny", "pause", "resume", "revoke", "cancel", "execute"]) }),
]);
export const evolutionScopeHeader = "X-Evolution-Scope";
export const evolutionScope = z.string().regex(/^[a-f0-9]{64}$/);
export const evolutionWrite = z.strictObject({
  revision,
  command: z.union([command, z.strictObject({ action: z.literal("publishGuide") })]),
});
const option = z.strictObject({ id: z.uuid(), title: z.string() });
export const evolutionData = z.strictObject({
  guideSimulatedAt: z.iso.datetime({ offset: true }).nullable(),
  revision,
  people: z.array(option),
  offers: z.array(option),
  history: z.array(
    z.strictObject({
      at: z.iso.datetime({ offset: true }),
      revision,
      mine: z.boolean(),
      entry: z.union([reference, decision, plan]),
    }),
  ),
  periods: z.array(
    z.strictObject({
      month: costMonthSchema,
      process: z.enum(processes),
      volume: z.int().positive(),
      ontime: z.int().nonnegative(),
      reworked: z.int().nonnegative(),
      dated: z.int().nonnegative(),
      hours: z.number(),
    }),
  ),
});
export type EvolutionData = z.infer<typeof evolutionData>;
export type EvolutionCommand = z.infer<typeof evolutionWrite>["command"];
export type Measurement = z.infer<typeof reference>;
export const planSteps = [
  {title: "Consultar memória", cost: 1},
  {title: "Preparar briefing", cost: 1},
  {title: "Enviar briefing", cost: 2},
] as const;

export function currentPlan(data: EvolutionData) {
  return data.history.findLast((row) => row.entry.action === "plan")?.entry as
    z.infer<typeof plan> | undefined;
}

export function nextEntry(data: EvolutionData, input: z.infer<typeof command>, now: number) {
  const action = input.action;
  if (action === "reference" || action === "decision") return input;
  const previous = currentPlan(data);
  const finished = previous?.status === "Cancelado" || previous?.status === "Concluído";
  if (action === "start") {
    if (previous && !finished) return null;
    return plan.parse({
      ...input,
      action: "plan",
      event: action,
      step: 0,
      spent: 0,
      status: "Ativo",
      expires: null,
    });
  }
  if (!previous || finished) return null;
  const next: z.infer<typeof plan> = { ...previous, expires: null, event: action };
  if (action === "cancel") return { ...next, status: "Cancelado" as const };
  if (action === "edit") {
    if (input.budget < previous.spent) return null;
    const offer = input.offer ?? previous.offer;
    const step = offer === previous.offer ? previous.step : 0;
    return { ...next, offer, step, recipient: input.recipient, budget: input.budget };
  }
  if (action === "resume")
    return previous.status === "Pausado" ? { ...next, status: "Ativo" as const } : null;
  if (previous.status !== "Ativo" || previous.step >= 3) return null;
  if (action === "pause" || action === "deny") next.status = "Pausado";
  if ((action === "grant" || action === "execute") &&
      previous.spent + planSteps[previous.step].cost > previous.budget) return null;
  if (action === "grant") next.expires = new Date(now + input.seconds * 1000).toISOString();
  if (action === "execute") {
    if (
      !previous.expires ||
      Date.parse(previous.expires) <= now ||
      !data.history.at(-1)?.mine ||
      data.history.at(-1)?.entry !== previous
    )
      return null;
    next.spent += planSteps[previous.step].cost;
    if (++next.step === 3) next.status = "Concluído";
  }
  return next;
}

const guideOrigin = {
  id: z.uuid(), proposal: z.string().min(1), recordedAt: z.iso.datetime({ offset: true }),
};
export const evolutionGuides = z.array(z.discriminatedUnion("status", [
  z.strictObject({ ...guideOrigin, status: z.enum(["Pendente", "Rascunho", "Em revisão", "Arquivado"]), publication: z.null() }),
  z.strictObject({
    ...guideOrigin, status: z.literal("Publicado"),
    publication: z.strictObject({
      asset: z.uuid(), type: z.enum(["sop", "playbook", "governanca", "raci"]),
      title: z.string().min(1), version: z.string().min(1), versionId: z.uuid(),
      publishedAt: z.iso.datetime({ offset: true }),
    }),
  }),
]));
export type EvolutionGuide = z.infer<typeof evolutionGuides>[number];

export const evolutionSources = z.strictObject({
  collections: z.union([z.literal("disabled"), z.array(z.strictObject({
    id: z.string().min(1), month: costMonthSchema, score: z.number().min(1).max(5),
    instrument: z.int().nonnegative(), groups: z.array(z.enum(["Fundador", "Liderança", "Operação"])),
  }))]).nullable(),
  publications: z.array(z.strictObject({
    id: z.uuid(), title: z.string().min(1), month: costMonthSchema, version: z.string().min(1),
  })).nullable(),
});
export type EvolutionSources = z.infer<typeof evolutionSources>;
