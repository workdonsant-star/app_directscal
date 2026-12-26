import { LocalMetaPublish, type useLocalMeta } from "./local-meta-ads";
import { MetaAds } from "./demo-meta";
import { useRef, useState, type ReactNode } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { Archive, ArchiveRestore, ChevronDown, CircleDashed, Ellipsis, Flag, Target, Trash2, Users, X } from "lucide-react";
import { TableSelectionBar, TableSelectionCheckbox } from "@/components/ui/table-selection";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { PopoverContent } from "@/components/ui/popover";
import { changeDemoDrSubtaskLifecycle, creativeFields } from "@/lib/data/demo/demo-state";
import { demoDrOwners, demoDrPriorities, demoDrTaskSeeds, type DemoDrTask, type DemoDrTaskFields, type DemoDrTagProperty } from "@/lib/data/demo/demo-dr-operations";
import { changeDemoDrTaskLifecycle, demoDrPipelineSettings } from "@/lib/data/demo/demo-state";
import { cn } from "@/lib/utils";
import { DemoDrDateRangePicker, describeDemoDrDateRange } from "./demo-dr-date-range";
import { DemoDrOfferIcon, useDemoDrOffers } from "./demo-dr-offer-picker";
import { DemoDrAvatar } from "./demo-dr-person";
import { DemoDrPriorityIcon } from "./demo-dr-priority";
import { saveDemoDrMove, withDemoDrMove, readyAdFields } from "./demo-dr-subtasks";
import { DemoDrBoardViewProvider } from "./demo-dr-board-settings";
import { DemoDrStatusMarker } from "./demo-dr-status-marker";
import { demoDrStatusViews } from "./demo-dr-statuses";
import { batchFieldClass, demoDrPropertiesForPipeline, DemoDrOptionsProperty, DemoDrPersonProperty, DemoDrFileProperty, DemoDrUrlEditor } from "./demo-dr-tag-properties";
import { saveDemoDrTaskBatch, updateDemo, useDemo, withDemoDrActivity, withReadyAdStatus } from "./demo-store";

const action = "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 outline-none hover:bg-action-neutral-hover aria-expanded:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-3.5 [&_svg]:stroke-[1.75] [&_svg]:text-muted-foreground hover:[&_svg]:text-current";
const emptyDates = { startOn: null, startTime: null, dueOn: null, dueTime: null };
type Patch = Partial<DemoDrTaskFields>;

export function TaskSelection({ rows, archived, children, announce, readyAds, subtasks, meta }: {
  meta?: ReturnType<typeof useLocalMeta>;
  subtasks?: boolean;
  readyAds?: boolean;
  rows: DemoDrTask[];
  archived: boolean;
  children: (checkbox: (task?: DemoDrTask) => ReactNode) => ReactNode;
  announce: (text: string) => void;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const visible = new Map(rows.map((task) => [task.id, task]));
  const tasks = ids.flatMap((id) => visible.get(id) ?? []);
  // Uma linha pode desaparecer ao recolher um grupo ou editar um campo filtrado.
  if (tasks.length !== ids.length) setIds(tasks.map(({ id }) => id));
  const all = visible.size > 0 && visible.size === tasks.length;
  const [fromHeader, setFromHeader] = useState(false);
  const header = useRef<HTMLInputElement | null>(null);

  const anchor = useRef<HTMLInputElement | null>(null);
  const clicked = useRef<HTMLInputElement | null>(null);

  function checkbox(task?: DemoDrTask) {
    return <TableSelectionCheckbox compact={subtasks} ref={task ? (node) => {
      if (node && task.id === ids[0] && (!anchor.current || node === clicked.current)) anchor.current = node;
      if (node) return () => { if (anchor.current === node) anchor.current = null; };
    } : (node) => {
      header.current = node;
      if (node) node.indeterminate = !!tasks.length && !all;
    }} disabled={!visible.size} checked={task ? ids.includes(task.id) : all}
      aria-label={task ? `Selecionar ${task.title}` : readyAds ? "Selecionar todos os anúncios visíveis" : subtasks ? "Selecionar todas as subtarefas" : "Selecionar todas as tarefas visíveis"}
      onChange={({ currentTarget }) => {
        const { checked } = currentTarget;
        setFromHeader(!task && checked);
        if (!ids.length || !task) clicked.current = task ? currentTarget : null;
        if (!task) setIds(checked ? [...visible.keys()] : []);
        else setIds(checked ? [...ids, task.id] : ids.filter((id) => id !== task.id));
      }} />;
  }

  return <div className="min-w-0">
    {!!tasks.length && <TableSelectionBar inline={subtasks} anchor={fromHeader && all ? header : anchor}><BulkActions meta={meta} subtasks={subtasks} readyAds={readyAds} tasks={tasks} archived={archived} announce={announce} clear={() => {
      setIds([]);
      header.current?.focus({ preventScroll: true });
    }} /></TableSelectionBar>}
    {children(checkbox)}
  </div>;
}

function BulkMenu({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger className={action}>{icon}{label}</DropdownMenuTrigger>
    <DropdownMenuContent side="top" align="start" className={cn(menuSurfaceClass, "max-h-72 w-auto min-w-44 overflow-y-auto")}>
      {children}
    </DropdownMenuContent>
  </DropdownMenu>;
}

function BulkActions({ tasks, archived, announce, clear, readyAds, subtasks, meta }: {
  meta?: ReturnType<typeof useLocalMeta>;
  subtasks?: boolean;
  readyAds?: boolean;
  tasks: DemoDrTask[]; archived: boolean; announce: (text: string) => void; clear: () => void;
}) {
  const { state } = useDemo();
  const offers = useDemoDrOffers();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const cancel = useRef<HTMLButtonElement>(null);
  const pipelines = [...new Set(tasks.map(({ pipeline }) => pipeline))];
  const statuses = pipelines.map((pipeline) => demoDrStatusViews(demoDrPipelineSettings(state, readyAds ? "trafego" : pipeline)));
  const shared = statuses[0].filter((status) => statuses.every((list) =>
    list.some(({ id, name, deleted }) => !deleted && id === status.id && name === status.name)));
  const properties = pipelines.map((pipeline) => demoDrPropertiesForPipeline(state, pipeline, readyAds));
  const common = properties[0].filter((field) => properties.every((list) => list.some((other) =>
    other.id === field.id && other.type === field.type && other.name === field.name &&
    JSON.stringify(other.options) === JSON.stringify(field.options))));
  const count = tasks.length;
  const noun = readyAds ? "anúncio" : subtasks ? "subtarefa" : "tarefa";
  const label = `${count} ${noun}${count === 1 ? "" : "s"}`;

  function save(fields: Patch | ((previous: Patch) => Patch), message: string) {
    const saved = saveDemoDrTaskBatch(tasks.map(({ id }) => ({
      taskId: id, fields: typeof fields === "function" ? fields(readyAds ? readyAdFields(state, id) : creativeFields(state, id) ?? { ...demoDrTaskSeeds[id], ...state.drTaskDetails?.[id] }) : fields,
    })), message);
    setError(saved ? "" : "Não foi possível aplicar o valor a todas as tarefas.");
    if (saved) announce(`${label} · ${message}`);
    return saved;
  }

  function lifecycle(operation: "archive" | "restore" | "delete") {
    const verb = operation === "delete" ? "Excluiu" : archived ? "Restaurou" : "Arquivou";
    const groups = new Map<string, string[]>();
    for (const { id } of tasks) {
      const [parent, child] = id.split("~");
      const key = child ? parent : "";
      const ids = groups.get(key) ?? [];
      ids.push(id);
      groups.set(key, ids);
    }
    updateDemo(current => {
      let next = current;
      for (const [parentId, ids] of groups) {
        if (!parentId) {
          for (const id of ids) {
            next = changeDemoDrTaskLifecycle(next, id, operation);
            if (operation !== "delete") next = withDemoDrActivity(next, id, `${verb} a tarefa.`);
          }
          continue;
        }
        const changed = changeDemoDrSubtaskLifecycle(next, parentId, ids, operation);
        if (changed === next) return current;
        next = changed;
        if (operation !== "delete") {
          for (const id of ids) next = withDemoDrActivity(next, id, `${verb} a subtarefa.`);
        }
        next = withDemoDrActivity(next, parentId, `${verb} ${ids.length} subtarefa${ids.length === 1 ? "" : "s"}.`);
      }
      return next;
    });
    announce(`${operation === "delete" ? "Exclusão" : archived ? "Restauração" : "Arquivamento"} de ${label}.`);
    clear();
  }

  return <>

      {error && <p role="alert" className="mb-2 rounded-md bg-popover p-2 text-sm text-destructive">{error}</p>}
      <div role="group" aria-label="Ações em lote"
        className={cn("flex w-max max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border/70 bg-popover p-1 text-xs font-medium whitespace-nowrap text-popover-foreground shadow-md", subtasks && "w-full flex-wrap [&>button]:flex-auto [&>button]:px-1.5")}>
        <span aria-live="polite" className="flex items-center px-2 text-brand-600 tabular-nums dark:text-brand-300">{count} {readyAds ? "selecionado" : "selecionada"}{count === 1 ? "" : "s"}</span>
        {readyAds && !archived && (meta
          ? count === 1 ? <LocalMetaPublish key={tasks[0].id} meta={meta} title={tasks[0].title} className={action} />
            : <span className="px-2 text-muted-foreground">Selecione um criativo para subir</span>
          : <MetaAds tasks={tasks} className={action} />)}
        <BulkMenu label="Status" icon={<CircleDashed />}>
          {!shared.length && <DropdownMenuItem disabled>Sem status em comum</DropdownMenuItem>}
          {shared.map((status) => <DropdownMenuItem key={status.id} onClick={() => {
            const saved = saveDemoDrMove((current) => tasks.reduce((next, task) => {
              if (readyAds) return withReadyAdStatus(next, task, status.id, status.name);
              if (task.status === status.id) return next;
              const origin = statuses[pipelines.indexOf(task.pipeline)].find(({ id }) => id === task.status)?.name ?? task.status;
              return withDemoDrMove(next, task.id, task.status, status.id, `Moveu de ${origin} para ${status.name}.`);
            }, current), setError);
            if (!saved) return;
            announce(`Status de ${label} definido como ${status.name}.`);
          }}>{readyAds ? <DemoDrBoardViewProvider scope="trafego"><DemoDrStatusMarker status={status.id} /></DemoDrBoardViewProvider> : <DemoDrStatusMarker status={status.id} />}{status.name}</DropdownMenuItem>)}
        </BulkMenu>
        {!readyAds && <>
        <DemoDrDateRangePicker className={cn(action, "text-foreground!")} value={emptyDates}
          onSave={(range) => save(range, range.startOn || range.dueOn ? `Definiu o período ${describeDemoDrDateRange(range)}.` : "Removeu as datas.")} />
        <BulkMenu label="Responsável" icon={<Users />}>
          {demoDrOwners.map((owner) => <DropdownMenuItem key={owner} onClick={() => save({ owner }, `Atribuiu a ${owner}.`)}>
            <DemoDrAvatar name={owner} />{owner}</DropdownMenuItem>)}
        </BulkMenu>
        </>}
        <BulkMenu label="Prioridade" icon={<Flag />}>
          {demoDrPriorities.map((priority) => <DropdownMenuItem key={priority} onClick={() => save({ priority }, `Alterou a prioridade para ${priority}.`)}>
            <DemoDrPriorityIcon priority={priority} />{priority}</DropdownMenuItem>)}
        </BulkMenu>
        {!readyAds && <BulkMenu label="Oferta" icon={<Target />}>
          <DropdownMenuItem onClick={() => save({ offerId: null }, "Removeu a oferta.")}>Sem oferta</DropdownMenuItem>
          {offers.map((offer) => <DropdownMenuItem key={offer.id} onClick={() => save({ offerId: offer.id }, `Vinculou à oferta ${offer.name}.`)}>
            <DemoDrOfferIcon offer={offer} />{offer.name}</DropdownMenuItem>)}
        </BulkMenu>}
        <BulkProperties subtasks={subtasks} readyAds={readyAds} key={JSON.stringify(tasks.map(({ id }) => id))} properties={common} save={save} />
        <button type="button" className={action} title={archived ? "Restaurar" : "Arquivar"} aria-label={readyAds ? (archived ? "Restaurar anúncios selecionados" : "Arquivar anúncios selecionados") : archived ? "Restaurar selecionadas" : "Arquivar selecionadas"}
          onClick={() => lifecycle(archived ? "restore" : "archive")}>{archived ? <ArchiveRestore /> : <Archive />}</button>
        <button type="button" className={cn(action, "hover:text-destructive")} title="Excluir" aria-label={readyAds ? "Excluir anúncios selecionados" : "Excluir selecionadas"} onClick={() => setDeleting(true)}><Trash2 /></button>
        <button type="button" className={action} title="Limpar seleção" aria-label="Limpar seleção" onClick={clear}><X /></button>
      </div>
    <Dialog open={deleting} onOpenChange={setDeleting}>
      <DialogContent initialFocus={cancel}>
        <DialogHeader><DialogTitle>Excluir {label}?</DialogTitle>
          <DialogDescription>{readyAds ? "Os anúncios selecionados serão excluídos também das esteiras de origem, junto com suas subtarefas, comentários e histórico. As levas das peças selecionadas serão mantidas." : subtasks ? "As subtarefas selecionadas serão excluídas com seus comentários e histórico." : "As tarefas selecionadas, suas subtarefas, comentários e histórico serão excluídos."} Esta ação não pode ser desfeita.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" ref={cancel} onClick={() => setDeleting(false)}>Cancelar</Button>
          <Button variant="destructive" onClick={() => lifecycle("delete")}>Excluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

function batchSelector(placeholder: string, labels: string[]) {
  return {
    triggerClassName: cn(batchFieldClass, "justify-between gap-2"),
    triggerContent: <>
      <span className={cn("truncate", labels.length > 0 && "text-foreground")}>{labels.join(", ") || placeholder}</span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
    </>,
  };
}

function BulkProperties({ properties, save, readyAds, subtasks }: {
  subtasks?: boolean;
  readyAds?: boolean;
  properties: DemoDrTagProperty[];
  save: (fields: Patch | ((previous: Patch) => Patch), message: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<string>();
  const [draft, setDraft] = useState<Patch>({});
  const property = properties.find(({ id }) => field === id);
  const item = cn(action, "w-full justify-start rounded-md px-2");
  function choose(id?: string) {
    setField(id);
    setDraft({});
  }
  function apply(links?: DemoDrTaskFields["urls"][string]) {
    if (!property) return;
    const { id, name, options, type } = property;
    const saved = save((previous) => {
      switch (type) {
        case "person": return { people: { ...previous.people, [id]: draft.people?.[id] ?? [] } };
        case "file": return { files: { ...previous.files, [id]: draft.files?.[id] ?? [] } };
        case "url": return { urls: { ...previous.urls, [id]: links ?? [] } };
        default: {
          const other = (previous.tags ?? []).filter((tag) => !options.some((option) => option.id === tag));
          return { tags: [...other, ...(draft.tags ?? [])] };
        }
      }
    }, `Atualizou ${name} em lote.`);
    if (saved) setOpen(false);
  }
  return <BasePopover.Root open={open} onOpenChange={(next) => { if (next) choose(); setOpen(next); }}>
    <BasePopover.Trigger className={action} title="Mais propriedades" aria-label="Mais propriedades"><Ellipsis /></BasePopover.Trigger>
    <PopoverContent side="top" align="end" className={cn(menuSurfaceClass, "max-h-[60vh] w-72 overflow-y-auto p-1.5 text-sm")}>
      {!field ? <>
        {!readyAds && <button type="button" className={item} onClick={() => { if (save(emptyDates, "Removeu as datas.")) setOpen(false); }}>Limpar datas</button>}
        <button type="button" className={item} onClick={() => choose(":title")}>{readyAds ? "Renomear anúncios" : subtasks ? "Renomear subtarefas" : "Renomear tarefas"}</button>
        {properties.map(({ id, name }) => <button type="button" className={item} key={id} onClick={() => choose(id)}>{name}</button>)}
      </> : <div className="space-y-2 p-1">
        <p className="font-medium">{property?.name ?? (readyAds ? "Nome do anúncio" : subtasks ? "Nome da subtarefa" : "Nome da tarefa")}</p>
        <p className="text-xs text-muted-foreground">O novo valor substitui o atual em {readyAds ? "todos os anúncios selecionados" : subtasks ? "todas as subtarefas selecionadas" : "todas as tarefas selecionadas"}.</p>
        {field === ":title" && <Input autoFocus aria-label="Novo nome" placeholder="Digite o novo nome" className={batchFieldClass}
          value={draft.title ?? ""} maxLength={160} onChange={(event) => setDraft({ title: event.target.value })} />}
        {property && (property.type === "person"
          ? <DemoDrPersonProperty {...batchSelector("Selecione pessoas", draft.people?.[field] ?? [])} property={property} selected={draft.people?.[field] ?? []} onChange={(people) => setDraft({ people: { [field]: people } })} />
          : property.type === "file"
          ? <DemoDrFileProperty {...batchSelector("Escolha arquivos", draft.files?.[field]?.map(file => file.name) ?? [])} property={property} selected={draft.files?.[field] ?? []} onChange={(files) => setDraft({ files: { [field]: files } })} />
          : property.type === "url"
          ? <DemoDrUrlEditor property={property} batch={{ back: () => choose(), apply }} selected={draft.urls?.[field] ?? []} onChange={(urls) => setDraft({ urls: { [field]: urls } })} />
          : <DemoDrOptionsProperty property={property} allowManage={!!subtasks}
              {...batchSelector(property.type === "category" ? "Selecione uma opção" : "Selecione uma ou mais opções",
                property.options.filter(option => draft.tags?.includes(option.id)).map(option => option.label))}
              selected={draft.tags ?? []} onChange={tags => setDraft({ tags })} />)}
        {property?.type !== "url" && <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => choose()}>Voltar</Button>
          {property ? <Button size="sm" onClick={() => apply()}>{draft.tags?.length || draft.people?.[field]?.length || draft.files?.[field]?.length ? "Aplicar" : "Limpar campo"}</Button>
            : <Button size="sm" disabled={!draft.title?.trim()} onClick={() => { if (save(draft, `Renomeou para "${draft.title}".`)) setOpen(false); }}>Aplicar</Button>}
        </div>}
      </div>}
    </PopoverContent>
  </BasePopover.Root>;
}
