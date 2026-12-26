"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { useAppRuntime } from "@/components/app-runtime";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { SymbachLogo } from "@/components/symbach-logo";
import { cn } from "@/lib/utils";

type AppTopbarProps = {
  breadcrumb?: { label: string; href?: string }[];
  actions?: ReactNode;
};

export function AppTopbar({ breadcrumb = [], actions }: AppTopbarProps) {
  const runtime = useAppRuntime();
  const hasBreadcrumb = breadcrumb.length > 1;
  const { isMobile, open, openMobile } = useSidebar();
  const menuOpen = isMobile ? openMobile : open;
  const menuLabel = isMobile
    ? (menuOpen ? "Fechar navegação" : "Abrir navegação")
    : (menuOpen ? "Recolher navegação" : "Expandir navegação");
  return (
    <header
      data-slot="app-topbar"
      className={cn("sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background", runtime.sidebarRail && "md:h-20")}
    >
      <div className="flex h-full min-w-0 flex-1 items-center gap-4 px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-2">
          <SidebarTrigger aria-label={menuLabel} aria-expanded={menuOpen} className={cn("-ml-1 self-center", runtime.sidebarRail && "md:hidden")} />
          {!hasBreadcrumb && <span className="md:hidden"><SymbachLogo /></span>}
          {hasBreadcrumb ? (
            <Separator
              orientation="vertical"
              className={cn("mr-2 self-center data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center", runtime.sidebarRail && "md:hidden")}
            />
          ) : null}

          {hasBreadcrumb && (
            <Breadcrumb className="flex min-w-0 items-center">
              <BreadcrumbList className="min-h-8 items-center leading-none">
                {breadcrumb.map((item, index) => {
                  const isLast = index === breadcrumb.length - 1;

                  return (
                    <Fragment key={`${item.label}-${index}`}>
                      <BreadcrumbItem className="h-8 items-center">
                        {isLast ? (
                          <BreadcrumbPage className="inline-flex h-8 items-center">
                            {item.label}
                          </BreadcrumbPage>
                        ) : (
                          <BreadcrumbLink
                            className="inline-flex h-8 items-center"
                            render={
                              item.href ? <Link href={runtime.href(item.href)} /> : undefined
                            }
                          >
                            {item.label}
                          </BreadcrumbLink>
                        )}
                      </BreadcrumbItem>
                      {!isLast && (
                        <BreadcrumbSeparator className="flex h-8 items-center" />
                      )}
                    </Fragment>
                  );
                })}
              </BreadcrumbList>
            </Breadcrumb>
          )}
        </div>

        <div className="ml-auto flex min-w-0 items-center justify-end gap-2">
          {runtime.utilities}
          <div
            data-slot="app-topbar-actions"
            className="flex min-w-0 items-center justify-end gap-2 empty:hidden"
          >
            {actions}
          </div>
        </div>
      </div>
    </header>
  );
}
