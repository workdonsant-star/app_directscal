"use client";

import { type ReactNode, useSyncExternalStore, useState } from "react";
import Link from "next/link";
import { MessageSquareText, Plus, X } from "lucide-react";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ProjectContacts } from "@/components/operations/project-contacts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { blockerQuestion, agentRoutine as routine, agentRoutines as collection, legacyAgentSettings as settings, localAgentInput, localAgents, builtIns, defaults, type AgentChange, type AgentSnapshot, type LocalAgent, type AgentRoutine as Routine } from "@/lib/contracts/local-agents";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("symbach:agents", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("symbach:agents", listener);
  };
}

function readCatalog(key: string) {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "";
  }
}

export function parseCatalog(raw: string) {
  try {
    return localAgents.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

type CompanyAgents = {
  context: string;
  deny: (message: string) => void;
  snapshot: AgentSnapshot;
  save: (change: AgentChange) => Promise<void>;
  importer: ReactNode;
};

export function AgentSettings({ selected, scope, coverControls, company }: {
  selected?: string | string[];
  scope: string;
  coverControls?: ReactNode;
  company?: CompanyAgents;
}) {
  const catalogKey = `symbach:agents:${scope}:catalog`;
  const raw = useSyncExternalStore(subscribe, () => company ? "[]" : readCatalog(catalogKey), () => null);
  const custom = company?.snapshot.catalog.profiles ?? parseCatalog(raw ?? "[]");
  const agents = [...builtIns, ...(custom ?? [])];
  const current = agents.find(agent => agent.id === selected);
  const storageKey = `symbach:agents:${scope}:${current?.id}`;

  return <>
    <AppPage className="gap-6">
      <AppPageHeader variant="cover" leading={coverControls ?? <SidebarTrigger className="mb-4 md:hidden" />}
        title="Agentes" className="bg-linear-to-b from-muted/75 to-background" />
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-end gap-3">
          {!custom && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os agentes deste navegador.</p>}
          {company?.importer}
          <AgentDialog company={company} catalogKey={catalogKey} disabled={raw === null || !custom} />
        </div>
        <Table variant="operational" density="compact" aria-label="Agentes">
          <TableHeader>
            <TableRow>
              <TableHead>Agente</TableHead>
              <TableHead className="hidden md:table-cell">Função</TableHead>
              <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {agents.map(agent => {
              const editable = "revision" in agent ? agent : undefined;
              const expanded = current === agent;
              const action = expanded ? "Fechar" : "Configurar";
              return (
                <TableRow key={agent.id}>
                  <TableCell className="max-w-64 wrap-anywhere whitespace-normal font-medium">{agent.name}</TableCell>
                  <TableCell className="hidden max-w-xl wrap-anywhere whitespace-normal text-muted-foreground md:table-cell">{agent.description}</TableCell>
                  <TableCell className="text-right">
                    {editable && <AgentDialog company={company} catalogKey={catalogKey} agent={editable} />}
                    {editable && !editable.active ? (
                      <span className="inline-block text-xs text-muted-foreground">Desativado</span>
                    ) : <Button variant="outline" size="xs" nativeButton={false}
                      render={<Link href={expanded ? "?" : `?agente=${agent.id}`} scroll={false} />}
                      aria-label={`${action} ${agent.name}`}>{action}</Button>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {raw !== null && current && (!("active" in current) || current.active) && <AgentForm key={storageKey} agent={current.id} title={current.name}
        storageKey={storageKey} company={company} />}
    </AppPage>
  </>;
}

function AgentDialog({ catalogKey, disabled, agent, company }: {
  company?: CompanyAgents;
  catalogKey: string;
  disabled?: boolean;
  agent?: LocalAgent;
}) {
  const [pending, setPending] = useState(false);
  const [original, setOriginal] = useState<LocalAgent>();
  const [active, setActive] = useState(true);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  function save(form: FormData) {
    const input = localAgentInput.safeParse({ name: form.get("name"), description: form.get("description") });
    if (!input.success) return setError("Preencha o nome e a função.");
    if (company) {
      setPending(true);
      void company.save(original
        ? {action:"edit", id:original.id, active, profile:input.data}
        : {action:"create", profile:input.data})
        .then(() => setOpen(false))
        .catch(cause => setError(cause.message))
        .finally(() => setPending(false));
      return;
    }
    const rows = parseCatalog(readCatalog(catalogKey));
    if (!rows) return setError("Não foi possível carregar os agentes deste navegador.");
    if (original && rows.find(row => row.id === original.id)?.revision !== original.revision) {
      return setError("Este agente mudou em outra aba. Copie suas alterações e reabra o perfil.");
    }
    if ([...builtIns, ...rows].some(row => row.id !== original?.id && row.name.localeCompare(input.data.name, "pt-BR", { sensitivity: "accent" }) === 0)) {
      return setError("Já existe um agente com esse nome.");
    }
    try {
      const next = original
        ? rows.map(row => row.id === original.id
          ? { ...row, ...input.data, active, revision: row.revision + 1 }
          : row)
        : [...rows, { ...input.data, id: crypto.randomUUID() }];
      localStorage.setItem(catalogKey, JSON.stringify(localAgents.parse(next)));
    } catch {
      return setError("Não foi possível salvar neste navegador.");
    }
    window.dispatchEvent(new Event("symbach:agents"));
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={value => {
      if (value) {
        setOriginal(agent);
        setActive(agent?.active ?? true);
      }
      setError("");
      setOpen(value);
    }}>
      {agent ? (
        <DialogTrigger render={<Button variant="ghost" size="xs" className="mr-2" aria-label={`Editar ${agent.name}`} />}>
          Editar
        </DialogTrigger>
      ) : <DialogTrigger render={<Button disabled={disabled} />}><Plus /> Novo</DialogTrigger>}
      <DialogContent>
        <DialogTitle>{original ? "Editar agente" : "Novo agente"}</DialogTitle>
        <DialogDescription>{original
          ? "Desativar preserva as rotinas. Salvar não agenda contatos nem envia mensagens."
          : company ? "O perfil ficará salvo na empresa. Nenhum contato será agendado." : "O agente ficará salvo apenas neste navegador."}</DialogDescription>
        <form className="grid gap-4 text-sm" onInput={() => setError("")} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (!company && navigator.locks) {
            void navigator.locks.request(catalogKey, () => save(form))
              .catch(() => setError("Não foi possível salvar neste navegador."));
          } else {
            save(form);
          }
        }}>
          <label className="grid gap-2 font-medium">Nome
            <Input name="name" defaultValue={original?.name} required maxLength={100} placeholder="Ex. Gestor de qualidade" />
          </label>
          <label className="grid gap-2 font-medium">Função
            <Input name="description" defaultValue={original?.description} required maxLength={280} placeholder="Ex. Acompanha a revisão das entregas." />
          </label>
          {original && (
            <label className="flex items-center justify-between gap-2 font-medium">
              Perfil ativo
              <Switch aria-label="Perfil ativo" checked={active} onCheckedChange={setActive} />
            </label>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{original ? "Salvar alterações" : "Criar agente"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export class RoutineSaveError extends Error {}

function readRoutines(key: string) {
  try { return localStorage.getItem(key); }
  catch { return ""; }
}

export function parseRoutines(raw: string | null, agent: string) {
  const projects = agent === "projetos";
  if (raw === null) return builtIns.some(item => item.id === agent) ? [defaults(projects)] : [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? collection.parse(value)
      : [routine.parse({ ...defaults(projects), ...settings.parse(value), times: [value.time] })];
  } catch { return null; }
}

export function useLocalAgentRoutines(storageKey: string | null, agent: string) {
  const raw = useSyncExternalStore(subscribe, () => storageKey ? readRoutines(storageKey) : null, () => null);
  return parseRoutines(raw, agent);
}

function AgentForm({ agent, storageKey, title, company }: {
  agent: string; storageKey: string; title: string; company?: CompanyAgents;
}) {
  const projects = agent === "projetos";
  const local = useLocalAgentRoutines(company ? null : storageKey, agent);
  const stored = company?.snapshot.catalog.routines[agent] ?? local;
  const rows = stored ?? [];
  const [editing, setEditing] = useState<Routine | null>(null);
  const [notice, setNotice] = useState("");

  async function save(value: Routine) {
    if (company) {
      await company.save({action:"routine", id:agent, routine:value});
      setEditing(null);
      setNotice("");
      return;
    }
    const latest = parseRoutines(readRoutines(storageKey), agent);
    if (!latest) throw new RoutineSaveError("Não foi possível carregar as preferências deste navegador.");
    const original = editing ?? rows.find(row => row.id === value.id);
    const current = latest.find(row => row.id === value.id);
    if (original?.name && JSON.stringify(original) !== JSON.stringify(current))
      throw new RoutineSaveError("Esta rotina mudou em outra aba. Copie suas alterações e reabra a rotina.");
    const next = current ? latest.map(row => row.id === value.id ? value : row) : [...latest, value];
    localStorage.setItem(storageKey, JSON.stringify(collection.parse(next)));
    window.dispatchEvent(new Event("symbach:agents"));
    setEditing(null);
    setNotice("");
  }

  return (
    <>
    <section className="flex min-w-0 flex-col gap-4" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button variant="outline" disabled={!stored} onClick={() => setEditing({ ...defaults(projects), id: crypto.randomUUID(), name: "" })}>
          <Plus /> Nova rotina
        </Button>
      </div>
      {company && <p className="text-sm text-muted-foreground">Rotinas salvas na empresa. Ativar uma rotina não envia mensagens ao Slack.</p>}
      {!stored && <p role="alert" className="text-sm text-destructive">Não foi possível carregar as preferências deste navegador. Os dados foram preservados.</p>}
      {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
      <Table variant="operational" density="compact" aria-label="Rotinas de acompanhamento">
        <TableHeader>
          <TableRow>
            <TableHead>Rotina</TableHead>
            <TableHead>Dias da semana</TableHead>
            <TableHead>Horários de Brasília</TableHead>
            <TableHead className="hidden lg:table-cell">Pergunta inicial</TableHead>
            <TableHead className="w-20 text-center">Ativa</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stored && !rows.length && <TableRow><TableCell colSpan={5} className="text-muted-foreground">Nenhuma rotina cadastrada.</TableCell></TableRow>}
          {rows.map(row => <TableRow key={row.id} className="cursor-pointer"
            onClick={event => {
              if (event.target instanceof Element && event.target.closest('button, input, [role="switch"]')) return;
              setEditing(row);
            }}>
            <TableCell>
              <button className="block max-w-64 cursor-pointer truncate rounded-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                title={row.name} onClick={() => setEditing(row)}>{row.name}</button>
            </TableCell>
            <TableCell>{row.days.map(day => weekdays[day]).join(", ")}</TableCell>
            <TableCell className="max-w-56 whitespace-normal tabular-nums">{row.times.join(", ")}</TableCell>
            <TableCell className="hidden max-w-64 truncate text-muted-foreground lg:table-cell" title={row.question}>{row.question}</TableCell>
            <TableCell className="text-center">
              <Switch
                className="align-middle"
                aria-label={`Rotina ativa: ${row.name}`}
                checked={row.active}
                onCheckedChange={active => {
                  void save({ ...row, active }).catch(cause => setNotice(cause instanceof RoutineSaveError
                    ? cause.message : "Não foi possível salvar o estado da rotina."));
                }}
              />
            </TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
      <Sheet open={!!editing} onOpenChange={open => { if (!open) setEditing(null); }}>
        <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:w-xl">
          <SheetHeader><SheetTitle>{editing?.name ? "Editar rotina" : "Nova rotina"}</SheetTitle></SheetHeader>
          {editing && <AgentEditor agent={agent} saved={editing} title={title} onSave={save} onCancel={() => setEditing(null)} />}
        </SheetContent>
      </Sheet>
    </section>
    {company && projects && <ProjectContacts context={company.context} deny={company.deny}
      catalogRevision={company.snapshot.revision} routines={rows.filter(row => row.active)} />}
    </>
  );
}

function AgentEditor({ agent, saved, title, onSave, onCancel }: {
  agent: string;
  saved: Routine;
  title: string;
  onSave: (value: Routine) => Promise<void>;
  onCancel: () => void;
}) {
  const projects = agent === "projetos";
  const creating = !saved.name;
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState("");
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const result = routine.safeParse(draft);
  const times = draft.times.filter(Boolean).sort();
  const count = new Set(times).size;
  const duplicate = count !== times.length;
  function change(patch: Partial<Routine>) {
    setDraft({ ...draft, ...patch });
    setNotice("");
  }

  const blockersOption = (
    <label className="flex items-center justify-between gap-4">Perguntar sobre impedimentos
      <Switch checked={draft.blockers} onCheckedChange={blockers => change({ blockers })} />
    </label>
  );
  const confirmationOption = (
    <label className="flex items-center justify-between gap-4">
      {projects ? "Pedir confirmação antes de mudar o status" : "Pedir confirmação antes de registrar o relato"}
      <Switch checked={draft.confirm} onCheckedChange={confirm => change({ confirm })} />
    </label>
  );

  const preview = (
    <aside className="rounded-xl border border-foreground/20 bg-background text-sm text-foreground">
      <h2 className="flex items-center gap-2 border-b border-foreground/15 px-5 py-4 font-semibold"><MessageSquareText className="size-4" />Prévia no Slack</h2>
      <div className="space-y-3 p-5">
        <p className="text-xs font-medium text-foreground/80 tabular-nums">{draft.days.map(d => weekdays[d]).join(", ") || "Sem dias definidos"} · {times.join(", ") || "Sem horário"}</p>
        <div className="space-y-2 rounded-lg border border-foreground/20 bg-foreground/10 dark:bg-foreground/15 p-4 leading-relaxed">
          <p className="font-semibold">{title}</p>
          <p className="wrap-anywhere">Olá, Ana. {projects
            ? "Estou acompanhando a tarefa “Preparar a VSL” do projeto Horizonte."
            : draft.name.trim() ? `Estou acompanhando a rotina “${draft.name.trim()}”.` : "Estou acompanhando a rotina da equipe."}</p>
          <p className="whitespace-pre-wrap wrap-anywhere">{draft.question.trim()}</p>
          {draft.blockers && <p>{blockerQuestion}</p>}
        </div>
        <p className="text-foreground/80">{draft.confirm ? "O agente pede confirmação antes de prosseguir." : "O agente segue sem pedir confirmação adicional."}</p>
      </div>
    </aside>
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col"
      onSubmit={async event => {
        event.preventDefault();
        if (!result.success) return;
        try {
          await onSave(result.data);
        } catch (cause) {
          setNotice(cause instanceof RoutineSaveError ? cause.message : "Não foi possível salvar neste navegador.");
        }
      }}>
      <div className="min-h-0 min-w-0 flex-1 space-y-6 overflow-y-auto px-5 pb-5 text-sm">
        <label className="block font-medium">Nome da rotina
          <Input required maxLength={100} className="mt-2"
            placeholder={projects ? "Ex. Revisão semanal de entregas" : "Ex. Reunião diária da equipe"}
            value={draft.name} onChange={event => change({ name: event.target.value })} />
        </label>
        <fieldset className="grid min-w-0 grid-cols-1 gap-y-5">
          <legend className="sr-only">Agenda de acompanhamento</legend>
          <div className="min-w-0">
            <p className="mb-2">Dias da semana</p>
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {weekdays.map((day, i) => {
                const active = draft.days.includes(i);
                return <Button key={day} type="button" variant="outline" aria-pressed={active}
                  className={cn("w-full min-w-0 px-0", active && "bg-foreground text-background hover:bg-foreground/85 font-semibold")}
                  onClick={() => change({ days: active ? draft.days.filter(d => d !== i) : [...draft.days, i].sort() })}>
                  {day}
                </Button>;
              })}
            </div>
            {!draft.days.length && <p role="alert" className="mt-2 text-destructive">Escolha pelo menos um dia.</p>}
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>Horários de Brasília</p>
              <span aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
                {count === 1 ? "1 vez por dia" : `${count} vezes por dia`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {draft.times.map((time, index) => (
                <div key={index} className="flex h-8 items-center rounded-lg bg-input pr-1">
                  <Input type="time" required
                    className="w-28 bg-transparent px-2 text-sm tabular-nums"
                    aria-label={draft.times.length === 1 ? "Horário de Brasília" : `Horário de Brasília ${index + 1}`}
                    value={time} onChange={event => change({
                      times: draft.times.map((item, i) => i === index ? event.target.value : item),
                    })} />
                  {draft.times.length > 1 && (
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remover horário ${index + 1}`}
                      onClick={() => change({ times: draft.times.filter((_, i) => i !== index) })}>
                      <X />
                    </Button>
                  )}
                </div>
              ))}
              <Button type="button" variant="ghost" className="rounded-lg border-dashed border-foreground/25 px-2.5"
                onClick={() => change({ times: [...draft.times, ""] })}>
                <Plus /> Adicionar horário
              </Button>
            </div>
            {duplicate && <p role="alert" className="text-destructive">Use horários diferentes.</p>}
          </div>
          <div className="col-span-full mt-1 space-y-4 border-t pt-5">
            {blockersOption}
            {confirmationOption}
          </div>
        </fieldset>
        <div className="space-y-4 border-t pt-5">
          <label className="block text-base font-semibold">Pergunta inicial
            <textarea required maxLength={280} rows={3} className="mt-3 block w-full rounded-lg border bg-background p-3 text-sm font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={draft.question} onChange={e => change({ question: e.target.value })} />
          </label>
          {!draft.question.trim() && <p role="alert" className="text-destructive">Escreva uma pergunta.</p>}
        </div>
        {preview}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t p-5">
        <span role="status" className="mr-auto text-xs text-muted-foreground">{notice || (dirty && "Alterações pendentes")}</span>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!dirty || !result.success}>{creating ? "Criar rotina" : "Salvar alterações"}</Button>
      </div>
    </form>
  );
}
