"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Bell } from "lucide-react";
import type { ReactNode } from "react";

import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function SidebarTools({ children, feed, count, open, onOpenChange }: {
  children?: ReactNode; feed?: ReactNode; count?: number; open?: boolean; onOpenChange?: (value: boolean) => void;
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Trigger aria-label="Notificações" aria-description={count === undefined ? undefined : count + " não lidas"} title="Notificações" className={cn(
        "relative inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/70 outline-none [&_svg]:size-4",
        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground",
      )}>
        <Bell aria-hidden="true" />
        {!!count && <span aria-hidden="true" className="absolute -top-1 -right-1 min-w-4 rounded-full bg-sidebar-foreground px-1 text-[10px] leading-4 font-semibold text-sidebar tabular-nums">{count > 99 ? "99+" : count}</span>}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="start" className={cn(menuSurfaceClass, "max-h-[80svh] overflow-y-auto p-3", feed ? "w-96" : "w-64")}>
        <p className="mb-1.5 px-1 text-xs font-medium">Notificações{count !== undefined && <span className="ml-2 font-normal text-muted-foreground tabular-nums">{count === 1 ? "1 não lida" : count + " não lidas"}</span>}</p>
        {feed ?? <p className="px-1 text-sm text-muted-foreground">Sem notificações.</p>}
        {children}
      </PopoverContent>
    </Popover>
  );
}
