"use client";

import { type MouseEvent, type ReactElement, type ReactNode, useRef, useSyncExternalStore, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Bot, CalendarCheck, ListChecks, MessageSquareText, Plus, X, type LucideIcon } from "lucide-react";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { ProjectContacts } from "@/components/operations/project-contacts";
import { ProjectPilotSettings } from "@/components/operations/project-pilot";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { blockerQuestion, agentRoutine as routine, agentRoutines as collection, legacyAgentSettings as settings, localAgentInput, localAgents, demoAgents, builtIns, defaults, type AgentChange, type AgentSnapshot, type LocalAgent, type DemoAgent, type DemoTemplateId, type AgentRoutine as Routine } from "@/lib/contracts/local-agents";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
function dayRange(days: number[]) {
  const last = days.length - 1;
  return days.length > 2 && days[last] - days[0] === last
    ? `${weekdays[days[0]]} a ${weekdays[days[last]].toLowerCase()}`
    : days.map(day => weekdays[day]).join(", ");
}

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

export function parseCatalog(raw: string, demo = false): DemoAgent[] | null {
  try {
    return (demo ? demoAgents : localAgents).parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

type CompanyAgents = {
  context: string;
  preparation: ReactNode;
  deny: (message: string) => void;
  snapshot: AgentSnapshot;
  save: (change: AgentChange) => Promise<void>;
  importer: ReactNode;
};

const agentIcons: Record<string, LucideIcon> = { projetos: ListChecks, rotinas: CalendarCheck };

type AgentTemplate = {
  id: DemoTemplateId;
  name: string;
  description: string;
  trigger: ReactElement;
  preview: ReactNode;
};

export type AgentGalleryProps = {
  profiles: DemoAgent[];
  renderAdd: (template: AgentTemplate) => ReactNode;
};

export type AgentPanel = {
  profiles?: { id: string; name: string; description: string; icon: LucideIcon }[];
  gallery: (props: AgentGalleryProps) => ReactNode;
  templateIcon: (id: DemoTemplateId) => LucideIcon;
  delegate: (agent: string, name: string, templateId?: DemoTemplateId) => ReactNode;
  status: Record<string, string>;
  waiting: Record<string, number>;
  before: (agent: string, templateId?: DemoTemplateId) => ReactNode;
  after: (agent: string) => ReactNode;
};

function AgentMark({ id, icon, large }: { id: string; icon?: LucideIcon; large?: boolean }) {
  const Icon = icon ?? agentIcons[id] ?? Bot;
  return (
    <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-lg border bg-background",
      large ? "size-11 [&>svg]:size-5" : "size-8 [&>svg]:size-4")}><Icon /></span>
  );
}

// A troca de agente não depende do servidor. O histórico mantém o endereço e o botão Voltar.
export function selectAgent(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", event.currentTarget.href);
}

export function AgentSettings({ scope, company, panel }: {
  panel?: AgentPanel;
  scope: string;
  company?: CompanyAgents;
}) {
  const page = useRef<HTMLElement>(null);
  const search = useSearchParams();
  const params = search.getAll("agente");
  const selected = params.length === 1 ? params[0] : undefined;
  const catalogKey = `symbach:agents:${scope}:catalog`;
  const raw = useSyncExternalStore(subscribe, () => company ? "[]" : readCatalog(catalogKey), () => null);
  const custom: DemoAgent[] | null = company?.snapshot.catalog.profiles ?? parseCatalog(raw ?? "[]", true);
  const extra = panel?.profiles ?? [];
  const agents = [...builtIns, ...extra, ...(custom ?? [])];
  const chosen = agents.find(agent => agent.id === selected);
  const current = chosen ?? agents[0];
  const editable = "revision" in current ? current : undefined;
  const icon = (agent: typeof current) => "templateId" in agent && agent.templateId
    ? panel?.templateIcon(agent.templateId) : extra.find(item => item.id === agent.id)?.icon;
  const storageKey = `symbach:agents:${scope}:${current.id}`;
  const dialogProps = { catalogKey, company, reserved: extra };
  const disabled = raw === null || !custom;

  const team = (
    <div className="grid items-start gap-5 @lg:grid-cols-[minmax(180px,30%)_minmax(0,1fr)] @3xl:gap-8">
      <div className={cn("min-w-0 flex-col gap-3 @lg:flex", chosen ? "hidden" : "flex")}>
        <nav aria-label="Agentes" className="grid gap-1">
          {agents.map(agent => {
            const waiting = panel?.waiting[agent.id] ?? 0;
            return (
              <Link key={agent.id} href={`?agente=${agent.id}`} prefetch={false} onClick={selectAgent}
                aria-current={agent === current ? "true" : undefined}
                className={cn("flex items-start gap-3 rounded-lg p-3 text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring",
                  agent === current && "@lg:bg-muted")}>
                <AgentMark id={agent.id} icon={icon(agent)} />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">{agent.name}</span>
                  <span className="mt-0.5 block text-[13px] text-muted-foreground">{panel?.status[agent.id] ?? agent.description}</span>
                  {"active" in agent && !agent.active && <span className="mt-1 block text-xs text-muted-foreground">Desativado</span>}
                </span>
                {waiting > 0 && (
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-xs font-medium text-primary-foreground tabular-nums">
                    {waiting}<span className="sr-only"> {waiting === 1 ? "decisão espera você" : "decisões esperam você"}</span>
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        {!custom && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os agentes deste navegador.</p>}
        <div className="flex flex-wrap items-center gap-2 px-3">
          <AgentDialog {...dialogProps} disabled={disabled} />
          {company?.importer}
        </div>
      </div>
      <article key={current.id} aria-labelledby="agent-title"
        className={cn("min-w-0 flex-col gap-8 @lg:flex @lg:border-l @lg:pl-5 @3xl:pl-8", chosen ? "flex" : "hidden")}>
        <Link href="?" prefetch={false} onClick={selectAgent} className="-mb-4 flex items-center gap-2 self-start rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @lg:hidden">
          <ArrowLeft className="size-4" />Todos os agentes
        </Link>
        <header className={cn("flex items-start gap-4", panel && "flex-wrap")}>
          <AgentMark id={current.id} icon={icon(current)} large />
          <div className={cn("min-w-0 flex-1 wrap-anywhere", panel && "basis-40")}>
            <h2 id="agent-title" className="text-ui-title">{current.name}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{current.description}</p>
          </div>
          <div className="flex items-center gap-2 empty:hidden">
            {editable?.active !== false && panel?.delegate(current.id, current.name, editable?.templateId)}
            {editable && <AgentDialog {...dialogProps} agent={editable} />}
          </div>
        </header>
        {editable?.active !== false && panel?.before(current.id, editable?.templateId)}
        {editable && !editable.active
          ? <p className="text-sm text-muted-foreground">Este perfil está desativado. As rotinas foram preservadas e voltam quando você ativar o perfil em Editar.</p>
          : raw !== null && !extra.some(item => item.id === current.id) && <AgentForm key={storageKey} agent={current.id} title={current.name}
            storageKey={storageKey} company={company} />}
        {panel?.after(current.id)}
      </article>
    </div>
  );

  return (
    <AppPage ref={page} className="@container gap-6">
      <AppPageHeader variant="cover"
        title="Agentes"
        description={panel && "Acompanhe o trabalho dos agentes e escolha quais tarefas delegar ao Symbach."} />
      {panel ? (
        <Tabs className="min-w-0 gap-6" value={search.get("aba") === "galeria" ? "galeria" : "equipe"}
          onValueChange={value => {
            const url = new URL(window.location.href);
            if (value === "galeria") url.searchParams.set("aba", "galeria");
            else url.searchParams.delete("aba");
            window.history.pushState(null, "", url);
          }}>
          <TabsList variant="selector" aria-label="Agentes">
            <TabsTrigger value="equipe">Minha equipe</TabsTrigger>
            <TabsTrigger value="galeria">Galeria de agentes</TabsTrigger>
          </TabsList>
          <TabsContent value="equipe" keepMounted className="min-w-0">{team}</TabsContent>
          <TabsContent value="galeria" className="min-w-0">
            {!custom && <p role="alert" className="mb-4 text-destructive">Não foi possível carregar os agentes deste navegador.</p>}
            {panel.gallery({
              profiles: custom ?? [],
              renderAdd: template => <AgentDialog {...dialogProps} disabled={disabled} template={template}
                onAdded={id => {
                  window.history.pushState(null, "", `?agente=${id}`);
                  page.current?.scrollTo(0, 0);
                }} />,
            })}
          </TabsContent>
        </Tabs>
      ) : team}
    </AppPage>
  );
}

function AgentDialog({ catalogKey, disabled, agent, company, template, reserved, onAdded }: {
  company?: CompanyAgents;
  catalogKey: string;
  disabled?: boolean;
  agent?: DemoAgent;
  reserved: { name: string }[];
  template?: AgentTemplate;
  onAdded?: (id: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [original, setOriginal] = useState<LocalAgent>();
  const [active, setActive] = useState(true);
  const [open, setOpen] = useState(false);
  const [customize, setCustomize] = useState(false);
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
    const rows = parseCatalog(readCatalog(catalogKey), true);
    if (!rows) return setError("Não foi possível carregar os agentes deste navegador.");
    if (original && rows.find(row => row.id === original.id)?.revision !== original.revision) {
      return setError("Este agente mudou em outra aba. Copie suas alterações e reabra o perfil.");
    }
    if ([...builtIns, ...reserved, ...rows.filter(row => row.id !== original?.id)].some(row =>
      row.name.localeCompare(input.data.name, "pt-BR", { sensitivity: "accent" }) === 0)) {
      return setError("Já existe um agente com esse nome.");
    }
    if (template && rows.some(row => row.templateId === template.id)) {
      return setError("Este modelo já está na equipe.");
    }
    let id: string;
    try {
      id = original?.id ?? crypto.randomUUID();
      const next = original
        ? rows.map(row => row.id === original.id
          ? { ...row, ...input.data, active, revision: row.revision + 1 }
          : row)
        : [...rows, { ...input.data, id, templateId: template?.id }];
      localStorage.setItem(catalogKey, JSON.stringify(demoAgents.parse(next)));
    } catch {
      return setError("Não foi possível salvar neste navegador.");
    }
    window.dispatchEvent(new Event("symbach:agents"));
    setOpen(false);
    onAdded?.(id);
  }

  return (
    <Dialog open={open} onOpenChange={value => {
      if (value) {
        setOriginal(agent);
        setActive(agent?.active ?? true);
        setCustomize(false);
      }
      setError("");
      setOpen(value);
    }}>
      {template ? <DialogTrigger disabled={disabled} render={template.trigger} /> : agent ? (
        <DialogTrigger render={<Button variant="outline" size="sm" aria-label={`Editar ${agent.name}`} />}>
          Editar
        </DialogTrigger>
      ) : <DialogTrigger render={<Button variant="outline" size="sm" disabled={disabled} />}><Plus /> Novo</DialogTrigger>}
      {template && !customize ? (
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
          <DialogTitle>{template.name}</DialogTitle>
          <DialogDescription>{template.description}</DialogDescription>
          {template.preview}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={() => setCustomize(true)}>Usar modelo</Button>
          </DialogFooter>
        </DialogContent>
      ) : (
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{original ? "Editar agente" : template ? "Adicionar à equipe" : "Novo agente"}</DialogTitle>
          <DialogDescription>{original
            ? "Desativar preserva as rotinas. Salvar não agenda contatos nem envia mensagens."
            : company ? "O perfil ficará salvo na empresa. Nenhum contato será agendado."
            : template ? "Personalize o perfil para esta demo. Ele fica neste navegador e começa sem rotinas ou envios."
            : "O agente ficará salvo apenas neste navegador."}</DialogDescription>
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
              <Input name="name" autoFocus={!!template} defaultValue={original?.name ?? template?.name} required maxLength={100} placeholder="Ex. Gestor de qualidade" />
            </label>
            <label className="grid gap-2 font-medium">Função
              {template || agent?.templateId ? (
                <textarea name="description" defaultValue={original?.description ?? template?.description} required maxLength={280} rows={3}
                  className="w-full rounded-lg bg-input px-2.5 py-2 font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              ) : <Input name="description" defaultValue={original?.description} required maxLength={280} placeholder="Ex. Acompanha a revisão das entregas." />}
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
              <Button type="submit" disabled={pending || disabled}>{original ? "Salvar alterações" : template ? "Adicionar à equipe" : "Criar agente"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      )}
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
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="agent-routines">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 id="agent-routines" className="text-sm font-semibold">{company ? "Rotinas da empresa" : "Quando faz contato"}</h3>
        <Button variant="outline" size="sm" disabled={!stored} onClick={() => setEditing({ ...defaults(projects), id: crypto.randomUUID(), name: "" })}>
          <Plus /> Nova rotina
        </Button>
      </div>
      {company && <p className="text-sm text-muted-foreground">A DirectScal define os modelos de IA, as ferramentas e a política de contato. Ativar uma rotina não envia mensagens ao Slack.</p>}
      {!stored && <p role="alert" className="text-sm text-destructive">Não foi possível carregar as preferências deste navegador. Os dados foram preservados.</p>}
      {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
      <Table variant="operational" density="compact" aria-label="Rotinas de acompanhamento">
        <TableHeader>
          <TableRow>
            <TableHead>Rotina</TableHead>
            <TableHead>Dias</TableHead>
            <TableHead>Horários de Brasília</TableHead>
            <TableHead className="w-20 text-center">Ativa</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stored && !rows.length && <TableRow><TableCell colSpan={4} className="text-muted-foreground">Nenhuma rotina cadastrada.</TableCell></TableRow>}
          {rows.map(row => <TableRow key={row.id} className="cursor-pointer"
            onClick={event => {
              if (event.target instanceof Element && event.target.closest('button, input, [role="switch"]')) return;
              setEditing(row);
            }}>
            <TableCell className="max-w-72 py-2.5">
              <button className="block max-w-full cursor-pointer truncate rounded-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                title={row.name} onClick={() => setEditing(row)}>{row.name}</button>
              <span className="mt-0.5 block truncate text-[13px] text-muted-foreground" title={row.question}>{row.question}</span>
            </TableCell>
            <TableCell>{dayRange(row.days)}</TableCell>
            <TableCell className="max-w-56 whitespace-normal tabular-nums">{row.times.join(", ")}</TableCell>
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
    {company && projects && <ProjectPilotSettings key={company.context} context={company.context} deny={company.deny}>
      {access => <>
        {company.preparation}
        <ProjectContacts context={company.context} deny={company.deny} access={access}
          catalogRevision={company.snapshot.revision} routines={rows.filter(row => row.active)} />
      </>}
    </ProjectPilotSettings>}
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
