import { z } from "zod";

const id = z.uuid();
export const bellPage = z.strictObject({ before: id.optional() });
export const bellRead = z.strictObject({ id });
export const bellFeed = z.strictObject({
  unread: z.int().nonnegative(), more: z.boolean(),
  groups: z.array(z.strictObject({
    groupId: id, id, createdAt: z.iso.datetime({ offset: true }), unread: z.boolean(),
    kind: z.enum(["assigned", "reassigned", "deadline", "dependency_deadline", "mention", "reply", "blocked",
      "released", "review", "adjust", "approved", "handoff", "risk", "recovered", "decision", "outcome"]),
    sources: z.array(z.strictObject({ id, pipelineId: id, title: z.string(), commentId: id.nullable() })).min(1),
  })).max(20),
});
export type BellFeed = z.infer<typeof bellFeed>;
