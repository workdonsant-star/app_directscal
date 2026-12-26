"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import styles from "./table.module.css"

const operationalTableClasses = [
  "border-separate border-spacing-0 text-sm leading-5",
  "[&_thead_tr]:border-0 [&_thead_tr:hover]:bg-transparent",
  "[&_thead_th]:h-11 [&_thead_th]:bg-muted [&_thead_th]:px-4 [&_thead_th]:font-medium",
  "[&_thead_th:first-child]:rounded-l-[5px] [&_thead_th:last-child]:rounded-r-[5px]",
  "[&_thead]:bg-transparent [&_thead]:border-0",
  "[&_tbody_tr]:border-0 [&_tbody_tr:hover]:bg-transparent [&_tbody_tr[aria-expanded=true]]:bg-transparent",
  "[&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:last-child_th]:border-b-0",
  "[&_tbody_th]:h-[55px] [&_tbody_th]:border-b-[0.5px] [&_tbody_th]:border-border [&_tbody_th]:px-4 [&_tbody_th]:py-3",
  "[&_tbody_td]:h-[55px] [&_tbody_td]:border-b-[0.5px] [&_tbody_td]:border-border [&_tbody_td]:px-4 [&_tbody_td]:py-3",
].join(" ")

const compactOperationalTableClasses = "[&_thead_th]:h-9 [&_thead_th]:px-3 [&_tbody_td]:h-9 [&_tbody_td]:px-3 [&_tbody_td]:py-1 [&_tbody_th]:h-9 [&_tbody_th]:px-3 [&_tbody_th]:py-1"

function observeIdentityColumn(container: HTMLDivElement) {
  const table = container.querySelector("table")
  const cells = table?.tHead?.rows[0]?.cells
  if (!table || !cells || cells.length < 2) return

  function update() {
    container.toggleAttribute("data-scrolled", container.scrollLeft > 0)
    const first = cells?.[0]
    if (!first) return
    const separateSelection = first.querySelector('input[type="checkbox"]:not([data-slot="table-selection-checkbox"])')
    const name = separateSelection ? cells?.[1] : first
    const offset = separateSelection ? first.offsetWidth : 0
    // Em painéis estreitos, preserve espaço para ler as colunas que rolam.
    if (!name || name.colSpan > 1 || container.scrollWidth <= container.clientWidth || offset + name.offsetWidth + 96 > container.clientWidth) {
      delete container.dataset.pin
      return
    }
    container.dataset.pin = separateSelection ? "second" : "first"
    container.style.setProperty("--selection-width", offset + "px")
  }

  const observer = new ResizeObserver(update)
  observer.observe(container)
  observer.observe(table)
  observer.observe(cells[0])
  observer.observe(cells[1])
  update()
  return () => observer.disconnect()
}

function Table({
  className,
  variant = "operational",
  density = "default",
  selectionGutter = false,
  ...props
}: React.ComponentProps<"table"> & { variant?: "default" | "operational"; density?: "default" | "compact"; selectionGutter?: boolean }) {
  return (
    <div
      data-slot="table-container"
      ref={observeIdentityColumn}
      onScroll={({ currentTarget }) => currentTarget.toggleAttribute("data-scrolled", currentTarget.scrollLeft > 0)}
      className={cn(styles.scroller, "relative w-full overflow-x-auto", selectionGutter && "-ml-6 w-[calc(100%+1.5rem)] pl-6 lg:-ml-8 lg:w-[calc(100%+2rem)] lg:pl-8")}
    >
      <table
        data-slot="table"
        data-variant={variant}
        className={cn(
          "w-full caption-bottom text-sm",
          variant === "operational" && operationalTableClasses,
          variant === "operational" && density === "compact" && compactOperationalTableClasses,
          className
        )}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
