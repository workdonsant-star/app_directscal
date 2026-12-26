"use client";

import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { ChevronLeft, Eye, EyeOff, GripVertical } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

const rowClass = "flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-left text-sm";
const iconButton = "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

type Group = { id: string; name: string; hidden: boolean };

export function BoardStatusPanel<T extends Group>({ available, deleted, move, toggle, restore, pill, colors, colorColumns, onColorColumnsChange, onBack, busy }: {
  available: T[];
  deleted: T[];
  move: (from: T["id"], to: T["id"]) => void;
  toggle: (status: T) => void;
  restore?: (status: T) => void;
  pill: (status: T, className?: string) => ReactNode;
  colors: (status: T) => ReactNode;
  colorColumns: boolean;
  onColorColumnsChange: (value: boolean) => void;
  onBack: () => void;
  busy?: boolean;
}) {
  const [editing, setEditing] = useState<string>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  function shift(index: number, delta: number) {
    const target = available[index + delta];
    if (target && !busy) move(available[index].id, target.id);
  }

  return (
    <div>
      <button type="button" onClick={onBack}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-1 py-1.5 text-sm font-medium outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronLeft className="size-4 text-muted-foreground" aria-hidden="true" />Status
      </button>

      <button type="button" role="switch" aria-checked={colorColumns} onClick={() => onColorColumnsChange(!colorColumns)}
        className="mt-1 flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1">Colorir colunas</span>
        <span aria-hidden="true" className={cn("relative h-4 w-7 shrink-0 rounded-full transition-colors duration-[120ms]", colorColumns ? "bg-foreground" : "bg-muted-foreground/30")}>
          <span className={cn("absolute top-0.5 size-3 rounded-full bg-background transition-[left] duration-[120ms]", colorColumns ? "left-3.5" : "left-0.5")} />
        </span>
      </button>

      <p className="mt-2 px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground rule-fade-t">Grupos</p>
      {/* Arrastar pela alça troca a ordem das colunas do quadro. */}
      <DndContext id="board-status-panel" sensors={sensors}
        onDragEnd={({ active, over }) => {
          const from = available.find(status => status.id === active.id);
          const to = available.find(status => status.id === over?.id);
          if (!busy && from && to && from !== to) move(from.id, to.id);
        }}>
        <ul>
          {available.map((status, index) => (
            <SortableRow key={status.id} id={status.id} name={status.name} busy={busy} shift={delta => shift(index, delta)}>
              <button type="button" aria-expanded={editing === status.id} title="Escolher cor"
                onClick={() => setEditing(editing === status.id ? undefined : status.id)}
                className="min-w-0 flex-1 cursor-pointer rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {pill(status, status.hidden ? "opacity-50" : undefined)}
              </button>
              <button type="button" className={iconButton} aria-pressed={!status.hidden}
                aria-label={status.hidden ? `Mostrar ${status.name}` : `Ocultar ${status.name}`}
                onClick={() => toggle(status)}>
                {status.hidden ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4 text-foreground" aria-hidden="true" />}
              </button>
              {editing === status.id && (
                <div className="basis-full pt-1 pb-1.5 pl-7">{colors(status)}</div>
              )}
            </SortableRow>
          ))}
        </ul>
      </DndContext>

      {deleted.length > 0 && (
        <>
          <p className="mt-2 px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground rule-fade-t">Status excluídos</p>
          {deleted.map((status) => (
            <div key={status.id} className={cn(rowClass, "pl-2")}>
              {pill(status, "opacity-60")}
              <button type="button" disabled={!restore} aria-label={`Restaurar ${status.name}`} onClick={() => restore?.(status)}
                className="ml-auto cursor-pointer rounded-md px-1.5 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                Restaurar
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function SortableRow({ id, name, children, shift, busy }: {
  id: string; name: string; children: ReactNode; shift: (delta: number) => void; busy?: boolean;
}) {
  const { setNodeRef: setDragRef, listeners, attributes, transform, isDragging } = useDraggable({ id, disabled: busy });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id });
  const style = transform ? { transform: `translate3d(0, ${transform.y}px, 0)` } : undefined;
  return (
    <li ref={setDropRef} className={cn("rounded-md", isOver && !isDragging && "bg-action-neutral-hover")}>
      <div ref={setDragRef} style={style} className={cn(rowClass, "flex-wrap", isDragging && "relative z-10 bg-popover shadow-[0_6px_18px_rgb(0_0_0/0.1)]")}>
        <button type="button" {...listeners} {...attributes} aria-label={`Reordenar status ${name}`}
          aria-keyshortcuts="ArrowUp ArrowDown" title="Arraste ou use as setas para cima e para baixo"
          onKeyDown={event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            shift(event.key === "ArrowUp" ? -1 : 1);
          }}
          className="inline-flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
        {children}
      </div>
    </li>
  );
}
