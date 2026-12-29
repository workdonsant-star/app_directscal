"use client";
import { Progress } from "@base-ui/react/progress";
import { cn } from "@/lib/utils";
import type { Initiative } from "./today-data";

export function Meter({
  label = "Progresso",
  value,
  total,
  capacity,
  late,
  completed,
}: {
  label?: string;
  value: number;
  total: number;
  capacity?: number;
  late?: boolean;
  completed?: boolean;
}) {
  return (
    <Progress.Root render={<span />} value={value} max={total || 1} aria-label={label}
      className="relative my-2 block w-full">
      <Progress.Track render={<span />} className={cn("block h-1.5 rounded-sm bg-muted", late && "bg-destructive")}>
        <Progress.Indicator render={<span />} className={cn("block h-full rounded-sm", completed ? "bg-(--today-done)" : "bg-(--today-active)", late && "border-r-2 border-card")} />
      </Progress.Track>
      {capacity && total > 0 && (
        <i className="absolute -top-1 h-3.5 w-0.5 bg-muted-foreground" style={{ left: (100 * capacity) / total + "%" }} />
      )}
    </Progress.Root>
  );
}

export function InitiativeFacts({ row }: { row: Initiative }) {
  const facts = row.facts ?? [
    row.note,
    row.step ? row.stages.slice(0, row.step).join(" · ") : "Briefing preparado pelo Symbach.",
    row.stages[row.step] ? `Próxima etapa · ${row.stages[row.step]}` : "Resultado registrado.",
  ];
  return (
    <>
      {["O que aconteceu", "O que já foi feito", "O que vem agora"].map((title, i) => (
        <div key={title}>
          <strong className="font-semibold">{title}</strong>
          <p className="mt-1 text-muted-foreground">{facts[i]}</p>
        </div>
      ))}
    </>
  );
}
