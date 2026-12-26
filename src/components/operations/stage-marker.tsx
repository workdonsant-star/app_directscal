import { cn } from "@/lib/utils";
import styles from "@/components/demo/demo-dr-board.module.css";

import type { StageColor } from "@/lib/contracts/work-pipelines";

export function stageColor(phase:string):StageColor {
  const colors: Record<string,StageColor> = {
    "Em produção":"blue", "Em revisão":"purple", "Ajuste":"orange", "Backlog":"red", "Concluída":"teal",
  };
  return colors[phase] ?? "gray";
}

export function stageTone(color: StageColor) {
  const colors: Record<StageColor, [string,string]> = {
    gray:[styles.columnGray,"text-muted-foreground"],
    blue:[styles.columnBlue,"text-[var(--palette-blue-200)]"],
    purple:[styles.columnPurple,"text-[var(--palette-purple-200)]"],
    orange:[styles.columnOrange,"text-[var(--palette-orange-200)]"],
    red:[styles.columnRed,"text-[var(--palette-red-200)]"],
    teal:[styles.columnTeal,"text-[var(--palette-teal-200)]"],
  };
  return colors[color];
}

export function StageMarker({ phase, color }: { phase: string; color?:StageColor }) {
  const [, dot] = stageTone(color ?? stageColor(phase));
  return (
      <svg aria-hidden="true" className={cn("size-3.5 shrink-0",dot)} viewBox="0 0 14 14">
        {phase==="Concluída" ? <circle cx="7" cy="7" r="6.75" fill="currentColor"/> : <>
          <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 1.95"/>
          {phase!=="A fazer" && <circle cx="7" cy="7" r="3" fill="currentColor"/>}
        </>}
      </svg>
  );
}
