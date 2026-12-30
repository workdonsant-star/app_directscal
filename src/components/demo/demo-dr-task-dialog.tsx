"use client";

import { SubtaskColumns, useSubtaskColumns } from "@/components/subtask-columns";
import { subtaskStyles, TaskSectionAction, TaskChipSelect as DemoDrChipSelect, taskChipClass as chipClass, TaskTitleButton, TaskTitleInput } from "@/components/task-fields";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import {
  Check, GitBranch, Paperclip, Plus, Trash2, X,
} from "lucide-react";
import { TaskCommentForm } from "@/components/task-comment-controls";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { AdUrl as DemoDrAdUrl } from "../ad-url";
export { DemoDrAdUrl };
import { Table } from "@/components/ui/table";
import { TaskSelection } from "./demo-dr-task-selection";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  demoDrLegacyProperties, orderTaskProperties, demoDrChecklist, demoDrOwners, demoDrBoardIdentity, demoDrTaskTypeLabels,
  demoDrSubtasks, demoDrTaskDescriptions,
  demoDrAllTasks, demoDrDeadlineChange, demoDrTaskSeeds,
  type DemoDrStatus, type DemoDrTask, type DemoDrTaskFields, type DemoDrWorkItem, demoDrTaskComments } from "@/lib/data/demo/demo-dr-operations";
import { isDemoVideoAd, changeDemoDrSubtaskLifecycle, creativeFields, creativeSources, type DemoState } from "@/lib/data/demo/demo-state";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";
import styles from "./demo-dr-task-dialog.module.css";
import { DemoDrDateRangePicker, describeDemoDrDateRange, type DemoDrDateRange } from "./demo-dr-date-range";
import { DemoDrAvatar } from "./demo-dr-person";
import { demoDrTaskMetrics } from "@/lib/data/demo/demo-dr-offer-summary";
import { DemoDrLeadTime } from "./demo-dr-lead-time";
import { activeRule, evaluateName, linkedOffer, requiredFields, type Values } from "@/lib/contracts/nomenclature";
import { NamingInputs } from "./demo-naming";
import { DemoDrOfferPicker, useDemoDrOffers } from "./demo-dr-offer-picker";
import { DemoDrPriorityPicker } from "./demo-dr-priority";
import { DemoDrRichDescription } from "./demo-dr-rich-description";
import { useDemoDrStatuses } from "./demo-dr-statuses";
import { DemoDrTagProperties, DemoDrOptionsProperty, DemoDrPersonProperty, DemoDrUrlProperty, DemoDrFileProperty, useDemoDrTagProperties } from "./demo-dr-tag-properties";
import { DemoDrStatusMarker } from "./demo-dr-status-marker";
import { DemoDrCommentText, DemoDrTaskComments } from "./demo-dr-task-comments";
import { demoTaskAgentWork } from "@/lib/data/demo/demo-specialists";
import { DemoDrTaskAgent } from "./demo-dr-task-agent";
import { returnToCopy, saveDemoDrMove, withDemoDrMove, readyAdFields, createDemoDrSubtask, editingSubtasks, moveDemoDrSubtask, saveDemoDrSubtaskFields, type DemoDrSubtaskFields, type DemoDrSubtaskView } from "./demo-dr-subtasks";
import { createDemoDrTaskEntry, demoDrIsLeader, saveDemoDrTaskFields, updateDemo, useDemo, withDemoDrActivity } from "./demo-store";

type TaskDetails = NonNullable<DemoState["drTaskDetails"]>[string];
type Section = "subtasks" | "checklist" | "related";

// Chip no estilo Linear: só ícone e texto, superfície neutra apenas no hover e com o menu aberto.
const entryDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export { DemoDrChipSelect };

function SectionHeader({ title, count, onAdd, addLabel }: {
  title: string;
  count?: { done: number; total: number };
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <h3 className="font-heading text-ui-title">{title}</h3>
        {!!count?.total && (
          <span className="text-xs text-muted-foreground tabular-nums">{count.done} de {count.total}</span>
        )}
        {onAdd && (
          <Button type="button" variant="ghost" size="icon-sm" className="ml-auto" aria-label={addLabel} onClick={onAdd}>
            <Plus aria-hidden="true" />
          </Button>
        )}
      </div>
      {!!count?.total && (
        <div className={styles.progress} role="progressbar" aria-label={`Progresso de ${title}`}
          aria-valuemin={0} aria-valuemax={count.total} aria-valuenow={count.done}>
          <span style={{ width: `${(count.done / count.total) * 100}%` }} />
        </div>
      )}
    </div>
  );
}

function AddForm({ label, onAdd, onCancel, type = "text" }: {
  label: string;
  onAdd: (value: string) => string | void;
  onCancel: () => void;
  type?: "text" | "url";
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get("value") ?? "").trim();
    if (!value) return;
    const problem = onAdd(value);
    if (problem) { setError(problem); return; }
    setError("");
    form.reset();
  }
  return (
    // Um campo só, como o de comentário: o botão preto fica dentro do campo, à direita.
    <form onSubmit={submit} className="space-y-1">
      <div className="flex h-9 items-center gap-2 rounded-lg bg-input pr-1 pl-3">
        <input autoFocus type={type} name="value" aria-label={label} placeholder={label} required maxLength={type === "url" ? 2048 : 160}
          onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onCancel(); } }}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        <Button type="submit" size="sm" className="bg-foreground text-background hover:bg-foreground/85 hover:text-background active:bg-foreground/75">Adicionar</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}

function WorkItems({ title, addLabel, items, adding, onStartAdding, onStopAdding, onAdd, onToggle, onRemove }: {
  title: string;
  addLabel: string;
  items: DemoDrWorkItem[];
  adding: boolean;
  onStartAdding: () => void;
  onStopAdding: () => void;
  onAdd: (title: string) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <SectionHeader title={title} addLabel={addLabel} onAdd={adding ? undefined : onStartAdding}
        count={{ done: items.filter(({ done }) => done).length, total: items.length }} />
      {!!items.length && (
        <ul className="space-y-0.5">
          {items.map(({ id, title: itemTitle, done }) => (
            // Excluir aparece no hover (e no foco do teclado) à direita do item.
            <li key={id} className="group/item flex items-center gap-1 rounded-md hover:bg-muted/40">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 py-1.5">
                <input type="checkbox" checked={done} onChange={() => onToggle(id)} className="size-4 shrink-0 cursor-pointer accent-primary" />
                <span className={cn("break-words", done && "text-muted-foreground line-through")}>{itemTitle}</span>
              </label>
              <button type="button" onClick={() => onRemove(id)} aria-label={`Excluir ${itemTitle}`} title="Excluir"
                className="mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/item:opacity-100 hover:bg-action-neutral-hover hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddForm label={addLabel} onAdd={(value) => onAdd(value)} onCancel={onStopAdding} />}
    </section>
  );
}

function TaskEntries({ entries, empty, compact }: {
  entries: { id: string; author: string; text: string; createdAt: string }[];
  empty: string;
  compact?: boolean;
}) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className={compact ? "space-y-3" : "space-y-4"}>
      {entries.map((entry) => (
        <li key={entry.id} className={compact ? "text-sm" : "rounded-lg bg-background p-3 text-sm"}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {!compact && <DemoDrAvatar name={entry.author} />}
            <span className="font-medium">{entry.author}</span>
            <time dateTime={entry.createdAt} className="text-xs text-muted-foreground">
              {entryDate.format(new Date(entry.createdAt))}
            </time>
          </div>
          {compact ? <p className="mt-0.5 text-muted-foreground">{entry.text}</p> : <DemoDrCommentText text={entry.text} />}
        </li>
      ))}
    </ul>
  );
}

// Subtarefas na tarefa aberta em tabela: a bolinha muda o status sem abrir, o título abre a subtarefa
// nesta mesma modal e responsável, prioridade e datas editam na própria célula. Criar usa uma linha nova
// da tabela, com o responsável da tarefa mãe já preenchido. Colunas extras: uma por propriedade
// personalizada preenchida em pelo menos uma subtarefa.
const { control: cellControl, head, cell } = subtaskStyles;
const emptyRange: DemoDrDateRange = { startOn: null, startTime: null, dueOn: null, dueTime: null };

export function DemoDrOwnerCell({ value, onChange, className = cellControl }: { value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <DemoDrChipSelect label="Responsável" value={value} className={className}
      options={demoDrOwners.map((owner) => ({ value: owner, label: owner }))}
      onChange={onChange}
      display={<><DemoDrAvatar name={value} className="data-[size=sm]:size-5" /><span className="truncate">{value}</span></>}
      renderOption={(owner) => <span className="inline-flex items-center gap-2"><DemoDrAvatar name={owner} />{owner}</span>} />
  );
}

function SubtaskList({ parent, subtasks, adding, onStartAdding, onStopAdding, onOpen, onMove, onRemove, onAnnounce }: {
  parent: DemoDrTask;
  subtasks: DemoDrSubtaskView[];
  adding: boolean;
  onStartAdding: () => void;
  onStopAdding: () => void;
  onOpen: (id: string) => void;
  onMove: (view: DemoDrSubtaskView, status: DemoDrStatus) => void;
  onRemove: (itemId: string) => void;
  onAnnounce: (message: string) => void;
}) {
  const { state } = useDemo();
  const properties = useDemoDrTagProperties();
  const statuses = useDemoDrStatuses();
  const [draftTitle, setDraftTitle] = useState("");
  const [draftOwner, setDraftOwner] = useState(parent.owner);
  const [creative, setCreative] = useState(parent.taskType === "creative_batch");
  const [values, setValues] = useState<Values>({});
  const offer = useDemoDrOffers().find(item => item.id === parent.offerId);
  const linked = { ...linkedOffer(offer), ...(parent.batch && { batch: parent.batch }), parent: parent.title, owner: draftOwner };
  const rule = activeRule(state.namingRules, "creative");
  const generated = creative && rule ? evaluateName(rule, { ...values, ...linked, custom: draftTitle }) : null;
  const name = generated ? ("name" in generated ? generated.name : "") : draftTitle.trim();
  const [draftPriority, setDraftPriority] = useState<DemoDrTaskFields["priority"]>("Normal");
  const [draftRange, setDraftRange] = useState<DemoDrDateRange>(emptyRange);
  const [showArchived, setShowArchived] = useState(false);
  const archivedIds = new Set(state.drArchivedTaskIds);
  const archivedCount = subtasks.filter(view => archivedIds.has(view.id)).length;
  if (showArchived && !archivedCount) setShowArchived(false);
  const archived = showArchived && archivedCount > 0;
  const rows = subtasks.filter(view => archivedIds.has(view.id) === archived).map(view => {
    const details = creativeFields(state, view.id) ?? state.drTaskDetails?.[view.id];
    const owner = details?.owner ?? parent.owner;
    const task: DemoDrTask = {
      id: view.id, title: view.title, status: view.status, owner, pipeline: parent.pipeline,
      offerId: details?.offerId === undefined ? parent.offerId : details.offerId,
    };
    return {
      view, task, owner, details,
      priority: details?.priority ?? "Normal",
      range: {
        startOn: details?.startOn ?? null, startTime: details?.startTime ?? null,
        dueOn: details?.dueOn ?? null, dueTime: details?.dueTime ?? null,
      },
    };
  });
  const visibility = useSubtaskColumns("demo:" + parent.pipeline);
  const shown = (id: string) => !visibility.hidden.includes(id);
  const available = orderTaskProperties(properties).filter(field =>
    !demoDrLegacyProperties.some(old => old.id === field.id && old.name === field.name) ||
    rows.some(({ details }) => details?.people?.[field.id]?.length || details?.urls?.[field.id]?.length ||
      details?.files?.[field.id]?.length || field.options.some(option => details?.tags?.includes(option.id))));

  const columns = available.filter(field => shown(field.id));

  function save(view: DemoDrSubtaskView, fields: DemoDrSubtaskFields, message: string) {
    const ok = saveDemoDrSubtaskFields(parent.id, view.id, fields, message);
    onAnnounce(ok ? `${view.title}: ${message}` : "Não foi possível salvar esse valor.");
    return ok;
  }

  function resetDraft() {
    setValues({});
    setDraftTitle(""); setDraftOwner(parent.owner); setDraftPriority("Normal"); setDraftRange(emptyRange);
  }

  function create() {

    if (!name) return;
    const range = draftRange.startOn || draftRange.dueOn ? draftRange : {};
    if (!createDemoDrSubtask(parent.id, name, { ...(creative && parent.taskType === "creative_batch" && draftOwner === parent.owner ? {} : { owner: draftOwner }), priority: draftPriority, ...range }, creative)) {
      onAnnounce("Não foi possível criar a subtarefa.");
      return;
    }
    onAnnounce(`Subtarefa ${name} criada.`);
    resetDraft();
  }

  return (
    <section aria-label="Subtarefas" className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="font-heading text-ui-title">{archived ? "Subtarefas arquivadas" : "Subtarefas"}</h3>
        {archivedCount > 0 && !adding && <Button type="button" variant="ghost" size="sm"
          className="text-xs text-muted-foreground tabular-nums" onClick={() => setShowArchived(!archived)}>
          {archived ? "Ver ativas" : `Arquivadas (${archivedCount})`}
        </Button>}
        <div className="ml-auto flex items-center gap-1">
          <SubtaskColumns {...visibility} fields={available} />
          {!adding && !archived && <Button type="button" variant="ghost" size="icon-sm" aria-label="Adicionar subtarefa" onClick={onStartAdding}>
            <Plus aria-hidden="true" />
          </Button>}
        </div>
      </div>
      {adding && rule && <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={creative} onChange={event => setCreative(event.target.checked)} />Subtarefa de criativo</label>
        {creative && <div className="flex flex-wrap items-center gap-2 [&_input]:w-44" onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); create(); }
        }}>
          <NamingInputs rules={[rule]} linked={linked} values={values} onChange={setValues} />
          <output>{generated && "error" in generated ? generated.error : name}</output>
        </div>}
      </div>}
      {(!!rows.length || adding) && (
        <TaskSelection key={archived ? "archived" : "active"} subtasks rows={rows.map(row => row.task)} archived={archived} announce={onAnnounce}>
          {checkbox => <div className={cn(styles.subtaskGrid, "-mx-1")}>
          <Table selectionGutter variant="default" aria-label="Subtarefas" className={subtaskStyles.table}>
            <thead>
              <tr>
                <th className={cn(head, "pl-1")}>{checkbox()}Nome</th>
                {shown("assignee") && <th className={cn(head, "min-w-32")}>Responsável</th>}
                {shown("priority") && <th className={head}>Prioridade</th>}
                {shown("deadline") && <th className={cn(head, "min-w-20")}>Datas</th>}
                {columns.map((property) => <th key={property.id} className={head}>{property.name}</th>)}
                <th className="w-8"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ view, task, details, owner, priority, range }) => (
                <tr key={view.id} className="group/item">
                  <td className={cn(cell, "max-w-72 pl-1")}>
                    {checkbox(task)}
                    <div className="flex min-w-0 items-center gap-1.5">
                      <DropdownMenu>
                        <DropdownMenuTrigger aria-label={`Status de ${view.title}: ${statuses.name(view.status)}`} title={statuses.name(view.status)}
                          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <DemoDrStatusMarker status={view.status} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className={cn(menuSurfaceClass, "min-w-44 p-1.5")}>
                          {statuses.available.map((status) => (
                            <DropdownMenuItem key={status.id} onClick={() => onMove(view, status.id)}>
                              <DemoDrStatusMarker status={status.id} />{status.name}
                              {status.id === view.status && <Check className="ml-auto" aria-hidden="true" />}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <button type="button" onClick={() => onOpen(view.id)}
                        className="min-w-0 cursor-pointer truncate rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {view.title}
                      </button>
                    </div>
                  </td>
                  {shown("assignee") && <td className={cell}>
                    <DemoDrOwnerCell value={owner} onChange={(value) => save(view, { owner: value }, `Atribuiu a ${value}.`)} />
                  </td>}
                  {shown("priority") && <td className={cell}>
                    <DemoDrPriorityPicker className={cellControl} value={priority}
                      onChange={(value) => save(view, { priority: value }, `Alterou a prioridade para ${value}.`)} />
                  </td>}
                  {shown("deadline") && <td className={cell}>
                    <DemoDrDateRangePicker className={cn(cellControl, "max-w-none")} value={range}
                      onSave={(next) => {
                        const label = describeDemoDrDateRange(next);
                        return save(view, next, label ? `Definiu o período ${label}.` : "Removeu as datas.");
                      }} />
                  </td>}
                  {columns.map((property) => {
                    const id = property.id;
                    const triggerClassName = "min-w-20 max-w-44 hover:bg-action-neutral-hover";
                    return <td key={id} className={cell}>
                      {property.type === "person" ?
                        <DemoDrPersonProperty property={property} triggerClassName={triggerClassName} selected={details?.people?.[id] ?? []}
                          onChange={(next, message) => save(view, { people: { ...details?.people, [id]: next } }, message)} /> :
                      property.type === "url" ?
                        <DemoDrUrlProperty property={property} triggerClassName={triggerClassName} selected={details?.urls?.[id] ?? []}
                          onChange={(next, message) => save(view, { urls: { ...details?.urls, [id]: next } }, message)} /> :
                      property.type === "file" ?
                        <DemoDrFileProperty property={property} triggerClassName={triggerClassName} selected={details?.files?.[id] ?? []}
                          onChange={(next, message) => save(view, { files: { ...details?.files, [id]: next } }, message)} /> :
                        <DemoDrOptionsProperty property={property} triggerClassName={triggerClassName} selected={details?.tags ?? []}
                          onChange={(tags, message) => save(view, { tags }, message)} />}
                    </td>;
                  })}
                  <td className={cn(cell, "w-8 px-0 text-right")}>
                    <button type="button" onClick={() => onRemove(view.itemId)} aria-label={`Excluir ${view.title}`} title="Excluir"
                      className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/item:opacity-100 hover:bg-action-neutral-hover hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
              {/* Linha nova: título digitado na própria tabela; Enter cria e a linha fica pronta para a próxima. */}
              {adding && (
                <tr>
                  <td className={cn(cell, "pl-1")}>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="inline-flex size-6 shrink-0 items-center justify-center"><DemoDrStatusMarker status="A fazer" /></span>
                      {generated && !requiredFields(rule).includes("custom") ? <span>{name || "Nome automático"}</span> :
                      <input autoFocus value={draftTitle} maxLength={160} aria-label="Nome da subtarefa" placeholder="Nome da subtarefa"
                        onChange={(event) => setDraftTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") { event.preventDefault(); create(); }
                          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); resetDraft(); onStopAdding(); }
                        }}
                        className={subtaskStyles.input} />}
                    </div>
                  </td>
                  {shown("assignee") && <td className={cell}><DemoDrOwnerCell value={draftOwner} onChange={setDraftOwner} /></td>}
                  {shown("priority") && <td className={cell}><DemoDrPriorityPicker className={cellControl} value={draftPriority} onChange={setDraftPriority} /></td>}
                  {shown("deadline") && <td className={cell}>
                    <DemoDrDateRangePicker className={cn(cellControl, "max-w-none")} value={draftRange} onSave={(next) => { setDraftRange(next); return true; }} />
                  </td>}
                  {columns.map((property) => <td key={property.id} className={cn(cell, "text-muted-foreground")}>—</td>)}
                  <td className={cn(cell, "w-8 px-0 text-right")}>
                    <button type="button" onClick={create} disabled={!name} aria-label="Criar subtarefa" title="Criar (Enter)"
                      className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-40">
                      <Check className="size-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </Table></div>}
        </TaskSelection>
      )}
    </section>
  );
}

export function DemoDrTaskDialog({ now, task, readyAd, parent, onOpenTask, open, onOpenChange, onClosed, finalFocus, focusComments }: {
  now: number | null;
  task: DemoDrTask;
  parent?: DemoDrTask;
  readyAd?: { status: ReactNode; arrival: ReactNode };
  onOpenTask: (id: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed: () => void;
  finalFocus: () => HTMLElement | null;
  focusComments?: boolean;
}) {
  const { state } = useDemo();
  const commentsTab = useRef<HTMLButtonElement>(null);
  const work = demoTaskAgentWork(task, state.drArchivedTaskIds?.includes(task.id));
  const brief = parent ? undefined : task.creativeBrief;
  const source = brief?.sourceId ? creativeSources(state).find(item => item.value === brief.sourceId) : null;
  const metrics = now === null ? null : demoDrTaskMetrics(state, task, now);
  const details: TaskDetails | undefined = creativeFields(state, task.id) ?? state.drTaskDetails?.[task.id];
  const sharedThreads: { id: string; label: string }[] = [];
  const individualVideo = task.pipeline === "video" && !parent && task.creative && task.editingSourceId?.includes("~");
  const editing = task.pipeline === "copywriting" && parent
    ? state.drCreatedTasks?.find(video => video.pipeline === "video" && video.editingSourceId === task.id && !state.drDeletedTaskIds?.includes(video.id))
    : undefined;
  const revision = state.drTaskDetails?.[editing?.id ?? task.id]?.copyRevision;
  if (editing) sharedThreads.push({ id: editing.id, label: "Edição em Vídeo" });
  if ((readyAd || individualVideo) && task.pipeline === "video") {
    if (parent) sharedThreads.push({ id: parent.id, label: "Leva de edição" });
    const source = task.editingSourceId;
    if (source && !state.drDeletedTaskIds?.includes(source.split("~")[0])) {
      const [batch, item] = source.split("~");
      const piece = item ?? task.id.split("~")[1];
      if (piece) sharedThreads.push({ id: batch + "~" + piece, label: "Copy do criativo" });
      sharedThreads.push({ id: batch, label: "Leva de Copywriting" });
    }
  }
  const seed = readyAd ? readyAdFields(state, task.id) : demoDrTaskSeeds[task.id] ?? {};
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [announcement, setAnnouncement] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [moveError, setMoveError] = useState("");
  const [openSections, setOpenSections] = useState<Section[]>([]);
  const [adding, setAdding] = useState<Section | null>(null);
  const [comment, setComment] = useState("");
  const [asDecision, setAsDecision] = useState(false);
  // Navegar entre tarefa e subtarefa troca o conteúdo sem fechar a modal: zera o estado local.
  const [shownId, setShownId] = useState(task.id);
  if (shownId !== task.id) {
    setShownId(task.id);
    setReason(null);
    setMoveError("");
    setTitle(task.title);
    setEditingTitle(false);
    setOpenSections([]);
    setAdding(null);
    setComment("");
    setAsDecision(false);
  }

  function field<K extends keyof DemoDrTaskFields>(key: K, fallback: DemoDrTaskFields[K]): DemoDrTaskFields[K] {
    const saved = readyAd ? seed[key] : details?.[key];
    if (saved !== undefined) return saved as DemoDrTaskFields[K];
    return (seed[key] ?? fallback) as DemoDrTaskFields[K];
  }

  const offers = useDemoDrOffers();
  const statuses = useDemoDrStatuses();
  const priority = field("priority", "Normal");
  const startOn = field("startOn", null);
  const dueOn = field("dueOn", null);
  const startTime = field("startTime", null);
  const dueTime = field("dueTime", null);
  const tags = field("tags", []);
  const people = field("people", {});
  const urls = field("urls", {});
  const files = field("files", {});
  const relatedTaskIds = field("relatedTaskIds", []);
  const description = details?.description ?? demoDrTaskDescriptions[task.id] ?? "";
  const checklist = details?.checklist ?? demoDrChecklist[task.id] ?? [];
  const subtasks = parent ? [] : editingSubtasks(state, task);
  const parentTitle = parent ? state.drTaskDetails?.[parent.id]?.title ?? parent.title : null;
  const relatedTasks = relatedTaskIds.map((id) => {
    const base = demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).find((entry) => entry.id === id);
    if (!base) return null;
    return {
      ...base,
      title: state.drTaskDetails?.[id]?.title ?? base.title,
      status: state.drTaskStatuses?.[id] ?? base.status,
    };
  }).filter((entry) => entry !== null);
  const linkableTasks = demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).filter(({ id }) => id !== task.id && !state.drArchivedTaskIds?.includes(id) && !relatedTaskIds.includes(id));

  const visible: Record<Section, boolean> = {
    subtasks: !!subtasks.length || openSections.includes("subtasks"),
    checklist: !!checklist.length || openSections.includes("checklist"),
    related: !!relatedTasks.length || openSections.includes("related"),
  };

  function showSection(section: Section) {
    setOpenSections((current) => current.includes(section) ? current : [...current, section]);
    setAdding(section === "related" ? null : section);
  }

  function patch(change: (existing: TaskDetails) => TaskDetails, message: string, extra?: (state: DemoState) => DemoState) {
    updateDemo((current) => {
      const existing = current.drTaskDetails?.[task.id] ?? {};
      const next = { ...current, drTaskDetails: { ...current.drTaskDetails, [task.id]: change(existing) } };
      return withDemoDrActivity(extra ? extra(next) : next, task.id, message);
    });
    setAnnouncement(message);
  }

  function saveField<K extends keyof DemoDrTaskFields>(key: K, value: DemoDrTaskFields[K], message: string) {
    if (!saveDemoDrTaskFields(task.id, { [key]: value }, message)) {
      setAnnouncement("Não foi possível salvar esse valor.");
      return false;
    }
    setAnnouncement(message);
    return true;
  }

  function moveTo(status: DemoDrStatus) {
    if (status === task.status) return;
    const message = `Moveu de ${task.status} para ${status}.`;
    if (saveDemoDrMove(current => withDemoDrMove(current, task.id, task.status, status, message), setMoveError)) {
      setAnnouncement(message);
      if (readyAd || (task.pipeline === "video" && status === "Concluída" && (isDemoVideoAd(state, task) || task.taskType === "creative_batch"))) onOpenChange(false);
    }
  }

  function commitTitle() {
    const next = title.trim();
    setEditingTitle(false);
    if (!next || next === task.title) { setTitle(task.title); return; }
    if (!saveField("title", next, `Renomeou para "${next}".`)) setTitle(task.title);
  }

  function saveDates(range: DemoDrDateRange) {
    const label = describeDemoDrDateRange(range);
    const message = label ? `Definiu o período ${label}.` : "Removeu as datas.";
    if (!saveDemoDrTaskFields(task.id, range, message)) {
      setAnnouncement("Não foi possível salvar esse período.");
      return false;
    }
    setAnnouncement(message);
    return true;
  }

  function changeTags(next: string[], message: string) {
    saveField("tags", next, message);
  }

  function changePeople(propertyId: string, next: string[], message: string) {
    saveField("people", { ...people, [propertyId]: next }, message);
  }

  function changeUrls(propertyId: string, next: DemoDrTaskFields["urls"][string], message: string) {
    saveField("urls", { ...urls, [propertyId]: next }, message);
  }

  function changeFiles(propertyId: string, next: DemoDrTaskFields["files"][string], message: string) {
    saveField("files", { ...files, [propertyId]: next }, message);
  }



  function changeWorkItems(kind: "checklist" | "subtasks", change: (items: DemoDrWorkItem[]) => DemoDrWorkItem[], message: string) {
    const seedItems = (kind === "checklist" ? demoDrChecklist : demoDrSubtasks)[task.id] ?? [];
    patch((existing) => ({ ...existing, [kind]: change(existing[kind] ?? seedItems) }), message);
  }

  function addWorkItem(kind: "checklist" | "subtasks", itemTitle: string) {
    changeWorkItems(kind, (items) => [...items, { id: crypto.randomUUID(), title: itemTitle, done: false }],
      kind === "checklist" ? `Adicionou ao checklist: ${itemTitle}.` : `Criou a subtarefa: ${itemTitle}.`);
  }

  function toggleWorkItem(kind: "checklist", id: string) {
    const item = checklist.find((entry) => entry.id === id);
    if (!item) return;
    changeWorkItems(kind, (items) => items.map((entry) => entry.id === id ? { ...entry, done: !entry.done } : entry),
      item.done ? `Reabriu: ${item.title}.` : `Concluiu: ${item.title}.`);
  }

  function removeWorkItem(kind: "checklist" | "subtasks", id: string) {
    if (kind === "subtasks") {
      const view = subtasks.find(entry => entry.itemId === id);
      if (view) updateDemo(current => withDemoDrActivity(
        changeDemoDrSubtaskLifecycle(current, task.id, [view.id], "delete"),
        task.id, `Excluiu a subtarefa: ${view.title}.`,
      ));
      return;
    }
    const item = checklist.find(entry => entry.id === id);
    if (item) changeWorkItems(kind, items => items.filter(entry => entry.id !== id), `Removeu do checklist: ${item.title}.`);
  }

  function addComment() {
    const text = comment.trim();
    if (!text || (asDecision && !canDecide)) return;
    const mentioned = demoDrOwners.filter((name) => text.includes(`@${name}`));
    // A decisão fixa a oferta da tarefa no momento do registro; só líderes e tarefas com oferta podem registrar.
    const decision = asDecision && canDecide && task.offerId ? { offerId: task.offerId } : undefined;
    updateDemo((current) => {
      if (decision && !demoDrIsLeader(current, task.pipeline)) return current;
      const existing = current.drTaskDetails?.[task.id];
      const entry = { ...createDemoDrTaskEntry(current, text), ...(decision && { decision }) };
      const message = decision
        ? `Registrou uma decisão na oferta ${decisionOffer!.name}.`
        : mentioned.length ? `Comentou e mencionou ${mentioned.join(", ")}.` : "Adicionou um comentário.";
      return withDemoDrActivity({
        ...current,
        drTaskDetails: {
          ...current.drTaskDetails,
          [task.id]: { ...existing, comments: [...demoDrTaskComments(existing, task.id), entry] },
        },
      }, task.id, message);
    });
    setComment("");
    setAsDecision(false);
    setAnnouncement(decision ? "Decisão registrada." : "Comentário publicado.");
  }

  const isLeader = demoDrIsLeader(state, task.pipeline);
  const taskComments = demoDrTaskComments(details, task.id);
  const deadlineChange = demoDrDeadlineChange(task.id, taskComments);
  const activity = [...(details?.activity ?? [])].reverse();
  if (deadlineChange) activity.push(deadlineChange);
  const decisionOffer = offers.find(({ id }) => id === task.offerId);
  const canDecide = isLeader && !!decisionOffer;
  if (asDecision && !canDecide) setAsDecision(false);

  const pendingActions = (["subtasks","checklist","related"] as const)
    .filter(section => !visible[section] && !((parent || readyAd) && section === "subtasks"));

  return (
    <Sheet open={open} onOpenChange={onOpenChange} onOpenChangeComplete={(nextOpen) => {
      if (!nextOpen) onClosed();
      else if (focusComments && window.matchMedia("(width < 52rem)").matches) {
        commentsTab.current?.scrollIntoView({ block: "start" });
      }
    }}>
      <SheetContent side="right" showCloseButton={false} initialFocus={focusComments ? commentsTab : undefined} finalFocus={finalFocus} overlayClassName={styles.backdrop}
        className={cn(styles.sheet, "gap-0 bg-background text-foreground shadow-none data-[side=right]:rounded-lg data-[side=right]:w-full data-[side=right]:sm:w-[1200px] data-[side=right]:sm:max-w-[min(1200px,100vw)]")}>
        {/* Sem cabeçalho nem divisórias: o fechar fica no canto, sobre o balão da conversa. */}
        <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Fechar tarefa" className="absolute top-3 right-3 z-10" />}>
          <X aria-hidden="true" />
        </SheetClose>
        <p role="status" className="sr-only">{announcement}</p>

        <div className={styles.body}>
          <div className={cn(styles.details, "min-w-0 space-y-5 px-6 pt-6 pb-6 sm:px-8 sm:pt-7")}>
            <div className="space-y-2">
              {task.taskType && <p className="text-xs text-muted-foreground">{demoDrTaskTypeLabels[task.taskType]}</p>}
              {/* Na subtarefa, o vínculo com a tarefa mãe volta para ela na mesma modal. */}
              {!readyAd && parent && parentTitle && (
                <button type="button" onClick={() => onOpenTask(parent.id)} title={`Voltar para ${parentTitle}`}
                  className={cn(styles.tag, "max-w-full cursor-pointer font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring")}>
                  <GitBranch className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Subtarefa de {parentTitle}</span>
                </button>
              )}
              <SheetTitle className={cn("min-w-0 break-words font-heading text-2xl font-bold leading-tight", editingTitle && "sr-only")}>
                <TaskTitleButton title={task.title} edit={() => { setTitle(task.title); setEditingTitle(true); }} />
              </SheetTitle>
              {revision && <div role="status" className="mt-3 space-y-1 rounded-md bg-muted p-3 text-sm">
                <p className="font-medium">{editing ? "Ajuste solicitado por " + revision.author : "Aguardando correção de Copywriting"}</p>
                <p className="break-words whitespace-pre-wrap">{revision.text}</p>
                {editing && <Button size="sm" variant="outline" onClick={() => moveTo("Concluída")}>Reenviar para Vídeo</Button>}
              </div>}
              {!readyAd && individualVideo && !revision && task.status !== "Concluída" && (
                reason === null ? <Button className="mt-2" variant="outline" size="sm" onClick={() => setReason("")}>Devolver para Copywriting</Button>
                : <div className="mt-3 space-y-2">
                  <label className="block text-sm font-medium">Motivo do ajuste
                    <textarea maxLength={500} value={reason} onChange={event => setReason(event.target.value)}
                      className="mt-1 block w-full rounded-md border bg-background p-2 font-normal focus-visible:ring-2 focus-visible:ring-ring" />
                  </label>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!reason.trim()} onClick={() => {
                      if (saveDemoDrMove(current => returnToCopy(current, task.id, reason), setMoveError)) setReason(null);
                    }}>Confirmar devolução</Button>
                    <Button size="sm" variant="ghost" onClick={() => setReason(null)}>Cancelar</Button>
                  </div>
                </div>
              )}
              {moveError && <p role="alert" className="text-sm text-destructive">{moveError}</p>}
              {brief && <div className="mt-2 text-sm text-muted-foreground">
                <p>Hooks · {brief.hooks} &nbsp; Bodies · {brief.bodies}</p>
                {brief.sourceId && <p className="break-words">Modelagem de {source?.label ?? "criativo indisponível"}</p>}
              </div>}
              {editingTitle && (
                <TaskTitleInput value={title} change={setTitle} commit={commitTitle} limit={160}
                  cancel={() => { setTitle(task.title); setEditingTitle(false); }} />
              )}
              {work && <DemoDrTaskAgent work={work} />}
            </div>

            <section aria-label="Propriedades">
              {/* Propriedades do sistema em duas colunas: estado e pessoa; prioridade e prazo; oferta e lead time. */}
              <div className="-mx-2 grid grid-cols-1 items-start justify-items-start gap-x-6 gap-y-0.5 sm:grid-cols-2">
                {readyAd ? <>
                  {readyAd.status}
                  <span className="inline-flex h-8 items-center gap-2 px-2 text-sm"><DemoDrAvatar name={task.owner} />{task.owner}</span>
                </> : <>
                <DemoDrChipSelect label="Status" value={task.status}
                  options={statuses.available.map((status) => ({ value: status.id, label: status.name }))}
                  onChange={(value) => moveTo(value as DemoDrStatus)}
                  display={<><DemoDrStatusMarker status={task.status} className="shrink-0" /><span className="truncate">{statuses.name(task.status)}</span></>}
                  renderOption={(value, label) => (
                    <span className="flex items-center gap-2"><DemoDrStatusMarker status={value as DemoDrStatus} />{label}</span>
                  )} />
                <DemoDrChipSelect label="Responsável" value={task.owner}
                  options={demoDrOwners.map((owner) => ({ value: owner, label: owner }))}
                  onChange={(value) => saveField("owner", value, `Atribuiu a ${value}.`)}
                  display={<><DemoDrAvatar name={task.owner} /><span className="truncate">{task.owner}</span></>}
                  renderOption={(value, label) => <span className="flex items-center gap-2"><DemoDrAvatar name={value} />{label}</span>} />
                </>}
                <DemoDrPriorityPicker className={chipClass} value={priority}
                  onChange={(value) => saveField("priority", value, `Alterou a prioridade para ${value}.`)} />
                {readyAd ? <>
                  <span className="px-2 py-1.5 text-sm">Chegada em {readyAd.arrival}</span>
                  <span className="px-2 py-1.5 text-sm">{offers.find(offer => offer.id === task.offerId)?.name ?? "Sem oferta"}</span>
                </> : <>
                <DemoDrDateRangePicker className={chipClass} value={{ startOn, startTime, dueOn, dueTime }} onSave={saveDates} />
                <DemoDrOfferPicker className={chipClass} value={task.offerId}
                  onChange={(id) => {
                    const next = offers.find((entry) => entry.id === id);
                    saveField("offerId", next?.id ?? null, next ? `Vinculou à oferta ${next.name}.` : "Removeu a oferta.");
                  }} />
                </>}
                <DemoDrLeadTime window={metrics?.window} done={task.status === "Concluída"} />
                {readyAd && <DemoDrAdUrl task={task} detail />}
              </div>
              <div className="rule-fade-t mt-3 pt-2">
                <DemoDrTagProperties key={task.id} readyAds={!!readyAd} tags={tags} people={people} urls={urls} files={files}
                  onTagsChange={changeTags} onPeopleChange={changePeople} onUrlsChange={changeUrls} onFilesChange={changeFiles} />
              </div>
            </section>

            <DemoDrRichDescription key={task.id} value={description}
              onSave={(html) => saveField("description", html, "Atualizou a descrição.")} />

            {!readyAd && !parent && visible.subtasks && (
              <SubtaskList key={task.pipeline} parent={task} subtasks={subtasks} onAnnounce={setAnnouncement}
                adding={adding === "subtasks"} onStartAdding={() => setAdding("subtasks")} onStopAdding={() => setAdding(null)}
                onOpen={onOpenTask}
                onMove={(view, status) => { if (moveDemoDrSubtask(task.id, view, status, setMoveError)) setAnnouncement(`${view.title} foi movida para ${status}.`); }}
                onRemove={(id) => removeWorkItem("subtasks", id)} />
            )}
            {readyAd && task.pipeline === "video" && !state.drDeletedPipelineIds?.includes("video") &&
              !state.drArchivedTaskIds?.includes(parent?.id ?? task.id) && (
              <Button variant="ghost" size="sm" onClick={() => moveTo("Ajuste")}>Devolver para edição</Button>
            )}
            {visible.checklist && (
              <WorkItems title="Checklist" addLabel="Adicionar item" items={checklist}
                adding={adding === "checklist"} onStartAdding={() => setAdding("checklist")} onStopAdding={() => setAdding(null)}
                onAdd={(value) => addWorkItem("checklist", value)} onToggle={(id) => toggleWorkItem("checklist", id)} onRemove={(id) => removeWorkItem("checklist", id)} />
            )}

            {visible.related && (
              <section aria-label="Tarefas relacionadas" className="space-y-3">
                {/* Título com o + de vincular no canto, como em Subtarefas. */}
                <div className="flex items-center gap-3">
                  <h3 className="font-heading text-ui-title">Tarefas relacionadas</h3>
                    {!!linkableTasks.length && (
                      <Select value={null} items={linkableTasks.map(({ id, title: itemTitle }) => ({ value: id, label: itemTitle }))}
                        onValueChange={(value) => {
                          const target = linkableTasks.find(({ id }) => id === value);
                          if (target) saveField("relatedTaskIds", [...relatedTaskIds, target.id], `Vinculou ${target.title}.`);
                        }}>
                        <SelectPrimitive.Trigger aria-label="Vincular tarefa" title="Vincular tarefa" render={<Button type="button" variant="ghost" size="icon-sm" className="ml-auto" />}>
                          <Plus aria-hidden="true" />
                        </SelectPrimitive.Trigger>
                        <SelectContent align="end" className={cn(menuSurfaceClass, "min-w-72")}>
                          {linkableTasks.map((entry) => (
                            <SelectItem key={entry.id} value={entry.id}>
                              {entry.title} <span className="text-muted-foreground">· {demoDrBoardIdentity(entry.pipeline, state.drBoardViews).name}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                </div>
                {/* Relacionadas como etiquetas com clipe: só o vínculo e o título; desvincular no hover. */}
                {!!relatedTasks.length && (
                  <ul className="flex flex-wrap gap-1.5">
                    {relatedTasks.map((related) => (
                      <li key={related.id} className={cn(styles.tag, "group/rel max-w-full gap-1.5 pr-1 text-sm")}>
                        <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate">{related.title}</span>
                        <button type="button" aria-label={`Desvincular ${related.title}`} title="Desvincular"
                          onClick={() => saveField("relatedTaskIds", relatedTaskIds.filter((id) => id !== related.id), `Desvinculou ${related.title}.`)}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 outline-none group-hover/rel:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {!!pendingActions.length && (
              <div className="-mx-2 flex flex-wrap gap-1">
                {pendingActions.map(section => (
                  <TaskSectionAction key={section} section={section} onClick={() => showSection(section)} />
                ))}
              </div>
            )}
          </div>

          <Tabs defaultValue="comentarios" className={styles.sidebar}>
            <TabsList variant="selector" aria-label="Conversa da tarefa">
              <TabsTrigger ref={commentsTab} value="comentarios" className="scroll-mt-6">Comentários</TabsTrigger>
              <TabsTrigger value="atividade">Atividade</TabsTrigger>
            </TabsList>
            <TabsContent value="comentarios" keepMounted className="flex min-h-0 flex-1 flex-col gap-4 pt-3 data-[hidden]:hidden">
              <div className={styles.thread}>
                <DemoDrTaskComments key={task.id} taskId={task.id} comments={taskComments} onAnnounce={setAnnouncement} />
                {sharedThreads.map(({ id, label }) => {
                  const comments = demoDrTaskComments(state.drTaskDetails?.[id], id);
                  return comments.length ? (
                    <section key={id} className="mt-5 space-y-2">
                      <h4 className="text-sm font-medium text-muted-foreground">{label}</h4>
                      <DemoDrTaskComments taskId={id} comments={comments} onAnnounce={setAnnouncement} />
                    </section>
                  ) : null;
                })}
              </div>
              <TaskCommentForm value={comment} onChange={setComment} onSubmit={addComment}
                people={demoDrOwners.map(name => ({id:name, name, avatar:<DemoDrAvatar name={name} />}))}
                decision={isLeader ? {
                  active:asDecision, enabled:canDecide,
                  title:canDecide ? `Registrar como decisão na oferta ${decisionOffer!.name}` : "Vincule uma oferta à tarefa para registrar decisões",
                  toggle:()=>setAsDecision(current=>!current),
                } : undefined} />
            </TabsContent>
            <TabsContent value="atividade" className={cn(styles.thread, "pt-3")}>
              <TaskEntries compact entries={activity} empty="Ainda não há atividade registrada." />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
