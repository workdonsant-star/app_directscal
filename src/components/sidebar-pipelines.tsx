"use client";

import type { ReactNode } from "react";
import { CirclePlay } from "lucide-react";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

export function SidebarPipelines({ header, children, readyHref, readyActive, onNavigate, footer }: {
  header: ReactNode;
  children: ReactNode;
  readyHref: string;
  readyActive: boolean;
  onNavigate: () => void;
  footer?: ReactNode;
}) {
  return (
    <SidebarGroup role="group" aria-label="Esteiras operacionais">
      {header}
      <SidebarMenu className="gap-1">
        {children}
        <SidebarMenuItem>
          <SidebarMenuButton render={<IntentPrefetchLink href={readyHref} />} tooltip="Ads prontos"
            isActive={readyActive} aria-current={readyActive ? "page" : undefined} onClick={onNavigate}>
            <CirclePlay aria-hidden="true" />
            <span>Ads prontos</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      {footer}
    </SidebarGroup>
  );
}
