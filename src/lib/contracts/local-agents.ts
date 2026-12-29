import { z } from "zod";

export const demoSpecialist = z.enum(["projetos", "operacoes", "processos"]);
export type DemoSpecialist = z.infer<typeof demoSpecialist>;

export const demoExchange = z.strictObject({
  id: z.uuid(),
  at: z.iso.datetime(),
  question: z.string().trim().min(1).max(2000),
  reply: z.string().min(1).max(4000),
  initiative: z.string().optional(),
  asset: z.string().optional(),
  section: z.string().optional(),
  overview: z.enum(["rotinas", "hoje"]).optional(),
});
export type DemoExchange = z.infer<typeof demoExchange>;
export const demoAgentThreads = z.partialRecord(demoSpecialist, demoExchange.array().max(50));

export const localAgentInput = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(280),
});

const localAgent = localAgentInput.extend({
  id: z.uuid(),
  active: z.boolean().default(true),
  revision: z.int().nonnegative().default(0),
});
export type LocalAgent = z.infer<typeof localAgent>;

export const localAgents = z.array(localAgent)
  .refine(rows => new Set(rows.map(row => row.id)).size === rows.length);

// A especialidade ilustrativa não faz parte do catálogo nem da importação da empresa.
const demoTemplate = z.enum(["briefing", "copy", "criativos", "conversao", "prazos", "resumo"]);
export type DemoTemplateId = z.infer<typeof demoTemplate>;
const demoAgent = localAgent.extend({ templateId: demoTemplate.optional() });
export type DemoAgent = z.infer<typeof demoAgent>;
export const demoAgents = z.array(demoAgent)
  .refine(rows => new Set(rows.map(row => row.id)).size === rows.length)
  .refine(rows => {
    const templates = rows.flatMap(row => row.templateId ? [row.templateId] : []);
    return new Set(templates).size === templates.length;
  });

export const blockerQuestion = "Algum impedimento precisa de atenção?";

export const legacyAgentSettings = z.object({
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  question: z.string().trim().min(1).max(280),
  blockers: z.boolean(),
  confirm: z.boolean(),
});

export const agentRoutine = legacyAgentSettings.omit({ time: true }).extend({
  times: z.array(legacyAgentSettings.shape.time).min(1)
    .refine(times => new Set(times).size === times.length, "Use horários diferentes.")
    .transform(times => times.sort()),
  active: z.boolean().default(true),
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
});
export type AgentRoutine = z.infer<typeof agentRoutine>;
const storedRoutine = z.preprocess(value => {
  if (value && typeof value === "object" && "time" in value && !("times" in value)) {
    return { ...value, times: [value.time] };
  }
  return value;
}, agentRoutine);
export const agentRoutines = z.array(storedRoutine).refine(rows => new Set(rows.map(row => row.id)).size === rows.length);

export const builtIns = [
  { id: "projetos", name: "Gestor de projetos", description: "Acompanha tarefas, prazos e impedimentos." },
  { id: "rotinas", name: "Gestor de rotinas", description: "Verifica a realização das rotinas e registra decisões." },
] as const;

export function defaults(projects: boolean): AgentRoutine {
  return {
    id: "initial",
    active: true,
    name: projects ? "Acompanhamento de tarefas" : "Acompanhamento de rotinas",
    days: [0, 1, 2, 3, 4],
    times: [projects ? "09:00" : "16:00"],
    question: projects ? "Como está o andamento da tarefa? Qual é o próximo passo?" : "A reunião aconteceu como combinado? O que ficou decidido?",
    blockers: true,
    confirm: true,
  };
}

const nativeId = z.enum(["projetos", "rotinas"]);
const profileId = z.union([nativeId, z.uuid()]);
const revision = z.int().nonnegative();
const catalog = z.strictObject({
  profiles: localAgents,
  routines: z.record(profileId, agentRoutines),
  imports: z.array(z.string()),
});
export const agentSnapshot = z.strictObject({ revision, catalog });
export type AgentSnapshot = z.infer<typeof agentSnapshot>;
export const agentImport = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("custom"), profile: localAgent, routines: agentRoutines }),
  z.strictObject({ type: z.literal("native"), id: nativeId, routines: agentRoutines.nonempty() }),
]);
export type AgentImport = z.infer<typeof agentImport>;
export const agentChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), profile: localAgentInput }),
  z.strictObject({ action: z.literal("edit"), id: z.uuid(), profile: localAgentInput, active: z.boolean() }),
  z.strictObject({ action: z.literal("routine"), id: profileId, routine: agentRoutine.strict() }),
  z.strictObject({ action: z.literal("import"), confirmed: z.literal(true), source: agentImport }),
]);
export type AgentChange = z.infer<typeof agentChange>;
export const agentRequest = z.strictObject({ revision, change: agentChange });
export const agentSessionConflict = z.strictObject({
  code: z.literal("session_changed"),
  message: z.string(),
});
export const agentSessionChanged = agentSessionConflict.parse({
  code: "session_changed", message: "A sessão mudou. Recarregue a página.",
});
