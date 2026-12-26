"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Plus } from "lucide-react";
import { useId, useRef, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { SidebarGroupLabel } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export function SidebarCreatePopover({
  groupLabel, label, maxLength,
  open, onOpenChange, name, onNameChange, onSubmit, saving = false, error,
}: {
  groupLabel: string;
  label: string;
  maxLength: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (name: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  saving?: boolean;
  error?: string | null;
}) {
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);

  return (
    <Popover open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <div className="group/sidebar-create flex items-center justify-between">
        <SidebarGroupLabel className="text-xs font-normal text-muted-foreground">{groupLabel}</SidebarGroupLabel>
        <PopoverPrimitive.Trigger aria-label={label} disabled={saving}
          className="mr-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-sidebar-foreground opacity-0 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:bg-sidebar-accent data-popup-open:opacity-100 group-hover/sidebar-create:opacity-100 group-data-[collapsible=icon]:hidden motion-reduce:transition-none [@media(pointer:coarse)]:opacity-100">
          <Plus className="size-4" aria-hidden="true" />
        </PopoverPrimitive.Trigger>
      </div>
      <PopoverContent side="right" align="start" initialFocus={nameInput} aria-label={label}
        className={cn(menuSurfaceClass, "w-[22rem] rounded-xl p-2")}>
        <form onSubmit={onSubmit} aria-busy={saving}>
          <div className="flex min-w-0 items-center gap-1 rounded-lg bg-input p-1 focus-within:ring-1 focus-within:ring-foreground/15">
            <input ref={nameInput} aria-label={label} required maxLength={maxLength} value={name} readOnly={saving}
              placeholder={label} aria-invalid={error ? true : undefined}
              aria-describedby={error ? id : undefined}
              onChange={(event) => onNameChange(event.target.value)}
              className="h-8 min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground" />
            <Button type="submit" size="sm" disabled={saving}
              className="h-8 bg-foreground px-3 text-background hover:bg-foreground/85 hover:text-background focus-visible:ring-ring">
              {saving ? "Adicionando…" : "Adicionar"}
            </Button>
          </div>
          {error && <p id={id} role="alert" className="px-2.5 pt-2 pb-1 text-sm text-destructive">{error}</p>}
        </form>
      </PopoverContent>
    </Popover>
  );
}
