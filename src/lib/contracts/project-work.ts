import { z } from "zod";

const id = z.uuid().toLowerCase();
const count = z.int().positive();
const timestamp = z.iso.datetime({ offset: true });
const deadline = z.iso.date().nullable();
export const projectWorkQuery = z.strictObject({
  offer: z.string().trim().min(1).max(200).optional(), offerId: id.optional(),
  batch: z.string().regex(/^[1-9]\d{0,8}$/).transform(Number).optional(), itemId: id.optional(),
}).refine(input => Boolean(input.offer) !== Boolean(input.offerId));
export type ProjectWorkQuery = z.infer<typeof projectWorkQuery>;

const offer = z.strictObject({ id, title: z.string(), pipelineId: id, pipeline: z.string(), code: z.string().nullable(), version: count });
const transfer = z.strictObject({ sourceId: id, videoId: id, returned: z.boolean() });
const commitment = z.strictObject({
  id, title: z.string(), version: count, deadline, status: z.string(), itemIds: id.array(),
});
const task = z.strictObject({
  id, version: count, title: z.string(), pipelineId: id, pipeline: z.string(), boardVersion: count,
  stageId: id, stage: z.string(), done: z.boolean(), assigneeId: id.nullable(), assignee: z.string().nullable(),
  inOffer: z.boolean(), kind: z.string(), parentId: id.nullable(),
  batch: count.nullable(), ad: count.nullable(), hook: count.nullable(), dependencies: id.array(),
  originalDeadline: deadline, deadline, dueTime: z.string().nullable(), updatedAt: timestamp.nullable(),
  enteredAt: timestamp.nullable(), samples: z.int().nonnegative(), median: z.number().positive().nullable(),
});
export const projectWorkSources = z.strictObject({
  readAt: timestamp, offers: offer.array(), tasks: task.array(), transfers: transfer.array(), commitments: commitment.array(),
});
export type ProjectWorkSources = z.infer<typeof projectWorkSources>;
const resultTask = task.omit({ median: true }).extend({
  medianSeconds: z.number().positive().nullable(),
  href: z.string().startsWith("/operacoes/esteiras?esteira="),
  forecast: z.strictObject({
    at: timestamp.nullable(), reason: z.enum(["completed", "dependency", "insufficient_history", "elapsed", "median"]),
    explanation: z.string(),
  }),
});
export const resolvedProjectWork = z.strictObject({
  status: z.literal("found"), readAt: timestamp, offer, tasks: resultTask.array(),
  transfers: transfer.array(), commitments: commitment.array(),
  progress: z.strictObject({ pieces: z.int().nonnegative(), completed: z.int().nonnegative() }),
});
export const projectWorkResult = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("unavailable"), readAt: timestamp, message: z.string() }),
  z.strictObject({ status: z.literal("clarify"), readAt: timestamp, message: z.string(), choices: offer.array() }),
  resolvedProjectWork,
]);
export type ProjectWorkResult = z.infer<typeof projectWorkResult>;

const portfolioOffer = offer.extend({
  phase: z.string().nullable(), deadline, assigneeId: id.nullable(), assignee: z.string().nullable(),
});
export const projectPortfolioSources = projectWorkSources.extend({
  offers: portfolioOffer.array(), tasks: task.extend({ offerId: id.nullable() }).array(),
});
export const projectPlanQuery = z.strictObject({ plan: z.literal("1") });
export const projectPortfolio = z.strictObject({
  readAt: timestamp, offers: resolvedProjectWork.extend({ offer: portfolioOffer }).array(),
});
export type ProjectPortfolio = z.infer<typeof projectPortfolio>;
