import { z } from "zod";
import { alertReference } from "@/lib/contracts/decision-alerts";

const reference = z.string().min(1).max(200);
export const slackQuestionSchema = z.object({
  kind: z.enum(["mention", "direct", "thread_reply", "ambient"]), teamId: reference, userId: reference,
  channel: reference, ts: z.string().regex(/^\d+\.\d+$/), threadTs: z.string().regex(/^\d+\.\d+$/).optional(),
  text: z.string().max(12000),
}).strict();
export type SlackQuestion = z.infer<typeof slackQuestionSchema>;
export const routineContactContextSchema = z.object({ kind: z.literal("rotina"), teamId: reference, userId: reference, channel: z.literal("pendente"), ts: z.literal("0.0"), cycleId: z.uuid() }).strict();
const directChannel = z.string().regex(/^D[A-Za-z0-9]+$/);
export const slackDirectConversationSchema = z.object({
  ok: z.literal(true),
  channel: z.object({ id: directChannel, is_im: z.literal(true), user: reference }),
});
export const slackReplySchema = z.object({ process: z.literal(true).optional(), text: z.string().min(1).max(40000), blocks: z.array(z.unknown()).optional(), channel: directChannel.optional(), threadTs: z.string().regex(/^\d+\.\d+$/).optional() }).strict();
export type SlackReply = z.infer<typeof slackReplySchema>;
export const inspection = z.strictObject({
  id: z.uuid(), team: reference, org: z.uuid(), user: reference, channel: directChannel, updatedAt: z.iso.datetime({ offset: true }),
});
export const noticeContext = z.union([
  z.strictObject({ disposition: z.literal("cancelar") }),
  z.strictObject({ disposition: z.literal("adiar"), availableAt: z.iso.datetime({ offset: true }) }),
  z.strictObject({ disposition: z.literal("enviar"), kind: z.enum(["assigned","reassigned","reminder","capacity"]) }),
  z.strictObject({ disposition: z.literal("enviar"), kind: z.literal("decision"), reference: alertReference }),
]);
export const slackDeliveryJobSchema = z.object({
  id: z.uuid(), event_id: reference, organization_id: z.uuid(), team_id: reference,
  question: z.union([slackQuestionSchema, z.strictObject({
    kind: z.literal("mediacao"), teamId: reference, channel: z.string().regex(/^[CG][A-Z0-9]+$/),
    userId: z.string().regex(/^[A-Z0-9]+$/), secondUser: z.string().regex(/^[A-Z0-9]+$/),
    cycleId: z.uuid(), ts: z.literal("0.0"), threadTs: z.string().regex(/^\d+\.\d+$/).optional(),
  }), routineContactContextSchema, routineContactContextSchema.extend({ kind: z.literal("projeto") }),
    routineContactContextSchema.extend({ kind: z.literal("aviso") }),
    routineContactContextSchema.extend({ kind: z.literal("expediente") })]), lease_id: z.uuid(), attempts: z.number().int().min(1).max(5),
  reply: slackReplySchema.nullable(),
});
export type SlackDeliveryJob = z.infer<typeof slackDeliveryJobSchema>;
