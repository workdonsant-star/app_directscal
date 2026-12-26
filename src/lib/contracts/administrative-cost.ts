import { z } from "zod";

export const costMonthSchema = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/);

export const monthlyStructureSchema = z.strictObject({
  totalCents: z.int().nonnegative().max(100_000_000_000),
  capacityHours: z.number().positive().max(1_000_000),
});

export const administrativeCostsSchema = z.strictObject({
  selectedMonth: costMonthSchema.optional(),
  months: z.record(costMonthSchema, monthlyStructureSchema),
});
export type MonthlyStructure = z.infer<typeof monthlyStructureSchema>;
