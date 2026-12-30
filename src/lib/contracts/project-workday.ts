import { z } from "zod";

const at = z.iso.datetime({ offset: true });
const count = z.int().nonnegative();
const task = z.strictObject({
  id: z.uuid(), pipelineId: z.uuid(), title: z.string().min(1).max(200), version: z.int().positive(),
  deadline: z.iso.date().nullable(), dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  priority: z.enum(["Urgente", "Alta", "Normal", "Baixa"]).nullable(), dependency: z.string().max(200).nullable(),
  commitment: z.iso.date().nullable(), done: z.literal(false), delivered: z.literal(false), informed: z.boolean(), gap: z.boolean(),
});
export const projectDaySummary = z.strictObject({
  slot: z.enum(["open", "close", "daily", "middle", "last"]), day: z.iso.date(), total: count, done: count,
  items: z.array(task).max(8),
}).refine(value => value.total >= value.items.length && new Set(value.items.map(i => i.id)).size === value.items.length &&
  (value.slot !== "close" || (value.items.length > 0 && value.items.every(i => i.gap))));
export type ProjectDaySummary = z.infer<typeof projectDaySummary>;
export const dayDisposition = z.discriminatedUnion("disposition", [
  z.strictObject({ disposition: z.literal("cancelar") }),
  z.strictObject({ disposition: z.literal("adiar"), availableAt: at }),
  z.strictObject({ disposition: z.literal("enviar"), summary: projectDaySummary }),
]);
export const workdayCounts = z.strictObject({ queued: count.max(50), silences: count.max(50) });
export const projectSilences = z.array(z.strictObject({
  id: z.uuid(), deliveredAt: at, recordedAt: at, repliedAt: at.nullable(),
})).max(100);
export type ProjectSilence = z.infer<typeof projectSilences>[number];
