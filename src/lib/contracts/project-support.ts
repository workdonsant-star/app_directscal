import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { activityEvent } from "@/lib/contracts/project-activity";

const timestamp = z.iso.datetime({ offset: true });
const agent = activityEvent.shape.agent;
const state = z.enum(["open", "review", "closed"]);
const source = { organizationId: id, protocol: id };
export const caseReference = z.strictObject(source);
export const queueFilter = z.strictObject({
  organizationId: id.optional(), agent: agent.optional(), state: state.optional(),
  reviewer: z.union([id, z.literal("unassigned")]).optional(),
  page: z.coerce.number().int().positive().max(100000).default(1),
});
export type QueueFilter = z.infer<typeof queueFilter>;
const event = { ...source, id, note: z.string().trim().min(3).max(2000) };
export const caseUpdate = z.discriminatedUnion("action", [
  z.strictObject({ ...event, action: z.literal("claim"), previous: z.null() }),
  z.strictObject({ ...event, action: z.literal("note"), previous: id }),
  z.strictObject({ ...event, action: z.literal("close"), previous: id,
    evidence: z.string().trim().min(3).max(1200), response: z.string().trim().min(3).max(1600) }),
]);
const names = z.strictObject({ id, name: z.string() }).array();
const common = { ...source, agent, state, title: z.string(), company: z.string(), createdAt: timestamp };
export const supportQueue = z.strictObject({
  companies: names, reviewers: names, page: z.int().positive(), total: z.int().nonnegative(),
  cases: z.strictObject({ ...common, reviewer: z.string().nullable() }).array().max(30),
});
export const supportCase = z.strictObject({
  ...common, reporter: z.string(), reason: z.string(), mine: z.boolean(), lastEvent: id.nullable(),
  version: z.int().positive(), actionId: id, itemId: id, actionAt: timestamp,
  channel: z.enum(["panel","slack"]), category: activityEvent.shape.category, kind: activityEvent.shape.kind,
  outcome: activityEvent.shape.outcome, pending: activityEvent.shape.pending, basis: activityEvent.shape.basis,
  correction: z.strictObject({ at: timestamp, source: z.string(), target: z.string(), protocol: id,
    sourceVersion: z.int().positive(), targetVersion: z.int().positive() }).nullable(),
  current: z.strictObject({ version: z.int().positive(), archived: z.boolean(), stage: z.string().nullable(),
    deadline: z.iso.date().nullable() }).nullable(),
  history: z.array(z.strictObject({ id, at: timestamp, actor: z.string(), action: z.enum(["claim", "note", "close"]),
    note: z.string(), evidence: z.string().nullable(), response: z.string().nullable() })),
});
export type SupportCase = z.infer<typeof supportCase>;
export type SupportQueue = z.infer<typeof supportQueue>;
export type CaseReference = z.infer<typeof caseReference>;
