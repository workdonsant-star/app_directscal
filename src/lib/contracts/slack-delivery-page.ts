import { z } from "zod";

export const slackDeliveryPageSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    eventId: z.string(),
    source: z.enum(["rotina", "consulta", "projeto"]),
    cycleId: z.string().nullable(),
    status: z.string(),
    attempts: z.number().int().nonnegative(),
    retryable: z.boolean(),
    nextAttemptAt: z.string(),
    channel: z.string().nullable(),
    messageTs: z.string().nullable(),
    deliveredTs: z.string().nullable(),
    errorCode: z.string().nullable(),
    receivedAt: z.string(),
    updatedAt: z.string(),
  })),
  nextCursor: z.string().nullable(),
});

export type SlackDeliveryPage = z.infer<typeof slackDeliveryPageSchema>;

const monitorCount = z.int().nonnegative();
const monitorTime = z.iso.datetime({ offset: true }).nullable();
const incident = z.enum(["exposure", "write", "recipient", "duplicate", "approval", "release"]);
export const monitorQuery = z.strictObject({ monitor: z.literal("1") });
export const monitorChange = z.strictObject({ revision: monitorCount, event: incident });
export const monitorSnapshot = z.strictObject({
  revision: monitorCount, event: incident.nullable(), changedAt: monitorTime,
  queued: monitorCount, oldestSeconds: monitorCount.nullable(), attempts: monitorCount, lastProcessing: monitorTime,
  inFlight: monitorCount, stuck: monitorCount, failures: monitorCount, uncertain: monitorCount,
  replays: monitorCount, duplicates: monitorCount, openCases: monitorCount,
  corrections: monitorCount, unresolved: monitorCount,
});
export type MonitorChange = z.infer<typeof monitorChange>;
export type MonitorSnapshot = z.infer<typeof monitorSnapshot>;
