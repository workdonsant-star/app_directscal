"use client";

import { useLayoutEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from "react";
import styles from "./table-selection.module.css";
import { cn } from "@/lib/utils";

export function TableSelectionCheckbox({ className, compact, ...props }: Omit<ComponentProps<"input">, "type"> & { compact?: boolean }) {
  return (
    <label className={cn("absolute inset-y-0 right-full flex cursor-pointer items-center justify-center bg-background", compact ? "w-6" : "w-6 lg:w-8")}>
      <input {...props} type="checkbox" data-slot="table-selection-checkbox"
        className={cn(styles.checkbox, "size-4 cursor-pointer rounded accent-primary outline-none focus-visible:ring-2 focus-visible:ring-ring", compact && "size-3.5", className)} />
    </label>
  );
}

export function TableSelectionBar({ anchor, children, inline = false }: {
  inline?: boolean;
  anchor: RefObject<HTMLInputElement | null>;
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (inline) return;
    const panel = bar.current;
    // A barra pode preceder a tabela. Aguarde os refs das células no mesmo commit.
    let disposed = false;
    let disconnect: (() => void) | undefined;
    queueMicrotask(() => {
      if (disposed) return;
      const cell = anchor.current?.closest("td,th");
      if (!panel || !cell) return;
      const table = cell.closest("table");
      function position() {
        if (!panel || !cell) return;
        const rect = cell.getBoundingClientRect();
        const header = table?.tHead?.getBoundingClientRect();
        const gap = 6;
        const height = panel.offsetHeight;
        const above = rect.top - height - gap;
        const below = rect.bottom + gap;
        const limit = window.innerHeight - height - 8;
        const bodyStart = Math.max(8, (header?.bottom ?? 0) + gap);
        const beforeHeader = (header?.top ?? 0) - gap - height;
        // Mantenha toda a faixa do cabeçalho livre, inclusive ao rolar a página.
        let top = above >= bodyStart ? above : below;
        if ((cell.tagName === "TH" || top > limit) && beforeHeader >= 8) top = beforeHeader;
        else top = Math.max(bodyStart, Math.min(top, limit));
        const left = Math.max(8, rect.left);
        panel.style.maxWidth = `calc(100vw - ${left + 8}px)`;
        panel.style.top = `${top}px`;
        panel.style.left = `${left}px`;
      }
      position();
      const observer = new ResizeObserver(position);
      observer.observe(panel);
      observer.observe(cell);
      if (table) observer.observe(table);
      window.addEventListener("scroll", position, true);
      window.addEventListener("resize", position);
      disconnect = () => {
        observer.disconnect();
        window.removeEventListener("scroll", position, true);
        window.removeEventListener("resize", position);
      };
    });
    return () => {
      disposed = true;
      disconnect?.();
    };
  });

  if (inline) return (
    <div className="sticky top-11 z-20 h-0">
      <div className="absolute inset-x-0 bottom-1 bg-background">{children}</div>
    </div>
  );
  return <div ref={bar} className="fixed z-40 max-w-[calc(100vw-1rem)]">{children}</div>;
}
