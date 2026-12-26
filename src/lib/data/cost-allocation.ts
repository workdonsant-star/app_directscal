import type { MonthlyStructure } from "@/lib/contracts/administrative-cost";

export type WorkInterval = { id: string; owner: string; start: number; end: number };

export function allocateAdministrativeCosts(intervals: WorkInterval[], structure: MonthlyStructure | undefined, elapsed: (start: number, end: number) => number) {
  const byOwner = new Map<string, { time: number; id: string; entering: boolean }[]>();
  for (const { owner, start, end, id } of intervals) {
    if (end <= start) continue;
    const events = byOwner.get(owner) ?? [];
    events.push({ time: start, id, entering: true }, { time: end, id, entering: false });
    byOwner.set(owner, events);
  }

  // Cada intervalo entre mudanças consome, no máximo, uma vez o tempo do responsável.
  const hours = new Map<string, number>();
  for (const events of byOwner.values()) {
    const active = new Set<string>();
    let previous = 0;
    for (const { time, id, entering } of events.sort((a, b) => a.time - b.time || Number(a.entering) - Number(b.entering))) {
      if (active.size && time > previous) {
        const share = elapsed(previous, time) / active.size;
        for (const key of active) hours.set(key, (hours.get(key) ?? 0) + share);
      }
      if (entering) active.add(id);
      else active.delete(id);
      previous = time;
    }
  }

  const used = Array.from(hours.values()).reduce((total, value) => total + value, 0);
  const cents = new Map<string, number>();
  let allocated = 0;
  if (structure) {
    const denominator = Math.max(structure.capacityHours, used);
    // Arredondar o acumulado conserva os centavos mesmo com tarefas simultâneas.
    let cumulative = 0;
    for (const id of Array.from(hours.keys()).sort()) {
      cumulative += hours.get(id)!;
      const next = Math.min(structure.totalCents, Math.round(structure.totalCents * (cumulative / denominator)));
      cents.set(id, next - allocated);
      allocated = next;
    }
  }
  return { hours, cents, used, allocated, remaining: structure ? structure.totalCents - allocated : null };
}

