import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";

const version = z.int().positive().max(2147483647);
const taskType = z.enum(["creative_batch", "creative", "vsl", "operational", "mother"]);
export const languageStyles = {
  concise: "Conciso", formal: "Formal", rodada: "Informal · Bora conferir a rodada", lote: "Informal · Vamos dar uma olhada no lote",
};
const style = z.enum(["concise", "formal", "rodada", "lote"]);
const until = z.iso.datetime({ offset: true }).nullable();
const value = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("exclude"), personId: id, until }),
  z.strictObject({ type: z.literal("prefer"), personId: id, until }),
  z.strictObject({ type: z.literal("language"), style, until }),
]);
const scope = { pipelineId: id, offerId: id.nullable(), batchId: id.nullable(), taskType: taskType.nullable() };
const event = { eventId: id, ruleId: id, explicit: z.literal(true) };
export const guidanceQuery = z.strictObject({ pipelineId: id });
export const guidanceInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), ...event, ...scope, value }),
  z.strictObject({ action: z.literal("change"), ...event, pipelineId: id, version, value }),
  z.strictObject({ action: z.literal("withdraw"), ...event, pipelineId: id, version }),
]).refine(row => row.action !== "add" || !row.batchId || !!row.offerId);
export type GuidanceInput = z.infer<typeof guidanceInput>;
export const guidanceHistory = z.strictObject({
  events: z.strictObject({
    ...scope, eventId: id, ruleId: id, version, agent: z.literal("projetos"), origin: z.literal("panel"),
    actorId: id, role: z.enum(["owner", "leader"]), at: z.iso.datetime({ offset: true }),
    previous: value.nullable(), value: value.nullable(), active: z.boolean(),
  }).array(),
});
export type GuidanceEvent = z.infer<typeof guidanceHistory>["events"][number];
export type LanguageStyle = z.infer<typeof style>;
export const guidanceStyle = z.strictObject({ style: style.nullable() });
export const appliedGuidance = guidanceStyle.extend({
  revision: id.array(), preferred: id.array(), excluded: id.array(),
});
export type GuidanceScope = z.infer<typeof guidanceScope>;
export const guidanceScope = z.strictObject(scope);
