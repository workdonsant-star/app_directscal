"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TaskSearch } from "@/components/operations/project-team";
import { PersonalQueue } from "@/components/operations/project-decisions";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowUpRight, Check, House, Inbox, Search, Layers, MessageSquareText, RotateCw, X } from "lucide-react";

import { ConversationFilters, ConversationInput } from "@/components/conversation-controls";
import { BatchReceipt, ProjectPlan } from "@/components/operations/project-plan";
import { orderReceipt, type OrderReceipt } from "@/lib/contracts/project-order";
import { projectPortfolio, type ProjectPortfolio } from "@/lib/contracts/project-work";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useIsSidebarCompact } from "@/hooks/use-mobile";
import {
  conversationCatalog, conversationReply, conversationView, type ConversationRequest,
  type ConversationTopic, type ConversationView,
} from "@/lib/contracts/project-conversation";
import { cn } from "@/lib/utils";

const endpoint = "/api/operations/agents/conversations";
const name = "Gestor de projetos";
const clock = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const labels = {
  open: "Consulta aberta", refresh: "Andamento atualizado", answered: "Consulta respondida",
  prepared: "Pedido de levas", simulated: "Simulação calculada",
};
const changes = { deadline: "prazo", stage: "etapa", assignee: "responsável", new: "nova tarefa", version: "dados da tarefa" };
type Panel = "conversation" | "decisions" | null;
const RecoveryScope = createContext<string | null>(null);
const Panels = createContext<{ scope: string; active: Panel; serial: number; show: (value: Panel) => void } | null>(null);

async function request(scope: string, input?: ConversationRequest | string, signal?: AbortSignal) {
  const body = typeof input === "object" ? JSON.stringify(input) : undefined;
  const response = await fetch(endpoint + (typeof input === "string" ? "?" + input : ""), {
    method: body ? "POST" : "GET", body, signal, cache: "no-store",
    headers: { "X-Agent-Scope": scope, ...(body && { "Content-Type": "application/json" }) },
  });
  if (response.headers.get("X-Agent-Scope") !== scope || (!response.ok && response.status !== 503)) {
    if ([401, 403, 409].includes(response.status)) throw new AccessChanged();
    throw new Error();
  }
  return response.json();
}

class AccessChanged extends Error {}

export function useRecoveryScope() {
  return useContext(RecoveryScope);
}

export function useProjectScope() {
  return useContext(Panels)?.scope;
}

export function WorkPanels({ scope, children }: { scope: string | null; children: ReactNode }) {
  const [active, setActive] = useState<Panel>(null);
  const [serial, bump] = useState(0);
  function show(next: Panel) {
    setActive(next);
    if (next) bump(n => n + 1);
  }
  const [available, setAvailable] = useState(false);
  const [searching, search] = useState(false);
  useEffect(() => {
    if (!available) return;
    const open = () => search(true);
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !event.defaultPrevented) {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("symbach:task-search", open);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("symbach:task-search", open);
    };
  }, [available]);
  useEffect(() => {
    if (!scope) return;
    let controller: AbortController;
    const check = () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      request(scope, undefined, signal).then(data => {
        if (!signal.aborted) setAvailable(conversationCatalog.safeParse(data).success);
      }).catch(error => {
        if (!signal.aborted && error instanceof AccessChanged) {
          search(false);
          setAvailable(false);
          setActive(null);
        }
      });
    };
    check();
    window.addEventListener("symbach:project-pilot", check);
    window.addEventListener("focus", check);
    return () => {
      controller.abort();
      window.removeEventListener("symbach:project-pilot", check);
      window.removeEventListener("focus", check);
    };
  }, [scope]);
  return <Panels.Provider value={scope && available ? { scope, active, serial, show } : null}>
    <RecoveryScope.Provider value={scope}>{children}</RecoveryScope.Provider>
    {scope && available && searching && <TaskSearch scope={scope} close={() => search(false)} />}
    {scope && available && active === "decisions" &&
      <PersonalQueue scope={scope} close={() => show(null)} />}
  </Panels.Provider>;
}

export function ProjectNavigation() {
  const panels = useContext(Panels);
  const { setOpenMobile } = useSidebar();
  const path = usePathname();
  const today = path === "/inicio";
  const activity = path === "/atividade-dos-agentes";
  const home = panels ? "Hoje" : "Visão geral";
  return <>
    <SidebarMenuItem>
      <SidebarMenuButton tooltip={home} aria-label={home} isActive={today} aria-current={today ? "page" : undefined}
        render={<Link href="/inicio" />} onClick={() => setOpenMobile(false)}>
        <House aria-hidden /><span>{home}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
    {panels && <>
      <SidebarMenuItem>
        <SidebarMenuButton tooltip="Sua vez" aria-label="Sua vez" aria-haspopup="dialog"
          onClick={() => { setOpenMobile(false); panels.show("decisions"); }}>
          <Inbox aria-hidden /><span>Sua vez</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton tooltip="Atividade dos agentes" aria-label="Atividade dos agentes" isActive={activity}
          aria-current={activity ? "page" : undefined} render={<Link href="/atividade-dos-agentes" />} onClick={() => setOpenMobile(false)}>
          <Activity aria-hidden /><span>Atividade dos agentes</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton tooltip="Buscar tarefa" aria-label="Buscar tarefa" aria-haspopup="dialog"
          aria-keyshortcuts="Control+K Meta+K" onClick={() => {
            setOpenMobile(false);
            window.dispatchEvent(new Event("symbach:task-search"));
          }}>
          <Search aria-hidden /><span>Buscar tarefa</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </>}
  </>;
}

export function ProjectConversationButton() {
  const panels = useContext(Panels);
  const { setOpenMobile } = useSidebar();
  if (!panels) return null;
  const open = panels.active === "conversation";
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton id="project-conversation-button" tooltip={name} aria-label={name} aria-expanded={open}
          isActive={open} onClick={() => { setOpenMobile(false); panels.show(open ? null : "conversation"); }}>
          <MessageSquareText aria-hidden /><span>{name}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function PreviousOrder({ scope, id, navigate }: { scope: string; id: string; navigate: () => void }) {
  const [receipt, set] = useState<OrderReceipt | null>();
  const [busy, wait] = useState(false);
  async function read() {
    wait(true);
    try {
      const value = orderReceipt.parse(await request(scope, "requestId=" + id));
      set(value.requestId === id ? value : null);
    } catch {
      set(null);
    } finally {
      wait(false);
    }
  }
  if (receipt) return <BatchReceipt receipt={receipt} scope={scope} navigate={navigate} />;
  return <div className="pl-6">
    <Button variant="secondary" size="sm" onClick={read} disabled={busy}>Consultar recibo</Button>
    {receipt === null && <p role="status">Recibo indisponível.</p>}
  </div>;
}

function History({ view, scope, filter, questions, navigate }: {
  scope: string;
  view: ConversationView; filter: string; questions: Record<string, string>; navigate: () => void;
}) {
  const { work, history } = view;
  const last = history.at(-1);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const node = list.current?.lastElementChild;
    if (node && list.current) list.current.scrollTop = Math.max(0, (node as HTMLElement).offsetTop - 8);
  }, [last?.requestId, filter]);
  const { completed, pieces } = work.progress;
  const tasks = [...work.tasks].sort((a, b) => Number(b.kind === "creative_batch") - Number(a.kind === "creative_batch"));
  return (
    <ol ref={list} aria-label="Histórico de interações e ações"
      className="relative min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-1 py-3 [scrollbar-width:thin]">
      {history.map(turn => (
        <li key={turn.requestId} className="min-w-0 space-y-2">
          {filter !== "Ações" && questions[turn.requestId] && (
            <p className="ml-8 rounded-xl bg-muted px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{questions[turn.requestId]}</p>
          )}
          <div className="flex items-start gap-2.5">
            {filter === "Ações" ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
              : <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <span className="font-semibold">{view.receipt?.requestId === turn.requestId
                  ? view.receipt.state === "partial" ? "Criação parcial" : "Levas criadas"
                  : labels[turn.kind]}</span>
                <time dateTime={turn.at} className="text-xs text-muted-foreground tabular-nums">{clock.format(new Date(turn.at))}</time>
              </div>
              {turn === last && filter !== "Ações" && (
                <>
                  <p className="tabular-nums">{work.offer.title}{turn.kind !== "prepared" &&
                    (pieces ? " · " + completed + " de " + pieces + " peças concluídas" : " · Sem peças nesta consulta")}</p>
                  {tasks[0] && turn.kind !== "prepared" && <p className="text-muted-foreground">{tasks[0].forecast.explanation}</p>}
                </>
              )}
            </div>
          </div>
          {turn.kind === "prepared" && filter !== "Conversas" && (
            view.receipt?.requestId === turn.requestId
              ? <BatchReceipt receipt={view.receipt} scope={scope} navigate={navigate} />
              : <PreviousOrder scope={scope} id={turn.requestId} navigate={navigate} />
          )}
          {turn === last && turn.kind !== "prepared" && filter !== "Conversas" && (
            <div className="space-y-2 pl-6">
              <p className="text-xs text-muted-foreground tabular-nums">Fontes consultadas em {clock.format(new Date(work.readAt))}</p>
              {tasks.map(task => {
                const fields = view.changes.find(item => item.id === task.id)?.fields;
                return (
                  <div className="space-y-0.5" key={task.id}>
                    <Link className="inline-flex max-w-full items-baseline gap-1 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      href={task.href} onNavigate={navigate}>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{task.title}</span>
                      <ArrowUpRight aria-hidden className="size-3.5 shrink-0 self-center" />
                    </Link>
                    <p className="text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
                      {task.pipeline} · {task.stage} · {task.assignee ?? "Sem responsável"} · {task.deadline ? task.deadline.split("-").reverse().join("/") : "Sem prazo"}
                    </p>
                    {fields && <p className="text-xs font-medium">Mudou · {fields.map(key => changes[key]).join(", ")}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

type Draft = { message: string; requestId?: string };
type Notice = { state: "Recebido" | "Em andamento" | "Aguardando pessoa" | "Concluído" | "Falha"; text?: string };

export function ProjectConversation() {
  const panels = useContext(Panels);
  return panels ? <ConversationSession panels={panels} /> : null;
}

function ConversationSession({ panels }: { panels: NonNullable<React.ContextType<typeof Panels>> }) {
  const compact = useIsSidebarCompact();
  const field = useRef<HTMLTextAreaElement>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [questions, setQuestions] = useState<Record<string, string>>({});
  const [filter, change] = useState("Tudo");
  const [topics, setTopics] = useState<ConversationTopic[]>([]);
  const [view, setView] = useState<ConversationView>();
  const [portfolio, setPortfolio] = useState<ProjectPortfolio>();
  const [loadError, setLoadError] = useState(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<number>();
  const serial = panels.serial;
  const loaded = ready !== undefined && ready === serial;
  const latest = useRef<string | undefined>(undefined);
  const [selection, select] = useState(0);
  const open = panels.active === "conversation";
  const scope = panels.scope;
  const key = view?.threadId ?? "";
  const draft = drafts[key] ?? { message: "" };

  useEffect(() => {
    if (!open || !scope) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(context: string) {
      const { topics } = conversationCatalog.parse(await request(context, undefined, signal));
      const id = latest.current ?? topics[0]?.threadId;
      const current = id ? conversationView.parse(await request(context, "threadId=" + id, signal)) : undefined;
      const plan = id ? undefined : projectPortfolio.parse(await request(context, "plan=1", signal));
      if (signal.aborted) return;
      setTopics(topics);
      setPortfolio(plan);
      setView(current);
      latest.current = id;
      setReady(serial);
      setLoadError(false);
    }
    load(scope).catch(error => {
      if (signal.aborted) return;
      setView(undefined);
      setTopics([]);
      if (error instanceof AccessChanged) {
        setDrafts({});
        setQuestions({});
        setNotice(undefined);
        latest.current = undefined;
        change("Tudo");
      }
      setLoadError(true);
    });
    return () => controller.abort();
  }, [scope, open, serial, selection]);

  useEffect(() => {
    if (open && loaded) field.current?.focus();
    else if (open && loadError) retryButton.current?.focus();
  }, [open, loaded, compact, loadError]);

  if (!open) return null;

  function switchTo(id?: string) {
    setReady(undefined);
    setView(undefined);
    setNotice(undefined);
    change("Tudo");
    latest.current = id ?? "";
    setLoadError(false);
    select(n => n + 1);
  }
  function close() {
    panels.show(null);
    if (!compact) document.getElementById("project-conversation-button")?.focus();
  }
  function edit(message: string) {
    setDrafts(prev => ({ ...prev, [key]: { message } }));
    setNotice(undefined);
  }

  async function send() {
    const message = draft.message.trim();
    if (!scope || busy || !loaded || !message) return;
    // Uma resposta perdida deve repetir o mesmo pedido. Só uma falha definitiva libera outro ID.
    const requestId = draft.requestId ?? crypto.randomUUID();
    setBusy(true);
    setNotice({ state: "Recebido" });
    setDrafts(prev => ({ ...prev, [key]: { message, requestId } }));
    const timer = window.setTimeout(() => setNotice({ state: "Em andamento" }), 300);
    try {
      const payload = await request(scope, { action: "ask", requestId, message, threadId: key || undefined });
      const reply = conversationReply.parse(payload);
      window.dispatchEvent(new Event("symbach:project-recovery"));
      if (reply.requestId !== requestId) throw new Error();
      if (reply.status === "pending") {
        setNotice({ state: "Em andamento", text: "Confira a resposta deste pedido." });
        return;
      }
      if (reply.status === "failed" || reply.status === "clarification") {
        setDrafts(prev => ({ ...prev, [key]: { message } }));
        setNotice({ state: reply.status === "failed" ? "Falha" : "Aguardando pessoa", text: reply.message });
        return;
      }
      if (reply.status === "simulated" && !reply.threadId) {
        setNotice({ state: "Aguardando pessoa", text: reply.message });
        setDrafts(prev => ({ ...prev, [key]: { message } }));
        return;
      }
      const result = conversationView.strip().parse(payload);
      const turn = result.history.find(t => t.requestId === requestId);
      if (!turn) throw new Error();
      latest.current = result.threadId;
      setQuestions(prev => ({ ...prev, [requestId]: message }));
      setDrafts(prev => ({ ...prev, [key]: { message: "" },
        ...(reply.status === "partial" && { [result.threadId]: { message, requestId } }) }));
      const plan = reply.plan;
      const summary = plan ? " " + plan.batches + (plan.batches === 1 ? " leva, " : " levas, ") +
        plan.pieces + (plan.pieces === 1 ? " peça." : " peças.") : "";
      setView(result);
      setTopics(previous => [{
        threadId: result.threadId, offerId: result.work.offer.id, title: result.work.offer.title, batch: reply.batch ?? previous.find(t => t.threadId === result.threadId)?.batch ?? null,
        batchId: null, at: turn.at, kind: turn.kind,
      }, ...previous.filter(t => t.threadId !== result.threadId)]);
      change("Tudo");
      setNotice({ state: reply.status === "partial" ? "Em andamento" :
        reply.status === "prepared" ? "Aguardando pessoa" : "Concluído", text: (reply.message ?? "") + summary });
    } catch (error) {
      if (error instanceof AccessChanged) {
        setReady(undefined);
        setView(undefined);
        setTopics([]);
        setDrafts({});
        setQuestions({});
        setNotice(undefined);
        latest.current = undefined;
        change("Tudo");
        setLoadError(true);
      } else {
        setNotice({ state: "Falha", text: "A resposta não chegou. Tente novamente com o mesmo pedido." });
      }
    } finally {
      window.clearTimeout(timer);
      setBusy(false);
      field.current?.focus();
    }
  }

  const options = [{ value: "", label: "Nova conversa" }, ...topics.map(t => ({
    value: t.threadId, label: t.title + (t.batch ? " · Leva " + t.batch : ""),
  }))];
  const title = <span className="flex items-center gap-2"><Layers aria-hidden className="size-4" />{name}</span>;
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        {compact ? <SheetTitle>{title}</SheetTitle> : <h2 className="font-heading text-ui-title font-bold">{title}</h2>}
        <Button variant="ghost" size="icon-sm" aria-label="Fechar conversa" onClick={close}><X /></Button>
      </div>
      {!loaded ? loadError ? (
        <div role="alert" className="space-y-3">
          <p>Não foi possível abrir a conversa. Confira o acesso e tente novamente.</p>
          <Button ref={retryButton} variant="secondary" onClick={() => {
            setLoadError(false);
            select(n => n + 1);
          }}>Tentar novamente</Button>
        </div>
      ) : <p role="status">Consultando suas conversas…</p> : (
        <>
          {topics.length > 0 && (
            <Select value={key} items={options} disabled={busy} onValueChange={id => { if (id !== null) switchTo(id); }}>
              <SelectTrigger className="w-full" aria-label="Assunto da conversa"><SelectValue /></SelectTrigger>
              <SelectContent>{options.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <ConversationFilters value={filter} change={change}>
            {item => view ? <History scope={scope} view={view} filter={item} questions={questions} navigate={() => { if (compact) close(); }} />
              : portfolio && item !== "Ações" ? <ProjectPlan plan={portfolio} navigate={() => { if (compact) close(); }} />
              : <p className="px-1 py-3 text-muted-foreground">Nenhuma ação nesta conversa.</p>}
          </ConversationFilters>
          <form className="shrink-0 space-y-2.5" onSubmit={event => { event.preventDefault(); void send(); }}>
            {notice && <div className="space-y-2">
              <p role={notice.state === "Falha" ? "alert" : "status"} className={cn("text-sm text-muted-foreground",
                notice.state === "Falha" && "text-destructive")}>
                <strong>{notice.state}</strong>{notice.text ? " · " + notice.text : ""}
              </p>
              {!busy && draft.message && (notice.state === "Falha" || notice.state === "Em andamento") && (
                <Button type="button" variant="secondary" size="sm" onClick={send}>
                  <RotateCw />{notice.state === "Falha" ? "Tentar novamente" :
                    view?.receipt?.state === "partial" ? "Retomar pedido" : "Verificar resposta"}
                </Button>
              )}
            </div>}
            <ConversationInput field={field} name={name} draft={draft.message} saving={busy} change={edit} send={send} />
            <p className="text-center text-xs text-muted-foreground">Enter envia · Shift + Enter em uma nova linha</p>
          </form>
        </>
      )}
    </>
  );

  const classes = "flex min-h-0 flex-col gap-4 p-5 text-sm";
  if (compact) return (
    <Sheet open onOpenChange={next => { if (!next) close(); }}>
      <SheetContent showCloseButton={false} className={cn(classes, "data-[side=right]:w-96")} initialFocus={field}>
        {body}
      </SheetContent>
    </Sheet>
  );
  return <aside aria-label={name} className={cn(classes, "w-96 shrink-0 bg-card")}
    onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
    {body}
  </aside>;
}
