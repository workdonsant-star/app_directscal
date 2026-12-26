import { z } from "zod";

export const pipelineMemberRoleSchema = z.enum(["member", "leader"]);
export const pipelineMembershipSchema = z.record(z.string().min(1).max(100), pipelineMemberRoleSchema);
export type PipelineMembership = z.infer<typeof pipelineMembershipSchema>;
