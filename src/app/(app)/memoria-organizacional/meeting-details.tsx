"use client";

import { useSyncExternalStore } from "react";
import { AudioLines } from "lucide-react";
import type { ImportedTranscript } from "@/lib/contracts/google-meet";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function MeetingDetails({ row }: { row: ImportedTranscript }) {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  return <Sheet>
    <SheetTrigger disabled={!ready} className="flex items-center gap-2.5 rounded-sm text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      <AudioLines aria-hidden className="size-4 shrink-0 text-muted-foreground" />{row.title}
    </SheetTrigger>
    <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
      <SheetHeader className="px-6 pt-6 pr-12">
        <SheetTitle>{row.title}</SheetTitle>
        <SheetDescription>{new Date(row.started_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · Brasília · {row.minutes} min</SheetDescription>
      </SheetHeader>
      <article className="min-h-0 space-y-5 overflow-y-auto px-6 pb-6 text-sm leading-6 wrap-anywhere">
        <section><h3 className="font-medium">Participantes</h3><p>{row.participants.join(", ") || "Não informados"}</p></section>
        {row.notes && <>
          <section><h3 className="font-medium">Resumo gerado por IA · revise antes de usar</h3><p>{row.notes.summary}</p></section>
          {!!row.notes.decisions.length && <section><h3 className="font-medium">Decisões</h3>
            {row.notes.decisions.map((decision,i)=><p key={i}>{decision}</p>)}</section>}
          {!!row.notes.tasks.length && <section><h3 className="font-medium">Tarefas sugeridas</h3>
            {row.notes.tasks.map((task,i)=><p key={i}>{[task.task,task.owner,task.deadline].filter(Boolean).join(" · ")}</p>)}</section>}
        </>}
        <section><h3 className="font-medium">Transcrição</h3><p className="whitespace-pre-wrap">{row.content}</p></section>
      </article>
    </SheetContent>
  </Sheet>;
}
