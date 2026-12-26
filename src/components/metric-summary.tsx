import type { ReactNode } from "react";

export function MetricSummary({
  label,
  value,
  note,
  visual,
  children,
  "aria-label": ariaLabel = label,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  visual?: ReactNode;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <section aria-label={ariaLabel} className="grid gap-x-6 gap-y-2 rounded-xl bg-card p-5 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
      <p className="text-ui-kpi tabular-nums sm:col-start-1 sm:row-start-1">{value}</p>
      <p className="font-sans text-sm font-normal text-muted-foreground sm:col-start-1 sm:row-start-2">{label}</p>
      {note && <p className="text-xs text-muted-foreground sm:col-start-1 sm:row-start-3">{note}</p>}
      {visual && <div className="mt-4 self-center sm:col-start-2 sm:row-start-1 sm:mt-0">{visual}</div>}
      <div className="min-w-0 font-sans text-sm font-normal text-muted-foreground sm:col-start-2 sm:row-start-2">{children}</div>
    </section>
  );
}
