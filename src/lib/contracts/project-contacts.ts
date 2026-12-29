import { z } from "zod";
const id = z.uuid();
const date = z.iso.datetime({ offset: true });
const version = z.int().positive();
export const projectCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("schedule"), itemId: id, version, boardVersion: version, scheduledAt: date,
    target: id.nullable(), escalate: z.boolean(), question: z.string().trim().min(1).max(280) }),
  z.strictObject({ action: z.literal("repeat"), itemId: id, version, boardVersion: version,
    target: id.nullable(), escalate: z.boolean(), routineId: z.string().min(1).max(100),
    catalogRevision: z.int().nonnegative(), exceptions: z.array(z.iso.date()).max(60)
      .refine(days => new Set(days).size === days.length) }),
  z.strictObject({ action: z.literal("stop"), id }),
  z.strictObject({ action: z.literal("cancel"), id }),
]);
export const projectSettings = z.strictObject({
  tasks: z.array(z.strictObject({ id, version, boardVersion: version, board: z.string(), title: z.string(),
    stage: z.string(), deadline: z.iso.date().nullable(), next: z.object({ id, title: z.string() }).nullable() })),
  contacts: z.array(z.strictObject({ id, title: z.string(), scheduledAt: date, state: z.string(),
    scheduleId: id.nullable().optional(), active: z.boolean().optional(), routine: z.string().nullable().optional() })),
});
export type ProjectCommand = z.infer<typeof projectCommand>;
export type ProjectSettings = z.infer<typeof projectSettings>;

export const readinessQuery = z.strictObject({ readiness: z.literal("1"), person: id.optional() });
const readinessPerson = z.strictObject({
  id, name: z.string(), board: z.boolean(), sector: z.boolean(), quota: z.boolean(),
  lastContact: date.nullable(), delivery: z.enum(["queued", "failed", "uncertain", "sent", "skipped"]).nullable(),
});
const readinessFlags = {
  scopes: z.boolean(), integration: z.boolean(), contact: z.boolean(), policy: z.boolean(),
  window: z.boolean(), companyQuota: z.boolean(), scheduler: z.boolean(), consumer: z.boolean(),
};
export const privateReadiness = z.strictObject({
  ...readinessFlags, teamId: z.string().nullable(),
  people: z.array(readinessPerson.extend({ teamId: z.string().nullable(), slackUser: z.string().nullable() })),
});
export const projectReadiness = z.strictObject({
  ...readinessFlags, connected: z.boolean(), oauth: z.boolean(), workerConfigured: z.boolean(),
  people: z.array(readinessPerson.extend({
    identity: z.enum(["missing", "mismatch", "linked", "active", "inactive", "unavailable"]),
  })),
});
export type ProjectReadiness = z.infer<typeof projectReadiness>;
