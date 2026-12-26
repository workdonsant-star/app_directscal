import { allocateAdministrativeCosts, type WorkInterval } from "@/lib/data/cost-allocation";
import type { MonthlyStructure } from "@/lib/contracts/administrative-cost";
import type { DemoState } from "./demo-state";

export function demoDrCostMonth(state: DemoState, now: number) {
  const date = new Date(now);
  return state.drCosts?.selectedMonth ?? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function demoDrStructure(state: DemoState, month: string): MonthlyStructure | undefined {
  return state.drCosts?.months[month] ?? (month === "2026-12" ? { totalCents: 12_000_000, capacityHours: 360 } : undefined);
}

export type { WorkInterval };

export function allocateDemoDrCosts(intervals: WorkInterval[], structure?: MonthlyStructure) {
  return allocateAdministrativeCosts(intervals, structure, demoDrBusinessHours);
}

// Expediente usado para estimar capacidade em atividade: segunda a sexta, das 09:00 às 18:00.
const workdayStartHour = 9;
const workdayEndHour = 18;

/** Horas de expediente (seg a sex, 09:00 às 18:00, horário local) contidas no intervalo. */
export function demoDrBusinessHours(start: number, end: number) {
  if (end <= start) return 0;
  let total = 0;
  const day = new Date(start);
  day.setHours(0, 0, 0, 0);
  while (day.getTime() < end) {
    const weekday = day.getDay();
    if (weekday !== 0 && weekday !== 6) {
      const open = new Date(day).setHours(workdayStartHour, 0, 0, 0);
      const close = new Date(day).setHours(workdayEndHour, 0, 0, 0);
      total += Math.max(0, Math.min(close, end) - Math.max(open, start));
    }
    day.setDate(day.getDate() + 1);
  }
  return total / (60 * 60 * 1000);
}
