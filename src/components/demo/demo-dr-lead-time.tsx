"use client";

import { Timer } from "lucide-react";
import { useEffect, useState } from "react";

import type { demoDrTaskMetrics } from "@/lib/data/demo/demo-dr-offer-summary";
import { cn } from "@/lib/utils";

const hour = 60 * 60 * 1000;

export function formatDemoDrDuration(ms: number) {
  if (ms < hour) return "menos de 1 h";
  const hours = Math.floor(ms / hour);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} d ${rest} h` : `${days} d`;
}

// Relógio de minuto em minuto, só no navegador: o primeiro render (servidor e hidratação) fica sem horário.
export function useDemoDrNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function DemoDrLeadTime({ window, done }: {
  window: ReturnType<typeof demoDrTaskMetrics>["window"] | undefined;
  done: boolean;
}) {
  let label = "Sem início";
  let detail = "Defina a data de início para calcular o lead time.";
  if (window?.kind === "nao-iniciada") {
    label = "Não iniciada";
    detail = "O início ainda não chegou.";
  } else if (window?.kind === "ok") {
    label = formatDemoDrDuration(window.end - window.start);
    detail = done ? "Do início à conclusão." : "Do início até agora, em operação.";
  }

  return (
    <span title={`Lead time · ${detail}`} aria-label={`Lead time: ${label}. ${detail}`}
      className="inline-flex h-8 min-w-0 cursor-default items-center gap-2 rounded-md px-2 text-sm text-foreground">
      <Timer className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className={cn("truncate tabular-nums", label === "Sem início" && "text-muted-foreground")}>{label}</span>
      <span className="text-xs text-muted-foreground">lead time</span>
    </span>
  );
}
