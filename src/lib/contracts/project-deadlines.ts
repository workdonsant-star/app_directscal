import { z } from "zod";

const id = z.uuid().toLowerCase();
const version = z.int().positive().max(2147483647);
const reference = z.string().regex(/^[a-f0-9]{32}$/);
const fields = {
  itemId: id, version, boardVersion: version, forecast: z.iso.date(), reason: z.string().trim().min(3).max(800),
};
export const deadlineChange = z.discriminatedUnion("action", [
  z.strictObject({ ...fields, action: z.literal("simulate") }),
  z.strictObject({ ...fields, action: z.literal("submit"), reference, requestId: id }),
]);
export const deadlineEffects = z.array(z.strictObject({
  kind: z.enum(["blocker", "dependent", "queue"]), risk: z.boolean(), title: z.string(), version,
  deadline: z.iso.date().nullable(), person: z.string().nullable(),
}));
export const deadlineBasis = {
  original: z.iso.date(), dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  timeZone: z.string().min(1), effects: deadlineEffects,
};
export const deadlineResult = z.strictObject({
  ...deadlineBasis, previous: z.iso.date(), forecast: z.iso.date(), explanation: z.string().min(1),
  route: z.enum(["apply", "hold", "decide"]), reference, submitted: z.boolean(), decisionId: id.nullable(),
}).refine(row => row.previous !== row.forecast && (row.submitted && row.route === "decide") === !!row.decisionId);
export type DeadlineChange = z.infer<typeof deadlineChange>;
export type DeadlineResult = z.infer<typeof deadlineResult>;
