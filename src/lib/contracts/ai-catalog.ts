import { z } from "zod";

export const aiProviders = [
  { id: "anthropic", name: "Anthropic", description: "Modelos Claude para as etapas do agente." },
  { id: "openai", name: "OpenAI", description: "Modelos OpenAI para as etapas do agente." },
  { id: "google", name: "Google", description: "Modelos Gemini para as etapas do agente." },
] as const;

export const engineSchema = z.strictObject({
  id: z.string().min(1).max(100),
  provider: z.enum(["anthropic", "openai", "google"]),
  name: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(120),
  enabled: z.boolean(),
});
export const assignmentsSchema = z.strictObject({
  planner: z.string().nullable(),
  conductor: z.string().nullable(),
  classifier: z.string().nullable(),
});
export type Engine = z.infer<typeof engineSchema>;
export type Assignments = z.infer<typeof assignmentsSchema>;
export const emptyAssignments: Assignments = { planner: null, conductor: null, classifier: null };
export type Catalog = { engines: Engine[]; assignments: Assignments };
const publicText = (value: string) =>
  !/(?:sk-[a-z0-9_-]{12,}|AIza[\w-]{20,}|bearer\s+|api[_-]?key\s*[:=])/i.test(value);
export const catalogSchema = z
  .strictObject({
    revision: z.uuid(),
    engines: z
      .array(
        engineSchema.extend({
          id: z.uuid(),
          name: engineSchema.shape.name.refine(publicText),
          model: engineSchema.shape.model.regex(/^[a-zA-Z0-9._:-]+$/).refine(publicText),
        }),
      )
      .max(30),
    assignments: assignmentsSchema,
  })
  .refine(
    ({ engines, assignments }) =>
      new Set(engines.map((item) => item.id)).size === engines.length &&
      Object.values(assignments).every(
        (id) => id === null || engines.some((item) => item.id === id && item.enabled),
      ),
  );
export type CatalogSnapshot = z.infer<typeof catalogSchema>;

export function replaceEngines({ assignments }: Catalog, engines: Engine[]): Catalog {
  const available = new Set(engines.filter((item) => item.enabled).map((item) => item.id));
  const keep = (id: string | null) => (id && available.has(id) ? id : null);
  return {
    engines,
    assignments: {
      planner: keep(assignments.planner),
      conductor: keep(assignments.conductor),
      classifier: keep(assignments.classifier),
    },
  };
}

export const connectionVersions = z.strictObject({
  anthropic: z.uuid().nullable(),
  openai: z.uuid().nullable(),
  gemini: z.uuid().nullable(),
});
export type ConnectionVersions = z.infer<typeof connectionVersions>;
