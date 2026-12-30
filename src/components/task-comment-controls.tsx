"use client";

import { AtSign, Gavel, MoreHorizontal, Reply, SquarePen, Trash2 } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";

type Draft = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  limit?: number;
  busy?: boolean;
};

export function TaskCommentForm({value: comment, onChange: setComment, onSubmit, limit = 1000, busy, people, decision}: Draft & {
  people: {id:string; name:string; avatar:ReactNode}[];
  decision?: {active:boolean; enabled:boolean; title:string; toggle:()=>void};
}) {
  const commentInput = useRef<HTMLTextAreaElement>(null);
  const asDecision = decision?.active;
  function insertMention(name: string) {
    const input = commentInput.current;
    const start = input?.selectionStart ?? comment.length;
    const end = input?.selectionEnd ?? comment.length;
    const before = comment.slice(0, start);
    const spacer = before && !/\s$/.test(before) ? " " : "";
    const next = `${before}${spacer}@${name} ${comment.slice(end)}`;
    if (busy || next.length > limit) return;
    setComment(next);
    requestAnimationFrame(() => {
      const caret = before.length + spacer.length + name.length + 2;
      input?.focus();
      input?.setSelectionRange(caret, caret);
    });
  }

  function submit() {
    if (!busy && comment.trim() && comment.length <= limit) onSubmit();
  }
  return (
    <form onSubmit={event => { event.preventDefault(); submit(); }}
      className={cn("rounded-lg p-2", asDecision ? "bg-brand-100 dark:bg-brand-500/15" : "bg-background")}>
      <textarea ref={commentInput} value={comment} onChange={(event) => setComment(event.target.value)}
        aria-label={asDecision ? "Nova decisão" : "Novo comentário"}
        placeholder={asDecision ? "Descreva o que foi decidido" : "Escreva um comentário"} maxLength={limit} readOnly={busy}
        onKeyDown={(event) => {
          if (!event.nativeEvent.isComposing && event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit(); }
        }}
        className={cn("block min-h-16 w-full resize-none bg-transparent px-1 py-1 text-sm outline-none",
          asDecision && "placeholder:text-foreground/70")} />
      <div className="flex items-center justify-between gap-2">
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" disabled={busy} aria-label="Mencionar pessoa" />}>
            <AtSign aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent finalFocus={commentInput} align="start" className={cn(menuSurfaceClass, "min-w-48")}>
            {people.map(({id, name, avatar}) => (
              <DropdownMenuItem key={id} disabled={busy} onClick={() => insertMention(name)}>
                {avatar}{name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {decision && (
          <Button type="button" variant="ghost" size="sm" aria-pressed={asDecision} disabled={busy || !decision.enabled}
            title={decision.title} onClick={decision.toggle}
            className={cn("mr-auto text-muted-foreground", asDecision && "bg-action-neutral-hover text-foreground")}>
            <Gavel aria-hidden="true" />Decisão
          </Button>
        )}
        <Button type="submit" variant="secondary" disabled={busy || !comment.trim() || comment.length > limit}>{asDecision ? "Registrar decisão" : "Comentar"}</Button>
      </div>
    </form>
  );
}

export function CommentReply({busy, onReply}: {busy?:boolean; onReply:()=>void}) {
  return (
    <Button type="button" variant="ghost" size="xs" className="text-muted-foreground" disabled={busy} onClick={onReply}>
      <Reply aria-hidden="true" />Responder
    </Button>
  );
}

export function CommentOptions({busy, edit, remove}: {busy?: boolean; edit:()=>void; remove:()=>void}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger render={(
        <Button type="button" variant="ghost" size="icon-xs" disabled={busy} aria-label="Opções do comentário"
          className="text-muted-foreground opacity-0 group-hover/comment:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 [@media(hover:none)]:opacity-100" />
      )}>
        <MoreHorizontal aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn(menuSurfaceClass, "min-w-40")}>
        <DropdownMenuItem onClick={edit}>
          <SquarePen aria-hidden="true" />Editar
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={remove}>
          <Trash2 aria-hidden="true" />Apagar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CommentRemoval({busy, stale, cancel, remove}: {
  busy?:boolean; stale?:boolean; cancel:()=>void; remove:()=>void;
}) {
  return (
    <div role="group" aria-label="Confirmar exclusão" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span className="mr-auto">{stale ? "O comentário mudou. Confira o texto atual." : "O texto será removido e ficará o registro de comentário apagado."}</span>
      <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={cancel}>Cancelar</Button>
      <Button type="button" variant="destructive" size="xs" autoFocus disabled={busy || stale} onClick={remove}>Apagar</Button>
    </div>
  );
}

export function CommentEditor({ label, value, onChange, onSubmit, onCancel, submitLabel, placeholder, limit = 1000, busy, stale }: Draft & {
  label: string;
  onCancel: () => void;
  submitLabel: string;
  placeholder?: string;
  stale?: boolean;
}) {
  function submit() {
    if (!busy && !stale && value.trim() && value.length <= limit) onSubmit();
  }
  return (
    <form className="mt-2 rounded-md bg-input p-2" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}
        placeholder={placeholder} maxLength={limit} readOnly={busy} autoFocus
        onFocus={(event) => { const end = event.currentTarget.value.length; event.currentTarget.setSelectionRange(end, end); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || busy) return;
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCancel(); }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit(); }
        }}
        className="block min-h-12 w-full resize-none bg-transparent px-1 py-1 text-sm outline-none" />
      {stale && <p role="alert">Este comentário mudou. Copie o rascunho e reabra a conversa.</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="secondary" size="sm" disabled={busy || stale || !value.trim() || value.length > limit}>{submitLabel}</Button>
      </div>
    </form>
  );
}
