import { z } from "zod";
import { capacityEntry, capacityReference } from "@/lib/contracts/project-capacity";
import { deadlineBasis } from "@/lib/contracts/project-deadlines";
import { attachmentName } from "@/lib/contracts/work-attachments";

const id = z.uuid().toLowerCase();
const version = z.int().positive().max(2147483647);
const time = z.iso.datetime({ offset: true });
const reason = z.string().trim().min(3).max(800);
const priority = z.enum(["Baixa", "Normal", "Alta", "Urgente"]);
const answer = z.enum(["approve", "decline", "adjust"]);
const state = z.enum(["open", "changed", "expired", "answered"]);

export const decisionChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("retryEdit"), id, requestId: id }),
  z.strictObject({ action: z.literal("capacity"), id, requestId: id,
    resolution: z.enum(["assign", "dismiss", "reviewed"]), reference: capacityReference.optional(),
  }).refine(row => (row.resolution !== "reviewed") === !!row.reference),
  z.strictObject({ action: z.literal("propose"), itemId: id, version, boardVersion: version, requestId: id, priority, reason }),
  z.strictObject({ action: z.literal("respond"), id, revision: version, version, requestId: id, answer, reason, choice: z.enum(["A", "B"]).optional() }),
]);
export const decisionReceipt = z.strictObject({ id, state });
const common = {
  id, revision: version, state, mine: z.boolean(), canOpen: z.boolean(),
  delegation: z.strictObject({ id, holder: z.string(), startsAt: time, endsAt: time }).nullable(),
  requester: z.string(), holder: z.string(), createdAt: time, expiresAt: time,
  reason, impact: z.string(), itemId: id, title: z.string(), version, pipelineId: id,
  outcome: z.strictObject({
    answer, reason, author: z.string(), channel: z.enum(["panel", "slack"]), at: time, commentId: id,
  }).nullable(),
};
const evidence = z.strictObject({ stage: z.string(), deadline: z.iso.date().nullable() });
const option = z.string().regex(/^[0-9a-f]{8}$/);
const entry = z.discriminatedUnion("action", [
  z.strictObject({ ...common, action: z.literal("mediation"), original: z.null(), proposed: z.enum(["A", "B"]),
    evidence: evidence.extend({ first: option, second: option, firstDue: z.iso.date().nullable(), secondDue: z.iso.date().nullable(),
      firstTitle: z.string().nullable(), secondTitle: z.string().nullable(), secondLeader: z.string(),
      winner: z.enum(["A", "B", "keep"]).nullable() }) }),
  z.strictObject({ ...common, action: z.literal("substitute"), original: z.null(), proposed: z.string().trim().min(1),
    evidence: evidence.extend({ deadline: z.iso.date(), matching: z.int().positive(), open: z.int().nonnegative(), dueFirst: z.int().nonnegative() })
      .refine(row => row.dueFirst <= row.open) }),
  z.strictObject({ ...common, action: z.literal("deadline"), original: z.iso.date(), proposed: z.iso.date(),
    evidence: evidence.extend({ ...deadlineBasis, deadline: z.iso.date() }) }),
  z.strictObject({ ...common, action: z.literal("priority"), original: priority.nullable(), proposed: priority, evidence }),
  z.strictObject({ ...common, action: z.literal("copy"), original: z.null(), proposed: z.literal("Aprovar versão"),
    evidence: evidence.extend({ attachmentId: id, filename: attachmentName, round: version,
      canRetry: z.boolean().optional(),
      delivery: z.enum(["waiting", "sent", "changed", "date", "editor", "setup", "dependency", "returned", "completed"]).nullish() }) }),
]).refine(row => (row.state === "answered") === !!row.outcome && row.original !== row.proposed);
export const personalDecisions = z.strictObject({
  canWrite: z.boolean(),
  capacity: z.array(capacityEntry).default([]),
  entries: z.array(entry).refine(entries => new Set(entries.map(row => row.id)).size === entries.length),
});
export type DecisionChange = z.infer<typeof decisionChange>;
export type PersonalDecisions = z.infer<typeof personalDecisions>;
export type PersonalDecision = PersonalDecisions["entries"][number];
