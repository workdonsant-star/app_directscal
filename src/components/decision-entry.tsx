import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const entryDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function DecisionEntry({ author, avatar, createdAt, children, trigger, className }: {
  author: string;
  avatar: ReactNode;
  createdAt: string;
  children: ReactNode;
  trigger?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative rounded-md bg-background p-3 text-sm", trigger && "transition-colors hover:bg-background/70", className)}>
      {trigger}
      <div className={cn(trigger && "pointer-events-none")}>
        <div className="flex min-w-0 items-center gap-2">
          {avatar}
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="font-medium wrap-anywhere">{author}</span>
            <time dateTime={createdAt} className="text-xs whitespace-nowrap text-muted-foreground">
              {entryDate.format(new Date(createdAt))}
            </time>
          </div>
        </div>
        <div className="pl-8">{children}</div>
      </div>
    </div>
  );
}

export function DecisionThread({ children }: { children: ReactNode }) {
  return (
    <div className="relative ml-6 pl-5 pt-2.5">
      <span aria-hidden="true" className="absolute top-0 left-0 h-[19px] w-3.5 rounded-bl-md border-b border-l border-foreground/20" />
      {children}
    </div>
  );
}
