"use client";

import { ArrowRight, CalendarClock, Gavel, SmilePlus } from "lucide-react";
import dynamic from "next/dynamic";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CommentEditor, CommentOptions, CommentRemoval, CommentReply } from "@/components/task-comment-controls";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { demoDrDeadlineChange, demoDrOwners, demoDrTaskComments, type DemoDrTaskComment } from "@/lib/data/demo/demo-dr-operations";
import { cn } from "@/lib/utils";
import styles from "./demo-dr-task-dialog.module.css";
import { AgentMark } from "./agent-conversation";
import { DemoDrEmoji, demoDrEmojiChar } from "./demo-dr-emoji";
import { useDemoDrOffers } from "./demo-dr-offer-picker";
import { DemoDrAvatar } from "./demo-dr-person";
import { createDemoDrTaskEntry, demoDrCurrentAuthor, updateDemo, useDemo, withDemoDrActivity } from "./demo-store";

const entryDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const mentionPattern = new RegExp(`(@(?:${demoDrOwners.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");

export function DemoDrCommentText({ text }: { text: string }) {
  return (
    <p className="mt-1 break-words whitespace-pre-wrap">
      {text.split(mentionPattern).map((part, index) => index % 2
        ? <span key={index} className={styles.mention}>{part}</span>
        : part)}
    </p>
  );
}

// O seletor completo (dados e grade) só carrega ao abrir o popover.
const DemoDrEmojiPicker = dynamic(() => import("./demo-dr-emoji-picker"), {
  ssr: false,
  loading: () => <p className="p-3 text-sm text-muted-foreground">Carregando emojis</p>,
});

function names(list: string[]) {
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : list[0] ?? "";
}

type Mode = { id: string; kind: "edit" | "delete" | "reply" } | null;

// Comentários com um nível de respostas. Quem escreveu edita e apaga o próprio comentário; qualquer pessoa
// responde. Editar deixa a marca "editado"; apagar remove o texto e deixa o registro "Comentário apagado".
export function DemoDrTaskComments({ taskId, comments, onAnnounce }: {
  taskId: string;
  comments: DemoDrTaskComment[];
  onAnnounce: (message: string) => void;
}) {
  const { state } = useDemo();
  const me = demoDrCurrentAuthor(state);
  const [mode, setMode] = useState<Mode>(null);
  const [draft, setDraft] = useState("");
  const [picking, setPicking] = useState<string | null>(null);
  const offers = useDemoDrOffers();

  if (!comments.length) return <p className="text-sm text-muted-foreground">Ainda não há comentários. Use @ para mencionar alguém.</p>;

  const roots = comments.filter((comment) => !comment.parentId || !comments.some(({ id }) => id === comment.parentId));
  const changeOfDeadline = demoDrDeadlineChange(taskId, comments);
  const repliesOf = (id: string) => comments.filter((comment) => comment.parentId === id);

  function change(update: (comments: DemoDrTaskComment[]) => DemoDrTaskComment[], message: string | null, announcement: string) {
    updateDemo((current) => {
      const existing = current.drTaskDetails?.[taskId];
      const next = {
        ...current,
        drTaskDetails: { ...current.drTaskDetails, [taskId]: { ...existing, comments: update(demoDrTaskComments(existing, taskId)) } },
      };
      return message ? withDemoDrActivity(next, taskId, message) : next;
    });
    setMode(null);
    setDraft("");
    onAnnounce(announcement);
  }

  function open(next: NonNullable<Mode>, text = "") {
    setMode(next);
    setDraft(text);
  }

  function saveEdit(comment: DemoDrTaskComment) {
    const text = draft.trim();
    if (!text || text === comment.text) { setMode(null); return; }
    change((items) => items.map((item) => item.id === comment.id ? { ...item, text, editedAt: new Date().toISOString() } : item),
      "Editou um comentário.", "Comentário editado.");
  }

  function remove(comment: DemoDrTaskComment) {
    change((items) => items.map((item) => item.id === comment.id ? { ...item, text: "", deletedAt: new Date().toISOString() } : item),
      "Apagou um comentário.", "Comentário apagado.");
  }

  // Reagir alterna a reação da pessoa; não gera linha em Atividade para não poluir o histórico.
  function react(comment: DemoDrTaskComment, reaction: string) {
    const had = comment.reactions?.[reaction]?.includes(me);
    updateDemo((current) => {
      const existing = current.drTaskDetails?.[taskId];
      const comments = (demoDrTaskComments(existing, taskId)).map((item) => {
        if (item.id !== comment.id) return item;
        const people = item.reactions?.[reaction] ?? [];
        const nextPeople = had ? people.filter((name) => name !== me) : [...people, me];
        const reactions = { ...item.reactions, [reaction]: nextPeople };
        if (!nextPeople.length) delete reactions[reaction];
        return { ...item, reactions: Object.keys(reactions).length ? reactions : undefined };
      });
      return { ...current, drTaskDetails: { ...current.drTaskDetails, [taskId]: { ...existing, comments } } };
    });
    setPicking(null);
    onAnnounce(had ? `Reação ${demoDrEmojiChar(reaction)} removida.` : `Reação ${demoDrEmojiChar(reaction)} adicionada.`);
  }

  function reply(root: DemoDrTaskComment, to: DemoDrTaskComment) {
    const text = draft.trim();
    if (!text) return;
    change((items) => [...items, { ...createDemoDrTaskEntry(state, text), parentId: root.id }], to.author === me ? "Respondeu a um comentário." : `Respondeu a um comentário de ${to.author}.`, "Resposta publicada.");
  }

  function renderComment(comment: DemoDrTaskComment, root: DemoDrTaskComment, threaded = false) {
    const mine = !comment.agent && comment.author === me;
    const deleted = !!comment.deletedAt;
    // Decisão não se edita nem se apaga como comentário comum: fica no histórico da oferta.
    const decisionOffer = comment.decision ? offers.find(({ id }) => id === comment.decision!.offerId) : undefined;
    const editing = mode?.id === comment.id && mode.kind === "edit";
    const confirming = mode?.id === comment.id && mode.kind === "delete";
    const nested = comment.id !== root.id;
    const replying = mode?.id === comment.id && mode.kind === "reply";
    return (
      <div className="group/comment">
        <div className="flex items-start gap-2">
          {comment.agent
            ? <AgentMark agent={comment.agent.id} />
            : <DemoDrAvatar name={comment.author} className={nested ? "data-[size=sm]:size-5" : undefined} />}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <div className="flex min-w-0 flex-[1_1_9rem] flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium break-words">{comment.author}</span>
              <time dateTime={comment.createdAt} className="text-xs text-muted-foreground tabular-nums">
                {entryDate.format(new Date(comment.createdAt))}
              </time>
              {comment.editedAt && !deleted && (
                <span className="text-xs text-muted-foreground" title={`Editado em ${entryDate.format(new Date(comment.editedAt))}`}>
                  (editado)
                </span>
              )}
            </div>
            {comment.decision && (
              <span className="inline-flex h-6 items-center gap-1 rounded-[5px] bg-brand-600/10 px-2 text-xs font-medium text-brand-700 dark:bg-brand-400/15 dark:text-brand-200"
                title={decisionOffer ? `Decisão registrada na oferta ${decisionOffer.name}` : undefined}>
                <Gavel className="size-3" aria-hidden="true" />Decisão do líder
              </span>
            )}
          </div>
          {mine && !deleted && !editing && !confirming && !comment.decision && (
            <CommentOptions edit={() => open({ id: comment.id, kind: "edit" }, comment.text)}
              remove={() => open({ id: comment.id, kind: "delete" })} />
          )}
        </div>
        <div className={cn(nested ? "pl-7" : threaded ? "ml-3 border-l border-border pl-5" : "pl-8")}>
          {deleted ? (
            <p className="mt-1 text-muted-foreground italic">
              Comentário apagado em {entryDate.format(new Date(comment.deletedAt!))}.
            </p>
          ) : editing ? (
            <CommentEditor label="Editar comentário" value={draft} onChange={setDraft} submitLabel="Salvar"
              onSubmit={() => saveEdit(comment)} onCancel={() => setMode(null)} />
          ) : (
            <DemoDrCommentText text={comment.text} />
          )}
          {changeOfDeadline?.id === comment.id && (
            <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs tabular-nums">
              <CalendarClock aria-hidden="true" className="size-3.5 text-muted-foreground" />
              <span className="sr-only">Prazo alterado de </span>
              <span className="text-muted-foreground line-through">{changeOfDeadline.from}</span>
              <ArrowRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
              <span className="sr-only"> para </span>
              <span className="font-medium">{changeOfDeadline.to}</span>
            </div>
          )}
          {confirming && (
            <CommentRemoval cancel={() => setMode(null)} remove={() => remove(comment)} />
          )}
          {!deleted && !editing && !confirming && !replying && (
            <div className="-ml-1 mt-1.5 flex flex-wrap items-center gap-1">
              {Object.entries(comment.reactions ?? {}).map(([reaction, people]) => {
                const pressed = people.includes(me);
                return (
                  <button key={reaction} type="button" aria-pressed={pressed} onClick={() => react(comment, reaction)}
                    aria-label={`Reação ${demoDrEmojiChar(reaction)}: ${people.length}. ${names(people)}`} title={names(people)}
                    className={cn(
                      "inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2 text-xs tabular-nums text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      pressed ? "border-transparent bg-action-neutral-hover text-foreground" : "border-border",
                    )}>
                    <DemoDrEmoji unified={reaction} size={14} />{people.length}
                  </button>
                );
              })}
              <Popover open={picking === comment.id} onOpenChange={(next) => setPicking(next ? comment.id : null)}>
                <PopoverPrimitive.Trigger render={<Button type="button" variant="ghost" size="icon-xs" aria-label="Reagir" title="Reagir" className="text-muted-foreground" />}>
                  <SmilePlus aria-hidden="true" />
                </PopoverPrimitive.Trigger>
                <PopoverContent side="bottom" align="start" className="w-auto p-0 ring-0 bg-transparent shadow-none" aria-label="Escolher reação">
                  <DemoDrEmojiPicker onPick={(unified) => react(comment, unified)} />
                </PopoverContent>
              </Popover>
              <CommentReply onReply={() => {
                const mention = comment.author !== me && demoDrOwners.includes(comment.author) && nested ? `@${comment.author} ` : "";
                open({ id: comment.id, kind: "reply" }, mention);
              }} />
            </div>
          )}
          {replying && (
            <CommentEditor label={`Responder a ${comment.author}`} value={draft} onChange={setDraft} submitLabel="Responder"
              placeholder="Escreva uma resposta" onSubmit={() => reply(root, comment)} onCancel={() => setMode(null)} />
          )}
        </div>
      </div>
    );
  }

  return (
    <ul className="space-y-4">
      {roots.map((root) => {
        const replies = repliesOf(root.id);
        return (
          <li key={root.id} className={cn("rounded-lg p-3 text-sm", root.decision
            ? "bg-brand-100 dark:bg-brand-500/15 [&_.text-muted-foreground]:text-foreground/70"
            : "bg-background")}>
            {renderComment(root, root, replies.length > 0)}
            {!!replies.length && (
              // Linha da conversa: desce do avatar do comentário e faz uma curva até cada resposta.
              <ul aria-label={`Respostas a ${root.author}`} className={cn(styles.threadReplies, "ml-3 space-y-3 pt-3")}>
                {replies.map((item) => <li key={item.id} className={styles.threadReply}>{renderComment(item, root)}</li>)}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
