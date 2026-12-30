"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { PipelineNavigationProvider } from "@/components/operations/navigation";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import "@/app/symbach-shell.css";

export function AppShell({ sidebar, children, panel }: { sidebar: ReactNode; children: ReactNode; panel?: ReactNode }) {
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const root = shell.current;
    if (!viewport || !root) return;

    const fit = () => {
      // Preserve o deslocamento nativo durante o zoom por gesto.
      const top = viewport.scale === 1 ? Math.max(0, viewport.offsetTop) : 0;
      root.style.setProperty("--shell-top", top + "px");
      root.style.setProperty("--shell-bottom", viewport.scale === 1 ? top + viewport.height + "px" : "100dvh");
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    window.addEventListener("pageshow", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      window.removeEventListener("pageshow", fit);
    };
  }, []);

  return (
    <TooltipProvider delay={200}>
      <SidebarProvider ref={shell} className="symbach-shell md:[&_[data-sidebar=trigger]]:hidden">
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
