"use client";

import Form from "next/form";
import { useEffect, useRef, useState } from "react";
import { CircleCheck, Search } from "lucide-react";
import { MeetingRecorder } from "@/components/meeting-recorder";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ImportedTranscript } from "@/lib/contracts/google-meet";
import { MeetingDetails } from "./meeting-details";

function normalized(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function MemoryList({ query, page, rows, more, failed, recording }: {
  query: string; page: number; rows: ImportedTranscript[]; more: boolean; failed: boolean; recording: boolean;
}) {
  const [local, setLocal] = useState<ImportedTranscript[]>([]);
  const [initialQuery] = useState(query);
  const form = useRef<HTMLFormElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  useEffect(() => {
    if (search.current && document.activeElement !== search.current) search.current.value = query;
  }, [query]);
  const term = normalized(query);
  const matching = page === 1 ? local.filter(row =>
    [row.title, row.content].some(value => normalized(value).includes(term))) : [];
  const visible = [...matching, ...rows];

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-medium">Reuniões <span className="ml-1 text-muted-foreground tabular-nums" aria-live="polite">
        {visible.length}{more && "+"}
      </span></h2>
      <div className="flex flex-1 flex-wrap items-start justify-end gap-3">
        <Form ref={form} action="/memoria-organizacional" replace scroll={false}
          onSubmit={() => clearTimeout(pending.current)} className="relative w-full sm:w-80">
          <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={search} className="pl-9" name="q" type="search" defaultValue={initialQuery} maxLength={120}
            placeholder="Buscar assunto, pessoa ou conteúdo" aria-label="Buscar reuniões"
            onChange={event => {
              clearTimeout(pending.current);
              if ((event.nativeEvent as InputEvent).isComposing) return;
              pending.current = setTimeout(() => form.current?.requestSubmit(), 300);
            }}/>
        </Form>
        {recording && <MeetingRecorder onComplete={(meeting, startedAt) => {
          if (!meeting.id || !meeting.transcript) return;
          const item: ImportedTranscript = {
            source: meeting.id, started_at: startedAt, minutes: meeting.minutes, title: meeting.title,
            participants: [], content: meeting.transcript.excerpt, notes: null,
          };
          setLocal(previous => [item, ...previous]);
          if (search.current) search.current.value = "";
          form.current?.requestSubmit();
        }}/>}
      </div>
    </div>
    {failed && <p role="status">Não foi possível consultar as transcrições neste ambiente.</p>}
    {!!local.length && <p className="text-sm text-muted-foreground">As gravações locais ficam disponíveis somente nesta página até recarregar ou sair.</p>}
    <Table variant="operational" className="tabular-nums" aria-label="Reuniões gravadas">
      <TableHeader><TableRow>
        <TableHead>Reunião</TableHead><TableHead>Data</TableHead>
        <TableHead className="hidden lg:table-cell">Participantes</TableHead>
        <TableHead className="hidden md:table-cell">Duração</TableHead>
        <TableHead className="hidden sm:table-cell">Transcrição</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {visible.map(row => <TableRow key={row.source}>
          <TableCell className="whitespace-normal"><MeetingDetails row={row}/></TableCell>
          <TableCell><time dateTime={row.started_at}>{new Date(row.started_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</time></TableCell>
          <TableCell className="hidden lg:table-cell">{row.participants[0] || "—"} {row.participants.length > 1 &&
            <span className="text-muted-foreground">+{row.participants.length - 1}</span>}</TableCell>
          <TableCell className="hidden md:table-cell">{row.minutes} min</TableCell>
          <TableCell className="hidden sm:table-cell"><span className="flex items-center gap-2">
            <CircleCheck aria-hidden className="size-4 text-muted-foreground" />Concluída
          </span></TableCell>
        </TableRow>)}
        {!visible.length && !failed && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Nenhuma reunião encontrada.</TableCell></TableRow>}
      </TableBody>
    </Table>
  </>;
}
