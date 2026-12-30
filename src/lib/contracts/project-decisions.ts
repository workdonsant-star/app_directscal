import { z } from "zod";

const id = z.uuid().toLowerCase();
const version = z.int().positive().max(2147483647);
const time = z.iso.datetime({ offset: true });
const reason = z.string().trim().min(3).max(800);
const priority = z.enum(["Baixa", "Normal", "Alta", "Urgente"]);
const answer = z.enum(["approve", "decline", "adjust"]);
const state = z.enum(["open", "changed", "expired", "answered"]);

export const decisionChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("propose"), itemId: id, version, boardVersion: version, requestId: id, priority, reason }),
  z.strictObject({ action: z.literal("respond"), id, revision: version, version, requestId: id, answer, reason }),
]);
export const decisionReceipt = z.strictObject({ id, state });
export const personalDecisions = z.strictObject({
  canWrite: z.boolean(),
  entries: z.array(z.strictObject({
    id, revision: version, action: z.literal("priority"), state, mine: z.boolean(),
    canOpen: z.boolean(),
    delegation: z.strictObject({ id, holder: z.string(), startsAt: time, endsAt: time }).nullable(),
    requester: z.string(), holder: z.string(), createdAt: time, expiresAt: time,
    reason, impact: z.string(), original: priority.nullable(), proposed: priority,
    evidence: z.strictObject({ stage: z.string(), deadline: z.iso.date().nullable() }),
    itemId: id, title: z.string(), version, pipelineId: id,
    outcome: z.strictObject({
      answer, reason, author: z.string(), channel: z.enum(["panel", "slack"]), at: time, commentId: id,
    }).nullable(),
  }).refine(entry => (entry.state === "answered") === !!entry.outcome && entry.original !== entry.proposed))
    .refine(entries => new Set(entries.map(entry => entry.id)).size === entries.length),
});
export type DecisionChange = z.infer<typeof decisionChange>;
export type PersonalDecisions = z.infer<typeof personalDecisions>;
export type PersonalDecision = PersonalDecisions["entries"][number];
