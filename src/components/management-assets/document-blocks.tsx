import { createTable } from "@tiptap/extension-table";
import { Selection, type Transaction } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Heading2, Heading3, List, ListOrdered, Pilcrow, Quote, Table2,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const blockTypes = [
  { name: "paragraph", label: "Texto", icon: Pilcrow },
  { name: "heading", level: 2, label: "Título de seção", icon: Heading2 },
  { name: "heading", level: 3, label: "Subtítulo", icon: Heading3 },
  { name: "bulletList", label: "Lista com marcadores", icon: List },
  { name: "orderedList", label: "Lista numerada", icon: ListOrdered },
  { name: "blockquote", label: "Destaque", icon: Quote },
  { name: "table", label: "Tabela", icon: Table2 },
];

export function applyBlockChange(editor: Editor, transaction: Transaction, position: number) {
  if (!editor.isEditable) return;
  const point = transaction.doc.resolve(Math.min(position + 1, transaction.doc.content.size));
  transaction.setSelection(Selection.near(point));
  editor.view.dispatch(closeHistory(transaction).scrollIntoView());
  editor.commands.focus();
}

export function insertBlock(editor: Editor, type: typeof blockTypes[number], from: number, to = from) {
  const { schema, tr } = editor.state;
  const block = type.name === "table"
    ? createTable(schema, 3, 3, true)
    : schema.nodes[type.name].createAndFill(type.level ? { level: type.level } : null);
  if (block) applyBlockChange(editor, tr.replaceWith(from, to, block), from);
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function SlashCommand({ editor }: { editor: Editor }) {
  const command = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { $from, empty } = editor.state.selection;
      if (!empty || $from.depth !== 1 || $from.parent.type.name !== "paragraph") return null;
      const text = $from.parent.textContent;
      if ($from.parentOffset !== $from.parent.content.size || !/^\/[\p{L}\d ]*$/u.test(text)) return null;
      return { from: $from.before(), to: $from.after(), query: text.slice(1) };
    },
  });

  return command && <CommandList key={command.from + command.query} editor={editor} {...command} />;
}

function CommandList({ editor, from, to, query }: {
  editor: Editor;
  from: number;
  to: number;
  query: string;
}) {
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(true);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const term = normalize(query);
  const options = blockTypes.filter(type => normalize(type.label).includes(term));
  const visible = open && options.length > 0;
  const anchor = editor.view.nodeDOM(from);

  useEffect(() => {
    if (!visible) return;
    const dom = editor.view.dom;
    dom.setAttribute("aria-controls", id);
    dom.setAttribute("aria-activedescendant", `${id}-${active}`);
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });

    function onKey(event: KeyboardEvent) {
      if (event.isComposing || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        setActive((active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
      } else if (event.key === "Enter") {
        insertBlock(editor, options[active], from, to);
      } else if (event.key === "Escape") {
        setOpen(false);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    }
    dom.addEventListener("keydown", onKey, true);
    return () => {
      dom.removeEventListener("keydown", onKey, true);
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-activedescendant");
    };
  }, [active, editor, from, id, options, to, visible]);

  if (!visible || !(anchor instanceof HTMLElement)) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverContent anchor={anchor} side="bottom" initialFocus={false} finalFocus={false}
        className="max-h-[min(20rem,var(--available-height))] w-60 overflow-y-auto p-1">
        <div id={id} role="listbox" aria-label="Inserir bloco" ref={list}>
          {options.map((type, index) => (
            <div key={type.label} id={`${id}-${index}`} role="option" aria-selected={active === index}
              className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm", active === index && "bg-accent")}
              onMouseDown={event => event.preventDefault()} onPointerMove={() => setActive(index)}
              onClick={() => insertBlock(editor, type, from, to)}>
              <type.icon className="size-4 text-muted-foreground" aria-hidden="true" />
              {type.label}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
