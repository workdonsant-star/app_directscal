import { z } from "zod";
import { projectToday } from "@/lib/contracts/project-today";

const id = z.uuid().toLowerCase();
const instant = z.iso.datetime({ offset: true }).nullable();
export const personalReportQuery = z.strictObject({ id: id.optional() });
export const personalReports = z.strictObject({
  selected: id.nullable(),
  periods: z.array(z.strictObject({
    id, kind: z.enum(["week", "month"]), start: z.iso.date(), end: z.iso.date(), timeZone: projectToday.shape.timeZone,
  })).max(64),
  tasks: z.array(z.strictObject({
    id, title: z.string(), pipelineId: id, previous: z.boolean(), deliveredAt: instant, dueAt: instant,
    adjustments: z.int().nonnegative(), reworked: z.boolean(),
  })),
}).refine(({ selected, periods, tasks }) =>
  (selected === null ? !periods.length && !tasks.length : periods.some(p => p.id === selected)) &&
  new Set(periods.map(p => p.id)).size === periods.length &&
  new Set(tasks.map(t => t.id + t.previous)).size === tasks.length);
export type PersonalReports = z.infer<typeof personalReports>;
