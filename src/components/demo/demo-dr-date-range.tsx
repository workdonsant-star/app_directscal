"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { PopoverContent, Popover } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";

export type DemoDrDateRange = {
  startOn: string | null;
  startTime: string | null;
  dueOn: string | null;
  dueTime: string | null;
};

type Edge = "start" | "due";

// Toda data tem horário: sem escolha explícita, vale o expediente padrão.
export const demoDrDefaultTimes = { start: "09:00", due: "18:00" } as const;

const weekdays = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const fieldLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const fullLabel = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });
const timeOptions = Array.from({ length: 48 }, (_, index) =>
  `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`);

function toDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function shortDay(iso: string) {
  return dayLabel.format(toDate(iso)).replace(" de ", " ").replace(".", "");
}

function withDefaults(range: DemoDrDateRange): DemoDrDateRange {
  return {
    ...range,
    startTime: range.startOn ? range.startTime ?? demoDrDefaultTimes.start : null,
    dueTime: range.dueOn ? range.dueTime ?? demoDrDefaultTimes.due : null,
  };
}

/** Texto do chip: só as datas, como na referência. */
export function formatDemoDrDateRange({ startOn, dueOn }: DemoDrDateRange) {
  if (startOn && dueOn) return `${shortDay(startOn)} → ${shortDay(dueOn)}`;
  if (dueOn) return `Até ${shortDay(dueOn)}`;
  if (startOn) return `A partir de ${shortDay(startOn)}`;
  return null;
}

export function formatDemoDrCardDates(range: DemoDrDateRange) {
  const { startOn, dueOn } = range;
  if (!startOn || !dueOn) return formatDemoDrDateRange(range);
  if (startOn === dueOn) return shortDay(startOn);
  if (startOn.slice(0, 7) === dueOn.slice(0, 7)) return `${startOn.slice(-2)}–${shortDay(dueOn)}`;
  if (startOn.slice(0, 4) === dueOn.slice(0, 4)) return `${shortDay(startOn)} – ${shortDay(dueOn)}`;
  return `${shortDay(startOn)} ${startOn.slice(0, 4)} – ${shortDay(dueOn)} ${dueOn.slice(0, 4)}`;
}

/** Texto completo, com horários, para a Atividade e leitores de tela. */
export function describeDemoDrDateRange(range: DemoDrDateRange) {
  const { startOn, startTime, dueOn, dueTime } = withDefaults(range);
  const part = (date: string | null, time: string | null) => date ? `${shortDay(date)}, ${time}` : null;
  const start = part(startOn, startTime);
  const due = part(dueOn, dueTime);
  if (start && due) return `${start} → ${due}`;
  return due ? `até ${due}` : start ? `a partir de ${start}` : null;
}

function monthDays(month: string) {
  const first = toDate(month);
  const start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + index);
    return toIso(day);
  });
}

function shiftMonth(month: string, delta: number) {
  const date = toDate(month);
  date.setUTCMonth(date.getUTCMonth() + delta, 1);
  return toIso(date);
}

function firstOfMonth(iso: string) {
  return `${iso.slice(0, 7)}-01`;
}

function sameRange(a: DemoDrDateRange, b: DemoDrDateRange) {
  return a.startOn === b.startOn && a.dueOn === b.dueOn && a.startTime === b.startTime && a.dueTime === b.dueTime;
}

/** Chip único de período no estilo Notion: grava ao fechar, com horário de início e fim sempre presentes. */
export function DemoDrDateRangePicker({ value, onSave, className }: {
  value: DemoDrDateRange;
  onSave: (value: DemoDrDateRange) => boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => withDefaults(value));
  const [edge, setEdge] = useState<Edge>("start");
  const [month, setMonth] = useState(firstOfMonth(value.startOn ?? value.dueOn ?? todayIso()));
  const [error, setError] = useState("");
  const label = formatDemoDrDateRange(value);
  const today = todayIso();

  function toggle(next: boolean) {
    if (next) {
      setDraft(withDefaults(value));
      setEdge(value.startOn && !value.dueOn ? "due" : "start");
      setMonth(firstOfMonth(value.startOn ?? value.dueOn ?? today));
      setError("");
      setOpen(true);
      return;
    }
    const { startOn, startTime, dueOn, dueTime } = draft;
    if (startOn && dueOn && startOn === dueOn && startTime && dueTime && startTime >= dueTime) {
      setError("No mesmo dia, o fim precisa ser depois do início.");
      return;
    }
    if (!sameRange(draft, withDefaults(value)) && !onSave(draft)) return;
    setOpen(false);
  }

  function pick(day: string) {
    setError("");
    if (edge === "start") {
      setDraft((current) => withDefaults({ ...current, startOn: day, dueOn: current.dueOn && current.dueOn < day ? null : current.dueOn }));
      setEdge("due");
      return;
    }
    // Um fim anterior ao início reinicia o período a partir desse dia.
    if (draft.startOn && day < draft.startOn) {
      setDraft((current) => withDefaults({ ...current, startOn: day, dueOn: null }));
      return;
    }
    setDraft((current) => withDefaults({ ...current, dueOn: day }));
  }

  function clear() {
    const empty = { startOn: null, startTime: null, dueOn: null, dueTime: null };
    setDraft(empty);
    if (onSave(empty)) setOpen(false);
  }

  const fields: { key: Edge; title: string; date: string | null; time: string | null; timeKey: "startTime" | "dueTime" }[] = [
    { key: "start", title: "Início", date: draft.startOn, time: draft.startTime, timeKey: "startTime" },
    { key: "due", title: "Fim", date: draft.dueOn, time: draft.dueTime, timeKey: "dueTime" },
  ];

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverPrimitive.Trigger title="Datas"
        aria-label={label ? `Datas: ${describeDemoDrDateRange(value)}` : "Definir datas"}
        className={cn(className, "tabular-nums", !label && "text-muted-foreground")}>
        <Calendar className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{label ?? "Datas"}</span>
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, "w-72 space-y-2 p-2")}>
        <div className="grid grid-cols-2 gap-1.5">
          {fields.map((field) => (
            <div key={field.key}
              className={cn("flex h-8 items-center rounded-md bg-input text-sm tabular-nums ring-inset transition-shadow",
                edge === field.key && "ring-2 ring-ring")}>
              <button type="button" aria-pressed={edge === field.key} onClick={() => setEdge(field.key)}
                aria-label={`${field.title}: ${field.date ? fieldLabel.format(toDate(field.date)) : "sem data"}`}
                className={cn("min-w-0 flex-1 cursor-pointer truncate pl-2 text-left outline-none",
                  !field.date && "text-muted-foreground")}>
                {field.date ? fieldLabel.format(toDate(field.date)).slice(0, 5) : field.title}
              </button>
              {field.date && field.time && (
                <Select value={field.time} items={timeOptions.map((time) => ({ value: time, label: time }))}
                  onValueChange={(next) => {
                    if (!next) return;
                    setError("");
                    setDraft((current) => ({ ...current, [field.timeKey]: next }));
                  }}>
                  <SelectPrimitive.Trigger aria-label={`Horário de ${field.title.toLocaleLowerCase("pt-BR")}`}
                    className="cursor-pointer rounded-sm px-2 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                    {field.time}
                  </SelectPrimitive.Trigger>
                  <SelectContent className={cn(menuSurfaceClass, "max-h-56 min-w-24")}>
                    {timeOptions.map((time) => (
                      <SelectItem key={time} value={time} className="tabular-nums">{time}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1 pl-1">
          <p className="flex-1 text-sm font-medium">{monthLabel.format(toDate(month)).replace(".", "")}</p>
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setMonth(firstOfMonth(today))}>
            Hoje
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>

        <div role="grid" aria-label={monthLabel.format(toDate(month))} className="grid grid-cols-7 text-center">
          {weekdays.map((day) => (
            <span key={day} aria-hidden="true" className="pb-1 text-xs text-muted-foreground">{day}</span>
          ))}
          {monthDays(month).map((day, index) => {
            const outside = day.slice(0, 7) !== month.slice(0, 7);
            const isStart = day === draft.startOn;
            const isDue = day === draft.dueOn;
            const hasRange = !!draft.startOn && !!draft.dueOn && draft.startOn !== draft.dueOn;
            const inBand = hasRange && day >= draft.startOn! && day <= draft.dueOn!;
            const column = index % 7;
            return (
              <div key={day} className={cn("py-0.5",
                inBand && "bg-brand-subtle",
                inBand && (isStart || column === 0) && "rounded-l-md",
                inBand && (isDue || column === 6) && "rounded-r-md")}>
                <button type="button" onClick={() => pick(day)} aria-label={fullLabel.format(toDate(day))}
                  aria-pressed={isStart || isDue}
                  className={cn(
                    "mx-auto flex size-8 cursor-pointer items-center justify-center rounded-md text-sm tabular-nums outline-none transition-colors hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring",
                    outside && "text-muted-foreground",
                    day === today && !isStart && !isDue && "ring-1 ring-inset ring-ring",
                    (isStart || isDue) && "bg-action-primary text-action-primary-foreground hover:bg-action-primary",
                  )}>
                  {Number(day.slice(8))}
                </button>
              </div>
            );
          })}
        </div>

        {error && <p role="alert" className="px-1 text-sm text-destructive">{error}</p>}

        <div className="border-t border-border pt-1">
          <button type="button" onClick={clear} disabled={!draft.startOn && !draft.dueOn}
            className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50">
            Limpar
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
