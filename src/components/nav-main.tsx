"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { useAppRuntime } from "@/components/app-runtime";
import { cn } from "@/lib/utils";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuBadge,
  useSidebar,
} from "@/components/ui/sidebar";

type NavigationItem = {
  title: string;
  url?: string;
  icon: LucideIcon;
  disabled?: boolean;
  isActive?: boolean;
  children?: NavigationItem[];
  /** Contagem discreta à direita do item (ex.: itens críticos). Some com a sidebar recolhida. */
  badge?: { count: number; tone: "critico" | "atencao"; label: string };
};

// Marcadores discretos e neutros: só o crítico ganha cor, e apenas no número,
// usando o token do tema (calibrado para claro e escuro).
const badgeToneClass = {
  critico: "text-destructive peer-hover/menu-button:text-destructive peer-data-active/menu-button:text-destructive",
  atencao: "text-muted-foreground peer-hover/menu-button:text-muted-foreground peer-data-active/menu-button:text-muted-foreground",
};

export function NavMain({
  items,
  label = "Módulos",
  labelHref,
  beforeItems,
  hideLabel = false,
  onNavigate,
}: {
  label?: string | null;
  labelHref?: string;
  beforeItems?: React.ReactNode;
  hideLabel?: boolean;
  onNavigate?: () => void;
  items: NavigationItem[];
}) {
  const { state, isMobile, setOpen } = useSidebar();
  const { href } = useAppRuntime();
  return (
    <SidebarGroup role={label && !hideLabel ? "group" : undefined} aria-label={label && !hideLabel ? label : undefined}>
      {label ? (
        <SidebarGroupLabel aria-hidden={hideLabel || undefined} className={cn("text-xs font-normal text-muted-foreground", hideLabel && "invisible h-3")}>
          {labelHref ? <Link href={href(labelHref)} onClick={onNavigate} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">{label}</Link> : label}
        </SidebarGroupLabel>
      ) : null}
      <SidebarMenu className="gap-1">
        {beforeItems}
        {items.map((item) => (
          <SidebarMenuItem key={item.title}>
            {item.children ? (
              <Collapsible
                key={item.children.some((child) => child.isActive) ? "active" : "inactive"}
                defaultOpen={item.children.some((child) => child.isActive)}
              >
                <CollapsibleTrigger
                  render={<SidebarMenuButton tooltip={item.title} />}
                  onClick={() => {
                    if (state === "collapsed" && !isMobile) setOpen(true);
                  }}
                >
                  <item.icon className="size-4" />
                  <span>{item.title}</span>
                  <ChevronDown className="ml-auto group-data-[collapsible=icon]:hidden" />
                </CollapsibleTrigger>
                <CollapsibleContent className="pl-3 group-data-[collapsible=icon]:pl-0">
                  <NavMain
                    label={null}
                    items={item.children}
                    onNavigate={onNavigate}
                  />
                </CollapsibleContent>
              </Collapsible>
            ) : (
              <SidebarMenuButton
                aria-current={item.isActive ? "page" : undefined}
                tooltip={item.disabled ? undefined : item.title}
                disabled={item.disabled}
                isActive={item.isActive}
                render={item.url ? (
                  // A política de microfone só muda ao carregar um novo documento.
                  process.env.NODE_ENV === "development" && ["/demo/memoria-organizacional", "/memoria-organizacional"].includes(href(item.url)) && !item.isActive
                    ? <a href={href(item.url)} />
                    : <IntentPrefetchLink href={href(item.url)} />
                ) : undefined}
                onClick={item.url ? onNavigate : undefined}
                type={item.url ? undefined : "button"}
              >
                <item.icon className="size-4" />
                <span>{item.title}</span>
              </SidebarMenuButton>
            )}
            {item.badge && item.badge.count > 0 ? (
              <SidebarMenuBadge aria-label={item.badge.label} className={badgeToneClass[item.badge.tone]}>
                {item.badge.count}
              </SidebarMenuBadge>
            ) : null}
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
