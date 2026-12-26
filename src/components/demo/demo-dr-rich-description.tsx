"use client";

import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Content, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold, Code, Heading3, Italic, Link2, List, ListOrdered, Pilcrow, Strikethrough, Underline,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { z } from "zod";
import { cn } from "@/lib/utils";

export const descriptionLink = z.url({ protocol: /^(https?|mailto)$/i })
  .refine(url => /^(https?:\/\/|mailto:)/i.test(url) && !/\s/.test(url));

export const descriptionExtensions = [
  StarterKit.configure({
    heading: { levels: [3] },
    blockquote: false,
    codeBlock: false,
    horizontalRule: false,
    link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["http", "https", "mailto"],
      isAllowedUri: (url, ctx) => ctx.defaultValidate(url) && descriptionLink.safeParse(url).success },
  }),
  Placeholder.configure({ placeholder: "Adicionar descrição…" }),
];

const contentClassName = cn(
  "min-h-40 px-4 py-3 text-sm leading-relaxed text-foreground outline-none",
  "[&>*+*]:mt-2 [&_h3]:mt-4 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-bold [&>h3:first-child]:mt-0",
  "[&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mt-1 [&_li>p]:m-0",
  "[&_a]:underline [&_a]:underline-offset-4 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.85em]",
  "[&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-left [&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:text-muted-foreground [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]",
);

function MenuButton({ label, active, onClick, children }: {
  label: string; active?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()} onClick={onClick}
      className={cn(
        "inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        active && "bg-action-neutral-hover text-foreground",
      )}>
      {children}
    </button>
  );
}

function SelectionMenu({ editor }: { editor: Editor }) {
  const [linking, setLinkingState] = useState(false);
  const linkingRef = useRef(false);
  const [invalid, setInvalid] = useState(false);
  const [href, setHref] = useState("");
  function setLinking(next: boolean) {
    setInvalid(false);
    linkingRef.current = next;
    setLinkingState(next);
  }
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      paragraph: current.isActive("paragraph"),
      heading: current.isActive("heading", { level: 3 }),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      link: current.isActive("link"),
    }),
  });

  function applyLink() {
    const value = href.trim();
    const target = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
    if (value && !descriptionLink.safeParse(target).success) {
      setInvalid(true);
      return;
    }
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!value) chain.unsetLink().run();
    else chain.setLink({ href: target }).run();
    setLinking(false);
  }

  return (
    // Só com texto selecionado e o editor em foco (ou digitando o link); sem isso o menu ficava aberto
    // depois de sair do campo.
    <BubbleMenu editor={editor} options={{ placement: "top-start", offset: 8 }}
      shouldShow={({ editor: current, from, to }) => linkingRef.current || (current.isFocused && from !== to)}
      className="z-50 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md">
      {linking ? (
        <div className="grid gap-1">
          <input autoFocus value={href} aria-invalid={invalid} onChange={(event) => { setHref(event.target.value); setInvalid(false); }} aria-label="Endereço do link"
            placeholder="Cole o link e tecle Enter" onKeyDown={(event) => {
              if (event.key !== "Escape" && event.key !== "Enter") return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Enter") applyLink();
              else { setLinking(false); editor.commands.focus(); }
            }}
            className="h-7 w-60 rounded-md bg-input px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          {invalid && <span role="alert" className="text-xs text-destructive">Use HTTP, HTTPS ou mailto.</span>}
        </div>
      ) : (
        <div role="toolbar" aria-label="Formatação" className="flex items-center gap-0.5">
          <MenuButton label="Texto normal" active={state.paragraph} onClick={() => editor.chain().focus().setParagraph().run()}><Pilcrow className="size-4" /></MenuButton>
          <MenuButton label="Título" active={state.heading} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="size-4" /></MenuButton>
          <MenuButton label="Lista" active={state.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="size-4" /></MenuButton>
          <MenuButton label="Lista numerada" active={state.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="size-4" /></MenuButton>
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
          <MenuButton label="Negrito" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="size-4" /></MenuButton>
          <MenuButton label="Itálico" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="size-4" /></MenuButton>
          <MenuButton label="Sublinhado" active={state.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline className="size-4" /></MenuButton>
          <MenuButton label="Tachado" active={state.strike} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="size-4" /></MenuButton>
          <MenuButton label="Código" active={state.code} onClick={() => editor.chain().focus().toggleCode().run()}><Code className="size-4" /></MenuButton>
          <MenuButton label="Link" active={state.link} onClick={() => { setHref(editor.getAttributes("link").href ?? ""); setLinking(true); }}><Link2 className="size-4" /></MenuButton>
        </div>
      )}
    </BubbleMenu>
  );
}

/** Descrição com formatação: selecionar texto abre o menu; grava ao sair do campo. */
// O editor fica estável enquanto a tarefa está aberta (o pai troca a chave por tarefa); recriar a cada
// salvamento fecharia o menu no meio de uma edição de link.
export function DemoDrRichDescription({ value, onSave }: { value: string; onSave: (html: string) => void }) {
  const saved = useRef(value);
  return <TaskDescriptionEditor content={value} onBlur={current => {
    const html = current.isEmpty ? "" : current.getHTML();
    if (html === saved.current) return;
    saved.current = html;
    onSave(html);
  }} />;
}

export function TaskDescriptionEditor({ content, disabled = false, onUpdate, onBlur }: {
  content: Content;
  disabled?: boolean;
  onUpdate?: (editor: Editor) => void;
  onBlur?: (editor: Editor) => void;
}) {
  const editor = useEditor({
    extensions: descriptionExtensions,
    content,
    editable: !disabled,
    immediatelyRender: false,
    editorProps: { attributes: { class: contentClassName, "aria-label": "Descrição", role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor: current }) => onUpdate?.(current),
    onBlur: ({ editor: current }) => onBlur?.(current),
  });
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  return (
    <div className="rounded-lg bg-input focus-within:ring-2 focus-within:ring-ring/40">
      {editor && !disabled && <SelectionMenu editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
}
