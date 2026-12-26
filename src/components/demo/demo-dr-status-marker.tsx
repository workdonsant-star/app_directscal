"use client";

import type { DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";
import { cn } from "@/lib/utils";
import { demoDrStatusDotClass, useDemoDrStatuses } from "./demo-dr-statuses";

// Na cor do status (padrão ou editada). A fazer é o anel tracejado vazio; Concluída, a bolinha sólida; os demais status
// (inclusive os renomeados) usam o símbolo padrão: anel tracejado com uma bolinha sólida no centro.
export function DemoDrStatusMarker({ status, className }: { status: DemoDrStatus; className?: string }) {
  const statuses = useDemoDrStatuses();
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true" className={cn("size-3.5 shrink-0", demoDrStatusDotClass[statuses.color(status)], className)}>
      {status === "Concluída" ? (
        <circle cx={7} cy={7} r={6.75} fill="currentColor" />
      ) : (
        <>
          <circle cx={7} cy={7} r={6} fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray="2.2 1.95" />
          {status !== "A fazer" && <circle cx={7} cy={7} r={3} fill="currentColor" />}
        </>
      )}
    </svg>
  );
}
