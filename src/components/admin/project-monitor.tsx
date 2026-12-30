"use client";

import { useState } from "react";
import { ProjectPilotSettings } from "@/components/operations/project-pilot";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { monitorSnapshot, type MonitorSnapshot, type MonitorChange } from "@/lib/contracts/slack-delivery-page";

const reasons = {
  exposure: "Exposição de dados",
  write: "Alteração indevida",
  recipient: "Envio à pessoa errada",
  duplicate: "Duplicação de efeito",
  approval: "Aprovação indevida",
};
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
function metrics(state: MonitorSnapshot) {
  const age = state.oldestSeconds;
  return [
    ["Na fila do Slack", state.queued],
    ["Espera mais longa", age === null ? "Fila vazia" : age < 60 ? age + " s" : Math.floor(age / 60) + " min"],
    ["Em processamento", state.inFlight + " de 4"],
    ["Reservas vencidas", state.stuck],
    ["Tentativas", state.attempts],
    ["Última atualização de entrega", state.lastProcessing ? date.format(new Date(state.lastProcessing)) : "Sem registro"],
    ["Falhas", state.failures],
    ["Entregas incertas", state.uncertain],
    ["Eventos repetidos", state.replays],
    ["Incidentes de duplicação", state.duplicates],
    ["Correções de vínculo", state.corrections],
    ["Reportes em aberto", state.openCases],
    ["Pedidos sem desfecho", state.unresolved],
  ] as const;
}

export function ProjectMonitor({ companyId }: { companyId: string }) {
  const [state, setState] = useState<MonitorSnapshot>();
  const [pending, setPending] = useState(false);
  const [pilotKey, reloadPilot] = useState(0);
  const [confirming, confirm] = useState(false);
  const [reason, choose] = useState<keyof typeof reasons>();
  const [error, setError] = useState("");
  const active = state?.event && state.event !== "release" ? state.event : null;
  const endpoint = "/api/admin/companies/" + encodeURIComponent(companyId) + "/slack-deliveries";

  async function run(change?: MonitorChange) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint + (change ? "" : "?monitor=1"), {
        cache: "no-store", signal: AbortSignal.timeout(15000),
        ...(change ? { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) } : {}),
      });
      if (!response.ok) {
        setState(undefined);
        setError(response.status === 409 ? "O incidente mudou ou há reservas em andamento. Consulte os indicadores novamente." :
          response.status === 403 || response.status === 401 ? "Você não tem acesso ao monitoramento." :
            "Não foi possível confirmar o estado. Consulte os indicadores novamente.");
        return;
      }
      setState(monitorSnapshot.parse(await response.json()));
    } catch {
      setState(undefined);
      setError("Não foi possível confirmar o estado. Consulte os indicadores novamente.");
    } finally {
      if (change) reloadPilot(key => key + 1);
      setPending(false);
      confirm(false);
      choose(undefined);
    }
  }

  return <div className="min-w-0 space-y-6 pt-6">
    <section className="space-y-4 rounded-lg bg-card p-5 text-sm" aria-label="Monitoramento da empresa" aria-busy={pending}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-ui-section">Fila e incidentes</h2>
          <p className="text-muted-foreground">Entregas do Slack e pedidos do Gestor desta empresa. Horários de Brasília.</p>
        </div>
        <Button variant="secondary" disabled={pending} onClick={() => void run()}>
          {pending ? "Verificando…" : state ? "Atualizar indicadores" : "Consultar indicadores"}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {state && <>
        <p role="status">{active ? "Interrupção em vigor. " + reasons[active] + "." :
          state.event === "release" ? "Incidente encerrado. Confira as permissões do Gestor." : "Nenhum incidente em andamento."}
          {state.changedAt && <span className="tabular-nums"> {date.format(new Date(state.changedAt))}</span>}
        </p>
        <dl className="grid grid-cols-2 gap-4 wrap-anywhere sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
          {metrics(state).map(([label, value]) => <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>)}
        </dl>
        {state.uncertain > 0 && <p>Confira as entregas incertas na conversa de origem. Não reenvie.</p>}
        <Button variant="secondary" disabled={pending} onClick={() => confirm(true)}>
          {active ? "Revisar interrupção" : "Interromper operação"}
        </Button>
        <Dialog open={confirming} onOpenChange={open => { if (!pending) { confirm(open); choose(undefined); } }}>
          <DialogContent>
            <DialogTitle>{active ? "Encerrar o incidente?" : "Interromper o Gestor e a fila do Slack?"}</DialogTitle>
            <DialogDescription>{active ?
              "Confirme a correção da causa e a conferência das entregas. A fila desta empresa voltará a processar. As permissões do Gestor precisam ser concedidas novamente." :
              "A DirectScal retirará as permissões do Gestor e suspenderá novos envios desta empresa. As esteiras, os recibos e os bloqueios do dono serão preservados."}</DialogDescription>
            {!active && <fieldset disabled={pending}>
              <legend className="mb-2 text-sm font-medium">Motivo da interrupção</legend>
              {(Object.keys(reasons) as (keyof typeof reasons)[]).map(key => <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="incident" checked={reason === key} onChange={() => choose(key)}
                  className="size-4 accent-primary focus-visible:ring-2 focus-visible:ring-ring" />
                {reasons[key]}
              </label>)}
            </fieldset>}
            <DialogFooter>
              <Button variant="secondary" disabled={pending} onClick={() => { confirm(false); choose(undefined); }}>Cancelar</Button>
              <Button disabled={pending || (!reason && !active)} onClick={() => {
                const event = active ? "release" : reason;
                if (event) void run({ event, revision: state.revision });
              }}>{active ? "Fila conferida, encerrar" : "Confirmar interrupção"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>}
    </section>
    <ProjectPilotSettings key={pilotKey} companyId={companyId} />
  </div>;
}
