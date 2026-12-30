"use client";

import { useEffect, useRef, useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { activityAgents, type ActivityEvent } from "@/lib/contracts/project-activity";
import { qualityList, qualityReport, qualityStates, type QualityReceipt } from "@/lib/contracts/project-quality";

const path = "/api/operations/agents/quality";
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
type Target = Pick<ActivityEvent, "actionId" | "itemId" | "version">;
class AccessFailure extends Error {}

async function request(scope: string, query: string, signal: AbortSignal, body?: string) {
  const response = await fetch(path + query, { cache: "no-store", method: body ? "POST" : "GET", signal, body,
    headers: { "X-Agent-Scope": scope, ...(body && { "Content-Type": "application/json" }) } });
  if ([401, 403, 409].includes(response.status)) throw new AccessFailure();
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
  return qualityList.parse(await response.json()).cases;
}

function Protocols({ scope, actionId, revision }: { scope: string; actionId?: string; revision: number }) {
  const [entries, set] = useState<QualityReceipt[]>();
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let controller: AbortController;
    function read() {
      if (document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      request(scope, actionId ? "?actionId=" + actionId : "?mine=1", signal).then(rows => {
        if (signal.aborted) return;
        set(rows);
        fail("");
      }).catch(reason => {
        if (signal.aborted) return;
        set(undefined);
        fail(reason instanceof AccessFailure ? "Confira seu acesso à ação." : "Não foi possível consultar os protocolos.");
      });
    }
    read();
    const timer = window.setInterval(read, 10000);
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [scope, actionId, revision, attempt]);
  if (error) return <div role="alert">{error} <Button size="sm" variant="ghost"
    onClick={() => retry(n => n + 1)}>Consultar novamente</Button></div>;
  if (!entries) return <p role="status">Consultando protocolos…</p>;
  if (!entries.length) return <p className="text-muted-foreground">Nenhum protocolo nesta consulta.</p>;
  return <ol className="space-y-2" aria-label="Protocolos registrados">
    {entries.map(row => <li key={row.protocol} className="space-y-1 rounded-md bg-card p-3 wrap-anywhere">
      <p className="font-medium">{qualityStates[row.state]} · {activityAgents[row.agent]}</p>
      <p>{row.title} · Ação de {clock.format(new Date(row.actionAt))}</p>
      <p className="select-all text-xs">{row.protocol}</p>
      <p className="text-xs text-muted-foreground">{clock.format(new Date(row.createdAt))} · {row.channel === "panel" ? "Painel" : "Slack"} · Versão {row.version}</p>
      {row.response && <p className="whitespace-pre-wrap">Retorno da DirectScal · {row.response}</p>}
    </li>)}
  </ol>;
}

export function MyProtocols({ scope }: { scope: string }) {
  return <Dialog>
    <DialogTrigger render={<Button variant="secondary" size="sm" />}>Meus protocolos</DialogTrigger>
    <DialogContent className="max-h-[88dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto text-sm tabular-nums">
      <DialogTitle>Meus protocolos</DialogTitle>
      <DialogDescription>Seus 50 reportes mais recentes sobre ações disponíveis. Horário de Brasília.</DialogDescription>
      <Protocols scope={scope} revision={0} />
    </DialogContent>
  </Dialog>;
}

export function ReportAction({ target, title, scope, agent, at }: {
  target: Target; title: string; scope: string; agent: ActivityEvent["agent"]; at: string;
}) {
  const [draft, change] = useState("");
  const [error, fail] = useState("");
  const [record, confirm] = useState<QualityReceipt>();
  const [busy, wait] = useState(false);
  const pending = useRef<{ text: string; id: string } | null>(null);
  async function submit() {
    if (busy) return;
    const text = draft.trim();
    if (pending.current?.text !== text) pending.current = { text, id: crypto.randomUUID() };
    const result = qualityReport.safeParse({ actionId: target.actionId, version: target.version,
      itemId: target.itemId, reason: text, requestId: pending.current.id });
    if (!result.success) return fail("Descreva o problema em 3 a 1.200 caracteres.");
    wait(true);
    fail("");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      const [saved] = await request(scope, "", controller.signal, JSON.stringify(result.data));
      if (!saved || saved.actionId !== target.actionId || saved.version !== target.version || saved.itemId !== target.itemId)
        throw new Error();
      confirm(saved);
      pending.current = null;
      change("");
    } catch (error) {
      fail(error instanceof AccessFailure ? "Acesso ou versão indisponível. Confira a ação antes de tentar novamente." :
        "Não foi possível confirmar o envio. Tente novamente com o mesmo texto.");
    } finally {
      clearTimeout(timer);
      wait(false);
    }
  }
  return <Dialog>
    <DialogTrigger render={<Button type="button" variant="ghost" size="icon" aria-label="Reportar ação"
      title="Reportar ação" data-action-id={target.actionId} data-version={target.version} />}>
      <Flag aria-hidden />
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto text-sm">
      <DialogTitle>Reportar ação</DialogTitle>
      <DialogDescription className="wrap-anywhere">{title} · Versão {target.version}
        <span className="block">{activityAgents[agent]} · {clock.format(new Date(at))} · Brasília</span>
        <span className="mt-1 block select-all text-xs">{target.actionId}</span>
      </DialogDescription>
      {record ? <div className="space-y-2">
        <p role="status" className="font-medium wrap-anywhere">Protocolo registrado · {record.protocol}</p>
        <Button variant="secondary" size="sm" onClick={() => confirm(undefined)}>Novo reporte</Button>
      </div> : <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label className="grid gap-1">Motivo do reporte
          <textarea className="min-h-24 rounded-md bg-muted p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            maxLength={1200} required disabled={busy} value={draft} onChange={event => change(event.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">O suporte recebe seu relato e o agente recebe a referência da ação. O reporte mantém a tarefa e as orientações atuais.</p>
        {error && <p role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Registrando…" : "Enviar reporte"}</Button>
      </form>}
      <h3 className="font-semibold">Meus protocolos nesta ação</h3>
      <Protocols scope={scope} actionId={target.actionId} revision={record ? 1 : 0} />
    </DialogContent>
  </Dialog>;
}
