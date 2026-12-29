"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, ArrowUpRight, Check } from "lucide-react";
import { BoardIcon } from "@/components/board-icon";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DemoSpecialist } from "@/lib/contracts/local-agents";
import { demoAssets } from "@/lib/data/demo/demo-data";
import { cn } from "@/lib/utils";
import { DemoDrAvatar } from "./demo-dr-person";
import { updateDemoPublication, useDemo } from "./demo-store";
import { useToday } from "./today-context";
import {
  eventsForExchange, initialEvents, recordExchange, specialistNames, suggestedQuestions,
  type ConversationEvent,
} from "./agent-conversation-data";
import styles from "./today.module.css";

const icons = {
  projetos: { icon: "layers", color: "blue" },
  operacoes: { icon: "chart-no-axes-combined", color: "teal" },
  processos: { icon: "book-open", color: "purple" },
} as const;
const filters = ["Tudo", "Conversas", "Ações"];

export function AgentMark({ agent, large }: { agent: DemoSpecialist; large?: boolean }) {
  return (
    <BoardIcon
      offer={icons[agent]}
      className={cn(styles.agentMark, "rounded-full bg-current/15 dark:bg-current/20", large ? "size-8 p-[7px]" : "size-5.5! p-1")}
    />
  );
}

function Timeline({ agent, events, compact }: { agent: DemoSpecialist; events: ConversationEvent[]; compact: boolean }) {
  const { setPanel } = useToday();
  const list = useRef<HTMLOListElement>(null);
  const latest = events.at(-1)?.id;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [latest]);

  return (
    <ol ref={list} aria-label="Histórico de interações e ações" aria-live="polite" aria-relevant="additions"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-4 text-sm [scrollbar-width:thin]">
      {!events.length && <li className="text-muted-foreground">Nenhum registro nesta visualização.</li>}
      {events.map(event => (
        <li key={event.id} className="group relative flex gap-3 pb-5 last:pb-0">
          <span aria-hidden className="absolute top-9 bottom-1 left-4 w-px bg-border group-last:hidden" />
          {event.action ? (
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <Check aria-hidden className="size-4" />
            </span>
          ) : event.person ? (
            <DemoDrAvatar name={event.person} className="data-[size=sm]:size-8" />
          ) : (
            <AgentMark agent={agent} large />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-1">
              <span className="font-semibold">{event.action ? "Ação do agente" : event.person ?? specialistNames[agent]}</span>
              <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{event.when}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{event.text}</p>
            {event.action && (
              <Link href={event.action.href} onClick={() => { if (compact) setPanel(null); }}
                className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-sm text-xs font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                {event.action.label}<ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
              </Link>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AgentConversation({ agent, compact }: { agent: DemoSpecialist; compact: boolean }) {
  const { state } = useDemo();
  const { rows, name, drafts, setDrafts } = useToday();
  const [filter, setFilter] = useState("Tudo");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const draft = drafts[agent] ?? "";
  const assets = state.assets ?? demoAssets;
  const history = state.agentThreads?.[agent] ?? [];
  const events = [
    ...initialEvents(agent, rows, assets),
    ...history.flatMap(entry => eventsForExchange(entry, name, rows, assets)),
  ];

  function changeDraft(value: string) {
    setDrafts(prev => ({ ...prev, [agent]: value }));
    setFailed(false);
  }

  async function send() {
    if (saving || !draft.trim()) return;
    setSaving(true);
    setFailed(false);
    try {
      await updateDemoPublication(current => recordExchange(current, agent, draft.trim(), rows));
      if (filter === "Ações") setFilter("Tudo");
      changeDraft("");
      field.current?.focus();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Tabs value={filter} onValueChange={value => setFilter(String(value))} className="min-h-0 flex-1 gap-2">
        <TabsList variant="selector" aria-label="Filtrar histórico" className="max-[400px]:gap-4">
          {filters.map(item => <TabsTrigger value={item} key={item}>{item}</TabsTrigger>)}
        </TabsList>
        {filters.map(item => (
          <TabsContent key={item} value={item} className="rule-fade-t -mx-1 flex min-h-0 flex-1 flex-col overflow-hidden hidden:hidden">
            <Timeline agent={agent} compact={compact} events={events.filter(event =>
              item === "Tudo" || (item === "Ações" ? !!event.action : !event.action)
            )} />
          </TabsContent>
        ))}
      </Tabs>
      <form className="shrink-0 space-y-2.5 pt-2" onSubmit={event => { event.preventDefault(); void send(); }}>
        {!history.length && !draft && (
          <button type="button" onClick={() => { changeDraft(suggestedQuestions[agent]); field.current?.focus(); }}
            className="max-w-full rounded-lg border px-3 py-2 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            {suggestedQuestions[agent]}
          </button>
        )}
        {failed && <p role="alert" className="text-xs text-destructive">Não foi possível responder. Tente enviar novamente.</p>}
        <div className="flex items-end gap-1 rounded-xl border border-transparent bg-input p-2 focus-within:border-foreground/60">
          <textarea
            ref={field}
            rows={1}
            maxLength={2000}
            readOnly={saving}
            aria-label={`Mensagem para ${specialistNames[agent]}`}
            placeholder="Escreva uma mensagem"
            value={draft}
            onChange={event => changeDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }}
            className="max-h-32 min-h-8 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-base leading-5 outline-none [field-sizing:content] placeholder:text-muted-foreground md:text-sm"
          />
          <Button type="submit" size="icon" variant={draft.trim() ? "default" : "secondary"} disabled={!draft.trim() || saving} aria-label="Enviar mensagem">
            <ArrowUp aria-hidden />
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">Simulação local · Sem envios ao Slack</p>
      </form>
    </>
  );
}
