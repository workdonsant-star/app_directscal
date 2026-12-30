"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { DeadlineEffects } from "@/components/operations/project-deadlines";
import { DecisionEntry } from "@/components/decision-entry";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { decisionChange, decisionReceipt, personalDecisions, type DecisionChange, type PersonalDecision, type PersonalDecisions } from "@/lib/contracts/project-decisions";
import type { TeamTask } from "@/lib/contracts/project-team";
import { taskLink } from "@/lib/project-team";

const endpoint = "/api/operations/agents/decisions";
const clock = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const inputStyle = "w-full min-h-20 rounded-md border border-input bg-background p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const actions = { approve: "Aprovar", decline: "Recusar", adjust: "Pedir ajuste" };
const outcomes = { approve: "Aprovada", decline: "Recusada", adjust: "Ajuste solicitado" };
type Answer = keyof typeof actions;
class Failure extends Error {}

async function request(scope: string, signal?: AbortSignal, input?: DecisionChange) {
  const response = await fetch(endpoint, {
    method: input ? "POST" : "GET", cache: "no-store", signal,
    headers: { "X-Agent-Scope": scope, ...(input && { "Content-Type": "application/json" }) },
    body: input && JSON.stringify(input),
  });
  if ([401, 403].includes(response.status)) throw new Failure("Acesso indisponível. Confira a empresa e a sessão.");
  if (response.status === 409) throw new Failure(input?.action === "propose"
    ? "Confira se já há um pedido, se a tarefa mudou ou se falta uma liderança com acesso."
    : "O pedido ou a sessão mudou. Confira a fila antes de decidir.");
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
  return response.json();
}

async function save(scope: string, command: DecisionChange) {
  const receipt = decisionReceipt.parse(await request(scope, undefined, decisionChange.parse(command)));
  window.dispatchEvent(new Event("symbach:project-changed"));
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel("symbach:decisions:" + scope);
    channel.postMessage("changed");
    channel.close();
  }
  return receipt;
}

export function PriorityRequest({ scope, task, close, finish }: {
  scope: string; task: TeamTask; close: () => void; finish: (message: string) => void;
}) {
  const choices = (["Urgente", "Alta", "Normal", "Baixa"] as const)
    .filter(value => value !== task.priority).map(value => ({ value, label: value }));
  const [priority, setPriority] = useState<typeof choices[number]["value"]>();
  const [reason, setReason] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const requestId = useRef("");
  async function send() {
    if (!priority || busy || reason.trim().length < 3) return;
    wait(true);
    warn("");
    if (!requestId.current) requestId.current = crypto.randomUUID();
    try {
      const receipt = await save(scope, { action: "propose", requestId: requestId.current, itemId: task.id,
        version: task.version, boardVersion: task.boardVersion, priority, reason });
      finish(receipt.state === "open" ? "Pedido enviado à liderança. A prioridade foi mantida." : "Confira o desfecho em Sua vez.");
    } catch (cause) {
      warn(cause instanceof Failure ? cause.message : "Não foi possível confirmar o pedido. Tente novamente.");
      wait(false);
    }
  }
  return <Dialog open onOpenChange={value => { if (!value && !busy) close(); }}>
    <DialogContent>
      <DialogTitle>Pedir mudança de prioridade</DialogTitle>
      <DialogDescription className="wrap-anywhere">{task.title} · {task.priority ?? "Sem prioridade definida"} · v{task.version}</DialogDescription>
      <form className="grid gap-4 text-sm" onSubmit={event => { event.preventDefault(); void send(); }}>
        <Select items={choices} value={priority ?? null} disabled={busy} onValueChange={value => {
          requestId.current = "";
          setPriority(value ?? undefined);
        }}>
          <SelectTrigger aria-label="Nova prioridade"><SelectValue placeholder="Nova prioridade" /></SelectTrigger>
          <SelectContent>{choices.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
        </Select>
        <label className="grid gap-2">Motivo do pedido
          <textarea required minLength={3} maxLength={800} className={inputStyle} disabled={busy} value={reason}
            onChange={event => { requestId.current = ""; setReason(event.target.value); }} />
        </label>
        <p className="text-muted-foreground">Confira o vencimento em Sua vez. A prioridade só muda após a aprovação. O prazo continua o mesmo.</p>
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
          <Button type="submit" disabled={busy || !priority || reason.trim().length < 3}>{busy ? "Enviando…" : "Enviar pedido"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

function Respond({ scope, entry, finish }: { scope: string; entry: PersonalDecision; finish: (message: string) => void }) {
  const [answer, choose] = useState<Answer>();
  const [choice, select] = useState<"A" | "B">(entry.action === "mediation" ? entry.proposed : "A");
  const [reason, setReason] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const requestId = useRef("");
  async function send() {
    if (!answer || busy || reason.trim().length < 3) return;
    if (!requestId.current) requestId.current = crypto.randomUUID();
    wait(true);
    warn("");
    try {
      await save(scope, { action: "respond", id: entry.id, version: entry.version, revision: entry.revision,
        answer, reason, requestId: requestId.current,
        ...(entry.action === "mediation" && answer === "approve" && { choice }) });
      finish(entry.canOpen ? "Resposta registrada. Consulte o histórico abaixo." : "Resposta registrada em nome do titular.");
    } catch (cause) {
      wait(false);
      if (cause instanceof Failure) finish(cause.message);
      else warn("Não foi possível confirmar a resposta. Tente novamente.");
    }
  }
  if (!answer) return <div className="mt-3 flex flex-wrap gap-1">
    {(Object.keys(actions) as Answer[]).map(value => <Button key={value} size="sm"
      variant={value === "approve" ? "secondary" : "ghost"} onClick={() => { requestId.current = ""; choose(value); }}>
      {actions[value]}
    </Button>)}
  </div>;
  return <form className="mt-3 grid gap-2" onSubmit={event => { event.preventDefault(); void send(); }}>
    {entry.action === "mediation" && answer === "approve" && <fieldset className="flex flex-wrap gap-x-4">
      <legend className="font-medium">Qual entrega deve vir primeiro?</legend>
      {(["A", "B"] as const).map(option => <label key={option} className="flex min-h-10 items-center gap-2">
        <input type="radio" name="priorityChoice" value={option} disabled={busy} checked={choice === option}
          className="size-4 accent-primary focus-visible:ring-2 focus-visible:ring-ring"
          onChange={() => { requestId.current = ""; select(option); }} />
        Opção {option}
      </label>)}
    </fieldset>}
    <label className="grid gap-1.5">{entry.action === "copy" && answer !== "approve"
      ? "Motivo e critério pendente" : answer === "adjust" ? "O que precisa de ajuste?" : "Motivo da decisão"}
      <textarea autoFocus required minLength={3} maxLength={800} className={inputStyle} disabled={busy} value={reason}
        onChange={event => { requestId.current = ""; setReason(event.target.value); }} />
    </label>
    <p className="text-xs text-muted-foreground">{entry.action === "mediation"
      ? "O grupo verá apenas o resultado. A justificativa fica em Sua vez." : "A justificativa ficará na tarefa."} {entry.action === "mediation"
      ? answer === "approve" ? "A opção " + choice + " terá prioridade." : "A prioridade atual será mantida."
      : entry.action === "copy"
      ? answer === "approve" ? "A aprovação vale apenas para este arquivo." : "A peça voltará ao autor para uma nova entrega."
      : entry.action === "substitute" ? answer === "approve"
        ? "Apenas " + entry.proposed + " poderá assumir esta versão da tarefa." : "O responsável atual será mantido."
      : entry.action === "deadline" ? answer === "approve"
        ? "Aprovar altera o prazo e recalcula a fila." : "O prazo e a fila ficam mantidos."
      : answer === "approve"
      ? "Aprovar aplica a prioridade " + entry.proposed + " à versão " + entry.version + "." : "A prioridade atual será mantida."}</p>
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="ghost" disabled={busy} onClick={() => { choose(undefined); warn(""); }}>Voltar</Button>
      <Button type="submit" disabled={busy || reason.trim().length < 3}>{busy ? "Salvando…" : actions[answer]}</Button>
    </div>
  </form>;
}

const deliveryLabels = {
  waiting: "Aguardando a aprovação das outras peças da leva.",
  sent: "Edição recebida em Vídeo.",
  changed: "A versão mudou. Confira a tarefa antes de pedir nova revisão.",
  date: "Defina um prazo futuro e envie a nova versão para revisão.",
  editor: "Sem editor disponível para este formato. Confira a indicação e a fila em Vídeo.",
  setup: "Confira a esteira Vídeo, os campos e as etapas de edição e conclusão.",
  dependency: "Aguardando a liberação de uma dependência.",
  returned: "Devolvida para ajuste da copy. Envie uma nova versão para revisão.",
  completed: "Edição concluída em Vídeo.",
};

function DeliveryStatus({ scope, entry, finish, canWrite }: {
  scope: string; entry: Extract<PersonalDecision, { action: "copy" }>; finish: (message: string) => void; canWrite: boolean;
}) {
  const [saving, wait] = useState(false);
  const { delivery, canRetry } = entry.evidence;
  if (!delivery) return null;
  async function retry() {
    if (saving) return;
    wait(true);
    try {
      await save(scope, { action: "retryEdit", id: entry.id, requestId: crypto.randomUUID() });
      finish("Conferência realizada. Consulte a situação da edição no histórico.");
    } catch (cause) {
      finish(cause instanceof Failure ? cause.message : "Falha ao verificar a edição. Tente novamente.");
    } finally { wait(false); }
  }
  return <div className="mt-2 space-y-2">
    <p>{deliveryLabels[delivery]}</p>
    {canWrite && canRetry && ["dependency", "editor", "setup", "waiting", "date"].includes(delivery) &&
      <Button size="sm" variant="secondary" disabled={saving} onClick={retry}>
        {saving ? "Conferindo…" : "Verificar envio para Vídeo"}
      </Button>}
  </div>;
}

type Capacity = PersonalDecisions["capacity"][number];
type CapacityResolution = Extract<DecisionChange, { action: "capacity" }>["resolution"];

function LoadFacts({ facts }: { facts: Extract<Capacity, { category: "overload" }>["facts"] }) {
  const date = (day: string) => day.split("-").reverse().join("/");
  return <div className="mt-2 space-y-2">
    <p><strong>Relato</strong> · A pessoa informou sobrecarga.</p>
    <div>
      <p className="font-medium">Fatos da esteira</p>
      <dl className="grid gap-0.5">
        {([["Em aberto", facts.total], ["Vencem hoje", facts.today], ["Venceram em dias anteriores", facts.late],
          ["Com prazos no mesmo dia", facts.concurrent], ["Com bloqueio", facts.blocked]] as const).map(([label, value]) =>
          <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
    <p>De {date(facts.start)} a {date(facts.end)} houve {facts.completed} {facts.completed === 1 ? "conclusão" : "conclusões"}.
      {" "}{facts.sample ? "No prazo, " + facts.onTime + " de " + facts.sample + " com data definida." : "Sem entregas com prazo para comparar."}</p>
    <p className="text-xs text-muted-foreground">O recorte considera a última conclusão por tarefa e exclui itens arquivados.
      As contagens podem se sobrepor e não medem esforço nem trabalho fora da esteira.</p>
    <p><strong>Hipótese</strong> · {facts.concurrent ? "Prazos concentrados podem dificultar a entrega."
      : facts.blocked ? "Pendências podem estar reduzindo o tempo de execução." : "O esforço necessário pode ter mudado. Confirme com a pessoa."}</p>
    <p><strong>Alternativas</strong> · Combine o que vem primeiro ou negocie um novo prazo.
      {facts.blocked > 0 && " Confira também o que falta para liberar a fila."}</p>
  </div>;
}

function CapacityCard({ scope, entry, canWrite, finish }: {
  scope: string; entry: Capacity; canWrite: boolean; finish: (message: string) => void;
}) {
  const [confirm, ask] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const ids = useRef<Partial<Record<CapacityResolution, string>>>({});
  async function resolve(resolution: CapacityResolution) {
    if (!canWrite || busy) return;
    wait(true);
    warn("");
    const requestId = ids.current[resolution] ??= crypto.randomUUID();
    try {
      await save(scope, { action: "capacity", resolution, id: entry.id, requestId,
        ...(entry.category === "free" && { reference: entry.reference }) });
      finish(resolution === "assign" ? "Tarefa atribuída a " + entry.person + "." :
        resolution === "dismiss" ? "Sugestão dispensada." : "Leitura confirmada. A fila foi mantida.");
    } catch (cause) {
      wait(false);
      if (cause instanceof Failure) finish(cause.message);
      else warn("Não foi possível confirmar a decisão. Tente novamente.");
    }
  }
  const title = entry.category === "free" ? "Disponibilidade" : "Sobrecarga";
  return <article aria-label={title + " · " + entry.person}>
    <DecisionEntry author={entry.person} createdAt={entry.at} className="bg-card wrap-anywhere"
      avatar={<span aria-hidden className="w-6 text-center font-semibold">{entry.person.slice(0, 1)}</span>}>
      <h3 className="mt-1 font-semibold">{title} · {entry.pipeline}</h3>
      {entry.category === "free" ? <div className="mt-2 space-y-1">
        <p className="font-medium">{entry.offer.title}</p>
        <p>Prazo {entry.offer.deadline.split("-").reverse().join("/")}</p>
        <p>Fila livre e {entry.offer.matching} {entry.offer.matching === 1 ? "entrega anterior" : "entregas anteriores"} do mesmo tipo para a oferta.</p>
        <p className="text-muted-foreground">{confirm ? "Atribuir esta tarefa a " + entry.person + "?" : "A tarefa continua sem responsável até sua confirmação."}</p>
      </div> : <LoadFacts facts={entry.facts} />}
      {error && <p role="alert" className="mt-2">{error}</p>}
      {canWrite ? <div className="mt-3 flex flex-wrap gap-1">
        {entry.category === "overload" ?
          <Button disabled={busy} variant="secondary" onClick={() => resolve("reviewed")}>Confirmar leitura</Button> :
          <>
            <Button variant="secondary" disabled={busy} onClick={() => confirm ? resolve("assign") : ask(true)}>
              {confirm ? "Confirmar atribuição" : "Atribuir"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => confirm ? ask(false) : resolve("dismiss")}>
              {confirm ? "Voltar" : "Dispensar"}
            </Button>
          </>}
      </div> : <p className="mt-2">As decisões estão pausadas para esta empresa.</p>}
    </DecisionEntry>
  </article>;
}

export function PersonalQueue({ scope, close }: { scope: string; close: () => void }) {
  const [data, setData] = useState<PersonalDecisions>();
  const [error, warn] = useState("");
  const [message, notify] = useState("");
  const [revision, reload] = useState(0);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let pending: AbortController | undefined;
    function load() {
      pending?.abort();
      if (document.hidden) return;
      pending = new AbortController();
      const { signal } = pending;
      request(scope, signal).then(value => {
        if (signal.aborted) return;
        setData(personalDecisions.parse(value));
        warn("");
      }).catch(cause => {
        if (signal.aborted) return;
        setData(undefined);
        warn(cause instanceof Failure ? cause.message : "Não foi possível consultar suas decisões.");
      });
    }
    load();
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("symbach:decisions:" + scope) : null;
    channel?.addEventListener("message", load);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    const timer = window.setInterval(load, 8000);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      channel?.close();
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [scope, revision]);
  function finish(text: string) {
    notify(text);
    reload(n => n + 1);
    status.current?.focus();
  }
  const pending = data?.entries.filter(entry => entry.mine && entry.state === "open");
  const history = data?.entries.filter(entry => !entry.mine || entry.state !== "open");
  function row(entry: PersonalDecision) {
    const outcome = entry.outcome;
    const href = taskLink({ id: entry.itemId, pipelineId: entry.pipelineId }) + (outcome ? "&comentario=" + outcome.commentId : "");
    return <article key={entry.id + entry.revision} aria-label={entry.title}>
      <DecisionEntry author={entry.requester} createdAt={entry.createdAt} className="bg-card wrap-anywhere"
        avatar={<span aria-hidden className="w-6 text-center font-semibold">{entry.requester.slice(0, 1)}</span>}>
        <h3 className="mt-1 font-semibold">{entry.action === "copy" ? "Revisar copy · versão " + entry.evidence.round
          : entry.action === "mediation" ? "Disputa de prioridade"
          : entry.action === "substitute" ? "Substituir " + entry.requester + " por " + entry.proposed
          : entry.action === "deadline" ? "Prazo " + entry.original.split("-").reverse().join("/") + " → " + entry.proposed.split("-").reverse().join("/")
          : "Prioridade " + (entry.original ?? "não definida") + " → " + entry.proposed}</h3>
        {entry.action === "copy" && entry.canOpen && <a download
          href={"/api/operations/attachments?itemId=" + entry.itemId + "&id=" + entry.evidence.attachmentId}
          className="mt-2 inline-block rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Baixar {entry.evidence.filename}
        </a>}
        <p className="mt-2">{entry.reason}</p>
        {entry.action === "mediation" && <div className="mt-2 space-y-1 text-sm tabular-nums">
          {(["A", "B"] as const).map(option => {
            const deadline = option === "A" ? entry.evidence.firstDue : entry.evidence.secondDue;
            const subject = option === "A" ? entry.evidence.firstTitle || entry.evidence.first : entry.evidence.secondTitle || entry.evidence.second;
            return <p key={option}>{option} · {option === "A" ? entry.requester : entry.evidence.secondLeader} · {subject} · {deadline
              ? "prazo " + deadline.split("-").reverse().join("/") : "sem prazo"}</p>;
          })}
          <p className="font-medium">{!entry.evidence.winner ? "Sugestão do Gestor · " + entry.proposed
            : entry.evidence.winner === "keep" ? "Ordem mantida" : "Prioridade definida · " + entry.evidence.winner}</p>
        </div>}
        {entry.action === "substitute" && <dl className="mt-2 grid gap-1 text-sm tabular-nums">
          <div><dt className="inline font-medium">Entregas semelhantes</dt> <dd className="inline">{entry.evidence.matching}</dd></div>
          <div><dt className="inline font-medium">Disponibilidade</dt> <dd className="inline">Sem conflito em {entry.evidence.deadline.split("-").reverse().join("/")}</dd></div>
          <div><dt className="inline font-medium">Fila na esteira</dt> <dd className="inline">{entry.evidence.open} → {entry.evidence.open + 1} em aberto.
            {" "}{entry.evidence.dueFirst} com vencimento anterior.</dd></div>
        </dl>}
        {entry.action === "deadline" && <>
          <p className="mt-2 text-xs text-muted-foreground">Prazo original {entry.evidence.original.split("-").reverse().join("/")} · {entry.evidence.timeZone}</p>
          <DeadlineEffects effects={entry.evidence.effects} />
        </>}
        {entry.canOpen ? <Link href={href} prefetch={false} onNavigate={close}
          className="mt-2 inline-block rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          {entry.title} · {entry.action === "copy" && "tarefa "}v{entry.version} <ArrowUpRight className="inline size-3" aria-hidden />
        </Link> : <p className="mt-2">{entry.title} · v{entry.version}</p>}
        {entry.delegation && <p className="mt-2 text-xs text-muted-foreground">
          {entry.holder} em nome de {entry.delegation.holder} · {clock.format(new Date(entry.delegation.startsAt))} a{" "}
          {clock.format(new Date(entry.delegation.endsAt))} (Brasília)
        </p>}
        <p className="mt-1 text-xs text-muted-foreground">Referência {entry.id.slice(-12)} · {entry.evidence.stage} · {entry.evidence.deadline
          ? "Prazo " + entry.evidence.deadline.split("-").reverse().join("/") : "Sem prazo"}</p>
        {outcome ? <div className="mt-3 space-y-1">
          <p className="font-medium">{outcomes[outcome.answer]} por {outcome.author}</p>
          {entry.action === "copy" && <DeliveryStatus scope={scope} entry={entry} canWrite={!!data?.canWrite} finish={finish} />}
          <p>{entry.action === "copy" && outcome.answer !== "approve" && "Critério pendente · "}{outcome.reason}</p>
          <p className="text-xs text-muted-foreground">{clock.format(new Date(outcome.at))} · {outcome.channel === "panel" ? "Painel" : "Slack"}</p>
        </div> : entry.state !== "open" ?
          <p className="mt-2">{entry.state === "expired" ? "Prazo encerrado." : "A tarefa ou o acesso mudou."} É preciso um novo pedido.</p> :
          <>
            <p className="mt-2 text-muted-foreground">{entry.impact}</p>
            <p className="mt-2 text-xs">Decisão de {entry.holder} até {clock.format(new Date(entry.expiresAt))} (Brasília)</p>
            {entry.mine && (data?.canWrite ? <Respond scope={scope} entry={entry} finish={finish} /> :
              <p className="mt-2">As decisões estão pausadas para esta empresa.</p>)}
          </>}
      </DecisionEntry>
    </article>;
  }
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[88svh] max-w-xl grid-rows-[auto_minmax(0,1fr)] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <DialogTitle>Sua vez</DialogTitle>
          <DialogDescription>Decisões de todas as suas esteiras.</DialogDescription>
        </div>
        <Button variant="ghost" size="icon" aria-label="Fechar" onClick={close}><X /></Button>
      </div>
      <div className="min-w-0 space-y-3 overflow-y-auto overscroll-contain p-1 text-sm tabular-nums">
        <p ref={status} role="status" tabIndex={-1} className="outline-none empty:hidden">{message}</p>
        {error ? <div className="space-y-3" role="alert"><p>{error}</p>
          <Button variant="secondary" onClick={() => { warn(""); reload(n => n + 1); }}>Tentar novamente</Button>
        </div> : !data ? <p>Consultando decisões…</p> : <>
          <section aria-label="Aguardando você" className="space-y-3">
            {data.capacity.map(entry => <CapacityCard key={entry.id + (entry.category === "free" ? entry.reference : "")}
              scope={scope} entry={entry} canWrite={data.canWrite} finish={finish} />)}
            {pending?.map(row)}
            {!pending?.length && !data.capacity.length && <p>Nenhuma decisão pendente.</p>}
          </section>
          {!!history?.length && <details>
            <summary className="cursor-pointer rounded-sm py-2 font-medium focus-visible:ring-2 focus-visible:ring-ring">
              Pedidos enviados e histórico ({history.length})
            </summary>
            <div className="space-y-3 pt-1">{history.map(row)}</div>
          </details>}
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}
