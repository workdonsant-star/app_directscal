import { z } from "zod";
import { projectPortfolio } from "@/lib/contracts/project-work";

const id = z.uuid().toLowerCase();
const version = z.int().positive().max(2147483647);
export const todayQuery = z.strictObject({ today: z.literal("1") });
export const todayVisit = z.strictObject({
  action: z.literal("seen"),
  items: z.array(z.strictObject({ id, version })).min(1).max(1000)
    .refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
});
export const todayRecorded = z.strictObject({ recorded: z.literal(true) });
const context = {
  timeZone: z.enum(["America/Sao_Paulo", "America/Manaus", "America/Rio_Branco", "America/Fortaleza"]),
  seen: z.record(id, version), actions: z.array(z.strictObject({ id, kind: z.enum(["created", "confirmed"]) })),
  differences: z.record(id, z.array(z.enum(["stage", "assignee", "deadline", "title"]))),
};
export const todaySources = z.strictObject({ ...context, portfolio: z.unknown(), owner: z.boolean(), boards: id.array() });
export const projectToday = projectPortfolio.extend(context);
export type ProjectToday = z.infer<typeof projectToday>;
export type TodayVisit = z.infer<typeof todayVisit>;
