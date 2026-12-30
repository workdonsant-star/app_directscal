"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { DeadlineRequest } from "@/components/operations/project-deadlines";
import { PriorityRequest } from "@/components/operations/project-decisions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { attachmentFormat, attachmentLimit, attachmentList } from "@/lib/contracts/work-attachments";
import { reviewAttachment, teamReceipt, teamUpdate, teamWork, type TeamTask, type TeamUpdate, type TeamWork } from "@/lib/contracts/project-team";
import { findTasks, taskCode, taskLink, teamFilters, teamQueue, type TeamFilter } from "@/lib/project-team";
import { cn } from "@/lib/utils";

const endpoint = "/api/operations/overview?team=1";
const options = teamFilters.map(value => ({ value, label: value }));
const focus = "rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring";
const actions = { progress: "Informar andamento", help: "Pedir ajuda", deliver: "Entregar" };
const editActions = { returnEdit: "Devolver para Copywriting", finishEdit: "Concluir edição" };
type Action = keyof typeof actions | keyof typeof editActions;
const outcomes = { applied: "Prazo definido pelo Gestor", held: "Prazo mantido", open: "Aguardando decisão",
  approve: "Aprovada", decline: "Recusada", adjust: "Ajuste solicitado", changed: "Proposta desatualizada", expired: "Proposta vencida" };
class Failure extends Error {}

async function access(scope: string, signal?: AbortSignal, input?: TeamUpdate) {
  const response = await fetch(endpoint, {
    method: input ? "POST" : "GET", signal, cache: "no-store", body: input && JSON.stringify(input),
    headers: { "X-Agent-Scope": scope, ...(input && { "Content-Type": "application/json" }) },
  });
  if (response.status === 401) throw new Failure("Sua sessão expirou. Entre novamente.");
  if (response.status === 403) throw new Failure("Você perdeu o acesso. Confira a empresa e a esteira.");
  if (response.status === 409) throw new Failure("A tarefa ou a empresa mudou. Recarregue antes de continuar.");
  if (response.status === 422) throw new Failure((await response.json()).message);
  if (response.status === 400) throw new Failure("Confira o texto ou o link da entrega.");
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
  return response.json();
}

function useTasks(scope: string, initial?: TeamWork) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let pending: AbortController | undefined;
    function refresh() {
      pending?.abort();
      if (document.hidden) return;
      pending = new AbortController();
      const { signal } = pending;
      access(scope, signal).then(value => {
        if (signal.aborted) return;
        setData(teamWork.parse(value));
        setError("");
      }).catch(failure => {
        if (signal.aborted) return;
        setData(undefined);
        setError(failure instanceof Failure ? failure.message : "Não foi possível consultar as tarefas.");
      });
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("symbach:project-pilot", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      pending?.abort();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("symbach:project-pilot", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [scope, attempt]);
  function reload() { setError(""); retry(n => n + 1); }
  const status = error ? <div role="alert" className="space-y-2 text-sm">
    <p>{error}</p><Button size="sm" variant="secondary" onClick={reload}>Tentar novamente</Button>
  </div> : <p role="status" className="text-sm">Consultando tarefas…</p>;
  return { data, status, reload };
}

export function remember(scope: string) {
  const queue = document.getElementById("team-queue");
  const main = queue?.closest("main");
  if (!main || !queue) return;
  window.history.replaceState({ ...window.history.state,
    teamReturn: { scope, filter: queue.dataset.filter, top: main.scrollTop },
  }, "");
}

export function TaskResults({ scope, query, close }: { scope: string; query: string; close: () => void }) {
  const { data, status } = useTasks(scope);
  const results = data && findTasks(data.tasks, query);
  return !results ? status : results.length ? <ul>{results.map(task =>
            <li key={task.id}>
              <Link href={taskLink(task)} prefetch={false} onNavigate={() => { remember(scope); close(); }}
                className={cn(focus, "block p-2 hover:bg-muted [overflow-wrap:anywhere]")}>
                <span className="block font-semibold">{task.title}</span>
                <span className="text-xs text-muted-foreground">{taskCode(task)} · {task.pipeline} · {task.stage}</span>
              </Link>
            </li>)}</ul> : query.trim() && <p role="status">Nenhuma tarefa encontrada.</p>;
}

export function TaskSearch({ scope, close }: { scope: string; close: () => void }) {
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  return (
    <Dialog open onOpenChange={next => { if (!next) close(); }}>
      <DialogContent initialFocus={field} className="max-h-[85svh] grid-rows-[auto_auto_minmax(0,1fr)]">
        <div className="flex items-center justify-between">
          <DialogTitle>Buscar tarefa</DialogTitle>
          <Button size="icon" variant="ghost" onClick={close} aria-label="Fechar busca"><X /></Button>
        </div>
        <div className="space-y-2">
          <DialogDescription>Consulte todas as esteiras disponíveis pelo nome ou código.</DialogDescription>
          <Input ref={field} type="search" aria-label="Nome ou código" placeholder="Nome ou código"
            value={query} onChange={e => setQuery(e.target.value)} maxLength={200} />
        </div>
        <div className="min-h-0 overflow-y-auto p-1 text-sm">
          <TaskResults scope={scope} query={query} close={close} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

async function uploadCopy(file: File, id: string, scope: string) {
  if (!file.size || file.size > attachmentLimit || !attachmentFormat.safeParse(file.type).success)
    throw new Failure("Escolha um PDF, TXT, PNG, JPEG ou WebP de até 4 MiB.");
  const response = await fetch("/api/operations/attachments?itemId=" + id, {
    method: "POST", headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name), "X-Agent-Scope": scope },
    body: file,
  });
  if (!response.ok) throw new Failure((await response.json()).message);
  return attachmentList.length(1).parse(await response.json())[0].id;
}

function UpdateTask({ task, action, scope, close, finish }: {
  task: TeamTask; action: Action; scope: string; close: () => void; finish: (value: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const requestId = useRef("");
  const delivery = action === "deliver";
  const production = action === "finishEdit" || action === "returnEdit";
  const review = delivery && task.copyReview;
  const [file, selectFile] = useState<File>();
  const uploaded = useRef("");
  async function send() {
    if (busy) return;
    if (!requestId.current) requestId.current = crypto.randomUUID();
    const { id, version, boardVersion } = task;
    wait(true);
    warn("");
    try {
      const ref = { requestId: requestId.current, id, version, boardVersion };
      if (review && file && !uploaded.current) uploaded.current = await uploadCopy(file, id, scope);
      const input = teamUpdate.safeParse(review
        ? { ...ref, action: "review", attachmentId: uploaded.current || reviewAttachment(text, location.origin, id) }
        : { ...ref, action, text });
      if (!input.success) throw new Failure(review ? "Use o link de um anexo desta tarefa ou envie o arquivo."
        : production ? "Escreva de 3 a 500 caracteres." : delivery ? "Informe um link HTTPS sem credenciais." : "Descreva a atualização.");
      const receipt = teamReceipt.parse(await access(scope, undefined, input.data));
      window.dispatchEvent(new Event("symbach:project-changed"));
      finish(action === "returnEdit" ? "Peça devolvida. A edição aguarda uma nova aprovação." :
        action === "finishEdit" ? "Edição concluída. Nenhum teste de mídia foi iniciado." :
        receipt.reviewId ? "Versão enviada. Aguardando revisão humana." : receipt.moved ? "Entrega registrada. A tarefa está em revisão." :
        delivery ? "Entrega registrada para revisão. A etapa foi mantida." :
        action === "help" ? "Pedido de ajuda registrado na tarefa." : "Andamento registrado na tarefa.");
    } catch (failure) {
      warn(failure instanceof Failure ? failure.message : "Não foi possível confirmar o registro. Tente novamente.");
      wait(false);
    }
  }
  const field = { required: true, minLength: production ? 3 : 1, maxLength: production ? 500 : 1900, value: text, disabled: busy, onChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    requestId.current = "";
    setText(e.target.value);
  } };
  return (
    <Dialog open onOpenChange={next => { if (!next && !busy) close(); }}>
      <DialogContent>
        <DialogTitle>{production ? editActions[action] : review ? "Enviar para revisão" : actions[action]}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{task.title} · {task.pipeline}</DialogDescription>
        <form className="space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void send(); }}>
          <label className="grid gap-2">
            {action === "returnEdit" ? "Motivo do ajuste" : action === "finishEdit" ? "O que foi entregue?" :
              review ? "Link de um anexo desta tarefa" : delivery ? "Link HTTPS da entrega" : action === "help" ? "De que ajuda você precisa?" : "O que avançou?"}
            {delivery ? <Input type="url" {...field} disabled={busy || !!file} required={!review} /> : <textarea className="min-h-28 resize-y rounded-md border border-input p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring" {...field} />}
          </label>
          {review && <div className="grid min-w-0 gap-2">
            <label className="grid min-w-0 gap-2">Ou envie um arquivo de até 4 MiB
              <span className={cn("flex min-h-10 min-w-0 items-center gap-2 rounded-md bg-muted px-3 py-2",
                "focus-within:ring-2 focus-within:ring-ring", busy || text ? "opacity-60" : "cursor-pointer")}>
                <input type="file" aria-label="Selecionar arquivo" className="sr-only" disabled={busy || !!text}
                  accept={attachmentFormat.options.join(",")} onChange={event => {
                    uploaded.current = "";
                    requestId.current = "";
                    selectFile(event.target.files?.[0]);
                    event.target.value = "";
                    warn("");
                  }} />
                <span className="shrink-0 font-medium">{file ? "Trocar arquivo" : "Selecionar arquivo"}</span>
                <span className="truncate text-muted-foreground">{file?.name}</span>
              </span>
            </label>
            {file && <Button type="button" variant="ghost" size="sm" disabled={busy}
              onClick={() => { selectFile(undefined); uploaded.current = ""; requestId.current = ""; warn(""); }}>
              Remover seleção
            </Button>}
          </div>}
          <p className="text-muted-foreground">{action === "returnEdit"
            ? "O autor da copy verá o motivo. A edição ficará bloqueada até a nova aprovação."
            : action === "finishEdit" ? "A tarefa passará para a etapa de conclusão. Nenhum teste de mídia será iniciado."
            : review
            ? "Use um novo PDF, TXT, PNG, JPEG ou WebP seu. O envio substitui a versão anterior e exige aprovação humana."
            : delivery
            ? "O link ficará no comentário. Se houver uma única etapa de revisão aberta, a tarefa seguirá para ela. A aprovação é humana."
            : "A equipe verá este comentário na tarefa. O prazo e a etapa serão mantidos."}</p>
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
            <Button type="submit" disabled={busy}>{busy ? "Registrando…" : action === "returnEdit" ? "Confirmar devolução" :
              action === "finishEdit" ? "Confirmar conclusão" : review ? "Confirmar envio" : "Confirmar registro"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TeamToday({ scope, initial }: { scope: string; initial?: TeamWork }) {
  const { data, status, reload } = useTasks(scope, initial);
  const [filter, change] = useState<TeamFilter>("Todas");
  const [searching, search] = useState(false);
  const [update, edit] = useState<{ task: TeamTask; action: Action | "priority" | "deadline" }>();
  const [message, notify] = useState("");
  useEffect(() => {
    const state = window.history.state?.teamReturn;
    if (state?.scope !== scope || !teamFilters.includes(state.filter)) return;
    let frame = requestAnimationFrame(() => {
      change(state.filter);
      frame = requestAnimationFrame(() => document.getElementById("team-queue")?.closest("main")?.scrollTo(0, state.top));
    });
    return () => cancelAnimationFrame(frame);
  }, [scope]);
  if (!data) return status;
  const rows = teamQueue(data, filter);
  const writable = update && data.canWrite && data.tasks.some(t => t.id === update.task.id && t.mine && !t.done &&
    t.version === update.task.version && t.boardVersion === update.task.boardVersion);
  return (
    <section id="team-queue" data-filter={filter} aria-labelledby="team-title" className="min-w-0 space-y-5 tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-ui-title" id="team-title">Suas prioridades</h2>
          <p className="text-sm text-muted-foreground">Atrasadas primeiro. Em seguida, a prioridade e o prazo mais próximo definem a ordem.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={() => search(true)}><Search />Buscar tarefa</Button>
          <Select value={filter} items={options} onValueChange={value => { if (value) change(value); }}>
            <SelectTrigger aria-label="Filtrar tarefas"><SelectValue /></SelectTrigger>
            <SelectContent>{options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      {!rows.length && <p className="text-sm text-muted-foreground">{filter === "Todas"
        ? "Você não tem tarefas abertas nas esteiras disponíveis." : "Nenhuma tarefa neste filtro."}</p>}
      <ol className="space-y-3 text-sm">{rows.map(({ task, late }, index) =>
        <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 md:px-5">
          <div className="flex min-w-0 flex-1 basis-72 items-baseline gap-3">
            <span className="text-xs text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
            <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <Link className={cn(focus, "font-semibold underline-offset-4 hover:underline")} prefetch={false}
                href={taskLink(task)} onNavigate={() => remember(scope)}>{task.title}</Link>
              <p className="text-muted-foreground">{task.pipeline} · {task.stage} · {taskCode(task)}</p>
              <p>{task.priority ? "Prioridade " + task.priority.toLowerCase() : "Sem prioridade definida"} · {" "}
                <span className={late ? "text-destructive" : undefined}>{late && "Atrasada desde "}
                  {task.deadline ? task.deadline.split("-").reverse().join("/") : "Sem prazo"} {task.dueTime}</span>
                {task.blocked && " · Bloqueada por dependência"}</p>
              {task.editing && <div className="mt-2 space-y-1">
                <p className="font-medium">{task.editing.returned ? "Aguardando correção de Copywriting" :
                  "Copy aprovada · versão " + task.editing.round}</p>
                {!task.editing.returned && <a download className={cn(focus, "inline-block underline underline-offset-4")}
                  href={"/api/operations/attachments?itemId=" + task.id + "&id=" + task.editing.attachmentId}>
                  Baixar {task.editing.filename}
                </a>}
              </div>}
              {task.negotiation && <p className="text-xs text-muted-foreground">
                Prazo original {task.negotiation.original.split("-").reverse().join("/")} · Última proposta {task.negotiation.forecast.split("-").reverse().join("/")} · {outcomes[task.negotiation.outcome]}
              </p>}
            </div>
          </div>
          {data.canWrite && <div className="flex flex-wrap gap-1">
            {task.editing && !task.editing.returned && (Object.keys(editActions) as (keyof typeof editActions)[]).map(action =>
              <Button key={action} size="sm" variant={action === "finishEdit" ? "secondary" : "ghost"}
                disabled={action === "finishEdit" && task.blocked} className="max-sm:h-10 max-sm:px-2"
                onClick={() => { notify(""); edit({ task, action }); }}>{editActions[action]}</Button>)}
            {(Object.keys(actions) as (keyof typeof actions)[]).filter(action => !task.editing || action !== "deliver").map(action =>
              <Button key={action} size="sm" variant={action === "deliver" ? "secondary" : "ghost"} className="max-sm:h-10 max-sm:px-2"
                onClick={() => { notify(""); edit({ task, action }); }}>{actions[action]}</Button>)}
            <Button size="sm" variant="ghost" className="max-sm:h-10 max-sm:px-2"
              onClick={() => { notify(""); edit({ task, action: "priority" }); }}>Pedir prioridade</Button>
            {task.deadline && <Button size="sm" variant="ghost" className="max-sm:h-10 max-sm:px-2"
              onClick={() => { notify(""); edit({ task, action: "deadline" }); }}>Negociar prazo</Button>}
          </div>}
        </li>)}</ol>
      {searching && <TaskSearch scope={scope} close={() => search(false)} />}
      {update && !writable && <p role="alert">A tarefa ou o acesso mudou. Confira a lista antes de continuar.</p>}
      {writable && update && (update.action === "deadline" ?
        <DeadlineRequest scope={scope} task={update.task} close={() => edit(undefined)}
          finish={text => { edit(undefined); notify(text); reload(); }} /> :
        update.action === "priority" ?
        <PriorityRequest scope={scope} task={update.task} close={() => edit(undefined)}
          finish={text => { edit(undefined); notify(text); reload(); }} /> :
        <UpdateTask scope={scope} task={update.task} action={update.action} close={() => edit(undefined)}
        finish={text => { edit(undefined); notify(text); reload(); }} />)}
    </section>
  );
}
