"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Decision } from "@/components/operations/project-plan";
import { ReportAction } from "@/components/operations/project-report-action";
import { activityAgents, activityBasis, activityKinds, activityPage, activityQuery, activityResults, pendingActions,
  type ActivityEvent, type ActivityPage, type ActivityQuery } from "@/lib/contracts/project-activity";
import { taskLink } from "@/lib/project-team";

const categories = { execution: "Execução", human: "Decisão humana", suggestion: "Sugestão" };
const channels = { system: "Symbach", panel: "Painel", slack: "Slack" };
const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const reasons = {
  batch: "O pedido autorizou a criação das peças e a escolha de responsável.",
  assignment: "A distribuição considerou as indicações, a experiência e a fila no momento do pedido.",
  priority: "A mudança de prioridade exige uma decisão da liderança.",
  copy: "A versão enviada para revisão precisa de aprovação humana antes da edição.",
  deadline: "A análise considera o compromisso anterior e as tarefas que dependem dele.",
  substitute: "Uma troca de responsável exige confirmação da liderança.",
  mediation: "Duas prioridades disputaram a mesma capacidade no mesmo horário.",
  handoff: "A revisão aprovada liberou o material para a pessoa responsável pela edição.",
  editing: "A pessoa responsável respondeu sobre a versão recebida para edição.",
  progress: "O relato foi associado a uma tarefa sob responsabilidade da pessoa que o enviou.",
  contact: "O dono alterou o acompanhamento desta tarefa.",
  routine: "O ciclo segue a versão do acordo de rotina em vigor na abertura.",
};
const all = "all";
const agents = [{ value: all, label: "Todos os agentes" },
  ...Object.entries(activityAgents).map(([value, label]) => ({ value, label }))];

function Filters({ query, boards, apply }: {
  query: ActivityQuery; boards: ActivityPage["pipelines"]; apply: (query: ActivityQuery) => void;
}) {
  const [draft, set] = useState(query);
  const options = [{ value: all, label: "Todas as esteiras" }, ...boards.map(b => ({ value: b.id, label: b.title }))];
  return <form aria-label="Filtros de atividade" className="grid min-w-0 gap-3 text-sm sm:grid-cols-2 xl:grid-cols-[1fr_10rem_1fr_1fr_auto]"
    onSubmit={event => {
      event.preventDefault();
      const normalized = Object.fromEntries(Object.entries(draft).filter(([, value]) => String(value ?? "").trim()));
      const result = activityQuery.safeParse({ ...normalized, page: 1 });
      if (result.success) apply(result.data);
    }}>
    <div className="grid min-w-0 gap-1">Agente
      <Select items={agents} value={draft.agent ?? all} onValueChange={value =>
        set({ ...draft, agent: value === "projetos" || value === "rotinas" ? value : undefined })}>
        <SelectTrigger aria-label="Agente"><SelectValue className="truncate" /></SelectTrigger>
        <SelectContent>{agents.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <label className="grid min-w-0 gap-1">Data
      <Input type="date" value={draft.date ?? ""} onChange={e => set({ ...draft, date: e.target.value })} />
    </label>
    <div className="grid min-w-0 gap-1">Esteira
      <Select items={options} value={draft.pipelineId ?? all}
        onValueChange={value => set({ ...draft, pipelineId: value && value !== all ? value : undefined })}>
        <SelectTrigger aria-label="Esteira"><SelectValue className="truncate" /></SelectTrigger>
        <SelectContent>{options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <label className="grid min-w-0 gap-1">Tarefa
      <Input type="search" maxLength={200} placeholder="Nome ou identificador" value={draft.q ?? ""}
        onChange={e => set({ ...draft, q: e.target.value })} />
    </label>
    <div className="flex items-end gap-2">
      <Button size="sm" type="submit">Filtrar</Button>
      <Button size="sm" variant="ghost" type="button" onClick={() => { set({ page: 1 }); apply({ page: 1 }); }}>Limpar</Button>
    </div>
  </form>;
}

function EventRow({ scope, event, remember }: { scope: string; event: ActivityEvent; remember?: (id: string) => void }) {
  const [expanded, show] = useState(false);
  const href = event.pipelineId ? taskLink({ pipelineId: event.pipelineId, id: event.itemId }) :
    "/action-points?diagnostico=" + event.diagnostic;
  return <li className="flex min-w-0 items-start gap-2 rounded-lg bg-card p-4 text-sm wrap-anywhere">
    <div className="min-w-0 flex-1 space-y-1">
      <p className="text-xs text-muted-foreground">
        <time dateTime={event.at}>{when.format(new Date(event.at))}</time> · {activityAgents[event.agent]} · {channels[event.channel]}
      </p>
      <p className="font-medium">{categories[event.category]} · {activityKinds[event.kind]}</p>
      {remember && <Link href={href} id={"source-" + event.actionId} prefetch={false} onNavigate={() => remember(event.actionId)}
        className="inline-flex max-w-full items-center gap-1 rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0">{event.pipeline && event.pipeline + " / "}{event.title}</span><ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      </Link>}
      <p>{activityResults[event.outcome]} · {event.pending ? pendingActions[event.pending] : "Sem pendência registrada"}</p>
      <Button size="sm" className="h-auto max-w-full p-0 py-1 text-xs whitespace-normal text-foreground underline"
        variant="link" aria-expanded={expanded} onClick={() => show(!expanded)}>Por que tomei essa decisão?</Button>
      {expanded && <div className="space-y-1 text-xs">
        <p>Versão {event.version} · {reasons[event.kind]}</p>
        {event.basis && <p>{activityBasis[event.basis]}</p>}
        {event.details && <Decision id={event.actionId} scope={scope} />}
      </div>}
    </div>
    <ReportAction scope={scope} agent={event.agent} at={event.at} title={event.title} target={event} />
  </li>;
}

class AccessFailure extends Error {}
type ReturnPoint = { scope: string; query: ActivityQuery; top: number; id: string };

export function AgentActivity({ scope, itemId }: { scope: string; itemId?: string }) {
  const [query, change] = useState<ActivityQuery>({ page: 1, ...(itemId && { itemId }) });
  const [data, set] = useState<ActivityPage>();
  const [failure, fail] = useState("");
  const [attempt, retry] = useState(0);
  const origin = useRef<ReturnPoint | null>(null);
  const section = useRef<HTMLElement>(null);
  function apply(next: ActivityQuery) {
    origin.current = null;
    set(undefined);
    fail("");
    change(next);
    if (!itemId) section.current?.scrollIntoView({ block: "nearest" });
  }
  function remember(id: string) {
    const top = section.current?.closest("main")?.scrollTop ?? 0;
    origin.current = { scope, query, top, id };
    history.replaceState({ ...history.state, activityReturn: origin.current }, "");
  }
  useEffect(() => {
    if (itemId) return;
    const state = history.state?.activityReturn;
    if (state?.scope !== scope || !activityQuery.safeParse(state.query).success) return;
    origin.current = state;
    const frame = requestAnimationFrame(() => change(state.query));
    return () => cancelAnimationFrame(frame);
  }, [scope, itemId]);
  useEffect(() => {
    if (!data || !origin.current || JSON.stringify(origin.current.query) !== JSON.stringify(query)) return;
    const point = origin.current;
    const frame = requestAnimationFrame(() => {
      const source = document.getElementById("source-" + point.id);
      section.current?.closest("main")?.scrollTo(0, point.top);
      source?.focus({ preventScroll: true });
      source?.scrollIntoView({ block: "nearest" });
      origin.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [data, query]);
  useEffect(() => {
    let active: AbortController | undefined;
    async function read() {
      if (document.hidden || active) return;
      const controller = active = new AbortController();
      const { signal } = controller;
      const timeout = window.setTimeout(() => controller.abort("timeout"), 15000);
      try {
        const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
        const response = await fetch("/api/operations/agents/activity?" + params,
          { headers: { "X-Agent-Scope": scope }, cache: "no-store", signal });
        if ([401, 403, 409].includes(response.status)) throw new AccessFailure();
        if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
        const parsed = activityPage.parse(await response.json());
        if (signal.aborted) return;
        set(parsed);
        fail("");
      } catch (error) {
        if (signal.aborted && signal.reason !== "timeout") return;
        set(undefined);
        fail(error instanceof AccessFailure ? "Acesso indisponível. Confira a sessão e a esteira." : "Não foi possível carregar a atividade.");
      } finally {
        clearTimeout(timeout);
        active = undefined;
      }
    }
    void read();
    const interval = window.setInterval(read, 8000);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    window.addEventListener("pageshow", read);
    return () => {
      active?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
      window.removeEventListener("pageshow", read);
    };
  }, [scope, query, attempt]);
  return <section ref={section} aria-label={itemId ? "Ações na tarefa" : "Histórico dos agentes"} className="min-w-0 space-y-4 py-2 text-sm tabular-nums">
    {failure ? <div role="alert" className="space-y-2">
      <p>{failure}</p>
      <Button variant="secondary" size="sm" onClick={() => { fail(""); retry(n => n + 1); }}>Tentar novamente</Button>
      {!itemId && <Button variant="ghost" size="sm" onClick={() => apply({ page: 1 })}>Limpar filtros</Button>}
    </div> : !data ? <p role="status">Carregando atividade…</p> : <>
      {!itemId && <Filters key={JSON.stringify(query)} query={query} boards={data.pipelines} apply={apply} />}
      <p role="status">{data.total ? data.total + (data.total === 1 ? " registro" : " registros") :
        itemId ? "Nenhuma ação de agente nesta tarefa." : data.hasEvents ? "Nenhum resultado para estes filtros." : "Ainda não há atividade dos agentes."}</p>
      <ol className="space-y-2">{data.entries.map(event =>
        <EventRow key={event.actionId} event={event} scope={scope} remember={itemId ? undefined : remember} />)}</ol>
      {(query.page > 1 || data.total > 20) && <nav aria-label="Páginas de atividade" className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={query.page === 1} onClick={() => apply({ ...query, page: query.page - 1 })}>Anterior</Button>
        Página {query.page}
        <Button variant="secondary" size="sm" disabled={query.page * 20 >= data.total} onClick={() => apply({ ...query, page: query.page + 1 })}>Próxima</Button>
      </nav>}
    </>}
  </section>;
}
