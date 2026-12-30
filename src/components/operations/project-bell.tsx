"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { SidebarTools } from "@/components/sidebar-tools";
import { useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useProjectScope } from "@/components/operations/project-conversation";
import { ProjectPreference } from "@/components/operations/project-preferences";
import { remember } from "@/components/operations/project-team";
import { bellFeed, type BellFeed } from "@/lib/contracts/project-bell";
import { taskLink } from "@/lib/project-team";
import { cn } from "@/lib/utils";

const endpoint = "/api/operations/agents/notifications";
const clock = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const labels = {
  assigned: "Nova atribuição", reassigned: "Agora é com você", deadline: "Prazo alterado",
  dependency_deadline: "Prazo de uma dependência alterado",
  mention: "Menção em comentário", reply: "Resposta ao seu comentário", blocked: "Bloqueio",
  released: "Dependência liberada", review: "Revisão solicitada", adjust: "Ajuste solicitado",
  decision: "Mudança de prioridade solicitada", outcome: "Resposta ao pedido de prioridade",
  approved: "Entrega aprovada", handoff: "Repasse de tarefa", risk: "Prazo em risco", recovered: "Risco resolvido",
};

class NoticeError extends Error {}

async function getFeed(scope: string, signal: AbortSignal, before?: string, id?: string) {
  const response = await fetch(endpoint + (before ? "?before=" + before : ""), {
    method: id ? "PATCH" : "GET", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    headers: { "X-Agent-Scope": scope, ...(id && { "Content-Type": "application/json" }) },
    body: id && JSON.stringify({ id }),
  });
  if (response.status === 401 || response.status === 403) throw new NoticeError("Confira a sessão e o acesso à empresa.");
  if (response.status === 409) {
    const result = await response.json();
    throw new NoticeError(result.code === "session_changed" ? "A sessão mudou. Recarregue a página." : "O aviso mudou ou saiu da fila.");
  }
  if (!response.ok) throw new Error();
  if (response.headers.get("X-Agent-Scope") !== scope) throw new NoticeError("A sessão mudou. Recarregue a página.");
  return bellFeed.parse(await response.json());
}

export function ProjectBell() {
  const scope = useProjectScope();
  const { setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<BellFeed>();
  const [error, warn] = useState("");
  const [busy, mark] = useState("");
  const [before, page] = useState<string>();
  const [revision, refresh] = useState(0);
  const loading = useRef<AbortController | null>(null);
  const saving = useRef<AbortController | null>(null);

  function fail(cause: unknown) {
    setFeed(undefined);
    warn(cause instanceof NoticeError ? cause.message : "Não foi possível atualizar as notificações.");
  }

  useEffect(() => {
    function load() {
      loading.current?.abort();
      if (!scope || document.hidden || saving.current) return;
      const controller = new AbortController();
      loading.current = controller;
      getFeed(scope, controller.signal, before).then(value => {
        if (controller.signal.aborted) return;
        setFeed(value);
        warn("");
      }).catch(cause => { if (!controller.signal.aborted) fail(cause); });
    }
    if (!scope) return;
    load();
    const timer = window.setInterval(load, 15000);
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("symbach:bell:" + scope) : null;
    channel?.addEventListener("message", load);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    window.addEventListener("symbach:project-changed", load);
    return () => {
      loading.current?.abort();
      window.clearInterval(timer);
      channel?.close();
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("focus", load);
      window.removeEventListener("symbach:project-changed", load);
    };
  }, [scope, before, revision]);

  useEffect(() => () => saving.current?.abort(), [scope]);

  async function seen(id: string) {
    if (!scope || saving.current) return;
    loading.current?.abort();
    const controller = new AbortController();
    saving.current = controller;
    mark(id);
    try {
      const value = await getFeed(scope, controller.signal, before, id);
      if (controller.signal.aborted) return;
      setFeed(value);
      warn("");
      if (typeof BroadcastChannel === "function") {
        const channel = new BroadcastChannel("symbach:bell:" + scope);
        channel.postMessage("seen");
        channel.close();
      }
    } catch (cause) {
      if (!controller.signal.aborted) fail(cause);
    } finally {
      saving.current = null;
      if (!controller.signal.aborted) mark("");
    }
  }

  function changePage(cursor?: string) {
    if (busy) return;
    setFeed(undefined);
    warn("");
    page(cursor);
    refresh(n => n + 1);
  }
  function follow() {
    if (scope) remember(scope);
    setOpen(false);
    setOpenMobile(false);
  }
  if (!scope) return <SidebarTools open={open} onOpenChange={setOpen} />;
  const content = <section aria-label="Avisos pessoais" className="max-h-[42svh] overflow-y-auto overscroll-contain px-1 text-sm">
    {error ? <div role="alert">
      <p>{error}</p>
      <Button size="sm" variant="secondary" className="mt-2" onClick={() => changePage()}>Tentar novamente</Button>
    </div> : !feed ? <p role="status">Consultando avisos…</p> : <>
      {before && <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => changePage()}>Mais recentes</Button>}
      {!feed.groups.length && <p className="text-muted-foreground">{before ? "Sem avisos mais antigos." : "Sem notificações."}</p>}
      {feed.groups.map(group => {
        const source = (item: typeof group.sources[number], index: number) =>
          <Link key={item.commentId ?? item.id} prefetch={false} onNavigate={follow}
            className="block rounded-sm wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            href={taskLink(item) + (item.commentId ? "&comentario=" + item.commentId : "")}>
            {item.title}{item.commentId && (index ? " · Comentário anterior " + index : " · Ver comentário")}
          </Link>;
        return <article key={group.groupId} className="space-y-1 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className={cn(group.unread && "font-semibold text-foreground")}>{labels[group.kind]}</span>
            <time className="shrink-0 tabular-nums" dateTime={group.createdAt}>{clock.format(new Date(group.createdAt))}</time>
          </div>
          {source(group.sources[0], 0)}
          {group.sources.length > 1 && <details className="space-y-2">
            <summary className="cursor-pointer rounded-sm text-xs text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring">
              Ver mais {group.sources.length - 1} {group.sources[0].commentId ? "no tópico" : "no grupo"}
            </summary>
            {group.sources.slice(1).map((item, index) => source(item, index + 1))}
          </details>}
          <Button variant="ghost" size="xs" className="-ml-2 text-muted-foreground" aria-disabled={!group.unread || !!busy}
            onClick={() => { if (group.unread) void seen(group.id); }}>
            {!group.unread && <Check aria-hidden />}{!group.unread ? "Lida" : busy === group.id ? "Salvando…" : "Marcar como lida"}
          </Button>
        </article>;
      })}
      {feed.more && <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => changePage(feed.groups.at(-1)?.id)}>Mais antigas</Button>}
    </>}
  </section>;
  return <SidebarTools feed={content} count={feed?.unread} open={open} onOpenChange={value => {
    setOpen(value);
    if (value && !busy) {
      if (before) changePage();
      else refresh(n => n + 1);
    }
  }}>
    <ProjectPreference mode="quiet" />
  </SidebarTools>;
}
