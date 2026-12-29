"use client";

import Link from "next/link";
import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { useAppRuntime } from "@/components/app-runtime";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export function AppBreadcrumb({ breadcrumb, compact = false }: {
  breadcrumb: { label: string; href?: string }[];
  compact?: boolean;
}) {
  const runtime = useAppRuntime();
  const labelClass = compact
    ? "block min-w-0 truncate leading-8"
    : "inline-flex min-h-8 min-w-0 items-center wrap-anywhere";
  return (
    <Breadcrumb className="flex min-w-0 items-center">
      <BreadcrumbList className={cn("min-h-8 items-center leading-none", compact && "min-w-0 flex-nowrap")}>
        {breadcrumb.map((item, index) => {
          const isLast = index === breadcrumb.length - 1;

          return (
            <Fragment key={`${item.label}-${index}`}>
              <BreadcrumbItem className={cn("min-h-8 min-w-0 items-center", compact && index === 0 && "max-w-[45%] shrink-0")}>
                {isLast ? (
                  <BreadcrumbPage className={labelClass}>
                    {item.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    className={labelClass}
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
  );
}
