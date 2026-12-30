import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { batchPositions, workCommandsSchema } from "@/lib/contracts/work-items";

const common = {
  requestId: id, pipelineId: id, offerId: id, channel: z.enum(["panel", "slack"]),
  communication: z.enum(["not_requested", "pending", "sent", "uncertain", "failed"]),
  recordedAt: z.iso.datetime({ offset: true }), policyVersion: z.int().positive(),
  boardVersion: z.int().positive(), offerVersion: z.int().positive(),
};
export const orderRecord = z.strictObject({
  ...common, commands: workCommandsSchema.nullable(), batches: batchPositions,
});
export const orderPreparation = z.union([orderRecord, z.strictObject({
  reason: z.enum(["board", "stage", "assignee", "limit"]),
})]);
const link = z.strictObject({
  id, version: z.int().positive(), title: z.string(), href: z.string().startsWith("/operacoes/esteiras?esteira="),
});
export const orderReportTarget = z.strictObject({
  actionId: id, itemId: id, version: z.int().positive(),
});
export const orderReceipt = z.strictObject({
  ...common, state: z.enum(["completed", "partial"]), next: z.int().positive().nullable(),
  pending: z.string().array(),
  batches: z.array(z.strictObject({
    position: z.int().positive(), batch: z.int().positive(), firstAd: z.int().positive(),
    decisionId: id, assignee: z.string().nullable(), explanation: z.string(),
    reportTarget: orderReportTarget.nullable(),
    parent: link.nullable(), pieces: link.array(),
  })),
});
export type OrderReceipt = z.infer<typeof orderReceipt>;
export const slackOrderInput = z.strictObject({
  actorId: id, message: z.string().trim().min(1).max(2000),
  pipelines: z.array(id).min(1).nullable(),
  decision: z.strictObject({ id, revision: z.int().positive(), version: z.int().positive() }).nullable(),
});
