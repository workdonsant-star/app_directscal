import { useEffect, useReducer, useState } from "react";
import { ApprovalCenter, PlanOverview } from "@/components/evolution-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Evolution, Plan } from "@/lib/contracts/demo-evolution";
import {
  answerReport,
  blockReason,
  confirmDelivery,
  execute,
  logPlan,
  newPlan,
  periodEvidence,
  proposal,
  reportAgenda,
  steps,
  summarize,
} from "./demo-evolution-model";
import { refreshDemoState } from "./demo-store";
import { Detail, Grid, Picker, saveEvolution, currentManagerAccess } from "./demo-evolution-ui";

const unavailablePeriod = "2026-12-01";
const periods = ["2026-11", "2026-11-09", "2026-11-15", "2026-10", unavailablePeriod];
const zones = ["America/Sao_Paulo", "UTC"];
type Report = Evolution["reports"][number];
function Sources({ records, zone }: Pick<Report, "records" | "zone">) {
  return (
    records.length > 0 && (
      <Grid
        heads={["Fonte", "Data local", "Situação", "Peças", "Registro autorizado"]}
        rows={records.map((r) => [
          r.id,
          new Date(r.at).toLocaleString("pt-BR", { timeZone: zone }),
          r.status,
          r.status === "Confirmado" ? r.units : "—",
          r.note,
        ])}
      />
    )
  );
}
function Reader({ report, accessRevision }: { report: Report; accessRevision?: string }) {
  const [answer, setAnswer] = useState("");
  return (
    <div className="space-y-4">
      <Detail title={report.period + " · " + report.zone + " · " + report.status}>{report.summary}</Detail>
      <Sources records={report.records} zone={report.zone} />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const latest = currentManagerAccess(accessRevision)?.reports.find(
            (r) =>
              r.period === report.period &&
              r.zone === report.zone &&
              r.created === report.created &&
              r.status === "Lido",
          );
          if (!latest) {
            setAnswer("");
            return;
          }
          const question = String(new FormData(e.currentTarget).get("question"));
          setAnswer(answerReport(latest.records, question));
        }}
      >
        <Input
          name="question"
          onChange={() => setAnswer("")}
          required
          aria-label="Pergunta sobre o período"
          placeholder="Quais foram os bloqueios?"
        />
        <Button type="submit" variant="secondary">
          Perguntar
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        Pergunte sobre volume, bloqueios, recorrência, entregas parciais ou rotinas sem resposta. Você também pode digitar o código de uma fonte.
      </p>
      <p role="status" className="text-sm">
        {answer}
      </p>
    </div>
  );
}
export function Reports({ data }: { data: Evolution }) {
  const [period, setPeriod] = useState(periods[0]);
  const [zone, setZone] = useState(zones[0]);
  const records = periodEvidence(period, zone);
  const summary = summarize(records);
  const selected = (r: Report) => r.period === period && r.zone === zone;
  const report = data.reports.find(selected);
  const unavailable = !report && period === unavailablePeriod;
  const [retryVersion, setRetryVersion] = useState("");
  const version = [period, zone, report?.created, report?.status, data.accessRevision].join("/");
  const transitions = {
    send: ["Na fila", "Entregue"],
    uncertain: ["Na fila", "Incerto"],
    confirm: ["Incerto", "Entregue"],
    read: ["Entregue", "Lido"],
  } as const;
  function advance(operation: "queue" | keyof typeof transitions) {
    saveEvolution((s) => {
      if (unavailable || !s.access || s.accessRevision !== data.accessRevision) return {};
      const current = s.reports.find(selected);
      if (!current && operation === "queue")
        return {
          reports: [
            ...s.reports,
            {
              period,
              zone,
              status: "Na fila",
              records,
              summary,
              created: new Date().toISOString(),
            },
          ],
        };
      if (!current || operation === "queue" || current.created !== report?.created) return {};
      const [from, status] = transitions[operation];
      if (current.status !== from) return {};
      return {
        reports: s.reports.map((r) => (r === current ? { ...r, status } : r)),
      };
    });
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Detail title="Resumo gerencial · Marina, gestora">
          {reportAgenda(period, zone)}
        </Detail>
        <Button
          variant="secondary"
          onClick={() => {
            setRetryVersion("");
            const access = !data.access;
            void saveEvolution((s) => {
              if (s.accessRevision !== data.accessRevision || s.access === access) return {};
              return { access, accessRevision: crypto.randomUUID() };
            });
          }}
        >
          {data.access ? "Revogar acesso" : "Restaurar acesso"}
        </Button>
      </div>
      {!data.access ? (
        <p role="alert">Acesso revogado. Entregas, leitura e perguntas suspensas.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Picker
              label="Período"
              options={periods}
              value={period}
              onChange={(v) => {
                refreshDemoState();
                setPeriod(v);
                setRetryVersion("");
              }}
            />
            <Picker
              label="Fuso"
              options={zones}
              value={zone}
              onChange={(v) => {
                refreshDemoState();
                setZone(v);
                setRetryVersion("");
              }}
            />
            {!unavailable && report?.status !== "Lido" && report?.status !== "Incerto" && (
              <Button
                onClick={() => advance(!report ? "queue" : report.status === "Na fila" ? "send" : "read")}
              >
                {!report
                  ? "Agendar resumo"
                  : report.status === "Na fila"
                    ? "Simular entrega"
                    : "Ler como gestora"}
              </Button>
            )}
            {report?.status === "Na fila" && (
              <Button variant="secondary" onClick={() => advance("uncertain")}>
                Simular entrega incerta
              </Button>
            )}
            {report?.status === "Incerto" && (
              <Button onClick={() => advance("confirm")}>Simular confirmação do recebimento</Button>
            )}
            {(report?.status === "Entregue" || report?.status === "Lido") && (
              <Button
                variant="secondary"
                onClick={() => setRetryVersion(version)}
              >
                Tentar novamente
              </Button>
            )}
          </div>
          {report?.status === "Incerto" && (
            <p role="status" className="text-sm">
              Sem confirmação de entrega. Reenvio e leitura pela gestora estão suspensos para evitar
              duplicidade. A simulação confirma a entrega original.
            </p>
          )}
          {retryVersion === version && (
            <p role="status" className="text-sm">
              Entrega já registrada. Nenhuma cópia enviada.
            </p>
          )}
          {report && (
            <p className="text-sm text-muted-foreground">
              Versão de {new Date(report.created).toLocaleString("pt-BR", { timeZone: report.zone })} · {report.status}
            </p>
          )}
          {unavailable ? (
            <p role="status">
              Fonte indisponível. Não foi possível conferir os registros nem agendar o resumo.
            </p>
          ) : report?.status === "Lido" ? (
            <Reader
              key={[period, zone, report.created, data.accessRevision].join("/")}
              report={report}
              accessRevision={data.accessRevision}
            />
          ) : (
            <>
              <Detail title="Prévia da síntese simulada">{report?.summary ?? summary}</Detail>
              <Sources records={report?.records ?? records} zone={zone} />
            </>
          )}
        </>
      )}
    </div>
  );
}
function samePlan(current: Plan, shown: Plan) {
  return current.revision === shown.revision &&
    (shown.revision !== undefined || JSON.stringify(current) === JSON.stringify(shown));
}

function approvalTime(stamp: string) {
  return new Date(stamp).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) + " (Brasília)";
}

export function Approvals({ plan: p }: { plan: Plan }) {
  const [validity, setValidity] = useState("15 minutos");
  const [consulted, setConsulted] = useState<Plan>();
  const memory = consulted && samePlan(p, consulted);
  const ended = p.status === "Cancelado" || p.status === "Concluído";
  const active = p.status === "Ativo";
  const pending = p.receipt && !p.receipt.confirmed;
  const { action, cost } = proposal(p);
  const [notice, setNotice] = useState("");
  const [, refreshTime] = useReducer((tick: number) => tick + 1, 0);
  const until = p.grant?.until;
  const conflict = "O plano mudou em outra aba. Confira a proposta atual antes de continuar.";
  function toggleMemory() {
    const state = refreshDemoState();
    const current = state.evolution?.plan;
    setConsulted(undefined);
    if (state.previewPersonId || !current || !samePlan(current, p)) {
      setNotice(conflict);
      return;
    }
    setNotice("");
    if (!memory && current.access && current.step > 0 && current.status !== "Cancelado") {
      setConsulted(current);
    }
  }
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(refreshTime, Math.max(0, Date.parse(until) - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [until]);
  function commit(update: (current: Plan, now: number) => Plan) {
    setNotice("");
    setConsulted(undefined);
    void saveEvolution(({ plan }) => {
      if (!samePlan(plan, p)) {
        setNotice(conflict);
        return {};
      }
      return { plan: update(plan, Date.now()) };
    }).catch(() => setNotice("Não foi possível confirmar a alteração. Reabra o plano para conferir."));
  }
  function change(event: string, patch: Partial<Plan>) {
    commit((plan, now) => logPlan(plan, event, patch, now));
  }
  function allowOnce() {
    const duration = validity === "5 segundos" ? 5000 : validity === "5 minutos" ? 300000 : 900000;
    const until = new Date(Date.now() + duration).toISOString();
    const limit = cost === 1 ? "1 crédito" : cost + " créditos";
    const event = [
      "Permitida uma vez", action, "Limite de " + limit,
      "Válida até " + approvalTime(until),
    ].join(" · ");
    change(event, { grant: { action: proposal(p).key, until } });
  }
  const reason = blockReason(p, new Date().getTime());
  const authorized = !!p.grant && !reason;
  return (
    <div className="space-y-5">
      <PlanOverview
        offer={p.offer}
        status={p.status}
        step={p.step}
        steps={steps}
        recipient={p.recipient}
        pending={!!pending}
        spent={p.spent}
        budget={p.budget}
        attempts={p.attempts}
        memory={
          p.access && (
            <Button key="memory" variant="secondary" onClick={toggleMemory}>
              Consultar ata
            </Button>
          )
        }
        controls={
          ended ? (
            <Button onClick={() => change("Novo objetivo", { ...newPlan(), access: p.access })}>Novo objetivo</Button>
          ) : (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  change(active ? "Plano interrompido" : "Plano retomado", {
                    status: active ? "Pausado" : "Ativo",
                  })
                }
              >
                {active ? "Interromper" : "Retomar"}
              </Button>
              <Button
                variant="destructive"
                onClick={() => change("Objetivo cancelado", { status: "Cancelado" })}
              >
                Cancelar objetivo
              </Button>
            </>
          )
        }
      >
        {notice && (
          <p role="alert" className="text-sm text-destructive">
            {notice}
          </p>
        )}
        {memory && p.access && p.step > 0 && p.status !== "Cancelado" && (
          <Detail title={"Memória · " + p.offer}>
            {p.offer === "Horizonte Pro"
              ? "Ata 12 · Validar dois roteiros com Copy antes da gravação."
              : "Ata 18 · Confirmar duração da peça antes da edição."}
          </Detail>
        )}
      </PlanOverview>
      {p.receipt && (
        <section className="space-y-3 border-t pt-5">
          <Detail title={pending ? "Entrega sem confirmação" : "Comprovante simulado"}>
            Tentativa {p.receipt.attempt} · {p.receipt.cost} créditos · {p.receipt.id}
          </Detail>
          {pending && !ended && (
            <>
              <p className="text-sm text-muted-foreground">
                O envio pode ter ocorrido. Confira o recebimento com {p.recipient} antes de concluir. A
                confirmação simulada não repete o envio nem consome créditos.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!active || !p.access}
                  onClick={() => commit((plan, now) => confirmDelivery(plan, p.receipt!.id, now))}
                >
                  Simular recebimento do briefing
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    change(p.access ? "Acesso revogado" : "Acesso restaurado", { access: !p.access })
                  }
                >
                  {p.access ? "Revogar acesso" : "Restaurar acesso"}
                </Button>
              </div>
            </>
          )}
        </section>
      )}
      {!ended && !pending && (
        <ApprovalCenter
          proposal={action}
          cost={cost}
          delivery={p.step === 2}
          status={
            authorized && p.grant
              ? "Válida até " + approvalTime(p.grant.until)
              : reason
          }
          fields={
            <>
              <Picker
                label="Oferta"
                options={["Horizonte Pro", "Atlas"] as const}
                value={p.offer}
                onChange={(offer) => change("Contexto alterado · " + offer, { offer, step: 0 })}
              />
              <Picker
                label="Destinatário"
                options={["Marina · Copy", "Rafael · Vídeo"] as const}
                value={p.recipient}
                onChange={(recipient) => change("Destinatário alterado · " + recipient, { recipient })}
              />
              <Picker
                label="Orçamento"
                options={["1 crédito", "5 créditos", "10 créditos"].filter(option => parseInt(option) >= p.spent)}
                value={p.budget === 1 ? "1 crédito" : p.budget + " créditos"}
                onChange={(v) => change("Limite alterado · " + v, { budget: parseInt(v) })}
              />
              {!authorized && (
                <Picker
                  label="Validade"
                  value={validity}
                  options={["15 minutos", "5 minutos", "5 segundos"]}
                  onChange={setValidity}
                />
              )}
            </>
          }
        >
          {authorized && p.step === 2 && (
            <Button variant="secondary" onClick={() => commit((plan, now) => execute(plan, now, true))}>
              Simular perda de confirmação
            </Button>
          )}
          {authorized ? (
            <Button onClick={() => commit((plan, now) => execute(plan, now))}>Executar uma vez</Button>
          ) : (
            <Button
              disabled={!active || !p.access || cost + p.spent > p.budget}
              onClick={allowOnce}
            >
              Permitir uma vez
            </Button>
          )}
          {authorized && (
            <Button variant="outline" onClick={() => change("Autorização revogada · " + action, {})}>
              Revogar autorização
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={!active || !p.access}
            onClick={() => change("Negada · " + action, { status: "Pausado" })}
          >
            Negar
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              change(p.access ? "Acesso revogado" : "Acesso restaurado", {
                access: !p.access,
              })
            }
          >
            {p.access ? "Revogar acesso" : "Restaurar acesso"}
          </Button>
        </ApprovalCenter>
      )}
      {p.history.length > 0 && (
        <Grid
          heads={["Histórico", "Evento"]}
          rows={p.history.map((h) => [approvalTime(h.at), h.event])}
        />
      )}
    </div>
  );
}
