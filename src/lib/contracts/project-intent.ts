import { z } from "zod";
import { executionId } from "@/lib/contracts/agent-operations";
import { catalogSchema } from "@/lib/contracts/ai-catalog";

export const intentRequest = z.strictObject({
  requestId: executionId, message: z.string().trim().min(1).max(2000),
  attachments: z.array(z.string().max(2000)).max(5).optional(),
});
export type IntentRequest = z.infer<typeof intentRequest>;
const offer = z.string().trim().min(1).max(200).nullable();
export const toolChoice = z.discriminatedUnion("intent", [
  z.strictObject({ intent: z.literal("question"), tool: z.literal("read_work"), offer }),
  z.strictObject({ intent: z.literal("simulate"), tool: z.literal("plan_batches"), offer }),
  z.strictObject({ intent: z.literal("request"), tool: z.literal("plan_batches"), offer }),
  z.strictObject({ intent: z.literal("clarify"), tool: z.literal("none"), offer: z.null() }),
]);
export type ToolChoice = z.infer<typeof toolChoice>;
const count = z.int().positive().max(999999900);
export const batchPlan = z.strictObject({
  batches: count, hooks: count, bodies: count, pieces: z.int().positive(), deadline: z.iso.date().nullable(),
}).refine(plan => plan.pieces === plan.batches * plan.hooks * plan.bodies && plan.hooks * plan.bodies <= 500);
export const modelLabel = z.string().regex(/^[a-zA-Z0-9._:-]{1,160}$/)
  .refine(value => !/(sk-[a-z0-9_-]{12,}|AIza[\w-]{20,})/i.test(value));
const runtime = z.strictObject({
  provider: z.enum(["anthropic", "gemini", "openai"]), requested: modelLabel, effective: modelLabel.nullable(),
  connectionRevision: executionId.nullable(),
});
export const intentOutcome = z.strictObject({
  status: z.enum(["answered", "simulated", "prepared", "clarification", "failed"]),
  reason: z.enum(["ok", "missing_details", "missing_offer", "ambiguous", "not_found", "invalid_output", "provider_unavailable"]),
  intent: z.enum(["question", "simulate", "request", "clarify"]).nullable(),
  tool: z.enum(["none", "read_work", "plan_batches"]), offerId: executionId.nullable(), batch: count.nullable(),
  plan: batchPlan.nullable(), runtime: runtime.nullable(), offerVersion: z.int().positive().optional(),
}).refine(row => {
  if (row.status === "failed" || row.status === "clarification")
    return row.tool === "none" && !row.plan && !row.offerId && row.reason !== "ok";
  if (!row.runtime?.effective || !row.offerId || row.reason !== "ok") return false;
  if (row.status === "answered") return row.intent === "question" && row.tool === "read_work" && !row.plan;
  return row.intent === (row.status === "simulated" ? "simulate" : "request") && row.tool === "plan_batches" && Boolean(row.plan);
});
export type IntentOutcome = z.infer<typeof intentOutcome>;
export const intentState = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("waiting") }),
  z.strictObject({ mode: z.literal("classify"), token: executionId, policyVersion: count, catalog: catalogSchema }),
  z.strictObject({ mode: z.literal("recorded"), catalogRevision: executionId, policyVersion: count,
    recordedAt: z.iso.datetime({ offset: true }), outcome: intentOutcome }),
]);
