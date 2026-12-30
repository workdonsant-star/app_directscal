"use client";

import { useEffect, useRef, useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { activityAgents, type ActivityEvent } from "@/lib/contracts/project-activity";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { correctionState, type CorrectionState, qualityList, qualityReport, qualityStates, type QualityReceipt } from "@/lib/contracts/project-quality";

const path = "/api/operations/agents/quality";
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
type Target = Pick<ActivityEvent, "actionId" | "itemId" | "version">;
class AccessFailure extends Error {}

async function send(scope: string, query: string, signal: AbortSignal, method: string, body?: string) {
  const response = await fetch(path + query, { cache: "no-store", method, signal, body,
    headers: { "X-Agent-Scope": scope, ...(body && { "Content-Type": "application/json" }) } });
  if ([401, 403, 409].includes(response.status)) throw new AccessFailure();
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
  return response.json();
}
async function request(scope: string, query: string, signal: AbortSignal, body?: string) {
  return qualityList.parse(await send(scope, query, signal, body ? "POST" : "GET", body)).cases;
}

function Protocols({ scope, actionId, revision, reuse }: {
  scope: string; actionId?: string; revision: number; reuse?: (row: QualityReceipt) => void;
}) {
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
      {row.correction ? <p>Vínculo corrigido para {row.correction.title} · Versão {row.correction.version}</p> :
        reuse && <Button size="sm" variant="secondary" onClick={() => reuse(row)}>Usar este protocolo</Button>}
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

export function ReportAction({ target, title, scope, agent, at, progress }: {
  target: Target; title: string; scope: string; agent: ActivityEvent["agent"]; at: string; progress?: boolean;
}) {
  const [open, show] = useState(false);
  const [draft, change] = useState("");
  const [error, fail] = useState("");
  const [record, confirm] = useState<QualityReceipt>();
  const [busy, wait] = useState(false);
  const [revision, refresh] = useState(0);
  const [state, display] = useState<CorrectionState>();
  const [destination, select] = useState("");
  const [issue, warn] = useState("");
  const pending = useRef<{ text: string; id: string } | null>(null);
  const options = state?.state === "ready" ? state.targets : [];
  const selected = options.find(item => item.id === destination);
  const items = [{ value: "", label: "Só reportar" }, ...options.map(t => ({
    value: t.id, label: t.title + " · v" + t.version + " · " + t.id.slice(-8),
  }))];
  useEffect(() => {
    if (!progress || !open) return;
    const controller = new AbortController();
    const { signal } = controller;
    send(scope, "?correction=" + target.actionId, signal, "GET").then(value => {
      if (signal.aborted) return;
      display(correctionState.parse(value));
      warn("");
    }).catch(reason => {
      if (signal.aborted) return;
      display(undefined);
      warn(reason instanceof AccessFailure ? "Somente o autor com acesso de escrita pode corrigir o vínculo." :
        "Não foi possível conferir o vínculo.");
    });
    return () => controller.abort();
  }, [scope, open, target.actionId, progress, revision]);

  async function submit() {
    if (busy) return;
    const text = draft.trim();
    if (!record && pending.current?.text !== text) pending.current = { text, id: crypto.randomUUID() };
    const result = qualityReport.safeParse({ actionId: target.actionId, version: target.version,
      itemId: target.itemId, reason: text, requestId: pending.current?.id });
    if (!record && !result.success) return fail("Descreva o problema em 3 a 1.200 caracteres.");
    wait(true);
    fail("");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    let saved = record;
    try {
      if (!saved) {
        const [ticket] = await request(scope, "", controller.signal, JSON.stringify(result.data));
        if (!ticket || ticket.actionId !== target.actionId || ticket.version !== target.version || ticket.itemId !== target.itemId)
          throw new Error();
        saved = ticket;
        confirm(saved);
        pending.current = null;
        change("");
      }
      if (selected) {
        const moved = correctionState.parse(await send(scope, "", controller.signal, "PATCH", JSON.stringify({
          protocol: saved.protocol, actionId: saved.actionId, itemId: saved.itemId, version: saved.version,
          targetId: selected.id, targetVersion: selected.version,
        })));
        if (moved.state !== "corrected" || moved.protocol !== saved.protocol || moved.target.id !== selected.id) throw new Error();
        display(moved);
        select("");
        refresh(n => n + 1);
      }
    } catch (error) {
      if (saved) {
        fail("Protocolo preservado. Confira o destino e tente novamente com o mesmo protocolo.");
        if (error instanceof AccessFailure) { select(""); refresh(n => n + 1); }
      } else fail(error instanceof AccessFailure ? "Acesso ou versão indisponível. Confira a ação antes de tentar novamente." :
        "Não foi possível confirmar o envio. Tente novamente com o mesmo texto.");
    } finally {
      clearTimeout(timer);
      wait(false);
    }
  }
  return <Dialog open={open} onOpenChange={next => {
    show(next);
    if (!next) { display(undefined); warn(""); }
  }}>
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
      <form className="grid min-w-0 gap-3 wrap-anywhere" onSubmit={event => { event.preventDefault(); void submit(); }}>
        {record && <p role="status" className="font-medium">Protocolo registrado · {record.protocol}</p>}
        {progress && !state && (issue ? <p>{issue} <Button type="button" size="sm" variant="secondary"
          onClick={() => refresh(n => n + 1)}>Conferir vínculo</Button></p> : <p role="status">Consultando o vínculo…</p>)}
        {state?.state === "changed" && <p>O vínculo mudou. {state.source.title} está na versão {state.source.version}.
          Confira a tarefa antes de prosseguir.</p>}
        {state?.state === "corrected" && <p role="status">Vínculo corrigido para {state.target.title} · Versão {state.target.version}</p>}
        {state?.state === "ready" && (options.length ? <>
          <p>Vínculo atual · {state.source.title} · Versão {state.source.version}</p>
          <div className="grid min-w-0 gap-1">Mover andamento para
            <Select items={items} value={selected?.id ?? ""} disabled={busy} onValueChange={next => {
              const option = options.find(t => t.id === next);
              select(option?.id ?? "");
              if (!record && (!draft.trim() || draft === "O andamento pertence a " + selected?.title + "."))
                change(option ? "O andamento pertence a " + option.title + "." : "");
            }}>
              <SelectTrigger aria-label="Mover andamento para" className="w-full min-w-0"><SelectValue className="truncate" /></SelectTrigger>
              <SelectContent className="max-w-[80vw]">{items.map(item =>
                <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {selected && <p>Destino · {selected.title} · Versão {selected.version}. A correção exige um protocolo e mantém a etapa e o responsável.</p>}
        </> : <p>Sem outro destino disponível para este andamento.</p>)}
        {!record && <>
          <label className="grid min-w-0 gap-1">Motivo do reporte
            <textarea className="min-h-24 min-w-0 rounded-md bg-muted p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              maxLength={1200} required disabled={busy} value={draft} onChange={event => change(event.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">O suporte recebe seu relato e o agente recebe a referência da ação. O reporte mantém as orientações atuais.</p>
        </>}
        {error && <p role="alert">{error}</p>}
        {(!record || selected) && <Button type="submit" disabled={busy}>{busy ? "Registrando…" :
          record ? "Corrigir com este protocolo" : selected ? "Reportar e corrigir" : "Enviar reporte"}</Button>}
        {record && <Button variant="secondary" type="button" size="sm" disabled={busy}
          onClick={() => { confirm(undefined); select(""); fail(""); }}>Novo reporte</Button>}
      </form>
      <h3 className="font-semibold">Meus protocolos nesta ação</h3>
      <Protocols scope={scope} actionId={target.actionId} revision={revision * 2 + (record ? 1 : 0)}
        reuse={!busy && !record && options.length ? row => { confirm(row); fail(""); } : undefined} />
    </DialogContent>
  </Dialog>;
}
