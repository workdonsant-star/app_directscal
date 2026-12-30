import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { batchPlan, intentRequest } from "@/lib/contracts/project-intent";
import { projectWorkResult, resolvedProjectWork } from "@/lib/contracts/project-work";
import { orderReceipt } from "@/lib/contracts/project-order";

const timestamp = z.iso.datetime({ offset: true });
const batch = z.int().positive().max(999999900);
const kind = z.enum(["answered", "simulated", "prepared", "refresh", "open"]);
export const threadQuery = z.strictObject({ threadId: id });
export const recoveryQuery = z.strictObject({ recovery: z.literal("1") });
export const recoveryAllowed = z.strictObject({ allowed: z.literal(true) });
const availability = z.enum(["normal","off","paused","unavailable","interrupted"]);
export const recoveryStatus = z.strictObject({
  ai: availability, slack: availability.or(z.literal("disconnected")),
  requests: z.strictObject({ id, at: timestamp, offer: z.string().nullable(), channel: z.enum(["panel","slack"]),
    reason: z.enum(["ready","policy","changed","expired","reported","uncertain","waiting","failed","uninterpreted"]),
  }).array().max(50),
});
export type RecoveryStatus = z.infer<typeof recoveryStatus>;
export const conversationRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("resume"), requestId: id }),
  intentRequest.extend({ action: z.literal("ask"), threadId: id.optional() }),
  z.strictObject({ action: z.literal("open"), requestId: id, offerId: id, batch: batch.optional() }),
  z.strictObject({ action: z.literal("refresh"), requestId: id, threadId: id }),
]);
export type ConversationRequest = z.infer<typeof conversationRequest>;
export const conversationCatalog = z.strictObject({
  topics: z.array(z.strictObject({
    threadId: id, offerId: id, title: z.string(), batch: batch.nullable(), batchId: id.nullable(), at: timestamp, kind,
  })),
});
export const sourceVersion = z.strictObject({
  id, version: z.int().positive(), stageId: id, assigneeId: id.nullable(), deadline: z.iso.date().nullable(),
});
export const conversationState = z.strictObject({
  threadId: id, previous: sourceVersion.array().nullable(),
  history: z.array(z.strictObject({ requestId: id, kind, at: timestamp })).max(50),
});
export type SourceVersion = z.infer<typeof sourceVersion>;
export const conversationRemoved = z.strictObject({ removed: z.literal(true) });

export const conversationView = conversationState.omit({ previous: true }).extend({
  work: resolvedProjectWork,
  receipt: orderReceipt.nullish(),
  changes: z.array(z.strictObject({ id, fields: z.array(z.enum(["deadline", "assignee", "stage", "new", "version"])) })),
});
export type ConversationView = z.infer<typeof conversationView>;
export type ConversationTopic = z.infer<typeof conversationCatalog>["topics"][number];
export const conversationReply = z.object({
  requestId: id, status: z.enum(["answered", "prepared", "simulated", "pending", "clarification", "failed", "completed", "partial"]),
  message: z.string().optional(), plan: batchPlan.nullish(), threadId: id.optional(), batch: batch.nullish(),
  work: projectWorkResult.optional(),
});
