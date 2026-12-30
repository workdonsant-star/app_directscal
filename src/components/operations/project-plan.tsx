"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportAction } from "@/components/operations/project-report-action";
import { selection } from "@/lib/contracts/project-distribution";
import type { OrderReceipt } from "@/lib/contracts/project-order";
import type { ProjectPortfolio } from "@/lib/contracts/project-work";
import { completionPlan } from "@/lib/project-plan";
import { z } from "zod";

const clock = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const date = (value: string) => value.split("-").reverse().join("/");
const linkStyle = "inline-flex max-w-full items-center gap-1 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring";
type Navigate = { navigate: () => void };

function Source({ item, navigate }: Navigate & { item: { title: string; href: string } }) {
  return (
    <Link className={linkStyle} href={item.href} onNavigate={navigate}>
      <span className="min-w-0 [overflow-wrap:anywhere]">{item.title}</span>
      <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

function OfferPlan({ work, navigate }: Navigate & { work: ProjectPortfolio["offers"][number] }) {
  const { steps, estimate } = completionPlan(work.tasks);
  const { offer, commitments, progress } = work;
  const insufficient = steps.some(({ task }) => task.forecast.reason === "insufficient_history");
  return (
    <div className="space-y-3 pb-2 [overflow-wrap:anywhere]">
      <div>
        <p>{offer.assignee && offer.assignee + " · "}{offer.deadline ? "Prazo da oferta em " + date(offer.deadline) : "Sem prazo para a oferta"}</p>
        {!!progress.pieces && <p>{progress.completed} de {progress.pieces} peças concluídas</p>}
        {!steps.length ? <p>{work.tasks.length ? "Todas as tarefas visíveis estão concluídas." : "Quais entregas faltam para esta oferta?"}</p>
          : <p>{estimate ? "Previsão de conclusão em " + clock.format(new Date(estimate)) : "Ainda não há previsão para a conclusão."}</p>}
        {insufficient && <p className="mt-1 text-xs text-muted-foreground">Algumas etapas ainda não têm histórico suficiente para uma previsão.</p>}
        {commitments.map(c => <p key={c.id}>Combinado · {c.title} · {c.deadline ? date(c.deadline) : "Sem data"}</p>)}
      </div>
      <ol className="space-y-3">
        {steps.map(({ task, waiting, question, level }, index) => (
          <li key={task.id} className="space-y-0.5">
            {level !== steps[index - 1]?.level && <h4 className="pb-1 font-semibold">
              {level === null ? "Revisar dependências circulares" : level === 1 ? "Sem dependências em aberto" : "Sequência " + level}
            </h4>}
            <Source item={task} navigate={navigate} />
            <p className="text-xs text-muted-foreground">{task.pipeline} · {task.stage} · {task.assignee ?? "Sem responsável visível"}</p>
            {task.deadline && <p>Prazo combinado · {date(task.deadline)} {task.dueTime}</p>}
            {!!waiting.length && <p>Depende de {waiting.map(dep => dep.title).join(", ")}</p>}
            {task.forecast.reason !== "insufficient_history" &&
              <p className="text-xs text-muted-foreground">{task.forecast.at ? "Previsão · " + clock.format(new Date(task.forecast.at))
                : waiting.length ? "Previsão pendente." : task.forecast.explanation}</p>}
            {question && <p className="font-medium">{question}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ProjectPlan({ plan, navigate }: Navigate & { plan: ProjectPortfolio }) {
  return (
    <section aria-label="Plano de conclusão" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-1 py-3 tabular-nums [scrollbar-width:thin]">
      <h3 className="font-semibold">Plano de conclusão</h3>
      <p className="text-xs text-muted-foreground">Consulta em {clock.format(new Date(plan.readAt))} · Brasília</p>
      {!plan.offers.length && <p>Qual oferta vamos planejar? Ainda não há ofertas nas esteiras disponíveis.</p>}
      {plan.offers.map((work, index) => (
        <details key={work.offer.id} open={index === 0}>
          <summary className="cursor-pointer rounded-sm py-2 font-semibold [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring">
            {work.offer.title} · {work.offer.pipeline}{work.offer.code && " · " + work.offer.code}
          </summary>
          <OfferPlan work={work} navigate={navigate} />
        </details>
      ))}
    </section>
  );
}

const explanation = selection.extend({ explanation: z.string() });
const delivery = {
  not_requested: "Envio não solicitado", sent: "Mensagem entregue ao Slack", pending: "Envio pendente",
  failed: "Falha no envio", uncertain: "Envio sem confirmação",
};

export function Decision({ id, scope }: { id: string; scope: string }) {
  const [record, set] = useState<z.infer<typeof explanation> | null>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      const response = await fetch("/api/operations/agents/distribution?requestId=" + id, {
        cache: "no-store", headers: { "X-Agent-Scope": scope }, signal,
      });
      if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
      const snapshot = explanation.parse(await response.json());
      if (snapshot.requestId !== id) throw new Error();
      if (!signal.aborted) set(snapshot);
    }
    read().catch(() => { if (!signal.aborted) set(null); });
    return () => controller.abort();
  }, [id, scope]);
  if (!record) return <p role="status">{record === null ? "Explicação indisponível." : "Consultando a decisão…"}</p>;
  const others = record.candidates.filter(c => c.personId !== record.selectedId);
  return (
    <div className="space-y-1.5 text-xs">
      <p>Decisão de {clock.format(new Date(record.at))} · Brasília</p>
      <p>{record.explanation}</p>
      {others.length > 0 && <p className="font-medium">Outras pessoas consideradas</p>}
      {others.map(c => (
        <p key={c.personId}>{c.name ?? "Participante"} · {c.excluded ? "Fora da seleção por orientação"
          : !c.available ? "Indisponível" : !c.eligible ? "Sem indicação ou experiência suficiente"
          : `Entregas comparáveis · ${c.matching} · Tarefas abertas · ${c.open}`}</p>
      ))}
    </div>
  );
}

export function BatchReceipt({ receipt, scope, navigate }: Navigate & { receipt: OrderReceipt; scope: string }) {
  const [open, toggle] = useState<string>();
  return (
    <section aria-label="Recibo do pedido" className="space-y-3 pl-6 tabular-nums">
      <p>Peças visíveis neste pedido · {receipt.batches.reduce((count, row) => count + row.pieces.length, 0)}</p>
      <p className="text-xs text-muted-foreground">{delivery[receipt.communication]}</p>
      {receipt.batches.map(row => (
        <div key={row.decisionId} className="space-y-1">
          {row.parent ? <Source item={row.parent} navigate={navigate} /> : <p>Leva {row.batch} indisponível</p>}
          <p>{row.assignee ?? "Responsável indisponível"}</p>
          <ul className="space-y-1 pl-3 text-xs text-muted-foreground">
            {row.pieces.map(item => <li key={item.id}><Source item={item} navigate={navigate} /></li>)}
          </ul>
          <Button variant="link" size="sm" className="h-auto max-w-full p-0 py-1 text-xs whitespace-normal text-foreground underline" aria-expanded={open === row.decisionId}
            onClick={() => toggle(open === row.decisionId ? undefined : row.decisionId)}>Por que tomei essa decisão?</Button>
          {row.reportTarget && row.parent && <ReportAction scope={scope} agent="projetos" at={receipt.recordedAt} target={row.reportTarget} title={row.parent.title} />}
          {open === row.decisionId && <Decision id={row.decisionId} scope={scope} />}
        </div>
      ))}
      {receipt.pending.map(item => <p key={item}>{item}</p>)}
    </section>
  );
}
