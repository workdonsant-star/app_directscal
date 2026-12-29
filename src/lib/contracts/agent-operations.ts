import { z } from "zod";

export const pilotCapabilities = ["panel", "read", "write", "contact", "integration"] as const;
const pilotFlags = z.array(z.enum(pilotCapabilities)).max(pilotCapabilities.length)
  .refine(flags => new Set(flags).size === flags.length);
export const pilotChange = z.strictObject({ revision: z.int().nonnegative(), flags: pilotFlags });
export const projectPilot = z.strictObject({
  revision: z.int().nonnegative(), granted: pilotFlags, blocked: pilotFlags,
});
export type ProjectPilot = z.infer<typeof projectPilot>;

export const executionId = z.uuid().toLowerCase();
const resourceVersion = z.int().positive().max(2147483647);
const executionEvidence = z.strictObject({
  itemId: executionId, pipelineId: executionId, version: resourceVersion, boardVersion: resourceVersion,
});
export const projectInquiry = executionEvidence.extend({
  action: z.enum(["inspect", "simulate"]), requestId: executionId,
});
export const receiptQuery = z.strictObject({ requestId: executionId });
const receiptBase = {
  requestId: executionId, companyId: executionId, actorId: executionId,
  agent: z.literal("projetos"), role: z.enum(["owner", "leader", "member"]),
  policyVersion: resourceVersion, evidence: executionEvidence, recordedAt: z.iso.datetime({ offset: true }),
};
const panelReceipt = { ...receiptBase, channel: z.literal("panel"), origin: z.literal("authenticated_session") };
const resultStage = { stageId: executionId, version: resourceVersion };
export const projectReceipt = z.discriminatedUnion("authority", [
  z.strictObject({
    ...panelReceipt, authority: z.literal("read_item"), intent: z.enum(["inspect", "simulate"]),
    result: z.strictObject({ ...resultStage, code: z.enum(["observed", "simulated"]) }),
  }),
  z.strictObject({
    ...panelReceipt, role: z.literal("owner"), authority: z.literal("manage_contacts"),
    intent: z.enum(["schedule", "repeat", "stop", "cancel"]),
    result: z.strictObject({ code: z.enum(["scheduled", "stopped", "canceled"]),
      contactId: executionId, scheduleId: executionId.nullable() }),
  }),
  z.strictObject({
    ...receiptBase, channel: z.literal("slack"), origin: z.literal("verified_thread"), authority: z.literal("respond_to_contact"),
    intent: z.enum(["confirm", "decline", "report", "clarify"]),
    result: z.strictObject({ ...resultStage, code: z.enum(["recorded", "canceled", "pending", "clarification"]),
      contactId: executionId, commentId: executionId.nullable() }),
  }),
]);
export type ProjectReceipt = z.infer<typeof projectReceipt>;

export const agentGapInputSchema = z.object({
  id: z.uuid(), auditId: z.uuid(), expectedEventId: z.uuid().nullable(),
  status: z.enum(["aberta", "em_andamento", "resolvida"]),
  assigneeUserId: z.uuid().nullable(), reason: z.string().trim().min(1).max(2000),
  evidenceUrl: z.url({ protocol: /^https$/ }).max(2000).nullable(),
  dueAt: z.iso.datetime({ offset: true }).nullable(),
}).strict().superRefine((value, ctx) => {
  if (value.status !== "aberta" && !value.assigneeUserId) ctx.addIssue({ code: "custom", path: ["assigneeUserId"], message: "Defina o responsável." });
  if (value.status === "resolvida" && !value.evidenceUrl) ctx.addIssue({ code: "custom", path: ["evidenceUrl"], message: "Informe a evidência de resolução." });
});
export const agentGapReviewSchema = z.object({
  id: z.uuid(), auditId: z.uuid(), sequence: z.number().int().positive(),
  status: z.enum(["aberta", "em_andamento", "resolvida"]),
  assigneeUserId: z.uuid().nullable(), actorName: z.string(), reason: z.string(),
  evidenceUrl: z.string().nullable(), dueAt: z.iso.datetime({ offset: true }).nullable(),
  recordedAt: z.iso.datetime({ offset: true }),
});
export const agentOperationsSchema = z.object({
  operators: z.object({ id: z.uuid(), name: z.string() }).array(),
  reviews: agentGapReviewSchema.array(),
  health: z.object({
    capturedAt: z.iso.datetime({ offset: true }), slackFailures: z.number().int().nonnegative(),
    slackUncertain: z.number().int().nonnegative(), slackOverdue: z.number().int().nonnegative(),
    queries30Days: z.number().int().nonnegative(), queryErrors30Days: z.number().int().nonnegative(),
  }),
});
export type AgentOperations = z.infer<typeof agentOperationsSchema>;
export type AgentGapReview = z.infer<typeof agentGapReviewSchema>;
