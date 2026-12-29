import { Popover as BasePopover } from "@base-ui/react/popover";
import type { Editor } from "@tiptap/react";
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { applyBlockChange, blockTypes, insertBlock, SlashCommand } from "./document-blocks";

// Uma lista ou tabela inteira é um único bloco. As posições são do documento,
// nunca offsets de caracteres do DOM interno de uma célula.
function blockAt(editor: Editor, position: number) {
  const point = editor.state.doc.resolve(position);
  const from = point.depth ? point.before(1) : position;
  const node = editor.state.doc.nodeAt(from);
  const element = editor.view.nodeDOM(from);
  if (!node || !(element instanceof HTMLElement)) return null;
  const rect = element.getBoundingClientRect();
  return { from, to: from + node.nodeSize, rect };
}

function changeBlock(editor: Editor, from: number, action: "up" | "down" | "duplicate" | "delete" | number) {
  const { doc, tr } = editor.state;
  const node = doc.nodeAt(from);
  if (!node) return;
  const to = from + node.nodeSize;
  if (action === "delete") {
    applyBlockChange(editor, tr.delete(from, to), from);
  } else if (action === "duplicate") {
    applyBlockChange(editor, tr.insert(to, node), to);
  } else {
    const target = action === "up" ? from - (doc.resolve(from).nodeBefore?.nodeSize ?? 0)
      : action === "down" ? to + (doc.resolve(to).nodeAfter?.nodeSize ?? 0) : action;
    if (target >= from && target <= to) return;
    tr.delete(from, to);
    const destination = tr.mapping.map(target);
    applyBlockChange(editor, tr.insert(destination, node), destination);
  }
}

export function DocumentBlockControls({ editor, editable, children }: { editor: Editor; editable: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const [handle, setHandle] = useState({ from: 0, to: 0, top: 0 });
  const [menu, setMenu] = useState<"insert" | "actions" | null>(null);
  const [dropTop, setDropTop] = useState<number | null>(null);

  useEffect(() => {
    const surface = root.current;
    if (!surface || !editable) return;
    function follow(position: number) {
      if (!surface || menu || dragging.current !== null || editor.isDestroyed) return;
      const block = blockAt(editor, position);
      if (block) {
        const { from, to, rect } = block;
        const top = rect.top - surface.getBoundingClientRect().top;
        setHandle(previous => previous.from === from && previous.to === to && previous.top === top
          ? previous : { from, to, top });
      }
    }
    function followCaret() {
      follow(editor.state.selection.from);
    }
    function followPointer(event: PointerEvent) {
      if (event.buttons || event.pointerType === "touch") return;
      const point = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
      if (point) follow(point.pos);
    }
    const dom = editor.view.dom;
    const observer = new ResizeObserver(followCaret);
    observer.observe(dom);
    dom.addEventListener("pointermove", followPointer);
    editor.on("transaction", followCaret);
    return () => {
      observer.disconnect();
      dom.removeEventListener("pointermove", followPointer);
      editor.off("transaction", followCaret);
    };
  }, [editor, editable, menu]);

  function dropTarget(event: DragEvent<HTMLDivElement>) {
    if (dragging.current === null || !root.current) return null;
    event.preventDefault();
    event.stopPropagation();
    const bounds = root.current.getBoundingClientRect();
    const point = editor.view.posAtCoords({ left: bounds.left + 2, top: event.clientY });
    const position = point?.pos ?? editor.state.doc.content.size;
    const block = blockAt(editor, Math.min(position, editor.state.doc.content.size - 1));
    if (!block) return null;
    const below = event.clientY > block.rect.top + block.rect.height / 2;
    return {
      position: below ? block.to : block.from,
      top: (below ? block.rect.bottom + 4 : block.rect.top - 6) - bounds.top,
    };
  }

  function endDrag() {
    dragging.current = null;
    setDropTop(null);
  }

  return (
    <div ref={root} inert={!editable} className="group/blocks relative @max-[870px]:ml-8"
      onDragOverCapture={event => {
        const target = dropTarget(event);
        if (target) setDropTop(target.top);
      }}
      onDropCapture={event => {
        const target = dropTarget(event);
        if (target && dragging.current !== null) changeBlock(editor, dragging.current, target.position);
        endDrag();
      }}>
      {children}
      {dropTop !== null && <div aria-hidden="true" style={{ top: dropTop }} className="pointer-events-none absolute inset-x-0 h-0.5 bg-primary" />}
      <div hidden={!editable} style={{ top: handle.top }}
        className={cn("absolute right-full flex items-center pr-1 text-muted-foreground transition-opacity motion-reduce:transition-none",
          !menu && "pointer-fine:opacity-0 group-hover/blocks:opacity-100 focus-within:opacity-100")}>
        <DropdownMenu open={menu === "insert"} onOpenChange={open => setMenu(open ? "insert" : null)}>
          <DropdownMenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label="Inserir bloco abaixo" title="Inserir bloco abaixo" />}>
            <Plus />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56" finalFocus={false}>
            {blockTypes.map(type => (
              <DropdownMenuItem key={type.label} onClick={() => insertBlock(editor, type, handle.to)}>
                <type.icon aria-hidden="true" />{type.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover open={menu === "actions"} onOpenChange={open => setMenu(open ? "actions" : null)}>
          <BasePopover.Trigger render={
            <Button variant="ghost" size="icon-xs" className="cursor-grab active:cursor-grabbing"
              aria-label="Opções do bloco" title="Arraste para mover ou clique para ver opções" draggable
              onDragStart={event => {
                dragging.current = handle.from;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-symbach-block", String(handle.from));
                const block = editor.view.nodeDOM(handle.from);
                if (block instanceof HTMLElement) event.dataTransfer.setDragImage(block, 0, 0);
              }}
              onDragEnd={endDrag} />
          }>
            <GripVertical />
          </BasePopover.Trigger>
          <PopoverContent side="bottom" className="w-52 p-1" aria-label="Opções do bloco" finalFocus={false}>
            {([
              ["up", ArrowUp, "Mover para cima", handle.from === 0],
              ["down", ArrowDown, "Mover para baixo", handle.to === editor.state.doc.content.size],
              ["duplicate", Copy, "Duplicar bloco", false],
              ["delete", Trash2, "Excluir bloco", false],
            ] as const).map(([action, Icon, label, disabled]) => (
              <Button key={action} type="button" variant="ghost" disabled={disabled}
                className={cn("w-full justify-start font-normal", action === "delete" && "text-destructive")}
                onClick={() => {
                  setMenu(null);
                  changeBlock(editor, handle.from, action);
                }}>
                <Icon aria-hidden="true" />{label}
              </Button>
            ))}
          </PopoverContent>
        </Popover>
      </div>
      {editable && <SlashCommand editor={editor} />}
    </div>
  );
}
