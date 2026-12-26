"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Eye, EyeOff } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const rowClass = "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring";

export function SectionLabel({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return (
    <p className={cn("px-2 pb-1 text-xs font-medium text-muted-foreground", first ? "pt-1" : "pt-3")}>
      {children}
    </p>
  );
}

export function Option({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect} className={cn(rowClass, "justify-between")}>
      <span className="flex min-w-0 items-center gap-2.5">{children}</span>
      {selected && <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </button>
  );
}

export function VisibilityRow({ label, shown, icon, onToggle }: { label: string; shown: boolean; icon: React.ReactNode; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={shown} onClick={onToggle} className={rowClass}>
      {icon}
      <span className={cn("min-w-0 flex-1 truncate", !shown && "text-muted-foreground")}>{label}</span>
      {shown
        ? <Eye className="size-4 shrink-0 text-foreground" aria-hidden="true" />
        : <EyeOff className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </button>
  );
}

export const triggerClass = "relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 text-sm font-medium whitespace-nowrap text-foreground/60 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:text-foreground dark:text-muted-foreground dark:hover:text-foreground [&_svg]:size-4 [&_svg]:shrink-0";

export function BoardSort({choices,sort,onChange,className,busy}:{
  choices:{value:string;label:string}[];
  sort?:{field:string;direction:"asc"|"desc"};
  onChange:(field?:string,direction?:"asc"|"desc")=>void;
  className?:string;
  busy?:boolean;
}) {
  const descending = sort?.direction === "desc";
  const Direction = descending ? ArrowDown : ArrowUp;
  const directionLabel = descending ? "Decrescente. Mudar para crescente" : "Crescente. Mudar para decrescente";
  return (
    <Popover>
      <PopoverPrimitive.Trigger disabled={busy} aria-label="Ordenar tarefas" title="Ordenar tarefas"
        className={cn(triggerClass, sort && "text-foreground dark:text-foreground", className)}>
        <ArrowUpDown aria-hidden="true" />
        {sort && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" aria-hidden="true" />}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass, "w-64 p-1.5 pb-3")}>
        <SectionLabel first>Ordenar por</SectionLabel>
        <div className="flex items-center gap-1 px-2">
          <Select disabled={busy} items={choices} value={sort?.field ?? "default"} onValueChange={(field) => {
            if (field) onChange(field==="default" ? undefined : field);
          }}>
            <SelectTrigger aria-label="Ordenar por" className="flex-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              {choices.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          {sort && (
            <button type="button" disabled={busy} title={directionLabel} aria-label={directionLabel}
              className={cn(rowClass, "size-8 justify-center bg-action-neutral")}
              onClick={() => onChange(sort.field, descending ? "asc" : "desc")}>
              <Direction className="size-4 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
