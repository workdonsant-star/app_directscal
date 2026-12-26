import { totalExpenses, type CostSheet, type CostSources } from "@/lib/contracts/monthly-costs";
import { allocateAdministrativeCosts } from "./cost-allocation";

export function monthlyCosts(sheet: CostSheet, sources: CostSources) {
  const total = totalExpenses(sheet.expenses);
  const complete = !sheet.expenses.some(row => row.amount === null);
  const intervals = sheet.intervals.map(row => ({ id: row.task, owner: row.person,
    start: Date.parse(row.start + "Z"), end: Date.parse(row.end + "Z") }));
  const result = allocateAdministrativeCosts(intervals, complete ? { totalCents: total, capacityHours: sheet.capacityHours } : undefined,
    (start,end) => (end-start)/3600000);
  const byOffer = new Map<string | null, number>();
  for (const [id,amount] of result.cents) {
    const offer = sources.tasks.find(task => task.id === id)?.offer ?? null;
    byOffer.set(offer,(byOffer.get(offer) ?? 0) + amount);
  }
  const p = sheet.productivity;
  const productivity = p && {
    previous: p.previousAccepted/p.previousHours, current: p.accepted/p.hours,
    coordination: p.previousManager + p.previousTeam - p.manager - p.team,
    consulting: p.consultant + sources.editorial.reviewMinutes/60,
  };
  const commercial = sheet.options.map(row => ({ ...row,
    perSale: row.amount === null ? null : row.profile === "produtor" ? row.amount * row.units : row.amount }));
  return { total, complete, used: result.used, allocated: result.allocated, remaining: result.remaining, byOffer, productivity, commercial };
}
