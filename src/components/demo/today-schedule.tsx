"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { postponement, week } from "./today-schedule-data";
import { useToday } from "./today-context";
import { deliveryDay, type Initiative } from "./today-data";
import { InitiativeFacts } from "./today-parts";
import styles from "./today.module.css";

function ScheduleItem({ row, selected }: { row: Initiative; selected: boolean }) {
  const { pending, open } = useToday();
  const late = row.status === "late";
  const waiting = pending.findIndex((decision) => decision.row === row.id);
  return (
    <Popover defaultOpen={selected}>
      <PopoverPrimitive.Trigger data-slot="schedule-item" className="block w-full py-2.5 text-left hover:bg-muted/60">
        <span className="block text-[13px] font-medium">{row.offer}</span>
        <span className="block text-xs text-muted-foreground">{row.title}</span>

        <span className={cn("block text-xs", late ? "text-destructive" : "text-muted-foreground")}>
          {late ? "Atraso em " : ""}{row.stages[row.step]}
        </span>
        {late && row.dateAtRisk && <span className="block text-xs text-destructive">Data em risco</span>}
        {waiting >= 0 && (
          <span className="flex items-center gap-1.5 text-xs font-medium">
            {open && <span className={styles.number}>{waiting + 1}</span>}Aguarda sua decisão
          </span>
        )}
      </PopoverPrimitive.Trigger>
      <PopoverContent className="w-[330px] space-y-3 p-4 text-[13px] leading-5">
        <PopoverPrimitive.Title className="text-sm font-semibold">{row.offer} · {row.title}</PopoverPrimitive.Title>
        <InitiativeFacts row={row} />
      </PopoverContent>
    </Popover>
  );
}

export function TodaySchedule({ rows, selected }: {
  rows: Initiative[];
  selected?: string | null;
}) {
  const { answers } = useToday();
  const accepted = !!answers.fechamento;
  const finished = rows.find((row) => row.id === selected && row.status === "fim");
  const active = rows.filter((row) => row.status !== "fim" && !(accepted && postponement.some((item) => item.row === row.id)));
  return (
    <section aria-labelledby="today-schedule" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="today-schedule" className="font-heading text-lg font-semibold">Próximas entregas</h2>
      </div>
      {finished && (
        <div className="mt-4">
          <h3 className="font-sans text-sm font-semibold">{finished.offer} · {finished.title} · Concluída</h3>
          <div className={cn("mt-2 rounded-xl", styles.detail)}><InitiativeFacts row={finished} /></div>
        </div>
      )}
      <ol className={cn("mt-4", styles.week)}>
        {week.map(([day, label]) => {
          const items = active.filter((row) => deliveryDay(row) === day);
          return (
            <li key={day} className="min-w-0">
              <h3 className="flex justify-between border-b pb-2 font-sans text-[13px]">
                <span className="font-medium">{label}</span><span className="text-muted-foreground">{day} dez</span>
              </h3>
              <div className="divide-y">
                {items.map((row) => <ScheduleItem key={row.id} row={row} selected={row.id === selected} />)}
                {!items.length && <p className="py-2.5 text-xs text-muted-foreground">Sem entregas</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
