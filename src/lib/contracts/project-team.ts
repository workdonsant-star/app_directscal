import { z } from "zod";
import { attachmentName, attachmentQuery } from "@/lib/contracts/work-attachments";
import { projectToday } from "@/lib/contracts/project-today";

const id = z.uuid().toLowerCase();
const version = z.int().positive().max(2147483647);
const ref = { id, version, boardVersion: version };
export const teamQuery = z.strictObject({ team: z.literal("1") });
export const teamWork = z.strictObject({
  readAt: z.iso.datetime({ offset: true }), timeZone: projectToday.shape.timeZone, canWrite: z.boolean(),
  tasks: z.array(z.strictObject({
    ...ref, title: z.string(), pipelineId: id, pipeline: z.string(), stage: z.string(),
    editing: z.strictObject({ round: version, attachmentId: id, filename: attachmentName,
      receivedAt: z.iso.datetime({ offset: true }), returned: z.boolean(),
      completedAt: z.iso.datetime({ offset: true }).nullable(),
    }).refine(data => !data.returned || !data.completedAt).nullish(),
    negotiation: z.strictObject({ original: z.iso.date(), forecast: z.iso.date(), version,
      outcome: z.enum(["applied", "held", "open", "approve", "decline", "adjust", "changed", "expired"]),
    }).nullish(),
    copyReview: z.boolean().optional(), done: z.boolean(), mine: z.boolean(), blocked: z.boolean(), code: z.string().nullable(),
    priority: z.enum(["Urgente", "Alta", "Normal", "Baixa"]).nullable(),
    batch: version.nullable(), ad: version.nullable(), hook: version.nullable(),
    deadline: z.iso.date().nullable(), dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  }).refine(task => !task.editing || (task.mine && !!task.editing.completedAt === task.done))).refine(tasks => new Set(tasks.map(t => t.id)).size === tasks.length),
});
const message = z.string().trim().min(1).max(1900);
export const teamUpdate = z.discriminatedUnion("action", [
  z.strictObject({ ...ref, requestId: id, action: z.enum(["returnEdit", "finishEdit"]), text: z.string().trim().min(3).max(500) }),
  z.strictObject({ ...ref, requestId: id, action: z.literal("review"), attachmentId: id }),
  z.strictObject({ ...ref, requestId: id, action: z.enum(["progress", "help"]), text: message }),
  z.strictObject({ ...ref, requestId: id, action: z.literal("deliver"),
    text: message.regex(/^https:\/\/[^<>\s"\\|]+$/i).pipe(z.url({ protocol: /^https$/ }))
      .refine(value => { const url = new URL(value); return !url.username && !url.password; }) }),
]);
export const teamReceipt = z.strictObject({ commentId: id, reviewId: id.optional(), moved: z.boolean() });
export type TeamWork = z.infer<typeof teamWork>;
export type TeamTask = TeamWork["tasks"][number];
export type TeamUpdate = z.infer<typeof teamUpdate>;

export function reviewAttachment(link: string, origin: string, itemId: string) {
  if (!URL.canParse(link)) return;
  const url = new URL(link);
  if (url.origin !== origin || url.pathname !== "/api/operations/attachments" ||
      url.username || url.password || url.hash || url.searchParams.size !== 2) return;
  const parsed = attachmentQuery.safeParse(Object.fromEntries(url.searchParams));
  if (parsed.success && parsed.data.itemId === itemId) return parsed.data.id;
}
