import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

type AppPageHeaderProps = Omit<ComponentProps<"header">, "title"> & {
  title: ReactNode;
  titleId?: string;
  description?: ReactNode;
  leading?: ReactNode;
  variant?: "cover";
};

export function AppPageHeader({
  title, titleId, description, leading, children, variant, className, ...props
}: AppPageHeaderProps) {
  return (
    <header
      {...props}
      className={cn(
        variant === "cover" && "relative -mx-6 -mt-8 px-6 pb-3 pt-[22px] lg:-mx-10 lg:px-10",
        className,
      )}
    >
      {leading}
      <h1 id={titleId} className="font-heading text-3xl font-bold tracking-tight">{title}</h1>
      {description && (
        <div className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
          {typeof description === "string" ? <p>{description}</p> : description}
        </div>
      )}
      {children}
    </header>
  );
}
