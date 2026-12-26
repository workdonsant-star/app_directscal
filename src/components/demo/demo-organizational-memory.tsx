"use client";

import { useState, useSyncExternalStore } from "react";
import { AudioLines, CircleCheck, Clock3, Search } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { MeetingRecorder } from "@/components/meeting-recorder";
import { DemoHeaderControls } from "./demo-shell";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { recordedMeetingSchema, type RecordedMeeting } from "@/lib/contracts/organizational-memory";

import { processInterviews } from "@/lib/data/demo/demo-processes";

const meetings = recordedMeetingSchema.array().parse([
  {
    title: "Planejamento semanal da operação", date: "2026-12-21", minutes: 38,
    participants: ["Camila Rocha", "Bruno Lima", "Ana Costa", "Rafael Dias"],
    transcript: null,
  },
  ...processInterviews,
  {
    title: "Resultados da Atlas Essencial", date: "2026-12-18", minutes: 45,
    participants: ["Bruno Lima", "Camila Rocha", "Rafael Dias"],
    transcript: {
      decision: "Manter o orçamento até a próxima revisão de conversão.",
      excerpt: "A página nova trouxe mais gente para o checkout, mas as vendas ficaram estáveis. Antes de aumentar a verba, vamos comparar a conversão por dispositivo.",
    },
  },
  {
    title: "Revisão de criativos", date: "2026-12-17", minutes: 26,
    participants: ["Ana Costa", "Camila Rocha"],
    transcript: {
      decision: "Testar duas aberturas com o mesmo roteiro.",
      excerpt: "Uma versão começa com o depoimento e a outra mostra o produto em uso. Vamos manter o restante do vídeo igual para comparar a retenção nos primeiros segundos.",
    },
  },
  {
    title: "Capacidade da equipe de vídeo", date: "2026-12-16", minutes: 32,
    participants: ["Rafael Dias", "Ana Costa", "Luísa Alves"],
    transcript: {
      decision: "Reservar as tardes de sexta-feira para ajustes de edição.",
      excerpt: "As revisões estão interrompendo as entregas novas. Se a gente concentrar o retorno até quinta à noite, a equipe consegue fechar os ajustes na sexta.",
    },
  },
  {
    title: "Kick-off da Atlas Essencial", date: "2026-12-15", minutes: 54,
    participants: ["Camila Rocha", "Luísa Alves", "Bruno Lima", "Ana Costa"],
    transcript: {
      decision: "Validar a promessa da oferta antes de iniciar a produção.",
      excerpt: "Vamos levar três opções de promessa para a reunião de amanhã. Com a proposta aprovada, a equipe de copy pode começar a página de vendas.",
    },
  },
  {
    title: "Análise de campanhas", date: "2026-12-14", minutes: 29,
    participants: ["Bruno Lima", "Rafael Dias"],
    transcript: {
      decision: "Separar aquisição e remarketing no relatório semanal.",
      excerpt: "Quando somamos os dois públicos, o custo médio esconde o aumento na aquisição. Vamos abrir os números por público já no próximo relatório.",
    },
  },
]).sort((a, b) => b.date.localeCompare(a.date));

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function MeetingDetails({ meeting }: { meeting: RecordedMeeting }) {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const { title, date, minutes, participants, transcript } = meeting;
  return (
    <Sheet>
      <SheetTrigger disabled={!ready} className="flex items-center gap-2.5 rounded-sm text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">
        <AudioLines aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {title}
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="px-6 pt-6 pr-12">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{date.split("-").reverse().join("/")} · {minutes} min</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 overflow-y-auto px-6 pb-6 leading-relaxed [&_h3]:mb-1 [&_h3]:font-medium [&_p]:text-muted-foreground">
          <section><h3>Participantes</h3><p>{participants.join(", ") || "Não informados"}</p></section>
          {transcript ? (
            <>
              {transcript.decision && <section><h3>Decisão</h3><p>{transcript.decision}</p></section>}
              <section><h3>{transcript.decision ? "Trecho da transcrição" : "Transcrição"}</h3><p className="whitespace-pre-wrap wrap-anywhere">{transcript.excerpt}</p></section>
            </>
          ) : <p>Transcrição em andamento. O conteúdo ainda não está disponível.</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function DemoOrganizationalMemory({ recordingEnabled }: { recordingEnabled: boolean }) {
  const [recordings, setRecordings] = useState<RecordedMeeting[]>([]);
  const [search, setSearch] = useState("");
  const query = normalize(search.trim());
  const results = [...recordings, ...meetings].filter(({ title, participants, transcript }) =>
    [title, ...participants, transcript?.decision, transcript?.excerpt].some(value => value && normalize(value).includes(query))
  );

  return (
    <div className="min-w-0 space-y-6">
      <AppPageHeader
        variant="cover"
        leading={<DemoHeaderControls />}
        className="bg-linear-to-b from-muted/75 to-background"
        title="Memória"
        description="Reuniões gravadas, decisões e transcrições da operação."
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">Reuniões <span className="ml-1 text-muted-foreground tabular-nums" aria-live="polite">{results.length}</span></h2>
        <div className="flex flex-1 flex-wrap items-start justify-end gap-3">
          <div className="relative w-full sm:w-80">
            <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" className="pl-9" aria-label="Buscar reuniões" placeholder="Buscar assunto, pessoa ou conteúdo" value={search} onChange={event => setSearch(event.target.value)} />
          </div>
          {recordingEnabled && <MeetingRecorder onComplete={meeting => {
            setSearch("");
            setRecordings(current => [meeting, ...current]);
          }} />}
        </div>
      </div>
      <Table variant="operational" aria-label="Reuniões gravadas" className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>Reunião</TableHead>
            <TableHead>Data</TableHead>
            <TableHead className="hidden lg:table-cell">Participantes</TableHead>
            <TableHead className="hidden md:table-cell">Duração</TableHead>
            <TableHead className="hidden sm:table-cell">Transcrição</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {results.map(meeting => (
            <TableRow key={meeting.id ?? meeting.date + meeting.title}>
              <TableCell className="whitespace-normal"><MeetingDetails meeting={meeting} /></TableCell>
              <TableCell><time dateTime={meeting.date}>{meeting.date.split("-").reverse().join("/")}</time></TableCell>
              <TableCell className="hidden lg:table-cell">{meeting.participants[0] || "—"} {meeting.participants.length > 1 && <span className="text-muted-foreground">+{meeting.participants.length - 1}</span>}</TableCell>
              <TableCell className="hidden md:table-cell">{meeting.minutes} min</TableCell>
              <TableCell className="hidden sm:table-cell">
                {meeting.transcript
                  ? <span className="flex items-center gap-2"><CircleCheck aria-hidden className="size-4 text-muted-foreground" />Concluída</span>
                  : <span className="flex items-center gap-2"><Clock3 aria-hidden className="size-4 text-muted-foreground" />Em andamento</span>}
              </TableCell>
            </TableRow>
          ))}
          {!results.length && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Nenhuma reunião encontrada.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </div>
  );
}
