"use client";

import { reviewInterview, type ProcessWorkspaceData } from "@/lib/contracts/process-workspace";
import { Choice } from "@/components/operations/controls";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Suspense, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDown, Ellipsis, ArrowUp, ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { AppTopbar } from "@/components/app-topbar";
import { Button } from "@/components/ui/button";
import { ProcessDiagnosis, hours } from "./process-diagnosis";
import { ProcessFlow, cursorExample } from "./process-flow";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  assessStage,
  interviewStages,
  processImpact,
  newStage,
  processMapsSchema,
  type ProcessMap,
  type ProcessStage,
} from "@/lib/contracts/process-map";
import { cn } from "@/lib/utils";

const outcomes = ["Automatizável com IA", "IA com revisão", "Execução humana", "A avaliar"];

function ProcessTable({ maps, onOpen }: { maps: ProcessMap[]; onOpen: (id: string) => void }) {
  return (
    <Table variant="operational" aria-label="Processos" className="tabular-nums">
      <TableHeader>
        <TableRow>
          <TableHead>Processo</TableHead>
          <TableHead className="text-right">Etapas</TableHead>
          {outcomes.map((label) => (
            <TableHead key={label} className="text-right">{label}</TableHead>
          ))}
          <TableHead className="text-right">Ganho estimado/mês</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {maps.map((map) => {
          const impact = processImpact(map.stages);
          const labels = impact.rows.map(row => row.label);
          return (
            <TableRow key={map.id} className="cursor-pointer" onClick={() => onOpen(map.id)}>
              <TableCell>
                <button
                  type="button"
                  title={map.name}
                  className="block max-w-72 cursor-pointer truncate rounded-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {map.name}
                </button>
              </TableCell>
              <TableCell className="text-right">{labels.length}</TableCell>
              {outcomes.map((label) => (
                <TableCell key={label} className="text-right">
                  {labels.filter((value) => value === label).length}
                </TableCell>
              ))}
              <TableCell className="text-right font-medium">
                {impact.count ? hours(impact.saved) + (impact.partial ? " (parcial)" : "") : "Pendente"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

const questions = [
  ["allowed", "O uso de IA está autorizado para os dados desta etapa?"],
  ["digital", "A etapa pode ser feita inteiramente em ambiente digital?"],
  ["repeatable", "A execução segue um padrão repetível?"],
  ["verifiable", "É possível validar o resultado automaticamente?"],
  ["review", "A entrega exige aprovação humana?"],
] as const;

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("processes-saved", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("processes-saved", listener);
  };
}

export function LocalProcesses({ storageKey }: { storageKey: string }) {
  const [temporary, setTemporary] = useState<ProcessMap[] | null>(null);

  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(storageKey) ?? "[]";
      } catch {
        return null;
      }
    },
    () => undefined,
  );
  if (raw === undefined) return <AppPage>Carregando processos…</AppPage>;
  let maps: ProcessMap[];
  try {
    maps = processMapsSchema.parse(JSON.parse(raw ?? "[]"));
  } catch {
    return (
      <AppPage role="alert">Não foi possível ler os processos salvos. Os dados foram preservados.</AppPage>
    );
  }
  return (
    <ProcessMapper
      maps={temporary ?? maps}
      persistent={raw !== null && !temporary}
      onSave={(next) => {
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
          setTemporary(null);
          window.dispatchEvent(new Event("processes-saved"));
        } catch {
          setTemporary(next);
        }
      }}
    />
  );
}

type Editor = "create" | "rename" | "delete" | ProcessStage;

type ProcessMapperProps = {
  maps: ProcessMap[];
  onSave: (next: ProcessMap[]) => void;
  persistent: boolean;
  leading?: ReactNode;
  exampleTranscript?: string;
  memory?: {
    meetings: ProcessWorkspaceData["meetings"];
    guidance?: string;
    read: (source: string) => Promise<string>;
    analysis: (map: ProcessMap) => ReactNode;
  };
};

export function ProcessMapper(props: ProcessMapperProps) {
  return (
    <Suspense fallback={<AppPage>Carregando processos…</AppPage>}>
      <ProcessWorkspace {...props} />
    </Suspense>
  );
}

function processDescription(process: ProcessMap) {
  if (process.description) return process.description;
  const first = process.stages[0];
  const last = process.stages[process.stages.length - 1];
  if (first.input && last.output) return `O processo começa com ${first.input} e termina com ${last.output}.`;
  if (process.stages.length === 1) return `Etapa única · ${first.name}`;
  return `${process.stages.length} etapas, de “${first.name}” até “${last.name}”.`;
}

function ProcessWorkspace({ maps, onSave, persistent, leading, exampleTranscript, memory }: ProcessMapperProps) {
  const pathname = usePathname();
  const selected = useSearchParams().get("processo");
  function select(id: string) {
    if (id) window.history.pushState(null, "", pathname + "?processo=" + encodeURIComponent(id));
    else window.history.replaceState(null, "", pathname);
  }
  const process = maps.find((item) => item.id === selected);
  const [editor, edit] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [meeting, setMeeting] = useState("");
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState("");
  const interviewRequest = useRef(0);
  const stage = typeof editor === "object" ? editor : null;
  const existing = stage && process?.stages.some((item) => item.id === stage.id);
  function open(next: Editor | null) {
    // A leitura de uma entrevista cancelada pode terminar após a abertura de outra.
    interviewRequest.current++;
    setLoading(false);
    setMeeting("");
    setSource("");
    setError("");
    edit(next);
  }
  function save(next: ProcessMap[]) {
    const result = processMapsSchema.safeParse(next);
    if (!result.success) {
      setError("Revise os nomes (até 120 caracteres), os tempos e o volume. Use até 6.000 caracteres por fala e 240 por entrada, entrega ou proposta.");
      return false;
    }
    onSave(result.data);
    open(null);
    return true;
  }
  function replace(next: ProcessMap) {
    return save(maps.map((item) => (item.id === next.id ? next : item)));
  }
  function move(index: number, offset: number) {
    if (!process) return;
    const stages = [...process.stages];
    stages.splice(index + offset, 0, ...stages.splice(index, 1));
    replace({ ...process, stages });
  }
  return (
    <>
      {!leading && <AppTopbar breadcrumb={process ? [
        { label: "Processos", href: pathname }, { label: process.name },
      ] : []} />}
      <AppPage className="gap-6">
        <AppPageHeader
          variant={leading ? "cover" : undefined}
          leading={<>
            {leading}
            {leading && process && (
              <Breadcrumb className="mb-3">
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink render={<Link href={pathname} />}>Processos</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem className="min-w-0 wrap-anywhere">
                    <BreadcrumbPage>{process.name}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            )}
          </>}
          className={cn(
            !process && "grid items-center gap-x-4 md:grid-cols-[minmax(0,1fr)_auto]",
            leading && "bg-linear-to-b from-muted/75 to-background md:pr-24 lg:pr-28",
          )}
          title={process ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="wrap-anywhere">{process.name}</span>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Opções do processo" />}>
                  <Ellipsis />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onClick={() => open("rename")}><Pencil />Editar processo</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => open("delete")}><Trash2 />Excluir processo</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          ) : "Processos"}
          description={process ? <p className="wrap-anywhere">{processDescription(process)}</p>
            : "Use entrevistas para identificar o que automatizar e estimar o ganho de tempo da equipe."}
        >
          {!process && (
            <Button className="mt-4 w-fit md:col-start-2 md:row-span-2 md:row-start-1 md:mt-0" onClick={() => open("create")}>
              <Plus />
              Nova entrevista
            </Button>
          )}
        </AppPageHeader>
        {!persistent && (
          <p role="alert">Armazenamento indisponível. As alterações podem ser perdidas ao sair.</p>
        )}
        {!process && maps.length ? (
          <ProcessTable maps={maps} onOpen={select} />
        ) : !process ? (
          <div className="border-y py-12 text-center">
            <h2 className="font-medium">Nenhum processo mapeado</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Adicione a transcrição de uma entrevista para gerar o primeiro diagnóstico.
            </p>
          </div>
        ) : (
          <section key={process.id}>
            <Tabs defaultValue="diagnosis" className="min-w-0 gap-4">
              <TabsList variant="selector" className="max-w-full justify-start overflow-x-auto" aria-label="Visualização do processo">
                <TabsTrigger value="diagnosis">Diagnóstico</TabsTrigger>
                <TabsTrigger value="flow">Fluxograma</TabsTrigger>
                <TabsTrigger value="steps">Etapas</TabsTrigger>
                {memory && <TabsTrigger value="reference">Referência</TabsTrigger>}
                {process.transcript && <TabsTrigger value="source">Entrevista</TabsTrigger>}
              </TabsList>
              {memory && <TabsContent value="reference">{memory.analysis(process)}</TabsContent>}
              <TabsContent value="diagnosis">
                <ProcessDiagnosis stages={process.stages} onEdit={open} />
              </TabsContent>
              {process.transcript && (
                <TabsContent value="source" className="max-w-3xl leading-6 whitespace-pre-wrap wrap-anywhere">
                  {process.transcript.split("\n").map((line, index) => <p className="mb-4" key={index}>{line}</p>)}
                </TabsContent>
              )}
              <TabsContent value="flow">
                <ProcessFlow stages={process.stages} onEdit={open} />
              </TabsContent>
              <TabsContent value="steps">
                <ol>
                  {process.stages.map((item, index) => {
                    const { label, reason } = assessStage(item);
                    return (
                      <li key={item.id} className="relative flex gap-4">
                        <div className="flex flex-col items-center">
                          <span className={cn("h-5 w-px", index > 0 && "bg-border")} />
                          <span className="grid size-8 place-items-center rounded-full bg-muted text-xs font-medium tabular-nums">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          {index < process.stages.length - 1 && <span className="w-px flex-1 bg-border" />}
                        </div>
                        <div className="grid min-w-0 flex-1 items-center gap-3 border-b py-5 md:grid-cols-[1fr_1fr_auto] md:gap-6">
                          <div className="min-w-0 text-sm wrap-anywhere">
                            <h3 className="font-semibold">{item.name}</h3>
                            {item.owner && <p className="text-muted-foreground">{item.owner}</p>}
                            {(item.input || item.output) && (
                              <p className="mt-2 text-xs text-muted-foreground">
                                {item.input || "Entrada não definida"} <ArrowRight className="inline size-3" />{" "}
                                {item.output || "Saída não definida"}
                              </p>
                            )}
                          </div>
                          <div className="text-sm">
                            <span
                              className={cn("font-medium", label === "Automatizável com IA" && "text-primary")}
                            >
                              {label}
                            </span>
                            <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">{reason}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={!index}
                              aria-label={`Subir ${item.name}`}
                              onClick={() => move(index, -1)}
                            >
                              <ArrowUp />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={index === process.stages.length - 1}
                              aria-label={`Descer ${item.name}`}
                              onClick={() => move(index, 1)}
                            >
                              <ArrowDown />
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => open(item)}>
                              {label === "A avaliar" ? "Avaliar" : "Editar"}
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <Button className="mt-4" variant="ghost" onClick={() => open(newStage())}>
                  <Plus />
                  Adicionar etapa
                </Button>

              </TabsContent>
            </Tabs>
          </section>
        )}
      </AppPage>
      <Dialog
        open={editor === "create" || (!!process && !!editor)}
        onOpenChange={(value) => {
          if (!value) open(null);
        }}
      >
        {editor && (editor === "create" || process) && (
          <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
            <DialogTitle>
              {stage
                ? existing
                  ? "Editar etapa"
                  : "Adicionar etapa"
                : editor === "create"
                  ? "Nova entrevista"
                  : editor === "rename"
                    ? "Editar processo"
                    : "Excluir processo"}
            </DialogTitle>
            <form
              className="grid min-w-0 gap-4 text-sm"
              onSubmit={(event) => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                const name = String(fields.get("name") ?? "").trim();
                const description = String(fields.get("description") ?? "").trim();
                if (!process && editor !== "create") return;
                if (stage && process) {
                  if (memory && stage.reviewed && !stage.owner.trim()) {
                    setError("Informe o responsável confirmado.");
                    return;
                  }
                  replace({
                    ...process,
                    stages: existing
                      ? process.stages.map((item) => (item.id === stage.id ? stage : item))
                      : [...process.stages, stage],
                  });
                } else if (editor === "delete" && process) {
                  if (save(maps.filter((item) => item.id !== process.id))) select("");
                } else if (
                  maps.some(
                    (item) =>
                      (editor === "create" || item.id !== process?.id) &&
                      item.name.toLowerCase() === name.toLowerCase(),
                  )
                ) {
                  setError("Já existe um processo com esse nome.");
                } else if (editor === "rename" && process) {
                  replace({ ...process, name, description });
                } else {
                  if (memory && maps.some(map => map.transcript === source.trim())) {
                    setError("Esta entrevista já está no mapa. Abra o processo existente para revisar.");
                    return;
                  }
                  const stages = memory ? reviewInterview(source) : interviewStages(source);
                  if (!stages.length) {
                    setError("Inclua pelo menos uma resposta com a atividade realizada.");
                    return;
                  }
                  const id = crypto.randomUUID();
                  if (save([...maps, { id, name, description, stages, transcript: source,
                    ...(memory ? { sector: String(fields.get("sector")), meeting: meeting || undefined } : {}) }])) select(id);
                }
              }}
            >
              {stage ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        ["name", "Etapa", 120],
                        ["owner", "Responsável", 100],
                        ["input", "Entrada", 240],
                        ["output", "Entrega", 240],
                      ] as const
                    ).map(([key, label, max]) => (
                      <label key={key} className="grid gap-1">
                        {label}
                        <Input
                          required={key === "name"}
                          maxLength={max}
                          value={stage[key]}
                          onChange={(event) => edit({ ...stage, [key]: event.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                  <label className="grid gap-1">
                    Proposta de automação
                    <Input maxLength={240} value={stage.proposal ?? ""}
                      onChange={event => edit({ ...stage, proposal: event.target.value })} />
                  </label>
                  {memory && <>
                    <label>Devoluções por mês<Input type="number" min={0} max={1000000} value={stage.returns ?? ""}
                      onChange={e => edit({ ...stage, returns: e.target.value === "" ? undefined : e.target.valueAsNumber })} /></label>
                    {stage.excerpt && <label className="flex items-center gap-2"><input type="checkbox" checked={!!stage.reviewed}
                      onChange={e => edit({ ...stage, reviewed: e.target.checked })} />Conferi a fala e confirmei o responsável</label>}
                  </>}
                  {stage.excerpt && (
                    <details className="text-muted-foreground">
                      <summary className="cursor-pointer">Trecho da entrevista</summary>
                      <blockquote className="mt-2 border-l-2 pl-3 wrap-anywhere">{stage.excerpt}</blockquote>
                    </details>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    {([
                      ["monthlyRuns", "Execuções/mês"],
                      ["currentMinutes", "Hoje (min)"],
                      ["projectedMinutes", "Com IA (min)"],
                    ] as const).map(([key, title]) => (
                      <label key={key} className="grid gap-1">
                        {title}
                        <Input type="number" min={key === "projectedMinutes" ? 0 : 1}
                          max={key === "monthlyRuns" ? 1000000 : 100000} step={1}
                          value={stage[key] ?? ""}
                          onChange={event => edit({ ...stage, [key]: event.target.value === "" ? undefined : event.target.valueAsNumber })}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Inclua a revisão no tempo com IA. Etapas humanas mantêm o tempo atual.</p>
                  {questions.map(([key, title]) => (
                    <fieldset key={key} className="flex flex-wrap items-center justify-between gap-2">
                      <legend className="sr-only">{title}</legend>
                      <span aria-hidden className="sm:max-w-[17rem]">
                        {title}
                      </span>
                      <div className="flex gap-1">
                        {([true, false, null] as const).map((value) => (
                          <Button
                            type="button"
                            size="sm"
                            variant={stage[key] === value ? "secondary" : "ghost"}
                            aria-pressed={stage[key] === value}
                            key={String(value)}
                            onClick={() => edit({ ...stage, [key]: value })}
                          >
                            {value === null ? "A definir" : value ? "Sim" : "Não"}
                          </Button>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                  <div className="rounded-md bg-muted p-3" aria-live="polite">
                    <strong>{assessStage(stage).label}</strong>
                    <p>{assessStage(stage).reason}</p>
                    {processImpact([stage]).count > 0 && (
                      <p className="mt-2 font-medium">Ganho estimado de {hours(processImpact([stage]).saved)} por mês</p>
                    )}
                    {assessStage(stage).label === "Automatizável com IA" && (
                      <p className="mt-2">Sugestão para o Cursor. {cursorExample(stage)}</p>
                    )}
                  </div>
                </>
              ) : editor === "delete" ? (
                <p className="wrap-anywhere">
                  Excluir “{process?.name}” e todas as etapas? Esta ação é permanente.
                </p>
              ) : (
                <>
                  <label className="grid gap-1">
                    Nome do processo
                    <Input
                      name="name"
                      required
                      maxLength={120}
                      defaultValue={editor === "rename" ? process?.name : ""}
                      placeholder="Ex. Produção de vídeos"
                    />
                  </label>
                  <label className="grid gap-1">
                    Descrição do processo
                    <textarea
                      className="rounded-md bg-input p-3 focus-visible:ring-2 focus-visible:ring-control-focus"
                      name="description" maxLength={400} rows={2}
                      placeholder="Deixe em branco para usar o resumo das etapas"
                      defaultValue={process?.description ?? ""}
                    />
                  </label>
                  {editor === "create" && (
                    <>
                      {memory && <>
                        <label>Setor<Input required name="sector" maxLength={120} /></label>
                        <p>O que o setor recebe e entrega? Quem revisa? Quantas vezes por mês? Quanto tempo leva e quantas devoluções ocorrem?</p>
                        <Choice label="Origem da entrevista" disabled={loading} value={meeting}
                          items={[{ id: "", title: "Transcrição autorizada" }, ...memory.meetings.map(m => ({
                            id: m.source, title: m.title + " · " + new Date(m.startedAt).toLocaleDateString("pt-BR"),
                          }))]} change={async id => {
                            const request = ++interviewRequest.current;
                            setError("");
                            if (!id) { setMeeting(""); setSource(""); setLoading(false); return; }
                            setLoading(true);
                            try {
                              const text = await memory.read(id);
                              if (request !== interviewRequest.current) return;
                              setSource(text);
                              setMeeting(id);
                            } catch {
                              if (request === interviewRequest.current)
                                setError("Não foi possível importar a reunião. Confira o acesso e o limite de 60 mil caracteres.");
                            } finally {
                              if (request === interviewRequest.current) setLoading(false);
                            }
                          }} />
                      </>}
                      <label className="grid gap-1">
                        Transcrição da entrevista
                        <textarea
                          className="min-w-0 rounded-md bg-input p-3 focus-visible:ring-2 focus-visible:ring-control-focus"
                          readOnly={!!meeting || loading} required maxLength={60000} rows={8} value={source}
                          onChange={event => setSource(event.target.value)}
                          placeholder="Operação: Minha etapa é conferir pedidos. Faço 60 vezes por mês. Hoje levo 20 minutos. Com IA estimo 5 minutos."
                        />
                      </label>
                      <p className="text-xs text-muted-foreground">
                        {memory ? memory.guidance ?? "Use uma fala por linha. As propostas ficam em revisão até você confirmar o responsável. A entrevista permanece restrita à sua conta nesta empresa." :
                          "Simulação local por regras. Use uma fala por linha, com setor e atividade. Confira as etapas geradas e complete os dados pendentes. O texto fica neste navegador. Use dados fictícios."}
                      </p>
                      {exampleTranscript && !source && (
                        <Button type="button" variant="secondary" onClick={() => setSource(exampleTranscript)}>
                          Usar entrevista de exemplo
                        </Button>
                      )}
                    </>
                  )}
                </>
              )}
              {error && (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                {existing && process && process.stages.length > 1 && (
                  <Button
                    type="button"
                    variant="destructive"
                    className="mr-auto"
                    onClick={() => {
                      if (window.confirm("Excluir esta etapa?"))
                        replace({
                          ...process,
                          stages: process.stages.filter((item) => item.id !== stage.id),
                        });
                    }}
                  >
                    Excluir etapa
                  </Button>
                )}
                <Button type="button" variant="ghost" onClick={() => open(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={loading} variant={editor === "delete" ? "destructive" : "default"}>
                  {editor === "delete" ? "Excluir" : editor === "create" ? "Gerar diagnóstico" : "Salvar"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
