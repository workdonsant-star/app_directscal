"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { activityAgents, activityBasis, activityKinds, activityResults, pendingActions } from "@/lib/contracts/project-activity";
import { qualityStates } from "@/lib/contracts/project-quality";
import { activityReasons } from "@/lib/project-activity";
import { caseUpdate, supportCase, supportQueue, type CaseReference, type SupportCase,
  type SupportQueue as Queue } from "@/lib/contracts/project-support";

const url = "/api/admin/quality";
const time = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const labels = { claim: "Assumir caso", note: "Salvar nota", close: "Encerrar caso" };
const events = { claim: "Assumiu o caso", note: "Nota interna", close: "Encerrou o caso" };
const categories = { suggestion: "Sugestão", human: "Decisão humana", execution: "Execução" };
class Failure extends Error {
  constructor(readonly status: number) {
    super(status === 409 ? "O caso ou a sessão mudou. Atualize antes de continuar." :
      [401,403].includes(status) ? "Acesso indisponível para esta sessão." : "Não foi possível confirmar a operação.");
  }
}
async function call(scope: string, params: Record<string, string>, signal?: AbortSignal, body?: string) {
  const query = new URLSearchParams(params);
  const response = await fetch(url + (query.size ? "?" + query : ""), { method: body ? "POST" : "GET",
    signal, cache: "no-store", body, headers: { "X-Agent-Scope": scope, ...(body && { "Content-Type": "application/json" }) } });
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Failure(response.status);
  return response.json();
}

function useCases<T>(scope: string, params: Record<string, string>, parse: (value: unknown) => T) {
  const [data, set] = useState<T>();
  const [error, fail] = useState("");
  const [revision, refresh] = useState(0);
  const key = JSON.stringify(params);
  const current = useRef(0);
  useEffect(() => {
    let controller: AbortController;
    function read() {
      if (document.hidden) return;
      const sequence = ++current.current;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      call(scope, JSON.parse(key), signal).then(value => {
        if (signal.aborted || sequence !== current.current) return;
        set(parse(value));
        fail("");
      }).catch(reason => {
        if (signal.aborted || sequence !== current.current) return;
        set(undefined);
        fail(reason instanceof Failure ? reason.message : "Falha ao consultar o atendimento.");
      });
    }
    read();
    const timer = window.setInterval(read, 12000);
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      clearInterval(timer);
      controller?.abort();
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [scope, key, parse, revision]);
  function replace(row?: T) {
    current.current++;
    set(row);
    fail("");
  }
  function reload() { refresh(value => value + 1); }
  const status = error ? <div role="alert">{error} <Button size="sm" variant="secondary" onClick={reload}>Tentar novamente</Button></div> :
    <p role="status">Consultando atendimento…</p>;
  return { data, status, replace, reload };
}

const inputClass = "min-h-20 min-w-0 rounded-md bg-muted p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring";
function CaseReview({ scope, target, update }: { scope: string; target: CaseReference; update: () => void }) {
  const { data, status, replace, reload } = useCases<SupportCase>(scope, target, supportCase.parse);
  const [closing, close] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [note, write] = useState("");
  const [evidence, cite] = useState("");
  const [response, answer] = useState("");
  const pending = useRef<{ key: string; id: string } | null>(null);
  if (!data) return status;
  const row = data;
  const action = row.state === "open" ? "claim" : closing ? "close" : "note";
  async function submit() {
    if (busy) return;
    const body = { ...target, action, previous: row.lastEvent, note, ...(action === "close" && { evidence, response }) };
    const key = JSON.stringify(body);
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const input = caseUpdate.safeParse({ ...body, id: pending.current.id });
    if (!input.success) return fail("Preencha cada campo com pelo menos três caracteres.");
    wait(true);
    fail("");
    try {
      const result = supportCase.parse(await call(scope, {}, undefined, JSON.stringify(input.data)));
      replace(result);
      pending.current = null;
      update();
      write(""); cite(""); answer(""); close(false);
    } catch (problem) {
      if (problem instanceof Failure && [401,403,409].includes(problem.status)) reload();
      fail(problem instanceof Failure ? problem.message : "Não foi possível confirmar. Confira a versão e tente de novo.");
    } finally { wait(false); }
  }
  return <div className="grid min-w-0 gap-4 wrap-anywhere">
    <section className="space-y-1">
      <h3 className="font-semibold">{row.company} · {qualityStates[row.state]}</h3>
      <p>{row.reporter} · {row.channel === "panel" ? "Painel" : "Slack"} · {time.format(new Date(row.createdAt))}</p>
      <p className="whitespace-pre-wrap">{row.reason}</p>
    </section>
    <section className="space-y-1 rounded-lg bg-card p-4">
      <h3 className="font-semibold">{row.title} · Versão {row.version}</h3>
      <p>{activityAgents[row.agent]} · {time.format(new Date(row.actionAt))}</p>
      <p>{categories[row.category]} · {activityKinds[row.kind]} · {activityResults[row.outcome]}</p>
      <p>{activityReasons[row.kind]} {row.basis && activityBasis[row.basis]}</p>
      {row.pending && <p>Pendência de origem · {pendingActions[row.pending]}</p>}
      <p className="text-xs text-muted-foreground">Ação · {row.actionId}</p>
      <p className="mt-3 font-medium">Situação atual</p>
      <p>{row.current ? ["Versão " + row.current.version, row.current.archived ? "Arquivada" : row.current.stage,
        row.current.deadline && "Prazo em " + row.current.deadline.split("-").reverse().join("/")].filter(Boolean).join(" · ") :
        "Sem tarefa vinculada disponível"}</p>
    </section>
    {row.correction && <section className="space-y-1">
      <h3 className="font-semibold">Correção aplicada · {time.format(new Date(row.correction.at))}</h3>
      <p>De {row.correction.source} · Versão {row.correction.sourceVersion}</p>
      <p>Para {row.correction.target} · Versão {row.correction.targetVersion}</p>
      <p>Protocolo · {row.correction.protocol}</p>
    </section>}
    {!!row.history.length && <section className="space-y-3" aria-label="Histórico de atendimento">
      <h3 className="font-semibold">Histórico de atendimento</h3>
      {row.history.map(event => <article key={event.id} className="space-y-1 whitespace-pre-wrap">
        <p className="text-xs text-muted-foreground">{time.format(new Date(event.at))} · {event.actor} · {events[event.action]}</p>
        <p>{event.note}</p>
        {event.evidence && <p>Evidência · {event.evidence}</p>}
        {event.response && <p className="font-medium">Resposta ao autor · {event.response}</p>}
      </article>)}
    </section>}
    {error && <p role="alert">{error}</p>}
    {row.state === "review" && !row.mine && <p>Outra pessoa do suporte assumiu este atendimento.</p>}
    {(row.state === "open" || (row.mine && row.state === "review")) &&
      <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label className="grid gap-1">{closing ? "Justificativa interna" : "Nota interna"}
          <textarea required maxLength={2000} className={inputClass} value={note} disabled={busy} onChange={e => write(e.target.value)} />
        </label>
        {closing && <>
          <label className="grid gap-1">Evidência interna
            <textarea required maxLength={1200} className={inputClass} value={evidence} disabled={busy} onChange={e => cite(e.target.value)} />
          </label>
          <label className="grid gap-1 font-medium">Resposta ao autor
            <textarea required maxLength={1600} className={inputClass} value={response} disabled={busy} onChange={e => answer(e.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">Só a resposta ao autor será publicada no protocolo.</p>
        </>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{labels[action]}</Button>
          {row.mine && <Button type="button" variant="secondary" disabled={busy} onClick={() => close(!closing)}>
            {closing ? "Voltar à análise" : "Preparar encerramento"}</Button>}
        </div>
      </form>}
  </div>;
}

function Filter({ label, value, list, change }: {
  label: string; value?: string; list: { id: string; name: string }[]; change: (value: string) => void;
}) {
  const items = [{ value: "all", label: "Todos" }, ...list.map(item => ({ value: item.id, label: item.name }))];
  return <div className="grid min-w-0 gap-1 text-sm">{label}
    <Select items={items} value={value ?? "all"} onValueChange={next => next && change(next)}>
      <SelectTrigger aria-label={label}><SelectValue className="truncate" /></SelectTrigger>
      <SelectContent>{items.map(i => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}
const agents = Object.entries(activityAgents).map(([id,name]) => ({ id,name }));
const states = Object.entries(qualityStates).map(([id,name]) => ({ id,name }));

export function SupportQueue({ scope }: { scope: string }) {
  const [filters, filter] = useState<Record<string, string>>({ page: "1" });
  const [target, inspect] = useState<CaseReference>();
  const { data, status, replace, reload } = useCases<Queue>(scope, filters, supportQueue.parse);
  function change(key: string, value: string) {
    const next: Record<string, string> = { ...filters, page: "1" };
    if (value === "all") delete next[key];
    else next[key] = value;
    replace();
    filter(next);
  }
  return <section aria-label="Reportes operacionais" className="min-w-0 space-y-5 py-3 text-sm tabular-nums">
    {!data ? status : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Filter label="Empresa" value={filters.organizationId} list={data.companies} change={v => change("organizationId",v)} />
        <Filter label="Agente" value={filters.agent} list={agents} change={v => change("agent",v)} />
        <Filter label="Situação" value={filters.state} list={states} change={v => change("state",v)} />
        <Filter label="Responsável" value={filters.reviewer} list={[{ id: "unassigned", name: "Sem responsável" }, ...data.reviewers]}
          change={v => change("reviewer",v)} />
      </div>
      <p role="status">{data.total ? data.total + (data.total === 1 ? " reporte" : " reportes") : "Nenhum reporte nesta consulta."}</p>
      {!!data.cases.length && <Table variant="operational">
        <TableHeader><TableRow>{["Tarefa ou origem","Empresa","Agente","Situação","Responsável","Recebido em"].map(key =>
          <TableHead key={key}>{key}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{data.cases.map(row => <TableRow key={row.protocol}>
          <TableCell><Button variant="link" className="h-auto p-0 text-foreground underline" onClick={() => inspect({
            organizationId: row.organizationId, protocol: row.protocol,
          })}>{row.title} · {row.protocol.slice(-8)}</Button></TableCell>
          <TableCell>{row.company}</TableCell><TableCell>{activityAgents[row.agent]}</TableCell>
          <TableCell>{qualityStates[row.state]}</TableCell><TableCell>{row.reviewer ?? "Sem responsável"}</TableCell>
          <TableCell>{time.format(new Date(row.createdAt))}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      {(data.page > 1 || data.total > 30) && <div className="flex items-center gap-3">
        <Button size="sm" variant="secondary" disabled={data.page === 1} onClick={() => change("page", String(data.page-1))}>Anterior</Button>
        Página {data.page}
        <Button size="sm" variant="secondary" disabled={data.page*30 >= data.total} onClick={() => change("page", String(data.page+1))}>Próxima</Button>
      </div>}
    </>}
    <Dialog open={!!target} onOpenChange={open => { if (!open) inspect(undefined); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-y-auto text-sm tabular-nums">
        <DialogTitle>Atendimento do reporte</DialogTitle>
        <DialogDescription className="wrap-anywhere">Protocolo · {target?.protocol}</DialogDescription>
        {target && <CaseReview key={target.protocol} target={target} scope={scope} update={reload} />}
      </DialogContent>
    </Dialog>
  </section>;
}
