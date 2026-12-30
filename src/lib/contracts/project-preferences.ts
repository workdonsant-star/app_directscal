import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const revision = z.int().nonnegative().max(2147483646);
const workday = z.strictObject({
  days: z.array(z.int().min(1).max(7)).min(1).max(7).refine(days => new Set(days).size === days.length),
  start: time, end: time,
}).refine(day => day.start < day.end);
const quiet = z.strictObject({ start: time, end: time }).refine(v => v.start !== v.end).nullable();
const briefing = z.discriminatedUnion("format", [
  z.strictObject({ format: z.literal("daily"), at: time }),
  z.strictObject({ format: z.literal("short") }),
]);

export const projectPreferenceChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("workday"), version: revision, settings: workday }),
  z.strictObject({ action: z.literal("quiet"), version: revision, settings: quiet }),
  z.strictObject({ action: z.literal("briefing"), version: revision, settings: briefing }),
]);
export const projectPreferences = z.strictObject({
  owner: z.boolean(),
  timeZone: z.enum(["America/Sao_Paulo", "America/Manaus", "America/Fortaleza", "America/Rio_Branco"]),
  preferences: z.strictObject({
    workday: z.strictObject({ version: revision.positive(), settings: workday }).optional(),
    quiet: z.strictObject({ version: revision.positive(), settings: quiet }).optional(),
    briefing: z.strictObject({ version: revision.positive(), settings: briefing }).optional(),
  }),
}).refine(data => data.owner || !data.preferences.briefing);
export type ProjectPreferences = z.infer<typeof projectPreferences>;
export type ProjectPreferenceChange = z.infer<typeof projectPreferenceChange>;
