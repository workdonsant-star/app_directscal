import { z } from "zod";
import { costMonthSchema } from "./administrative-cost";

export const metrics = [
  "Volume",
  "No prazo",
  "Retrabalho",
  "Esforço",
  "Lead time",
  "Projeção de economia",
] as const;
export const grades = [
  "A · Medido",
  "B · Reconstruído",
  "C · Triangulado",
  "D · Declarado",
  "Indisponível",
] as const;
export const processes = ["Copy", "Vídeo"] as const;
export const evolutionSelection = z.object({
  processo: z.enum(processes).catch("Copy"),
  base: costMonthSchema.catch("2026-10"),
  ate: costMonthSchema.catch("2026-11"),
});
export const tools = [
  "SOP de passagem",
  "Matriz RACI",
  "Plano de capacidade",
] as const;
const timestamp = z.iso.datetime();
const reference = z
  .object({
    process: z.enum(processes),
    month: costMonthSchema.optional(),
    metric: z.enum(metrics),
    author: z.string().trim().min(1).optional(),
    revision: z.uuid().optional(),
    value: z.number().nonnegative().nullable(),
    grade: z.enum(grades),
    sample: z.int().nonnegative(),
    source: z.string(),
    limit: z.string(),
    at: timestamp,
  })
  .refine((r) =>
    r.grade === "Indisponível"
      ? r.value === null && r.sample === 0
      : r.value !== null && r.source.trim().length > 0 && r.sample > 0,
  );
const planSchema = z.object({
  revision: z.uuid().optional(),
  offer: z.enum(["Horizonte Pro", "Atlas"]),
  recipient: z.enum(["Marina · Copy", "Rafael · Vídeo"]),
  step: z.int().min(0).max(3),
  status: z.enum(["Ativo", "Pausado", "Cancelado", "Concluído"]),
  budget: z.int().nonnegative(),
  spent: z.int().nonnegative(),
  attempts: z.int().nonnegative(),
  access: z.boolean(),
  grant: z.object({ action: z.string(), until: timestamp }).nullable(),
  receipt: z.strictObject({
    id: z.uuid(),
    action: z.string(),
    attempt: z.int().positive(),
    cost: z.int().positive(),
    at: timestamp,
    confirmed: z.boolean(),
  }).optional(),
  history: z.array(z.object({ at: timestamp, event: z.string() })),
});
export const recordSchema = z.object({
  id: z.string(),
  at: timestamp,
  status: z.enum(["Ausência", "Parcial", "Bloqueio", "Confirmado"]),
  note: z.string(),
  units: z.int().nonnegative(),
});
export const evolutionSchema = z.object({
  references: z.array(reference),
  decisions: z.array(
    z.object({
      id: z.string(),
      choice: z.enum(tools).nullable(),
      result: z.enum(["Aprovada", "Rejeitada", "Esclarecimento solicitado", "Revogada"]),
      at: timestamp,
      record: z.strictObject({
        revision: z.uuid(),
        author: z.string().trim().min(1),
        evidence: z.string().trim().min(1),
      }).optional(),
      approval: z.strictObject({
        decisionId: z.uuid(),
        company: z.literal("Vertex Logistics"),
        measurement: z.enum(["PASSAGEM-11", "ACEITE-11", "CARGA-11"]),
        version: z.enum(["SOP-1", "RACI-1", "CAP-1"]),
        stage: z.enum(["Decisão", "Proposta", "Rascunho"]),
      }).optional(),
    }),
  ),
  published: z.boolean(),
  access: z.boolean(),
  accessRevision: z.uuid().optional(),
  reports: z.array(
    z.object({
      period: z.string(),
      zone: z.string(),
      status: z.enum(["Na fila", "Incerto", "Entregue", "Lido"]),
      records: z.array(recordSchema),
      summary: z.string(),
      created: timestamp,
    }),
  ),
  plan: planSchema,
});
export type Evolution = z.infer<typeof evolutionSchema>;
export type Reference = z.infer<typeof reference>;
export type Plan = z.infer<typeof planSchema>;
export type Evidence = z.infer<typeof recordSchema>;
