import { TaskActivity } from "@/components/task-activity";
import { AgentActivity } from "@/components/operations/project-activity";
import { useProjectScope } from "@/components/operations/project-conversation";
import { TaskSectionAction } from "@/components/task-fields";
import dynamic from "next/dynamic";
import { Popover as Primitive } from "@base-ui/react/popover";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Gavel, Plus, SmilePlus, Trash2 } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CommentEditor, CommentOptions, CommentRemoval, CommentReply, TaskCommentForm } from "@/components/task-comment-controls";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { DemoDrEmoji, demoDrEmojiChar } from "@/components/demo/demo-dr-emoji";
import styles from "@/components/demo/demo-dr-task-dialog.module.css";
import { createContext, useContext, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WorkItem } from "@/lib/contracts/mappers";
import { describeDemoDrDateRange } from "@/components/demo/demo-dr-date-range";
import { itemDates } from "./dates";
import type { WorkCommentInput, WorkConversation } from "@/lib/contracts/work-comments";
import { nameOf, type Person } from "./controls";

const Picker = dynamic(() => import("@/components/demo/demo-dr-emoji-picker"), {
  ssr: false,
  loading: () => <p className="p-3 text-sm text-muted-foreground">Carregando emojis</p>,
});
type Comment = WorkConversation["comments"][number];
const verbs = {
  add: "Adicionou ao checklist",
  finish: "Concluiu",
  reopen: "Reabriu",
  remove: "Removeu do checklist",
  create: "Comentou",
  reply: "Respondeu",
  edit: "Editou um comentário",
  delete: "Apagou um comentário",
};
const entryDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = (value: string) => entryDate.format(new Date(value));

function taskActivity(item: WorkItem, rows: WorkItem[], people: Person[]) {
  const titles = new Map(rows.map(row => [row.id, row.title]));
  return item.events.map((event, index) => {
    const previous = item.events[index - 1]?.snapshot;
    const next = event.snapshot;
    const changes: string[] = [];
    const target = event.relation && titles.get(event.relation.targetId);
    if (target) changes.push((event.relation?.linked ? "Vinculou " : "Desvinculou ") + target);
    if (!previous) changes.push("Criou " + next.title);
    if (previous && previous.archived !== next.archived) changes.push(next.archived ? "Arquivou" : "Restaurou");
    if (previous && previous.stageId !== next.stageId) changes.push("Moveu para " + event.stageTitle);
    if (previous && previous.title !== next.title) changes.push("Renomeou para " + next.title);
    if (previous && previous.description !== next.description) changes.push("Editou a descrição");
    if (previous && previous.priority !== next.priority) changes.push(next.priority ? "Prioridade " + next.priority : "Removeu a prioridade");
    if (previous && previous.assigneeId !== next.assigneeId) changes.push(next.assigneeId ? "Atribuiu a " + nameOf(people, next.assigneeId) : "Removeu o responsável");
    if (previous && previous.offerId !== next.offerId) changes.push(next.offerId ? "Alterou a oferta" : "Removeu a oferta");
    if (next.adStatus && previous?.adStatus !== next.adStatus) changes.push("Ads prontos · " + next.adStatus);
    if (JSON.stringify(itemDates(previous)) !== JSON.stringify(itemDates(next))) {
      changes.push("Datas · " + (describeDemoDrDateRange(itemDates(next)) ?? "Sem datas"));
    }
    if (previous && JSON.stringify(previous.properties) !== JSON.stringify(next.properties)) changes.push("Editou as propriedades");
    return { id: "task-" + item.id, version: event.version, recordedAt: event.recordedAt, actorId: event.actorId,
      message: changes.join(" · ") || "Editou a tarefa" };
  });
}

export type SharedThread = {
  id: string;
  label: string;
  archived: boolean;
  participants: Person[];
  data: WorkConversation;
};

type ConversationProps = {
  shared: SharedThread[];
  sendShared: (id: string, input?: WorkCommentInput) => Promise<boolean>;
  item: WorkItem;
  rows: WorkItem[];
  canDecide: boolean;
  isLeader: boolean;
  participants: Person[];
  data: WorkConversation;
  people: Person[];
  actor: string;
  busy: boolean;
  archived: boolean;
  send: (input?: WorkCommentInput) => Promise<boolean>;
};
export function CommentText({ participants, text }: {participants: Person[]; text?: string | null}) {
  const names = participants
    .map((p) => p.name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const pattern = names.length
    ? new RegExp(
        "(@(?:" +
          names.map((name) => name.replace(/[.*+?^\u0024{}()|[\]\\]/g, "\\$&")).join("|") +
          "))(?=\\s|[.,!?]|$)",
        "g",
      )
    : null;
  if (!pattern || !text) return text;
  return text.split(pattern).map((part, index) =>
    index % 2 ? <span key={index} className={styles.mention}>{part}</span> : part,
  );
}

type ComposerProps = Pick<ConversationProps, "participants" | "busy" | "send"> & {
  canDecide?: boolean;
  isLeader?: boolean;
  offer?: string;
  target?: {
    mode: "edit" | "reply";
    row: Comment;
    author: string;
    initial: string;
    stale: boolean;
    cancel: () => void;
  };
};

const Posting = createContext<Comment | undefined>(undefined);

export const CommentDraftCount = createContext<Dispatch<SetStateAction<number>> | null>(null);

function Composer({ participants, busy, send, canDecide, isLeader, offer, target }: ComposerProps) {
  const [decision, setDecision] = useState(false);
  const [body, setBody] = useState(target?.initial ?? "");
  const setCount = useContext(CommentDraftCount);
  const pending = useContext(Posting);
  const sending = pending && pending.parentId === (target?.row.id ?? null);
  const value = sending ? "" : body;
  const dirty = body !== (target?.initial ?? "") && !!body.trim();
  useEffect(() => {
    if (!setCount || !dirty) return;
    setCount(count => count + 1);
    return () => setCount(count => count - 1);
  }, [dirty, setCount]);
  function reset() {
    setDecision(false);
    setBody("");
    target?.cancel();
  }
  const asDecision = decision && !target && canDecide;
  const limit = asDecision ? 4990 : 5000;
  async function submit() {
    if (busy || target?.stale || !body.trim() || body.length > limit) return;
    const input: WorkCommentInput =
      target?.mode === "edit"
        ? { action: "edit", id: target.row.id, version: target.row.version, body }
        : { action: "create", parentId: target?.row.id, body: asDecision ? "[Decisão] " + body.trim() : body };
    if (await send(input)) reset();
  }
  if (target) return (
    <CommentEditor label={target.mode === "reply" ? "Responder a " + target.author : "Editar comentário"}
      placeholder={target.mode === "reply" ? "Escreva uma resposta" : undefined}
      submitLabel={target.mode === "reply" ? "Responder" : "Salvar"}
      value={value} onChange={setBody} onSubmit={submit} onCancel={target.cancel}
      busy={busy} stale={target.stale} limit={limit} />
  );
  return (
    <TaskCommentForm value={value} onChange={setBody} onSubmit={submit} busy={busy} limit={limit}
      people={participants.map(({id,name}) => ({id,name,avatar:<CommentAvatar author={name} />}))}
      decision={isLeader ? {
        active:!!asDecision, enabled:!!canDecide && body.length <= 4990,
        title:!canDecide ? "Vincule uma oferta à tarefa para registrar decisões" :
          body.length > 4990 ? "Reduza o texto para até 4990 caracteres" : "Registrar como decisão na oferta " + offer,
        toggle:()=>setDecision(!decision),
      } : undefined} />
  );
}

function CommentAvatar({author,nested}: {author:string; nested?:boolean}) {
  return (
    <Avatar size="sm" className={cn("after:border-0", nested && "data-[size=sm]:size-5")} aria-hidden="true">
      <AvatarFallback className="font-medium text-foreground">{author.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

type MessageProps = Pick<ConversationProps, "participants" | "people" | "actor" | "busy" | "archived" | "send"> & {
  row: Comment;
  threaded: boolean;
  reactions: WorkConversation["reactions"];
};

function Message({ row, threaded, people, participants, reactions, actor, busy, archived, send }: MessageProps) {
  const [target, setTarget] = useState<{ mode: "edit" | "reply" | "delete"; row: Comment }>();
  const [picking, setPicking] = useState(false);
  const posting = useContext(Posting);
  const sendingReply = target?.mode === "reply" && posting?.parentId === row.id;
  const author = nameOf(people, row.authorId);
  const nested = !!row.parentId;
  const stale = !!target && (!!row.deletedAt || (target.mode !== "reply" && target.row.version !== row.version));
  const mention = nested && row.authorId !== actor && participants.some(p => p.id === row.authorId);
  const cancel = () => setTarget(undefined);
  const recorded = row.body?.startsWith("[Decisão] ");
  const text = recorded ? row.body?.slice(10) : row.body;
  function react(emoji: string) {
    setPicking(false);
    void send({
      action: "react",
      id: row.id,
      emoji,
      active: !reactions.some((r) => r.emoji === emoji && r.actorId === actor),
    });
  }
  return (
    <article ref={row.version === 0 ? element => { element?.scrollIntoView({ block: "nearest" }); } : undefined}
      aria-busy={row.version === 0 || undefined} id={"comentario-" + row.id} tabIndex={-1} className="group/comment scroll-m-3 rounded-md outline-none focus:ring-2 focus:ring-ring">
      <div className={cn("flex items-center gap-2", row.version === 0 && !recorded && "min-h-6")}>
        <CommentAvatar author={author} nested={nested} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium wrap-anywhere">{author}</span>
          <time className="text-xs text-muted-foreground" dateTime={row.createdAt}>{date(row.createdAt)}</time>
          {row.editedAt && !row.deletedAt && <span className="text-xs text-muted-foreground" title={"Editado em " + date(row.editedAt)}>(editado)</span>}
        </div>
        {recorded && <span className="inline-flex h-6 items-center gap-1 rounded-[5px] bg-brand-600/10 px-2 text-xs font-medium text-brand-700 dark:bg-brand-400/15 dark:text-brand-200">
          <Gavel className="size-3" />Decisão
        </span>}
        {!archived && !row.deletedAt && !recorded && row.version > 0 && (!target || sendingReply) && actor === row.authorId && (
          <CommentOptions busy={busy} edit={() => setTarget({mode:"edit",row})}
            remove={() => setTarget({mode:"delete",row})} />
        )}
      </div>
      <div className={nested ? "pl-7" : threaded ? "ml-3 border-l border-border pl-5" : "pl-8"}>
        {row.deletedAt ? (
          <p className="mt-1 text-muted-foreground italic">Comentário apagado em {date(row.deletedAt)}.</p>
        ) : target?.mode !== "edit" && (
          <p className="mt-1 whitespace-pre-wrap wrap-anywhere"><CommentText participants={participants} text={text} /></p>
        )}
        {!archived && target && (target.mode === "delete" ? (
          <CommentRemoval busy={busy} stale={stale} cancel={cancel} remove={async () => {
            if (await send({ action:"delete", id:row.id, version:target.row.version })) cancel();
          }} />
        ) : (
          <div hidden={sendingReply}>
            <Composer participants={participants} busy={busy} send={send} target={{
              mode: target.mode, row: target.row, author, stale, cancel,
              initial: target.mode === "edit" ? target.row.body ?? "" : mention ? "@" + author + " " : "",
            }} />
          </div>
        ))}
        {(!target || sendingReply) && !row.deletedAt && <div className={cn(
          "-ml-1 mt-1.5 flex flex-wrap items-center gap-1",
          posting && !archived && "[&_button:disabled]:opacity-100",
        )}>
        {reactions.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {Array.from(new Set(reactions.map((r) => r.emoji))).map((emoji) => {
              const ids = reactions.filter((r) => r.emoji === emoji).map((r) => r.actorId);
              const names = ids.map((id) => nameOf(people, id)).join(", ");
              return (
                <Button
                  key={emoji}
                  size="xs"
                  variant={ids.includes(actor) ? "secondary" : "outline"}
                  title={names}
                  aria-label={`Reação ${demoDrEmojiChar(emoji)}: ${ids.length}. ${names}`}
                  className="rounded-full tabular-nums"
                  aria-pressed={ids.includes(actor)}
                  disabled={archived || busy}
                  onClick={() => react(emoji)}
                >
                  <DemoDrEmoji unified={emoji} size={14} />
                  {ids.length}
                </Button>
              );
            })}
          </div>
        )}
        {!archived && (
          <div className="flex flex-wrap gap-1">
            <Popover open={picking} onOpenChange={setPicking}>
              <Primitive.Trigger
                render={
                  <Button type="button" size="icon-xs" disabled={busy} variant="ghost" aria-label="Reagir" title="Reagir" className="text-muted-foreground" />
                }
              >
                <SmilePlus />
              </Primitive.Trigger>
              <PopoverContent side="bottom" align="start" aria-label="Escolher reação" className="w-auto p-0 ring-0 bg-transparent shadow-none">
                <Picker onPick={react} />
              </PopoverContent>
            </Popover>
            <CommentReply busy={busy} onReply={() => setTarget({mode:"reply",row})} />
          </div>
        )}
        </div>}
      </div>
    </article>
  );
}

function Thread({ data, people, actor, busy, archived, send, participants }: Pick<ConversationProps,
  "data" | "people" | "actor" | "busy" | "archived" | "send" | "participants">) {
  function message(row: Comment, threaded = false) {
    return <Message row={row} threaded={threaded} participants={participants} people={people} actor={actor}
      busy={busy || row.version === 0} archived={archived} send={send} reactions={data.reactions.filter(r => r.id === row.id)} />;
  }
  return (
    <ul className="space-y-4">
      {data.comments.filter(row => !row.parentId).map(row => {
        const replies = data.comments.filter(child => child.parentId === row.id);
        return (
          <li key={row.id} className={cn("rounded-lg p-3 text-sm", row.body?.startsWith("[Decisão] ")
            ? "bg-brand-100 dark:bg-brand-500/15 [&_.text-muted-foreground]:text-foreground/70" : "bg-background")}>
            {message(row, !!replies.length)}
            {!!replies.length && (
              <ul aria-label={"Respostas a " + nameOf(people, row.authorId)} className={cn(styles.threadReplies, "ml-3 space-y-3 pt-3")}>
                {replies.map(reply => <li key={reply.id} className={styles.threadReply}>{message(reply)}</li>)}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function StageHistory({ item, people, rows }: Pick<ConversationProps, "item" | "people" | "rows">) {
  const [expanded, setExpanded] = useState(false);
  const task = item.kind === "task";
  const history = (!task || expanded) && (
      <section aria-label="Histórico de etapas" className="mt-2">
        <p className="text-xs text-muted-foreground">O tempo por etapa inclui espera e não mede esforço.</p>
        <ol>{item.events.map((event, index) => {
          const last = item.events[index - 1];
          const next = item.events.slice(index + 1).find(e => e.currentStage !== event.currentStage || e.snapshot.archived);
          const duration = next && !event.snapshot.archived && (!last || last.snapshot.archived || last.currentStage !== event.currentStage)
            ? Math.floor((Date.parse(next.recordedAt) - Date.parse(event.recordedAt)) / 1000) : null;
          const related = event.relation && rows.find(row => row.id === event.relation?.targetId);
          const action = !last ? "Criação" : event.snapshot.archived !== last.snapshot.archived
            ? event.snapshot.archived ? "Arquivamento" : "Restauração"
            : event.completed !== last.completed ? event.completed ? "Conclusão" : "Reabertura"
            : event.previousStage === event.currentStage ? "Edição" : "Mudança de etapa";
          return <li className="border-b py-3" key={event.version}>
            <p>{action} · {last && event.previousStage !== event.currentStage && last.stageTitle + " → "}{event.stageTitle}</p>
            {related && <p>{event.relation?.linked ? "Vinculou" : "Desvinculou"} {related.title}.</p>}
            {JSON.stringify(itemDates(event.snapshot)) !== JSON.stringify(itemDates(last?.snapshot)) &&
              <p>Datas · {describeDemoDrDateRange(itemDates(event.snapshot)) ?? "Sem datas"}</p>}
            {event.snapshot.adStatus && event.snapshot.adStatus !== last?.snapshot.adStatus &&
              <p>Ads prontos · {event.snapshot.adStatus}</p>}
            {duration !== null && <p className="text-xs tabular-nums">{Math.floor(duration / 3600)} h {Math.floor(duration / 60) % 60} min {duration % 60} s na etapa</p>}
            <p className="text-xs text-muted-foreground">{nameOf(people, event.actorId)} · {new Date(event.recordedAt).toLocaleString("pt-BR")} · v{event.version}</p>
          </li>;
        }).reverse()}</ol>
      </section>
  );
  if (!task) return <section><h3 className="mb-2 font-medium">Histórico</h3>{history}</section>;
  return <details className="mb-3" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary className="cursor-pointer rounded-md text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring">Histórico de etapas</summary>
    {history}
  </details>;
}

function TaskAgentHistory({ scope, itemId }: { scope: string; itemId: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer rounded-md text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring">
        Ações dos agentes
      </summary>
      {expanded && <AgentActivity scope={scope} itemId={itemId} />}
    </details>
  );
}

export function Conversation({ posting, commentError, historyPending, failure, item, rows, canDecide, isLeader, data, people, actor, busy, archived, send, participants, shared, sendShared }: Omit<ConversationProps, "data"> & {
  data?: WorkConversation;
  posting?: { itemId: string; comment: Comment };
  commentError?: string;
  historyPending: boolean;
  failure: React.ReactNode;
}) {
  const scope = useProjectScope();
  function displayed(id: string, thread: WorkConversation) {
    return posting?.itemId === id ? { ...thread, comments: [...thread.comments, posting.comment] } : thread;
  }
  const events = [...(data?.activity ?? []), ...(data?.checkEvents ?? []), ...taskActivity(item, rows, people)].sort(
    (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt),
  );
  return (
    <Posting.Provider value={posting?.comment}>
      <Tabs defaultValue="comments" className={styles.sidebar}>
        <div className="flex flex-wrap items-center justify-between">
          <TabsList variant="selector" aria-label="Conversa da tarefa">
            <TabsTrigger value="comments">Comentários</TabsTrigger>
            <TabsTrigger value="activity">Atividade</TabsTrigger>
          </TabsList>
          {item.kind !== "task" && <Button
            size="sm"
            variant="ghost"
            disabled={busy || !data}
            onClick={() => void send()}
          >
            Atualizar conversa
          </Button>}
        </div>
        <TabsContent
          value="comments"
          keepMounted
          className="flex min-h-0 flex-1 flex-col gap-4 pt-3 data-[hidden]:hidden"
        >
          <div className={styles.thread} aria-busy={!data && !failure}>
            {failure}
            {data && !data.comments.length && posting?.itemId !== item.id && <p className="text-sm text-muted-foreground">
              {archived ? "Ainda não há comentários." : "Ainda não há comentários. Use @ para mencionar alguém."}
            </p>}
            {data && <Thread data={displayed(item.id, data)} people={people} actor={actor} busy={busy} archived={archived} send={send} participants={participants} />}
            {shared.map(thread => thread.data.comments.length > 0 && (
              <section key={thread.id} aria-label={thread.label} className="mt-5 space-y-2">
                <h4 className="text-sm font-medium text-muted-foreground">{thread.label}</h4>
                <Thread data={displayed(thread.id, thread.data)} people={people} actor={actor} busy={busy} archived={archived || thread.archived}
                  send={input => sendShared(thread.id, input)} participants={thread.participants} />
              </section>
            ))}
          </div>
          {commentError && <p role="alert" className="text-sm text-destructive">{commentError}</p>}
          {!archived && <Composer participants={participants} busy={busy || !data} send={send} canDecide={canDecide}
            isLeader={isLeader} offer={rows.find(row=>row.id===item.offerId)?.title} />}
        </TabsContent>
        <TabsContent value="activity" className={cn(styles.thread, "pt-3")}>
          {failure}
          {(events.length > 0 || (data && !historyPending)) && (
            <TaskActivity entries={events.map(event => ({
              id: event.id + ":" + event.version,
              author: nameOf(people, event.actorId),
              createdAt: event.recordedAt,
              text: "message" in event ? event.message : verbs[event.action] + ("title" in event ? " " + event.title : ""),
            }))} />
          )}
          <div className="mt-4 text-sm">
            {item.kind === "task" && !historyPending && item.events.length > 0 && <StageHistory item={item} people={people} rows={rows} />}
            {scope && !archived && <TaskAgentHistory key={scope + item.id} scope={scope} itemId={item.id} />}
          </div>
        </TabsContent>
      </Tabs>
    </Posting.Provider>
  );
}

export function Checklist({
  data,
  busy,
  archived,
  send,
}: Pick<ConversationProps, "data" | "busy" | "archived" | "send">) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const count = data.checks.filter((c) => c.done).length;
  return (
    <>
      {data.checks.length || adding ? (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <h3 className="font-medium">Checklist</h3>
            <span className="text-muted-foreground tabular-nums">
              {count}/{data.checks.length}
            </span>
            {!archived && (
              <Button
                size="icon-xs"
                variant="ghost"
                className="ml-auto"
                aria-label="Adicionar item"
                onClick={() => setAdding(true)}
              >
                <Plus />
              </Button>
            )}
          </div>
          {!!data.checks.length && (
            <progress
              aria-label="Progresso do checklist"
              className="block h-1 w-full accent-primary"
              value={count}
              max={data.checks.length}
            />
          )}
          {data.checks.map(({ id, version, title, done }) => (
            <div key={id} className="group flex items-center gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={done}
                  disabled={archived || busy}
                  onChange={() => void send({ action: done ? "reopen" : "finish", id, version })}
                />
                <span className={done ? "break-all text-muted-foreground line-through" : "break-all"}>
                  {title}
                </span>
              </label>
              {!archived && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={"Excluir " + title}
                  className="pointer-fine:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  disabled={busy}
                  onClick={() => void send({ action: "remove", id, version })}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          ))}
          {adding && !archived && (
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!busy && draft.trim() && (await send({ action: "add", title: draft }))) setDraft("");
              }}
            >
              <Input
                autoFocus
                aria-label="Novo item do checklist"
                placeholder="Adicionar item"
                readOnly={busy}
                value={draft}
                maxLength={300}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    e.preventDefault();
                    setAdding(false);
                  }
                }}
              />
              <Button size="sm" disabled={!draft.trim() || busy}>
                Adicionar
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                Cancelar
              </Button>
            </form>
          )}
        </section>
      ) : (
        !archived && (
          <TaskSectionAction section="checklist" disabled={busy} onClick={() => setAdding(true)} />
        )
      )}
    </>
  );
}
