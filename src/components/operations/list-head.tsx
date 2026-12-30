import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { ReactNode } from "react";
import { subtaskStyles } from "@/components/task-fields";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function ListHead({ id, label, direction, order, busy, subtasks, sort, move, children }: {
  id: string; label: string; direction?: "asc" | "desc"; order: string[]; busy: boolean; subtasks?: boolean;
  sort: () => void; move: (from: string, to: string) => void; children?: ReactNode;
}) {
  const fixed = id === "title";
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({id, disabled: fixed || busy});
  const {setNodeRef:setDrop,isOver} = useDroppable({id, disabled: fixed || busy});
  const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
  const index = order.indexOf(id);
  return <TableHead ref={setDrop} scope="col"
    aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : undefined}
    className={cn("relative",!subtasks && fixed && "min-w-48 md:sticky md:left-0 md:z-20",
      subtasks && subtaskStyles.head, subtasks && fixed && "pl-1", subtasks && id === "assignee" && "min-w-32",
      subtasks && id === "deadline" && "min-w-20", isOver && !isDragging && "ring-1 ring-inset ring-ring")}>
    {children}
    <button type="button" disabled={busy} ref={setNodeRef} {...(fixed ? {} : attributes)} {...listeners}
      aria-label={"Ordenar por "+label} aria-keyshortcuts={fixed ? undefined : "ArrowLeft ArrowRight Home End"}
      title={fixed ? "Ordenar por "+label : "Ordenar por "+label+". Arraste ou use as setas para mover a coluna"}
      onClick={sort} onKeyDown={e=>{
        if (fixed) return;
        const target = {ArrowLeft:index-1, ArrowRight:index+1, Home:0, End:order.length-1}[e.key];
        if (typeof target !== "number") return;
        e.preventDefault();
        if(order[target]) move(id, order[target]);
      }}
      className={cn("group/column flex h-9 w-full touch-none items-center rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", subtasks && "h-8", isDragging && "opacity-40")}>
      {label}
      {direction && <Arrow aria-hidden="true" className="ml-1 size-3.5 shrink-0" />}
      {!fixed && <GripVertical aria-hidden="true" className="absolute right-0 size-3.5 opacity-0 group-hover/column:opacity-100 group-focus-visible/column:opacity-100"/>}
    </button>
  </TableHead>;
}
