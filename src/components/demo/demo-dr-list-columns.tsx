import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { ArrowDown, ArrowUp, Ellipsis, GripVertical } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { nextTaskSort, useDemoDrBoardView } from "./demo-dr-board-settings";

type Column = { id: string; label: string };
type Move = (from: string, to: string) => void;

export function ListColumnDrag({ columns, move, children }: {
  columns: Column[]; move: Move; children: ReactNode;
}) {
  const id = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [dragging, setDragging] = useState<Column>();
  return (
    <DndContext id={id} sensors={sensors} collisionDetection={pointerWithin}
      onDragStart={({ active }) => setDragging(columns.find((column) => column.id === active.id))}
      onDragCancel={() => setDragging(undefined)}
      onDragEnd={({ active, over }) => {
        setDragging(undefined);
        if (over) move(String(active.id), String(over.id));
      }}>
      {children}
      <DragOverlay dropAnimation={null}>
        {dragging && <div className="flex h-9 items-center gap-1 rounded-md border bg-popover px-2 text-sm font-medium shadow-md">
          <GripVertical className="size-4 text-muted-foreground" />{dragging.label}
        </div>}
      </DragOverlay>
    </DndContext>
  );
}

function useColumnSort(id: string, label: string) {
  const { view: { sort }, save } = useDemoDrBoardView();
  let field = id;
  if (id.startsWith("prop:")) field = `prop:${id.split(":").pop()}`;
  if (id === "dates") field = sort?.field === "startOn" ? "startOn" : "dueOn";
  const direction = sort?.field === field ? sort.direction : undefined;
  const Arrow = direction === "desc" ? ArrowDown : ArrowUp;
  const name = id === "dates" ? (field === "startOn" ? "data de início" : "prazo") : label;
  return {
    ariaSort: direction === "asc" ? "ascending" as const : direction === "desc" ? "descending" as const : undefined,
    button: {
      "aria-label": `Ordenar por ${name}`,
      onClick: () => save({ sort: nextTaskSort(field, sort) }),
    },
    icon: direction && <Arrow aria-hidden="true" className="ml-1 size-3.5 shrink-0" />,
  };
}

export function TaskTitleHead({ children, label = "Tarefa" }: { children: ReactNode; label?: string }) {
  const sort = useColumnSort("title", label);
  return (
    <TableHead scope="col" aria-sort={sort.ariaSort} className="relative min-w-56 md:sticky md:left-0 md:z-20">
      <div className="flex items-center">
        {children}
        <button type="button" {...sort.button} className="flex h-9 cursor-pointer items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {label}{sort.icon}
        </button>
      </div>
    </TableHead>
  );
}

export function ListColumnHead({ columns, index, move }: { columns: Column[]; index: number; move: Move }) {
  const { id, label } = columns[index];
  const { setNodeRef: setDrag, attributes, listeners, isDragging } = useDraggable({ id });
  const { setNodeRef: setDrop, active, isOver } = useDroppable({ id });
  const actions = id === "actions";
  const sort = useColumnSort(id, label);
  const after = columns.findIndex((column) => column.id === active?.id) < index;
  return (
    <TableHead ref={setDrop} aria-sort={sort.ariaSort} scope="col" className={cn("relative",
      actions && "w-px", actions && index === columns.length - 1 && "md:sticky md:right-0 md:z-20",
      isOver && !isDragging && (after ? "shadow-[inset_-2px_0_var(--primary)]" : "shadow-[inset_2px_0_var(--primary)]"))}>
      <button type="button" ref={setDrag} {...attributes} {...listeners}
        {...(actions ? { "aria-label": "Mover coluna Ações" } : sort.button)}
        title={actions ? "Mover coluna Ações" : `${sort.button["aria-label"]}. Arraste ou use as setas para mover a coluna`}
        aria-keyshortcuts="ArrowLeft ArrowRight Home End"
        className={cn("group/column flex h-9 w-full touch-none items-center rounded-sm text-left outline-none cursor-pointer select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
          actions && "justify-center cursor-grab", isDragging && "opacity-40")}
        onKeyDown={(event) => {
          const destination = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: columns.length - 1 }[event.key];
          if (typeof destination !== "number") return;
          event.preventDefault();
          const target = columns[destination];
          if (target) move(id, target.id);
        }}>
        {actions ? <Ellipsis className="size-4 text-muted-foreground" /> : <>
          {label}{sort.icon}
          <GripVertical aria-hidden="true" className="absolute right-0 size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover/column:opacity-100 group-focus-visible/column:opacity-100" />
        </>}
      </button>
    </TableHead>
  );
}
