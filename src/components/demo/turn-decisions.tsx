"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, Check, Info, Undo2 } from "lucide-react";
import { DecisionEntry } from "@/components/decision-entry";
import { Button } from "@/components/ui/button";
import { AgentMark } from "./agent-conversation";
import { specialistNames } from "./agent-conversation-data";
import { DemoDrAvatar } from "./demo-dr-person";
import { useToday } from "./today-context";
import type { managerQueue } from "./today-data";
import { TodayDecisionActions } from "./today-decision-actions";

function Decision({ decision, compact }: {
  decision: (typeof managerQueue)[number];
  compact: boolean;
}) {
  const { pending, decisionRows, setOpen, name, answers, answer } = useToday();
  const initiative = decisionRows.find(row => row.id === decision.row);
  const position = pending.findIndex(item => item.row === decision.row) + 1;
  const response = answers[decision.row];
  const item = useRef<HTMLElement>(null);
  const previous = useRef(response);

  useEffect(() => {
    if (previous.current === response) return;
    previous.current = response;
    item.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [response]);

  return (
    <article ref={item} aria-label={decision.title}>
      <DecisionEntry className="bg-card dark:bg-popover" author={specialistNames.projetos} avatar={<AgentMark agent="projetos" />} createdAt={decision.createdAt}>
        <h3 className="mt-1">{decision.title}</h3>
        {decision.sum !== decision.source + "." && (
          <p className="mt-1 text-muted-foreground">{decision.sum}</p>
        )}
        {initiative && (
          <Link
            href={"/demo?iniciativa=" + decision.row}
            onClick={() => { if (compact) setOpen(false); }}
            className="mt-2 inline-flex max-w-full items-center gap-1 rounded-sm text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{position > 0 && <span className="tabular-nums">{position} · </span>}{initiative.offer} · {initiative.title}</span>
            <ArrowUpRight className="size-3 shrink-0" aria-hidden />
          </Link>
        )}
        {response ? (
          <div className="mt-3 flex items-start gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
            <DemoDrAvatar name={name} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <span className="font-medium wrap-anywhere">{name}</span>
                <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => answer(decision.row, "")}>
                  <Undo2 aria-hidden />Desfazer
                </Button>
              </div>
              <p role="status" className="mt-0.5 text-muted-foreground">{response}</p>
            </div>
          </div>
        ) : (
          <div className="relative mt-3">
            <div className="pr-7 max-sm:[&_button]:px-1.5"><TodayDecisionActions decision={decision} /></div>
            <details className="group text-xs text-muted-foreground">
              <summary title="Em que se baseia" className="absolute top-0 -right-1 flex size-7 cursor-pointer list-none items-center justify-center rounded-md hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring group-open:text-foreground [&::-webkit-details-marker]:hidden">
                <Info aria-hidden className="size-3.5" />
                <span className="sr-only">Em que se baseia</span>
              </summary>
              <div className="mt-3 space-y-1.5 motion-safe:animate-in motion-safe:fade-in">
                <p>{decision.source}.</p>
                <p>{decision.effect}</p>
              </div>
            </details>
          </div>
        )}
      </DecisionEntry>
    </article>
  );
}

export function TurnDecisions({ compact }: { compact: boolean }) {
  const { pending, queue, name } = useToday();
  const [request, setRequest] = useState("");
  const [plan, setPlan] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const result = useRef<HTMLElement>(null);

  function submit() {
    if (!request.trim()) return;
    setPlan(request.trim());
    setRequest("");
    field.current?.focus();
    requestAnimationFrame(() => result.current?.scrollIntoView({ block: "end" }));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 text-sm">
      <div className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-1 [scrollbar-width:thin]">
        {queue.map(decision => <Decision key={decision.row} decision={decision} compact={compact} />)}
        {!pending.length && (
          <p role="status" className="flex items-center gap-2 text-muted-foreground">
            <Check aria-hidden className="size-4" />Nada depende de você agora.
          </p>
        )}
        {plan && (
          <section ref={result} role="status" className="flex items-start gap-2 rounded-md bg-card p-3 dark:bg-popover motion-safe:animate-in motion-safe:fade-in">
            <DemoDrAvatar name={name} />
            <div className="min-w-0 wrap-anywhere">
              <p className="font-medium">{name}</p>
              <p className="mt-1 whitespace-pre-wrap">{plan}</p>
              <p className="mt-3 font-medium">Plano do Symbach</p>
              <ol className="mt-1 list-inside list-decimal space-y-1 text-muted-foreground">
                <li>Consultar os documentos da operação.</li>
                <li>Conferir as tarefas relacionadas.</li>
                <li>Trazer a resposta com as fontes.</li>
              </ol>
            </div>
          </section>
        )}
      </div>
      <form className="flex shrink-0 items-end gap-1 rounded-xl border border-transparent bg-input p-2 focus-within:border-foreground/60"
        onSubmit={event => { event.preventDefault(); submit(); }}>
        <textarea ref={field} rows={1} maxLength={500} value={request}
          onChange={event => setRequest(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          className="max-h-28 min-h-8 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-base leading-5 outline-none [field-sizing:content] placeholder:text-muted-foreground md:text-sm"
          aria-label="Pergunte ou delegue" placeholder="Pergunte ou delegue"
        />
        <Button type="submit" size="icon" variant={request.trim() ? "default" : "secondary"} disabled={!request.trim()} aria-label="Mostrar plano">
          <ArrowUp aria-hidden />
        </Button>
      </form>
    </div>
  );
}
