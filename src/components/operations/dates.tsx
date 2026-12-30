import { taskChipClass } from "@/components/task-fields";
import {
  DemoDrDateRangePicker, describeDemoDrDateRange, formatDemoDrDateRange,
  demoDrDefaultTimes, type DemoDrDateRange,
} from "@/components/demo/demo-dr-date-range";
import type { WorkItem } from "@/lib/contracts/mappers";

export function itemDates(item?: Pick<WorkItem, "schedule" | "deadline"> | null): DemoDrDateRange {
  return {
    startOn: item?.schedule?.startOn ?? null,
    startTime: item?.schedule?.startTime ?? null,
    dueOn: item?.deadline ?? null,
    dueTime: item?.deadline ? item.schedule?.dueTime ?? demoDrDefaultTimes.due : null,
  };
}

export function dateFields({ startOn, startTime, dueOn, dueTime }: DemoDrDateRange) {
  return { deadline: dueOn, schedule: startOn || dueOn ? { startOn, startTime, dueTime } : null };
}

export function WorkDates({ value, onSave, disabled, className = taskChipClass }: {
  className?: string;
  value: DemoDrDateRange;
  onSave: (dates: DemoDrDateRange) => void;
  disabled?: boolean;
}) {
  if (disabled) return <span className="tabular-nums" title={describeDemoDrDateRange(value) ?? undefined}>
    {formatDemoDrDateRange(value) ?? "—"}
  </span>;
  return <DemoDrDateRangePicker className={className}
    value={value} onSave={dates => { onSave(dates); return true; }} />;
}
