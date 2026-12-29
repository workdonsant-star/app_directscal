import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";

const format = z.enum(["creative", "creative_batch", "operational", "vsl", "mother"]);
const timestamp = z.iso.datetime({ offset: true });
const deadline = z.iso.date().nullable();
const availability = { pipelineId: id, personId: id, until: timestamp.nullable() };
export const distributionInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("plan"), requestId: id, pipelineId: id, offerId: id, taskType: format, deadline,
    nominee: id.nullable(), itemId: id.nullable(), changePriority: z.boolean().default(false), moveQueue: z.boolean().default(false),
  }),
  z.strictObject({ action: z.literal("availability"), requestId: id, ...availability }),
  z.strictObject({ action: z.literal("assign"), requestId: id, planId: id }),
]);
export type DistributionInput = z.infer<typeof distributionInput>;
const count = z.int().nonnegative();
const version = z.int().positive();
const candidate = z.strictObject({
  personId: id, name: z.string().nullable(), eligible: z.boolean(), indicated: z.boolean(), preferred: z.boolean(),
  available: z.boolean(), excluded: z.boolean(), onOffer: count, inFormat: count, matching: count, open: count, dueFirst: count,
});
const base = { requestId: id, at: timestamp };
export const selection = z.strictObject({
  ...base, planId: id.nullable(), state: z.enum(["selected", "assigned", "needs_leader"]),
  pipelineId: id, specialty: z.enum(["copy", "video"]), offerId: id, taskType: format, deadline,
  itemId: id.nullable(), version: version.nullable(), boardVersion: version, revision: id.array(),
  selectedId: id.nullable(), candidates: candidate.array(), appliedVersion: version.nullable(),
  reason: z.enum(["priority", "queue", "occupied", "no_history", "unavailable", "guidance", "indication", "experience"]),
});
export type ProjectSelection = z.infer<typeof selection>;
export const distributionResult = z.union([
  selection, z.strictObject({ ...base, state: z.literal("availability"), ...availability }),
]);
