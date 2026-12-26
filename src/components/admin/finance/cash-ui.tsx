import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { CATEGORIES, UNCATEGORIZED, type CashData, type CashPeriod } from "@/lib/finance/model";

const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const signedCurrency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", signDisplay: "exceptZero" });
const longMonth = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

const dateValue = (date: string) => new Date(`${date}T00:00:00Z`);

export const money = (amount: number | null, signed = false) =>
  amount === null ? "—" : (signed ? signedCurrency : currency).format(amount / 100);
export const dateLabel = (date: string) => fullDate.format(dateValue(date));
export const dayLabel = (date: string) => shortDate.format(dateValue(date));
export const monthLabel = (month: string) => longMonth.format(dateValue(`${month}-01`));
export const monthShort = (month: string) => shortMonth.format(dateValue(`${month}-01`)).replace(".", "");
export const periodLabel = (period: CashPeriod) => `${dateLabel(period.from)} a ${dateLabel(period.through)}`;
export const amountInput = (amount: number) => decimal.format(amount / 100);

export const countLabel = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`;

export type SaveCash = (
  update: (current: CashData) => CashData,
  message: string,
  onError: (message: string) => void,
) => Promise<boolean>;

export function CategoryOptions({ id, data }: { id: string; data: CashData }) {
  const categories = new Set([UNCATEGORIZED, ...CATEGORIES, ...data.rules.map((rule) => rule.category)]);
  for (const transaction of data.transactions) categories.add(transaction.category);
  for (const plan of data.plans) categories.add(plan.category);
  return <datalist id={id}>{[...categories].sort((a, b) => a.localeCompare(b, "pt-BR")).map((name) => <option key={name} value={name} />)}</datalist>;
}

export function CashField({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <label className="text-sm font-medium" htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

export function CashEmpty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-md text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function CashError({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null;
}

export function CashPagination({ page, count, size, onChange }: {
  page: number; count: number; size: number; onChange: (page: number) => void;
}) {
  if (count <= size) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground tabular-nums">
        {page * size + 1}–{Math.min((page + 1) * size, count)} de {count}
      </span>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={page === 0} onClick={() => onChange(page - 1)}>Anterior</Button>
        <Button type="button" variant="outline" size="sm" disabled={(page + 1) * size >= count} onClick={() => onChange(page + 1)}>Próxima</Button>
      </div>
    </div>
  );
}
