"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deadlineChange, deadlineResult, type DeadlineResult } from "@/lib/contracts/project-deadlines";
import type { TeamTask } from "@/lib/contracts/project-team";

function date(value: string) {
  return value.split("-").reverse().join("/");
}

const kinds = { blocker: "Depende de", dependent: "Depende desta tarefa", queue: "Disputa a fila" };
export function DeadlineEffects({ effects }: Pick<DeadlineResult, "effects">) {
  if (!effects.length) return null;
  return <ul className="mt-2 space-y-2 text-sm">{effects.map((item, index) =>
    <li key={index} className="wrap-anywhere">
      <strong>{kinds[item.kind]}</strong> · {item.title} · v{item.version}
      <p className="text-muted-foreground">{item.person || "Sem responsável identificado"} · {item.deadline
        ? date(item.deadline) : "Sem prazo"}{item.risk && " · Em risco"}</p>
    </li>)}</ul>;
}

export function DeadlineRequest({ scope, task, close, finish }: {
  scope: string; task: TeamTask; close: () => void; finish: (message: string) => void;
}) {
  const [forecast, setForecast] = useState("");
  const [reason, setReason] = useState("");
  const [result, preview] = useState<DeadlineResult>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const key = useRef("");

  async function send() {
    if (busy) return;
    key.current ||= crypto.randomUUID();
    const input = deadlineChange.safeParse({
      itemId: task.id, version: task.version, boardVersion: task.boardVersion, forecast, reason,
      ...(result ? { action: "submit", requestId: key.current, reference: result.reference } : { action: "simulate" }),
    });
    if (!input.success || forecast === task.deadline) {
      warn("Escolha uma data diferente e explique a restrição em pelo menos três caracteres.");
      return;
    }
    warn("");
    wait(true);
    try {
      const response = await fetch("/api/operations/agents/deadlines", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Agent-Scope": scope },
        body: JSON.stringify(input.data),
      });
      if (response.status === 409 || response.status === 400) {
        preview(undefined);
        key.current = "";
        warn(response.status === 409 ? "Confira a sessão, a versão da tarefa e as decisões em aberto antes de simular de novo."
          : "Informe uma data futura, posterior ao início da tarefa.");
        return;
      }
      if ([401, 403].includes(response.status)) {
        warn("Acesso indisponível. Confira a empresa e sua sessão.");
        return;
      }
      if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
      const value = deadlineResult.parse(await response.json());
      if (!value.submitted) { preview(value); return; }
      window.dispatchEvent(new Event("symbach:project-changed"));
      finish(value.route === "decide" ? "Proposta enviada à liderança. O prazo continua o mesmo até a aprovação."
        : value.route === "hold" ? "Prazo mantido. " + value.explanation
        : "Prazo definido pelo Gestor para " + date(value.forecast) + ". " + value.explanation);
    } catch {
      warn("Não foi possível conferir o resultado. Tente novamente com a mesma proposta.");
    } finally { wait(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto text-sm tabular-nums">
      <DialogTitle>Negociar prazo</DialogTitle>
      <DialogDescription className="wrap-anywhere">{task.title} · v{task.version} · Prazo vigente {task.deadline && date(task.deadline)} {task.dueTime}</DialogDescription>
      <form className="grid min-w-0 gap-4" onSubmit={event => { event.preventDefault(); void send(); }}>
        {result ? <div role="status" className="min-w-0 space-y-2 wrap-anywhere">
          <h3 className="font-semibold">Simulação · nenhuma alteração salva</h3>
          <p>Prazo original {date(result.original)} · Sua previsão {date(result.forecast)} {result.dueTime}</p>
          <p className="text-muted-foreground">Fuso {result.timeZone}</p>
          <p>{reason}</p>
          <p>{result.explanation}</p>
          <DeadlineEffects effects={result.effects} />
        </div> : <>
          <label className="grid min-w-0 gap-1.5">Sua previsão de entrega
            <Input required type="date" className="h-10 focus-visible:ring-2 focus-visible:ring-ring" disabled={busy}
              value={forecast} onChange={event => { key.current = ""; setForecast(event.target.value); }} />
          </label>
          <label className="grid gap-1.5">O que limita a entrega?
            <textarea required minLength={3} maxLength={800} disabled={busy} value={reason}
              className="min-h-24 w-full rounded-md bg-input p-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
              onChange={event => { key.current = ""; setReason(event.target.value); }} />
          </label>
          <p className="text-muted-foreground">Descreva apenas o impacto no trabalho. A liderança poderá ler o motivo se precisar decidir.</p>
        </>}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => {
            if (!result) return close();
            preview(undefined); warn(""); key.current = "";
          }}>{result ? "Revisar" : "Cancelar"}</Button>
          <Button type="submit" disabled={busy}>{busy ? "Consultando…" : !result ? "Simular prazo"
            : result.route === "decide" ? "Pedir decisão" : result.route === "hold" ? "Registrar bloqueio" : "Confirmar novo prazo"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
