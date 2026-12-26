"use client";

import { useEffect, useState } from "react";
import { MonthlyHeader, Detail, Grid, Picker, PeriodPicker } from "@/components/evolution-ui";
import { Choice } from "@/components/operations/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  digestLabels as labels, readerAccess, digestZones, releaseResponse, releaseSummary, type ReleaseCommand, type ReleaseResponse,
} from "@/lib/contracts/management-digest";

type Selection = Pick<ReleaseCommand, "recipient" | "period" | "zone">;
async function load(command: ReleaseCommand) {
  const response = await fetch("/api/operations/digest", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error(response.status === 403 ? "Acesso suspenso. Confira o gestor e atualize a consulta."
    : response.status === 400 ? "Escolha um período válido até hoje."
    : "Não foi possível atualizar o resumo. Consulte a versão atual antes de tentar novamente.");
  return releaseResponse.parse(await response.json());
}

type Manager = { id: string; title: string };
export function DigestRelease({ people, month, recipient, setRecipient }: {
  people: Manager[]; month: string; recipient: string; setRecipient: (id: string) => void;
}) {
  const [unit, setUnit] = useState<"Mês" | "Dia">("Mês");
  const [date, setDate] = useState(() => new Date(Date.parse(month + "-01T00:00:00Z") - 86400000).toISOString().slice(0,10));
  const [zone, setZone] = useState<Selection["zone"]>(digestZones[0]);
  const days = Array.from({length: new Date(Date.UTC(Number(date.slice(0,4)), Number(date.slice(5,7)), 0)).getUTCDate()},
    (_, i) => String(i+1).padStart(2,"0"));
  const period = unit === "Mês" ? date.slice(0,7) : date;
  const manager = people.find(p => p.id === recipient);
  if (!manager) return <p>Sem outro integrante para simular a leitura do resumo.</p>;
  return <section className="space-y-5 text-sm" aria-label="Resumo gerencial">
    <Detail title={"Resumo gerencial · " + manager.title}>
      Entrega simulada após o fechamento. Apenas o dono vê esta prévia. Nenhuma mensagem será enviada.
    </Detail>
    <div className="flex flex-wrap items-center gap-3">
      <Choice label="Gestor" items={people} value={recipient} change={setRecipient}/>
      <Picker label="Intervalo" options={["Mês","Dia"] as const} value={unit} onChange={setUnit}/>
      {unit === "Dia" && <Picker label="Dia do resumo" options={days} value={date.slice(8)}
        onChange={day => setDate(date.slice(0,8) + day)}/>}
      <PeriodPicker label="resumo" value={date.slice(0,7)} change={value => setDate(value + "-01")}/>
      <Picker label="Fuso" options={digestZones} value={zone} onChange={setZone}/>
    </div>
    {period && <Version key={recipient + period + zone} recipient={recipient} period={period} zone={zone}/>}
  </section>;
}

function Version({ recipient, period, zone }: Selection) {
  const [result, setResult] = useState<ReleaseResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    load({ action: "preview", recipient, period, zone }).then(value => {
      if (active) setResult(value);
    }).catch(reason => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [recipient, period, zone]);

  async function act(action: ReleaseCommand["action"], question = "") {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const scope = { recipient, period, zone };
      const next = await load(action === "ask" ? { ...scope, action, question } : { ...scope, action });
      if (action === "deliver" && result?.state.enabled && result.state.status !== "Na fila")
        setMessage("Entrega já registrada. Nenhuma cópia enviada.");
      setResult(next);
    } catch (reason) {
      setResult(undefined);
      setError(reason instanceof Error ? reason.message : "Resumo indisponível.");
    } finally {
      setBusy(false);
    }
  }

  const state = result?.state;
  const when = (at: string) => new Date(at).toLocaleString("pt-BR", { timeZone: zone });
  if (error) return <div role="alert">{error} <Button variant="outline" onClick={() => act("preview")}>Atualizar resumo</Button></div>;
  if (!state) return <p role="status">Consultando resumo…</p>;
  if (!state.enabled) return <div className="flex flex-wrap items-center gap-3">
    <p role="alert">Acesso revogado. Entregas, leitura e perguntas suspensas.</p>
    <Button disabled={busy} variant="secondary" onClick={() => act("restore")}>Restaurar acesso</Button>
  </div>;
  const { status, records } = state;
  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      {!state.closed ? <span>Período em andamento. O agendamento fica disponível após o fechamento.</span>
        : !status ? <Button onClick={() => act("queue")}>Agendar resumo</Button>
        : status === "Na fila" ? <Button onClick={() => act("deliver")}>Simular entrega</Button>
        : status === "Entregue" ? <Button onClick={() => act("open")}>Ler como gestor</Button> : null}
      {(status === "Entregue" || status === "Lido") &&
        <Button variant="secondary" onClick={() => act("deliver")}>Tentar novamente</Button>}
      <Button className="ml-auto" variant="secondary" onClick={() => act("revoke")}>Revogar acesso</Button>
    </div>
    {message && <p role="status">{message}</p>}
    {state.created && <p className="text-muted-foreground">Versão de {when(state.created)} · {status}</p>}
    <Detail title={status === "Lido" ? period + " · " + zone + " · Lido" : "Prévia da síntese simulada"}>
      {releaseSummary(records)}
    </Detail>
    {!!records.length && <Grid heads={["Fonte","Data local","Situação","Registro autorizado"]}
      rows={records.map(r => [
        <span key={r.id} title={r.id}>{r.source} · {r.id.slice(0,8)}</span>,
        when(r.at), labels[r.status] ?? r.status, r.title,
      ])}/>}
    {status === "Lido" && <form className="flex gap-2" onSubmit={event => {
      event.preventDefault();
      void act("ask", String(new FormData(event.currentTarget).get("question")).trim());
    }}>
      <Input name="question" required pattern=".*\S.*" maxLength={500} aria-label="Pergunta sobre o período" placeholder="Quais foram os bloqueios?"/>
      <Button type="submit" variant="secondary">Perguntar</Button>
    </form>}
    {result?.answer && <p className="whitespace-pre-line break-words" role="status">{result.answer}</p>}
  </fieldset>;
}

async function access(recipient: string) {
  const response = await fetch("/api/operations/digest", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "access", recipient }),
  });
  if (!response.ok) throw new Error("Acesso indisponível");
  return readerAccess.parse(await response.json()).enabled;
}

export function MonthlyReader({ manager, period, title, preview, children }: {
  period: string;
  manager?: Manager; title: string; preview: React.ReactNode; children: React.ReactNode;
}) {
  const [state, setState] = useState<"loading" | "ready" | "reading" | "revoked" | "error">("loading");
  useEffect(() => {
    let active = true;
    if (!manager?.id) return;
    access(manager.id).then(ok => { if (active) setState(ok ? "ready" : "revoked"); })
      .catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [manager?.id]);
  return <>
    <MonthlyHeader period={period}>
      {manager && state !== "revoked" && (
        <Button variant="secondary" disabled={state === "loading"} onClick={async () => {
          if (state === "reading") return setState("ready");
          setState("loading");
          try { setState(await access(manager.id) ? "reading" : "revoked"); }
          catch { setState("error"); }
        }}>{state === "reading" ? "Fechar leitura" : state === "error" ? "Verificar acesso" : "Ler como gestor"}</Button>
      )}
    </MonthlyHeader>
    {manager && state === "revoked" && <p>Acesso do gestor revogado em Resumos.</p>}
    {manager && state === "reading" && <Detail title={manager.title + " · " + title}>{preview}</Detail>}
    {(!manager || state === "ready" || state === "reading") && children}
  </>;
}
