"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useRecoveryScope } from "@/components/operations/project-conversation";
import { recoveryStatus, type RecoveryStatus } from "@/lib/contracts/project-conversation";
import { orderReceipt } from "@/lib/contracts/project-order";

const endpoint = "/api/operations/agents/conversations";
const when = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const reasons = {
  ready: "Criação parcial. Retome apenas as levas que faltam.",
  policy: "As permissões mudaram. Confira a configuração do Gestor.",
  changed: "O trabalho mudou. Confira a esteira antes de continuar.",
  reported: "Há uma ação reportada ou corrigida. Confira o histórico da tarefa.",
  expired: "O prazo passou. Confira o combinado com a equipe.",
  uncertain: "Entrega incerta no Slack. Aguarde a conferência antes de reenviar.",
  waiting: "Em processamento. Aguarde a confirmação.",
  failed: "Falha de envio. Confira a entrega com o suporte.",
  uninterpreted: "Pedido sem interpretação. Confira a esteira antes de enviar outra vez.",
};

export function ProjectRecovery() {
  const scope = useRecoveryScope();
  const [state, set] = useState<RecoveryStatus>();
  const [busy, wait] = useState(false);
  const [message, inform] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!scope) return;
    const headers = { "X-Agent-Scope": scope };
    let controller: AbortController;
    function read() {
      if (document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      fetch(endpoint + "?recovery=1", { headers, signal, cache: "no-store" }).then(async response => {
        if (!response.ok || response.headers.get("X-Agent-Scope") !== headers["X-Agent-Scope"]) throw new Error();
        const next = recoveryStatus.parse(await response.json());
        if (!signal.aborted) set(next);
      }).catch(() => {
        if (!signal.aborted) set(undefined);
      });
    }
    read();
    const timer = window.setInterval(read, 15000);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    window.addEventListener("symbach:project-recovery", read);
    window.addEventListener("symbach:project-pilot", read);
    return () => {
      clearInterval(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
      window.removeEventListener("symbach:project-recovery", read);
      window.removeEventListener("symbach:project-pilot", read);
    };
  }, [scope, revision]);

  async function resume(requestId: string) {
    if (busy || !scope) return;
    wait(true);
    inform("");
    try {
      const response = await fetch(endpoint, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(30000),
        headers: { "X-Agent-Scope": scope, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume", requestId }) });
      if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
      const receipt = orderReceipt.parse((await response.json()).receipt);
      if (receipt.requestId !== requestId) throw new Error();
      inform(receipt.state === "completed" ? "Pedido concluído. Atualize as esteiras para ver as levas." :
        "A criação parou na posição " + receipt.next + ". Confira o pedido antes de retomar.");
    } catch {
      inform("Não foi possível confirmar a retomada. Confira a situação atual do pedido.");
    } finally {
      wait(false);
      refresh(value => value + 1);
    }
  }

  if (!scope || !state) return null;
  const notices = [
    state.ai === "interrupted" ? "Gestor e envios no Slack interrompidos pela DirectScal." : null,
    state.ai === "paused" ? "Gestor pausado pela empresa." : state.ai === "unavailable" ? "Interpretação por IA indisponível." : null,
    state.slack === "disconnected" ? "Slack desconectado." : state.slack === "unavailable" ? "Slack indisponível." :
      state.slack === "paused" && state.ai !== "paused" ? "Contatos pausados pela empresa." : null,
  ].filter(Boolean);
  if (!notices.length && !state.requests.length && !message && !busy) return null;
  return <section aria-label="Disponibilidade do Gestor" className="min-w-0 space-y-2 py-2 text-sm tabular-nums wrap-anywhere">
    {notices.length > 0 && <p role="status">{notices.join(" ")} Você pode continuar trabalhando nas esteiras.</p>}
    {state.requests.length > 0 && <details>
      <summary className="cursor-pointer rounded-sm font-medium focus-visible:ring-2 focus-visible:ring-ring">
        Meus pedidos pendentes ({state.requests.length})
      </summary>
      <ul className="space-y-2 pt-2">
        {state.requests.map(row => <li className="flex flex-wrap items-center gap-2" key={row.id}>
          <div>
            <p>{row.offer ?? "Pedido"} · {row.channel === "panel" ? "Painel" : "Slack"} · {when.format(new Date(row.at))} · {row.id.slice(-8)}</p>
            <p className="text-muted-foreground">{reasons[row.reason]}</p>
          </div>
          {row.channel === "panel" && row.reason === "ready" &&
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void resume(row.id)}>Retomar pedido</Button>}
        </li>)}
      </ul>
    </details>}
    {(busy || message) && <p role="status">{busy ? "Conferindo o pedido…" : message}</p>}
  </section>;
}
