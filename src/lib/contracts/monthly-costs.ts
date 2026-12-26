import { z } from "zod";
import { costMonthSchema, monthlyStructureSchema } from "./administrative-cost";

const id = z.uuid();
const cents = z.int().nonnegative().max(100_000_000_000);
const hours = z.number().nonnegative().max(1_000_000);
const label = z.string().trim().min(1).max(100);
const revision = z.int().nonnegative();
const expense = z.strictObject({
  type: z.enum(["salario","encargos","beneficio","bonus","fixo"]), person: id.nullable(),
  name: label, amount: cents.nullable(), basisPoints: z.int().min(0).max(10000).nullable(),
}).refine(row => (row.type === "fixo") === (row.person === null) &&
  (row.type === "bonus" ? row.basisPoints !== null : row.amount !== null && row.basisPoints === null));
const option = z.strictObject({
  product: id, level: label, units: z.int().positive().max(10000),
  profile: z.enum(["afiliado","produtor"]), amount: cents.nullable(),
}).refine(row => row.profile === "produtor" || row.amount !== null);
const stamp = z.iso.datetime({ local: true, precision: -1 }).refine(s => s.length === 16);
const interval = z.strictObject({ task: id, person: id, start: stamp, end: stamp }).refine(row => row.start < row.end);
const metric = z.strictObject({
  unit: label, previousAccepted: z.int().nonnegative(), accepted: z.int().nonnegative(),
  previousHours: hours.positive(), hours: hours.positive(), previousManager: hours, manager: hours,
  previousTeam: hours, team: hours, consultant: hours, ai: cents, reviewCost: cents,
  cash: cents, savings: cents, limits: z.string().trim().min(1).max(500),
});
export function totalExpenses(rows: z.infer<typeof expense>[]) {
  return rows.reduce((sum,row) => sum + (row.amount ?? 0),0);
}
export const costSheet = z.strictObject({
  month: costMonthSchema, capacityHours: monthlyStructureSchema.shape.capacityHours,
  expenses: z.array(expense).max(1000), options: z.array(option).max(1000),
  intervals: z.array(interval).max(3000), productivity: metric.nullable(),
}).refine(sheet => {
  const origins = sheet.expenses.map(r => [r.person,r.type,r.type === "salario" ? "" : r.name.toLowerCase()].join("/"));
  const products = sheet.options.map(r => [r.product,r.level.toLowerCase(),r.units].join("/"));
  const consistent = sheet.options.every(r => sheet.options.every(s => r.product !== s.product ||
    (r.profile === s.profile && (r.profile === "afiliado" || r.amount === s.amount))));
  const sorted = [...sheet.intervals].sort((a,b) => a.start.localeCompare(b.start));
  const ends = new Map<string,string>();
  return consistent && new Set(origins).size === origins.length && new Set(products).size === products.length &&
    cents.safeParse(totalExpenses(sheet.expenses)).success && sorted.every(row => {
      const key = row.person + row.task;
      if (!row.start.startsWith(sheet.month) || !row.end.startsWith(sheet.month) || (ends.get(key) ?? "") > row.start) return false;
      ends.set(key,row.end);
      return true;
    });
});
export const costQuery = z.strictObject({ month: costMonthSchema });
export const costWrite = z.strictObject({ revision, reason: z.string().trim().min(1).max(400), sheet: costSheet });
const entry = z.strictObject({ id, name: z.string() });
const sources = z.strictObject({
  people: z.array(entry), products: z.array(entry), offers: z.array(entry.extend({ product: id.nullable() })),
  tasks: z.array(entry.extend({ offer: id.nullable() })),
  editorial: z.strictObject({ drafts: z.int(), generationMs: z.int(), reviewMinutes: z.int(), reviews: z.int(), corrections: z.int() }),
});
export const costWorkspace = z.strictObject({ sources, versions: z.array(z.strictObject({
  version: z.int().positive(), recordedAt: z.iso.datetime({ offset: true }), reason: z.string(), sheet: costSheet, sources,
})) });
export type CostSheet = z.infer<typeof costSheet>;
export type CostSources = z.infer<typeof sources>;
export type CostWorkspace = z.infer<typeof costWorkspace>;
export type CostWrite = z.infer<typeof costWrite>;
