"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { guidanceHistory, guidanceInput, languageStyles, type GuidanceEvent } from "@/lib/contracts/project-guidance";
import { pipelineWorkspaceSchema } from "@/lib/contracts/work-pipelines";

const path = "/api/operations/agents/guidance";
const workspace = pipelineWorkspaceSchema.extend({ rows: z.array(z.object({
  id: z.uuid(), title: z.string(), pipelineId: z.uuid(), archived: z.boolean(), kind: z.string(),
  taskType: z.string().nullish(), offerId: z.uuid().nullish(),
})) });
type Directory = z.infer<typeof workspace>;
type Option = { value: string; label: string };
const kinds = { language: "Linguagem", prefer: "Dar preferência", exclude: "Excluir da distribuição" };
const formats = { creative_batch: "Leva", creative: "Criativo", operational: "Operacional", vsl: "VSL", mother: "Tarefa mãe" };
const options = (source: Record<string, string>) => Object.entries(source).map(([value, label]) => ({ value, label }));
const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const all = { value: "all", label: "Todos" };
const item = (row: { id: string; title: string }) => ({ value: row.id, label: row.title });
class Denied extends Error {}

function Field({ label, value, list, onChange, disabled }: {
  label: string; value: string; list: Option[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  return <div className="grid min-w-0 gap-1 text-sm">
    {label}
    <Select value={value} items={list} disabled={disabled} onValueChange={next => { if (next) onChange(next); }}>
      <SelectTrigger aria-label={label}><SelectValue className="truncate" /></SelectTrigger>
      <SelectContent>{list.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

async function read(url: string, scope: string, signal?: AbortSignal, body?: string) {
  const response = await fetch(url, { method: body ? "POST" : "GET", cache: "no-store", signal, body,
    headers: { "X-Agent-Scope": scope, ...(body && { "Content-Type": "application/json" }) } });
  if (response.status === 401 || response.status === 403 || (!body && response.status === 409)) throw new Denied();
  if (response.status === 409) throw new Error("Outra sessão alterou esta orientação. Confira o histórico antes de editar novamente.");
  if (response.status === 400) throw new Error("Confira o prazo e os dados da orientação.");
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error("Orientações indisponíveis.");
  return response.json();
}

const initial = { type: "language", style: "concise", person: "", until: "", offer: "all", batch: "all", format: "all" };
function Rules({ directory, board, scope, deny }: {
  directory: Directory; board: Directory["pipelines"][number]; scope: string; deny: () => void;
}) {
  const [events, list] = useState<GuidanceEvent[]>();
  const [message, notify] = useState("");
  const [offline, failed] = useState(false);
  const [editing, edit] = useState<GuidanceEvent>();
  const [draft, set] = useState(initial);
  const [busy, wait] = useState(false);
  const pending = useRef<{ key: string; body: string } | null>(null);
  const revision = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const refresh = useRef<() => void>(() => {});
  const offers = directory.rows.filter(i => !i.archived && i.kind === "offer");
  const batches = directory.rows.filter(i => !i.archived && i.taskType === "creative_batch" && i.offerId === draft.offer);
  const people = directory.people.filter(p => board.participants[p.id]).map(p => ({ value: p.id, label: p.name }));
  const name = (id: string) => directory.people.find(p => p.id === id)?.name ?? "Participante anterior";
  const source = (id: string) => directory.rows.find(r => r.id === id)?.title ?? "Origem indisponível";
  const channel = "symbach-guidance-" + board.id;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function check() {
      if (document.hidden) return;
      const version = ++revision.current;
      try {
        const result = guidanceHistory.parse(await read(path + "?pipelineId=" + board.id, scope, signal));
        if (signal.aborted || version !== revision.current) return;
        list(result.events);
        failed(false);
      } catch (error) {
        if (signal.aborted || version !== revision.current) return;
        if (error instanceof Denied) deny();
        else failed(true);
      }
    }
    const bus = typeof BroadcastChannel === "function" ? new BroadcastChannel(channel) : null;
    bus?.addEventListener("message", check);
    refresh.current = check;
    void check();
    const timer = window.setInterval(check, 4000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      bus?.close();
    };
  }, [scope, board.id, channel, deny]);

  function start(row?: GuidanceEvent) {
    edit(row);
    if (row) requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: "nearest" });
      form.current?.querySelector("button")?.focus();
    });
    notify("");
    const value = row?.value;
    set(row && value ? {
      type: value.type, style: value.type === "language" ? value.style : "concise",
      person: value.type === "language" ? "" : value.personId,
      until: value.until ? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(value.until)) : "",
      format: row.taskType ?? "all", offer: row.offerId ?? "all", batch: row.batchId ?? "all",
    } : initial);
  }
  async function save(remove?: GuidanceEvent) {
    const current = remove ?? editing;
    const until = draft.until ? draft.until + "T23:59:59-03:00" : null;
    const value = draft.type === "language" ? { type: draft.type, style: draft.style, until } :
      { type: draft.type, personId: draft.person, until };
    const input = { explicit: true, pipelineId: board.id,
      ...(current ? { ruleId: current.ruleId, version: current.version, ...(remove ? { action: "withdraw" } : { action: "change", value }) } :
        { action: "add", value, taskType: draft.format === "all" ? null : draft.format,
          offerId: draft.offer === "all" ? null : draft.offer, batchId: draft.batch === "all" ? null : draft.batch }) };
    const key = JSON.stringify(input);
    const command = guidanceInput.safeParse({ ruleId: crypto.randomUUID(), eventId: crypto.randomUUID(), ...input });
    if (!command.success) return notify("Confira a orientação e escolha uma pessoa da esteira quando necessário.");
    if (key !== pending.current?.key) pending.current = { key, body: JSON.stringify(command.data) };
    wait(true);
    notify("");
    try {
      const result = guidanceHistory.parse(await read(path, scope, undefined, pending.current.body));
      revision.current++;
      list(result.events);
      pending.current = null;
      start();
      notify(remove ? "Orientação retirada." : "Orientação salva.");
      if (typeof BroadcastChannel === "function") {
        const bus = new BroadcastChannel(channel);
        bus.postMessage("refresh");
        bus.close();
      }
    } catch (error) {
      if (error instanceof Denied) deny();
      else notify(error instanceof Error && !(error instanceof TypeError) && !(error instanceof z.ZodError)
        ? error.message : "Não foi possível confirmar. Tente salvar novamente.");
      refresh.current();
    } finally { wait(false); }
  }
  const current = new Set<string>();
  const stale = editing && events?.find(event => event.ruleId === editing.ruleId)?.eventId !== editing.eventId;
  return <>
    {offline && <div role="alert">Falha ao consultar orientações. <Button size="sm" variant="secondary"
      onClick={() => refresh.current()}>Tentar novamente</Button></div>}
    {!events ? !offline && <p role="status">Consultando orientações…</p> : <>
      <form ref={form} className="grid min-w-0 gap-3" onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset disabled={busy || offline} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field label="Orientação" value={draft.type} list={options(kinds)} onChange={type => set({ ...draft, type })} />
          {draft.type === "language" ? <Field label="Tom e vocabulário" value={draft.style} list={options(languageStyles)}
            onChange={style => set({ ...draft, style })} /> :
            <Field label="Pessoa" value={draft.person || "pick"} list={[{ value: "pick", label: "Selecione" }, ...people]}
              onChange={person => set({ ...draft, person })} />}
          <Field label="Oferta" disabled={!!editing} value={draft.offer} list={[{ ...all, label: "Todas" }, ...offers.map(item)]}
            onChange={offer => set({ ...draft, offer, batch: "all" })} />
          <Field label="Leva" disabled={!!editing || !batches.length} value={draft.batch}
            list={[{ ...all, label: "Todas" }, ...batches.map(item)]} onChange={batch => set({ ...draft, batch })} />
          <Field label="Tipo de tarefa" disabled={!!editing} value={draft.format} list={[all, ...options(formats)]}
            onChange={format => set({ ...draft, format })} />
          <label className="grid min-w-0 gap-1">Válida até (opcional)
            <Input type="date" value={draft.until} onChange={event => set({ ...draft, until: event.target.value })} />
          </label>
        </fieldset>
        {stale && <p role="alert">Esta versão mudou. Cancele a edição e consulte o histórico.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={busy || offline || stale}>{editing ? "Salvar alteração" : "Salvar orientação"}</Button>
          {editing && <Button type="button" size="sm" disabled={busy} variant="ghost" onClick={() => start()}>Cancelar edição</Button>}
          {message && <p role="status">{message}</p>}
        </div>
      </form>
      <section aria-label="Histórico de orientações" className="min-w-0 space-y-3 wrap-anywhere">
        <h3 className="font-semibold">Histórico de orientações</h3>
        {!events.length && <p>Ainda não há orientações nesta esteira.</p>}
        {events.map(row => {
          const value = row.value ?? row.previous;
          const latest = !current.has(row.ruleId);
          current.add(row.ruleId);
          return <article key={row.eventId} className="space-y-1 rounded-lg bg-card p-3">
            <p className="font-medium">{!row.value && "Retirada · "}{value && kinds[value.type]} · {value &&
              (value.type === "language" ? languageStyles[value.style] : name(value.personId))}</p>
            <p>{[board.title, row.offerId && source(row.offerId), row.batchId && source(row.batchId),
              row.taskType && formats[row.taskType]].filter(Boolean).join(" · ")}</p>
            <p className="text-xs text-muted-foreground">{name(row.actorId)} · {row.role === "owner" ? "Dono" : "Liderança"} · Painel · Versão {row.version} · {time.format(new Date(row.at))}</p>
            <p>{row.active ? "Vigente" : "Inativa"}{row.value && (value?.until ? " · Até " + time.format(new Date(value.until)) : " · Sem data final")}</p>
            {latest && row.value && !editing && <div className="flex gap-2">
              {row.active && <Button variant="secondary" size="sm" disabled={busy || offline} onClick={() => start(row)}>Editar</Button>}
              <Button variant="ghost" size="sm" disabled={busy || offline} onClick={() => save(row)}>Retirar</Button>
            </div>}
          </article>;
        })}
      </section>
    </>}
  </>;
}

function GuidancePanel({ scope }: { scope: string }) {
  const [directory, set] = useState<Directory>();
  const [selected, choose] = useState("");
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  const [deny] = useState(() => () => { set(undefined); fail("Você não tem acesso às orientações desta esteira."); });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    read("/api/operations/pipelines?include=items", scope, signal).then(raw => {
      const data = workspace.parse(raw);
      if (!signal.aborted) set(data);
    }).catch(reason => {
      if (!signal.aborted) fail(reason instanceof Denied ? "Acesso indisponível." : "Não foi possível consultar as esteiras.");
    });
    return () => controller.abort();
  }, [scope, retry]);
  if (!directory) return error ? <div role="alert">{error} <Button variant="secondary" size="sm" onClick={() => {
    fail(""); choose(""); reload(retry + 1);
  }}>Tentar novamente</Button></div> : <p role="status">Consultando esteiras…</p>;
  const boards = directory.pipelines.filter(p => p.role !== "member");
  const board = boards.find(p => p.id === selected) ?? boards[0];
  return board ? <>
    <Field label="Esteira" list={boards.map(item)} value={board.id} onChange={choose} />
    <Rules key={board.id} board={board} directory={directory} scope={scope} deny={deny} />
  </> : <p>Você precisa ser dono ou liderar uma esteira para orientar o Gestor.</p>;
}

export function ProjectGuidance({ scope }: { scope: string }) {
  return <Dialog>
    <DialogTrigger render={<Button variant="secondary" size="sm" />}>Orientações da empresa</DialogTrigger>
    <DialogContent className="max-h-[90dvh] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-y-auto text-sm tabular-nums">
      <DialogTitle>Orientações da empresa</DialogTitle>
      <DialogDescription>Oriente a linguagem e a distribuição do Gestor de projetos. Vigência em horário de Brasília.</DialogDescription>
      <GuidancePanel scope={scope} />
    </DialogContent>
  </Dialog>;
}
