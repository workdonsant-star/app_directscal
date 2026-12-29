import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { intentRequest } from "@/lib/contracts/project-intent";

const timestamp = z.iso.datetime({ offset: true });
const batch = z.int().positive().max(999999900);
const kind = z.enum(["answered", "simulated", "prepared", "refresh", "open"]);
export const threadQuery = z.strictObject({ threadId: id });
export const conversationRequest = z.discriminatedUnion("action", [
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
