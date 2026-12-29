"use client";

import { Blockquote } from "@tiptap/extension-blockquote";
import { ListItem } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Columns3,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Redo2,
  Rows3,
  Table2,
  Trash2,
  Undo2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RichTextDocument } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { DocumentBlockControls } from "./document-block-controls";

// Vocabulário restrito: H2/H3, parágrafo, negrito, itálico, listas, destaque,
// link e tabela simples. Conteúdo colado fora disso é descartado pelo schema.
const baseExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    blockquote: false,
    listItem: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      protocols: ["http", "https", "mailto"],
    },
  }),
  ListItem.extend({ content: "paragraph (paragraph | bulletList | orderedList)*" }),
  Blockquote.extend({ content: "(paragraph | bulletList | orderedList)+" }),
  TableRow,
  TableHeader.extend({ content: "paragraph+" }),
  TableCell.extend({ content: "paragraph+" }),
];

const extensions = [
  ...baseExtensions,
  Table.configure({ resizable: false }),
  Placeholder.configure({
    placeholder: "Escreva o conteúdo. Use Título de seção para organizar o sumário.",
  }),
];

const documentExtensions = [
  ...baseExtensions,
  Table.configure({ resizable: false, renderWrapper: true }),
  Placeholder.configure({
    placeholder: ({ node }) => node.type.name === "heading"
      ? node.attrs.level === 2 ? "Título de seção" : "Subtítulo"
      : "Escreva ou digite / para inserir um bloco",
  }),
];

const contentClassName = cn(
  "min-h-[480px] px-6 py-6 font-doc text-doc-body text-muted-foreground outline-none sm:px-10",
  "[&>*+*]:mt-4",
  "[&_h2]:mt-8 [&_h2]:font-doc-heading [&_h2]:text-doc-h2 [&_h2]:text-foreground [&>h2:first-child]:mt-0",
  "[&_h3]:mt-6 [&_h3]:font-doc-heading [&_h3]:text-doc-h3 [&_h3]:text-foreground [&_strong]:font-bold [&_strong]:text-foreground",
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:mt-1.5 [&_li>p]:m-0",
  "[&_blockquote]:rounded-lg [&_blockquote]:bg-muted [&_blockquote]:text-foreground [&_blockquote]:px-4 [&_blockquote]:py-3",
  "[&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4",
  "[&_.tableWrapper]:overflow-x-auto [&_table]:w-full [&_table]:border-separate [&_table]:border-spacing-0 [&_table]:text-doc-table",
  "[&_td]:h-[55px] [&_td]:border-b-[0.5px] [&_td]:border-border [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_th]:h-11 [&_th]:bg-muted [&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:font-medium [&_tr:last-child_td]:border-b-0 [&_th:first-child]:rounded-l-[5px] [&_th:last-child]:rounded-r-[5px]",
  "[&_.selectedCell]:bg-primary/10",
  "[&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-left [&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:text-muted-foreground [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]",
);

const documentClassName = cn(
  contentClassName,
  "px-0 py-0 sm:px-0 min-h-48 text-foreground wrap-anywhere",
  "[&>*+*]:mt-3 [&>h3:first-child]:mt-0 [&>h3]:mt-5",
  "[&>ol]:pl-5 [&>ul]:pl-5 [&>ol]:marker:font-mono [&>ol]:marker:text-xs [&>ol>li]:pl-1 [&>ul>li]:pl-1",
  "[&_.tableWrapper_table]:min-w-[560px]",
  "[&>.is-empty]:before:pointer-events-none [&>.is-empty]:before:float-left [&>.is-empty]:before:h-0 [&>.is-empty]:before:text-muted-foreground [&>.is-empty]:before:content-[attr(data-placeholder)]",
);

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      className={cn(active && "bg-muted text-foreground")}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />;
}

function useToolbarState(editor: Editor | null) {
  return useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      paragraph: current?.isActive("paragraph") ?? false,
      h2: current?.isActive("heading", { level: 2 }) ?? false,
      h3: current?.isActive("heading", { level: 3 }) ?? false,
      bold: current?.isActive("bold") ?? false,
      italic: current?.isActive("italic") ?? false,
      bulletList: current?.isActive("bulletList") ?? false,
      orderedList: current?.isActive("orderedList") ?? false,
      blockquote: current?.isActive("blockquote") ?? false,
      link: current?.isActive("link") ?? false,
      table: current?.isActive("table") ?? false,
      canUndo: current?.can().undo() ?? false,
      canRedo: current?.can().redo() ?? false,
    }),
  });
}

export function RichTextEditor({
  initialContent,
  variant = "default",
  editable,
  ariaLabel,
  onChange,
}: {
  initialContent: RichTextDocument;
  variant?: "default" | "document";
  editable: boolean;
  ariaLabel: string;
  onChange: (content: RichTextDocument) => void;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const page = variant === "document";
  const editor = useEditor({
    extensions: page ? documentExtensions : extensions,
    content: initialContent,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: page ? documentClassName : contentClassName,
        "aria-label": ariaLabel,
        "aria-multiline": "true",
        role: "textbox",
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getJSON() as RichTextDocument);
    },
  });
  const state = useToolbarState(editor);

  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);

  function openLinkEditor() {
    if (!editor) return;
    setLinkValue((editor.getAttributes("link").href as string | undefined) ?? "");
    setLinkOpen(true);
  }

  function applyLink() {
    if (!editor) return;

    const href = linkValue.trim();

    if (!href) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      const normalized = /^(https?:\/\/|mailto:)/i.test(href) ? href : `https://${href}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href: normalized }).run();
    }

    setLinkOpen(false);
  }

  if (!editor || !state) {
    return (
      <div
        aria-busy="true"
        className="min-h-[540px] rounded-lg bg-card"
      />
    );
  }

  const tableToolsOnly = page && state.table;
  const toolbar = editable && (
    <div className={page ? "rounded-lg border bg-popover shadow-md" : "sticky top-0 z-10 border-b bg-card"}>
      <div
        role="toolbar"
        aria-label="Formatação do conteúdo"
        className="flex flex-wrap items-center gap-0.5 px-2 py-1.5"
      >
        {!tableToolsOnly && <>
          <ToolbarButton
            label="Texto"
            active={state.paragraph && !state.bulletList && !state.orderedList}
            onClick={() => editor.chain().focus().setParagraph().run()}
          >
            <Pilcrow />
          </ToolbarButton>
          <ToolbarButton
            label="Título de seção"
            active={state.h2}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <Heading2 />
          </ToolbarButton>
          <ToolbarButton
            label="Subtítulo"
            active={state.h3}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            <Heading3 />
          </ToolbarButton>
          <ToolbarDivider />
        </>}
        <ToolbarButton
          label="Negrito"
          active={state.bold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold />
        </ToolbarButton>
        <ToolbarButton
          label="Itálico"
          active={state.italic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic />
        </ToolbarButton>
        <ToolbarButton label="Link" active={state.link} onClick={openLinkEditor}>
          <Link2 />
        </ToolbarButton>
        <ToolbarDivider />
        {!tableToolsOnly && <>
          <ToolbarButton
            label="Lista com marcadores"
            active={state.bulletList}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List />
          </ToolbarButton>
          <ToolbarButton
            label="Lista numerada"
            active={state.orderedList}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered />
          </ToolbarButton>
          <ToolbarButton
            label="Destaque"
            active={state.blockquote}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote />
          </ToolbarButton>
          <ToolbarDivider />
          <ToolbarButton
            label="Inserir tabela"
            disabled={state.table}
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            <Table2 />
          </ToolbarButton>
        </>}
        {state.table ? (
          <>
            <ToolbarButton
              label="Adicionar linha abaixo"
              onClick={() => editor.chain().focus().addRowAfter().run()}
            >
              <Rows3 />
            </ToolbarButton>
            <ToolbarButton
              label="Adicionar coluna à direita"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
            >
              <Columns3 />
            </ToolbarButton>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.chain().focus().deleteRow().run()}
            >
              Remover linha
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.chain().focus().deleteColumn().run()}
            >
              Remover coluna
            </Button>
            <ToolbarButton
              label="Remover tabela"
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              <Trash2 />
            </ToolbarButton>
          </>
        ) : null}
        <span className="ml-auto flex items-center gap-0.5">
          <ToolbarButton
            label="Desfazer"
            disabled={!state.canUndo}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 />
          </ToolbarButton>
          <ToolbarButton
            label="Refazer"
            disabled={!state.canRedo}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 />
          </ToolbarButton>
        </span>
      </div>

      {linkOpen ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2">
          <label htmlFor="rich-text-link" className="sr-only">
            Endereço do link
          </label>
          <Input
            id="rich-text-link"
            autoFocus
            value={linkValue}
            placeholder="https://"
            className="h-7 max-w-md flex-1"
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyLink();
              }
              if (event.key === "Escape") setLinkOpen(false);
            }}
          />
          <Button type="button" size="sm" onClick={applyLink}>
            Aplicar
          </Button>
          {state.link ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                setLinkOpen(false);
              }}
            >
              Remover link
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setLinkOpen(false)}
          >
            Cancelar
          </Button>
        </div>
      ) : null}
    </div>
  );

  if (page) {
    return (
      <DocumentBlockControls editor={editor} editable={editable}>
        {editable && (
          <BubbleMenu
            editor={editor}
            className="z-30 max-w-[calc(100vw-2rem)]"
            options={{
              offset: 8, shift: { padding: 12 }, hide: true,
              scrollTarget: editor.view.dom.closest("main") ?? window,
              onHide: () => setLinkOpen(false),
            }}
            shouldShow={({ editor, element, view, state }) => (view.hasFocus() || element.contains(document.activeElement)) && (
              !state.selection.empty || editor.isActive("table") || editor.isActive("link")
            )}
          >
            {toolbar}
          </BubbleMenu>
        )}
        <EditorContent editor={editor} />
      </DocumentBlockControls>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg bg-card">
      {toolbar}
      <EditorContent editor={editor} />
    </div>
  );
}
