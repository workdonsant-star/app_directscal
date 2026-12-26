import { z } from "zod";
import { costMonthSchema } from "./administrative-cost";

const count = z.int().positive().max(2147483647);
const revision = z.int().nonnegative().max(2147483647);
export const testCapacitySchema = z.strictObject({ offers: count.optional(), creatives: count.optional() });
export const overviewQuery = z.strictObject({ month: costMonthSchema });
export const overviewWrite = overviewQuery.extend({ revision, capacity: testCapacitySchema });
export const overviewSchema = z.strictObject({
  owner: z.boolean(), revision, capacity: testCapacitySchema,
  tasks: z.array(z.strictObject({
    id: z.uuid(), pipeline: z.string(), offerId: z.uuid().nullable(), owner: z.string().nullable(),
    events: z.array(z.strictObject({
      at: z.iso.datetime({ offset: true }), title: z.string(), completed: z.boolean(), archived: z.boolean(),
    })),
  })),
});
export type Capacity = z.infer<typeof testCapacitySchema>;

export const portfolioQuery = z.strictObject({ pipelineId: z.uuid(), offerId: z.uuid().optional() });
export const portfolioSchema = z.strictObject({
  owner: z.boolean(),
  tasks: z.array(overviewSchema.shape.tasks.element.omit({ owner:true })),
  decisions: z.array(z.strictObject({
    itemId: z.uuid(), id: z.uuid(), authorId: z.uuid(), body: z.string().startsWith("[Decisão] "),
    createdAt: z.iso.datetime({ offset:true }),
  })),
});
