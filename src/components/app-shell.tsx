import type { ReactNode } from "react";

import { PipelineNavigationProvider } from "@/components/operations/navigation";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import "@/app/symbach-shell.css";

export function AppShell({ sidebar, children, panel }: { sidebar: ReactNode; children: ReactNode; panel?: ReactNode }) {
  return (
    <TooltipProvider delay={200}>
      <SidebarProvider className="symbach-shell md:[&_[data-sidebar=trigger]]:hidden">
        <PipelineNavigationProvider>
          {sidebar}
          <div data-slot="sidebar-inset" className="relative flex min-w-0 flex-1 flex-col overflow-x-clip">
            {children}
          </div>
          {panel}
        </PipelineNavigationProvider>
      </SidebarProvider>
    </TooltipProvider>
  );
}
