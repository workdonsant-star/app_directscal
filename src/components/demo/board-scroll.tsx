"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./demo-dr-board.module.css";

export function measureBoard(board: HTMLDivElement) {
  const measure = () => {
    const scroller = board.closest("main");
    const top = board.getBoundingClientRect().top + (scroller?.scrollTop ?? 0);
    board.style.setProperty("--board-top", Math.round(top) + "px");
  };
  measure();
  window.addEventListener("resize", measure);
  return () => window.removeEventListener("resize", measure);
}

export function ColumnTaskList({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const scroller = viewport.current;
    const content = list.current;
    if (!scroller || !content) return;

    const measure = () => {
      const above = Math.max(0, scroller.scrollTop);
      const below = Math.max(0, scroller.scrollHeight - scroller.clientHeight - above);
      scroller.style.setProperty("--task-fade-top", `${Math.min(32, above)}px`);
      scroller.style.setProperty("--task-fade-bottom", `${Math.min(32, below)}px`);
      scroller.toggleAttribute("data-overflowing", above > 1 || below > 1);
    };

    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(content);
    scroller.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", measure);
    };
  }, []);

  return (
    <div ref={viewport} className={cn(styles.taskScroller, "-mx-1 min-h-0 flex-initial overflow-y-auto")}>
      <ul ref={list} className="space-y-2 px-1 pb-1">{children}</ul>
    </div>
  );
}
