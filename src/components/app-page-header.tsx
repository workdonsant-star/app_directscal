import type { ComponentProps, ReactNode } from "react";

import { AppBreadcrumb } from "@/components/app-topbar";
import { AppPageUtilities } from "@/components/app-runtime";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

type AppPageHeaderProps = Omit<ComponentProps<"header">, "title"> & {
  title: ReactNode;
  titleId?: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: ComponentProps<typeof AppBreadcrumb>["breadcrumb"];
  variant?: "cover";
};

export function AppPageHeader({
  title, titleId, description, actions, breadcrumb, children, variant = "cover", className, ...props
}: AppPageHeaderProps) {
  const inlineTrail = title === null;
  const trail = breadcrumb && breadcrumb.length > 1 && (
    <AppBreadcrumb breadcrumb={breadcrumb} compact={inlineTrail} />
  );
  return (
    <header
      {...props}
      data-slot="app-page-header"
      data-variant={variant}
      className={cn(
        "relative -mx-6 -mt-8 min-w-0 shrink-0 bg-background px-6 pt-[22px] pb-3 lg:-mx-10 lg:px-10",
        className,
      )}
    >
      {!inlineTrail && trail && <div className="mb-3">{trail}</div>}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 grow basis-48 items-center gap-2">
          <SidebarTrigger aria-label="Abrir navegação" className="-ml-1 shrink-0 md:hidden" />
          {inlineTrail ? trail : <h1 id={titleId} className="min-w-0 font-heading text-3xl font-bold tracking-tight wrap-anywhere">{title}</h1>}
        </div>
        <div data-slot="app-topbar-actions" className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 empty:hidden max-md:order-last max-md:w-full max-md:justify-start">
          {actions}
        </div>
        <AppPageUtilities />
      </div>
      {description && (
        <div className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
          {typeof description === "string" ? <p>{description}</p> : description}
        </div>
      )}
      {children}
    </header>
  );
}

export function AppPageHeaderSkeleton() {
  return (
    <AppPageHeader
      title={
        <>
          <span className="sr-only">Carregando</span>
          <span aria-hidden="true" className="block h-9 w-56 max-w-full animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
        </>
      }
    />
  );
}
