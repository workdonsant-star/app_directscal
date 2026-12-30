"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Bell } from "lucide-react";
import type { ReactNode } from "react";

import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function SidebarTools({ children }: { children?: ReactNode }) {
  return (
    <Popover>
      <PopoverPrimitive.Trigger aria-label="Notificações" title="Notificações" className={cn(
        "inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/70 outline-none [&_svg]:size-4",
        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground",
      )}>
        <Bell aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="start" className={cn(menuSurfaceClass, "max-h-[80svh] w-64 overflow-y-auto p-3")}>
        <p className="mb-1.5 px-1 text-xs font-medium">Notificações</p>
        <p className="px-1 text-sm text-muted-foreground">Sem notificações.</p>
        {children}
      </PopoverContent>
    </Popover>
  );
}
