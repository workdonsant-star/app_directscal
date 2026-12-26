"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";

import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { demoDrPriorities } from "@/lib/data/demo/demo-dr-operations";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";
import styles from "./demo-dr-task-dialog.module.css";

export type DemoDrPriority = (typeof demoDrPriorities)[number];

// Ordem do menu: da mais urgente para a mais baixa.
const menuOrder: DemoDrPriority[] = ["Urgente", "Alta", "Normal", "Baixa"];
// Ícones de prioridade em cores de semáforo: Urgente vermelho (seta para cima), Alta âmbar
// (triângulo), Normal verde (traço) e Baixa cinza em contorno (triângulo para baixo). Sem caixa:
// ícone e texto soltos, como o status, herdando o tamanho de texto de onde aparece.
const iconTone: Record<DemoDrPriority, string> = {
  Urgente: styles.flagUrgent, Alta: styles.flagHigh, Normal: styles.flagNormal, Baixa: styles.flagLow,
};

export function DemoDrPriorityIcon({ priority, className }: { priority: DemoDrPriority; className?: string }) {
  const low = priority === "Baixa";
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={cn("size-3.5 shrink-0", iconTone[priority], className)}>
      {low
        ? <circle cx={8} cy={8} r={7.1} fill="none" stroke="currentColor" strokeWidth={1.3} />
        : <circle cx={8} cy={8} r={7.75} fill="currentColor" />}
      {priority === "Urgente" && (
        <path d="M8 11.6V4.6M4.9 7.6 8 4.5l3.1 3.1" fill="none" stroke="var(--background)" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
      )}
      {priority === "Alta" && <path d="M8 4.6 11.3 10.6H4.7Z" fill="var(--background)" stroke="var(--background)" strokeWidth={0.8} strokeLinejoin="round" />}
      {priority === "Normal" && <path d="M4.6 8h6.8" stroke="var(--background)" strokeWidth={2.1} strokeLinecap="round" />}
      {low && <path d="M8 10.9 5.2 6H10.8Z" fill="currentColor" stroke="currentColor" strokeWidth={0.7} strokeLinejoin="round" />}
    </svg>
  );
}

export function DemoDrPriorityPill({ priority }: { priority: DemoDrPriority }) {
  return (
    <span className="inline-flex items-center gap-2">
      <DemoDrPriorityIcon priority={priority} />{priority}
    </span>
  );
}

/** Chip de prioridade: etiqueta com ícone, lista curta sem busca nem atalhos. */
export function DemoDrPriorityPicker({ value, onChange, className }: {
  value: DemoDrPriority;
  onChange: (value: DemoDrPriority) => void;
  className?: string;
}) {
  return (
    <Select value={value} items={menuOrder.map((option) => ({ value: option, label: option }))}
      onValueChange={(next) => { if (next && next !== value) onChange(next); }}>
      <SelectPrimitive.Trigger title="Prioridade" aria-label={`Prioridade: ${value}`} className={className}>
        <DemoDrPriorityPill priority={value} />
      </SelectPrimitive.Trigger>
      <SelectContent className={cn(menuSurfaceClass, "min-w-44")}>
        {menuOrder.map((option) => (
          <SelectItem key={option} value={option}>
            <DemoDrPriorityPill priority={option} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
