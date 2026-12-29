"use client";

import { metaStatuses } from "@/components/meta-ads-table";
import { adColumns, formatAdValue } from "@/lib/ad-performance";
import { adResultKey, demoAdPerformance } from "@/lib/data/demo/demo-meta";
import { LocalMetaControls, useLocalMeta } from "./local-meta-ads";
import { MetaAds } from "./demo-meta";
import { ClearPerformanceAlert, performanceAlert } from "../performance-alert";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, CalendarDays, ChevronDown, Copy, Ellipsis, GitBranch, Link2, Paperclip, TextCursorInput, Trash2 } from "lucide-react";
import { DndContext, DragOverlay, PointerSensor, pointerWithin, rectIntersection, type CollisionDetection, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoDrOfferIcon, DemoDrOfferPicker, useDemoDrOffers } from "./demo-dr-offer-picker";
import { withBoardPreferences, BoardTabActions, DemoDrBoardViewProvider, DemoDrBoardSort, DemoDrBoardFilter, DemoDrBoardSettings, demoDrBoardFieldMeta, demoDrSystemFields, useDemoDrBoardView, visibleDemoDrCustomIds } from "./demo-dr-board-settings";
import { ListColumnDrag, ListColumnHead, TaskTitleHead } from "./demo-dr-list-columns";
import { TaskSelection } from "./demo-dr-task-selection";
import { DemoDrBoardCover } from "./demo-dr-board-cover";
import { DemoDrCostSettings } from "./demo-dr-cost-settings";
import { buildDemoDrAllocation } from "@/lib/data/demo/demo-dr-offer-summary";
import { useDemoDrNow } from "./demo-dr-lead-time";
import { DemoDrPriorityIcon, DemoDrPriorityPicker } from "./demo-dr-priority";
import { DemoDrDateRangePicker, describeDemoDrDateRange, formatDemoDrCardDates } from "./demo-dr-date-range";
import { DemoDrFileProperty, DemoDrOptionsProperty, DemoDrPersonProperty, DemoDrUrlProperty, demoDrTagToneClass, readyAdPipelines, demoDrPropertiesForPipeline, useDemoDrTagProperties } from "./demo-dr-tag-properties";
import { type DemoDrBoardTab, sortDemoDrTasks, demoDrPriorities, demoDrBoardIdentity, demoDrOfferHref, demoDrPipelineIds, demoDrTaskSeeds, demoDrTaskTypeLabels, type DemoDrPipelineId, type DemoDrStatus, type DemoDrTagColor, type DemoDrTagProperty, type DemoDrTask, type DemoDrTaskFields } from "@/lib/data/demo/demo-dr-operations";
import { inDemoEditingQueue, changeDemoDrTaskLifecycle, demoDrPipelineSettings, orderDemoDrTasks, reorderDemoDrTask, suggestedVslTitle } from "@/lib/data/demo/demo-state";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";
import { ColumnTaskList, measureBoard } from "./board-scroll";
import styles from "./demo-dr-board.module.css";
import tagStyles from "./demo-dr-task-dialog.module.css";
import { DemoDrAvatar } from "./demo-dr-person";
import { demoTaskAgentWork } from "@/lib/data/demo/demo-specialists";
import { DemoDrTaskAgent } from "./demo-dr-task-agent";
import { DemoDrStatusMarker } from "./demo-dr-status-marker";
import {
  demoDrStatusViews, DemoDrColumnMenu, DemoDrNewStatusColumn, DemoDrStatusLabel, useDemoDrStatuses,
} from "./demo-dr-statuses";
import { DemoDrAdUrl, DemoDrChipSelect, DemoDrOwnerCell, DemoDrTaskDialog } from "./demo-dr-task-dialog";
import { DemoDrNewTask, DemoDrNewTaskButton } from "./demo-dr-new-task";
import { DemoDrOfferCardMetrics, DemoDrOfferMetricCells, demoDrOfferMetricLabels } from "./demo-dr-offer-metrics";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { saveDemoDrMove, withDemoDrMove, readyAdFields, demoDrReadyAds, editingSubtasks, duplicateDemoDrTask, resolveDemoDrTask } from "./demo-dr-subtasks";
import { saveDemoDrTaskFields, updateDemo, useDemo, withDemoDrActivity, withReadyAdStatus } from "./demo-store";

const arrivalDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });

function adArrival(task: DemoDrTask) {
  return task.createdAt ? <time className="tabular-nums" dateTime={task.createdAt}>{arrivalDate.format(new Date(task.createdAt))}</time> : "—";
}

const listCellControl = "inline-flex h-7 min-h-7 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0 text-left text-sm text-foreground outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring";

const columnTone: Record<DemoDrTagColor, string> = {
  gray: styles.columnGray, blue: styles.columnBlue, purple: styles.columnPurple,
  teal: styles.columnTeal, orange: styles.columnOrange, red: styles.columnRed,
};

function ApplyVslTitle({ task }: { task: DemoDrTask }) {
  const { state } = useDemo();
  const title = suggestedVslTitle(state, task);
  if (!title) return null;
  return (
    <DropdownMenuItem title={title} onClick={() => saveDemoDrTaskFields(task.id, { title }, `Renomeou para "${title}".`)}>
      <TextCursorInput /> Aplicar padrão de VSL
    </DropdownMenuItem>
  );
}

function TaskMenu({ task, onMove, onDuplicate, onArchive, onDelete, archived = false, className }: {
  task: DemoDrTask;
  onMove?: (task: DemoDrTask, status: DemoDrStatus) => void;
  onDuplicate: (task: DemoDrTask) => void;
  onArchive: (task: DemoDrTask) => void;
  onDelete: (task: DemoDrTask) => void;
  archived?: boolean;
  className?: string;
}) {
  const statuses = useDemoDrStatuses(task.pipeline);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }),
        "border-0 text-muted-foreground", className)}
        onPointerDown={(event) => event.stopPropagation()}
        aria-label={`Opções de ${task.title}`}>
        <Ellipsis aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn(menuSurfaceClass, "min-w-44 w-auto")}
        onPointerDown={(event) => event.stopPropagation()}>
        {onMove && !archived && <>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Mover para</DropdownMenuLabel>
            {statuses.available.filter(({ id }) => id !== task.status).map((status) => (
              <DropdownMenuItem key={status.id}
                onClick={() => onMove(task, status.id)}>{status.name}</DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>}
        {!archived && task.taskType === "vsl" && <ApplyVslTitle task={task} />}
        <DropdownMenuItem onClick={() => onDuplicate(task)}>
          <Copy /> Duplicar tarefa
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onArchive(task)}>
          {archived ? <ArchiveRestore /> : <Archive />}
          {archived ? "Restaurar tarefa" : "Arquivar tarefa"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => onDelete(task)}>
          <Trash2 /> Excluir tarefa
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TaskListTitle({ task, onOpen, onRename }: {
  task: DemoDrTask;
  onOpen: (trigger: HTMLButtonElement) => void;
  onRename: (title: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const renameButton = useRef<HTMLButtonElement>(null);

  if (draft !== null) {
    return <input autoFocus aria-label={`Nome de ${task.title}`} value={draft} maxLength={160}
      className="h-7 w-full min-w-52 max-w-80 rounded-md bg-input px-1.5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const title = draft.trim();
        if (title && title !== task.title) onRename(title);
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setDraft(null);
        } else return;
        requestAnimationFrame(() => renameButton.current?.focus());
      }} />;
  }

  return (
    <span className="group/title inline-flex items-center gap-1">
      <button type="button" title={task.title} onClick={(event) => onOpen(event.currentTarget)}
        className="block max-w-80 cursor-pointer truncate rounded text-left underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring">
        {task.title}
      </button>
      <button type="button" ref={renameButton} aria-label={`Renomear ${task.title}`} title="Renomear tarefa"
        onClick={() => setDraft(task.title)}
        className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/title:opacity-100 hover:bg-action-neutral-hover focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
        <TextCursorInput className="size-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}


export function DemoDrBoard({ tasks, pipelineId, offerId, onOfferChange, localMetaOrigin }: {
  localMetaOrigin?: string;
  tasks: DemoDrTask[];
  pipelineId?: DemoDrPipelineId;
  offerId?: string;
  onOfferChange: (offerId: string) => void;
}) {
  const offers = useDemoDrOffers();
  const showPipeline = !pipelineId;
  const { state } = useDemo();
  const { view, save, readyAds, board, preferredId, scope, tab, setTab, saveBoard } = useDemoDrBoardView();
  const meta = useLocalMeta(readyAds ? localMetaOrigin : undefined);
  const statuses = useDemoDrStatuses(readyAds ? "trafego" : undefined);
  const pipelineTasks = readyAds ? demoDrReadyAds(state, tasks, statuses.available, true)
    : tasks.filter(task => (!pipelineId || task.pipeline === pipelineId) && inDemoEditingQueue(state, task));
  const tabs: DemoDrBoardTab[] = board.tabs ?? [
    { id: "todas", name: "Todas", layout: readyAds || board.preferredTab === "lista" ? "lista" : "kanban" },
  ];
  const preferredTab = tabs.find(entry => entry.id === preferredId);
  const orderedTabs = preferredTab ? [preferredTab, ...tabs.filter(entry => entry !== preferredTab)] : tabs;
  const activeTab = tabs.find(entry => entry.id === tab) ?? orderedTabs[0];
  const layout = tab === "arquivadas" ? undefined : activeTab.layout;
  const taskOrder = view.taskOrder ?? (!readyAds && tab === "todas" ? state.drTaskOrder : undefined);
  const [activeId, setActiveId] = useState<string>();
  const [overId, setOverId] = useState<string>();
  // Arraste com distância mínima: clique no título continua abrindo a tarefa.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [announcement, setAnnouncement] = useState("");
  const [moveError, setMoveError] = useState("");
  const collapsedGroups = new Set(view.collapsedGroups);
  const router = useRouter();
  const [selectedTaskId, setSelectedTaskId] = useState<string>();
  const [focusComments, setFocusComments] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [deleteTask, setDeleteTask] = useState<DemoDrTask>();
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const boardTabs = useRef<HTMLDivElement>(null);

  function selectBoardTab(id: string, message = "") {
    if (offerId && id !== tab) onOfferChange("");
    setTab(id);
    setAnnouncement(message);
  }

  // Colunas vão até pouco antes do fim da tela: mede onde o quadro começa (sem a rolagem da página).
  useEffect(() => {
    boardTabs.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, layout, preferredId]);
  // O ID selecionado pode ser de uma subtarefa (tarefa~subtarefa), aberta na mesma modal.
  const selected = selectedTaskId ? resolveDemoDrTask(state, tasks, selectedTaskId) : undefined;
  const selectedAd = readyAds ? pipelineTasks.find(task => task.id === selectedTaskId) : undefined;
  const owners = Array.from(new Set(pipelineTasks.map((task) => task.owner))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const activeOwner = owners.includes(view.owner) ? view.owner : "";
  const activeOffer = (tab === (preferredTab?.id ?? "todas") ? offerId : undefined) ?? view.offerId;
  const shows = (field: (typeof view.visible)[number]) => view.visible.includes(field);
  const properties = useDemoDrTagProperties(readyAds);
  const performanceByAd = readyAds && !localMetaOrigin && state.metaAds ? demoAdPerformance(state.metaAds) : undefined;
  const sort = view.sort;
  const now = useDemoDrNow();
  const allocation = pipelineId === "kickoff" && now !== null ? buildDemoDrAllocation(state, now) : null;
  const propertiesOf = (pipeline: DemoDrPipelineId) => demoDrPropertiesForPipeline(state, pipeline, readyAds);
  const adFields = readyAds ? new Map(pipelineTasks.map(task => [task.id, readyAdFields(state, task.id)])) : undefined;
  const sorting = sort && (!sort.field.startsWith("prop:") ||
    properties.some(({ id }) => id.split(":").pop() === sort.field.slice(5)));
  const orderedTasks = sorting ? sortDemoDrTasks(pipelineTasks, sort.direction, (task, index) => {
    const { id } = task;
    switch (sort.field) {
      // As tarefas anteriores ao registro de datas já vêm em ordem de inclusão.
      case "createdAt": return task.createdAt ? Date.parse(task.createdAt) : readyAds ? undefined : index;
      case "adSpend":
      case "adRevenue":
      case "adRoas":
      case "adRoi": return performanceByAd?.get(adResultKey(id, task.offerId))?.[sort.field];
      case "title": return task.title;
      case "owner": return task.owner;
      case "offer": return offers.find((offer) => offer.id === task.offerId)?.name;
      case "pipeline": return demoDrBoardIdentity(task.pipeline, state.drBoardViews).name;
      case "status": return statuses.available.find((status) => status.id === task.status)?.name;
      case "priority": return demoDrPriorities.indexOf(taskField(id, "priority") ?? "Normal");
      case "startOn":
      case "dueOn": {
        const date = taskField(id, sort.field);
        const time = taskField(id, sort.field === "startOn" ? "startTime" : "dueTime");
        return date ? date + (time ?? "00:00") : undefined;
      }
    }
    const key = sort.field.slice(5);
    const property = propertiesOf(task.pipeline).find((entry) => entry.id === key);
    if (!property) return;
    switch (property.type) {
      case "person": return taskField(id, "people")?.[key]?.join(", ");
      case "url": return taskField(id, "urls")?.[key]?.map(({ url }) => url).join(", ");
      case "file": return taskField(id, "files")?.[key]?.map(({ name }) => name).join(", ");
      default: return property.options.filter((option) => taskField(id, "tags")?.includes(option.id))
        .map(({ label }) => label).join(", ");
    }
  }) : pipelineTasks;
  const alertId = useSearchParams().get("alerta");
  const alert = tab==="arquivadas" ? undefined : performanceAlert(pipelineId, alertId);
  const matching = alert ? orderedTasks.filter(task => task.status===alert.status &&
    (pipelineId!=="trafego" || task.creative || state.drCreatedTasks?.some(row=>row.id===task.id && row.taskType!=="operational")))
    : orderedTasks.filter((task) => (!activeOwner || task.owner === activeOwner) && (!activeOffer || task.offerId === activeOffer));
  const archivedTasks = matching.filter((task) => state.drArchivedTaskIds?.includes(task.id));
  const filtered = matching.filter((task) => !state.drArchivedTaskIds?.includes(task.id));
  const visibleCustomIds = new Set(visibleDemoDrCustomIds(view, properties));

  function visibleProperties(pipeline: DemoDrPipelineId) {
    return propertiesOf(pipeline).filter(({ id }) =>
      visibleCustomIds.has(showPipeline ? `${pipeline}:${id}` : id));
  }

  // A visão consolidada compartilha uma coluna entre propriedades equivalentes, mantendo a seleção de cada esteira.
  const customColumns = new Map<string, { id: string; name: string; type: DemoDrTagProperty["type"]; ids: string[]; byPipeline: Map<DemoDrPipelineId, DemoDrTagProperty> }>();
  const sources: DemoDrPipelineId[] = readyAds ? readyAdPipelines
    : pipelineId ? [pipelineId] : demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds);
  for (const pipeline of sources) {
    for (const property of propertiesOf(pipeline)) {
      const key = JSON.stringify([property.id, property.name, property.type]);
      const id = showPipeline ? `${pipeline}:${property.id}` : property.id;
      const column = customColumns.get(key) ?? { id: `prop:${id}`, name: property.name, type: property.type, ids: [] as string[], byPipeline: new Map<DemoDrPipelineId, DemoDrTagProperty>() };
      column.ids.push(id);
      if (visibleCustomIds.has(id)) column.byPipeline.set(pipeline, property);
      customColumns.set(key, column);
    }
  }

  // Uma preferência antiga pode ocultar apenas uma das origens da mesma coluna.
  const visibilityOptions = readyAds ? Array.from(customColumns.values()) :
    properties.map(({ id, name, type }) => ({ id, name, type, ids: [id] }));
  if (readyAds) {
    for (const column of customColumns.values()) {
      if (column.byPipeline.size === column.ids.length) continue;
      column.byPipeline.clear();
      for (const id of column.ids) visibleCustomIds.delete(id);
    }
  }

  function toggleCustom(ids: string[]) {
    const next = new Set(visibleCustomIds);
    for (const id of ids) {
      if (next.has(id)) next.delete(id);
      else next.add(id);
    }
    save({ customVisible: [...next] });
  }

  // Valores da tarefa como na modal: edição local sobre a semente.
  function taskField<K extends "priority" | "startOn" | "startTime" | "dueOn" | "dueTime" | "tags" | "people" | "urls" | "files" | "relatedTaskIds">(id: string, key: K) {
    if (adFields) return adFields.get(id)?.[key];
    const saved = state.drTaskDetails?.[id]?.[key];
    return saved !== undefined ? saved : demoDrTaskSeeds[id]?.[key];
  }

  function taskDateRange(id: string) {
    return {
      startOn: taskField(id, "startOn") ?? null, startTime: taskField(id, "startTime") ?? null,
      dueOn: taskField(id, "dueOn") ?? null, dueTime: taskField(id, "dueTime") ?? null,
    };
  }

  function peopleAvatars(names: string[]) {
    return (
      <span className="inline-flex -space-x-1.5" aria-label={names.length ? `Pessoas: ${names.join(", ")}` : undefined}>
        {names.map((name) => (
          <span key={name} title={name} className="inline-flex">
            <DemoDrAvatar name={name} className="ring-2 ring-background data-[size=sm]:size-5" />
          </span>
        ))}
      </span>
    );
  }

  function propertyChips(taskId: string, property: DemoDrTagProperty, staticContent = false) {
    const chipClass = cn(tagStyles.tag, demoDrTagToneClass.gray, "max-w-full min-w-0");
    switch (property.type) {
      case "tags":
      case "category": {
        const tags = taskField(taskId, "tags") ?? [];
        return property.options.filter((option) => tags.includes(option.id)).map((option) => (
          <span key={`${property.id}:${option.id}`} title={option.label} className={cn(tagStyles.tag, demoDrTagToneClass[option.color ?? property.color], "max-w-full")}>
            <span className="truncate">{option.label}</span>
          </span>
        ));
      }
      case "url":
        return (taskField(taskId, "urls")?.[property.id] ?? []).map(({ id, url }) => {
          const content = <><Link2 className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{url.replace(/^https?:\/\//, "")}</span></>;
          return staticContent ? <span key={`${property.id}:${id}`} className={chipClass}>{content}</span> : (
            <a key={`${property.id}:${id}`} href={url} target="_blank" rel="noopener noreferrer" title={`${property.name}: ${url}`}
              aria-label={`${property.name}: ${url}`} onPointerDown={(event) => event.stopPropagation()}
              className={cn(chipClass, "relative z-10 cursor-pointer hover:underline focus-visible:ring-2 focus-visible:ring-ring")}>{content}</a>
          );
        });
      case "file":
        return (taskField(taskId, "files")?.[property.id] ?? []).map(({ id, name }) => (
          <span key={`${property.id}:${id}`} title={`${property.name}: ${name}`} className={chipClass}>
            <Paperclip className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{name}</span>
          </span>
        ));
      case "person":
        return [];
    }
  }

  function moveTask(task: DemoDrTask, status: DemoDrStatus, targetId?: string, side: "before" | "after" = "after") {
    if (task.status === status && (!targetId || targetId === task.id)) return;
    if (readyAds) {
      const destination = statuses.available.find(entry => entry.id === status);
      if (!destination) return;
      const order = orderDemoDrTasks(pipelineTasks, taskOrder).map(entry => entry.id);
      if (targetId && targetId !== task.id && order.includes(targetId)) {
        order.splice(order.indexOf(task.id), 1);
        order.splice(order.indexOf(targetId) + (side === "after" ? 1 : 0), 0, task.id);
      }
      updateDemo(current => withBoardPreferences(
        withReadyAdStatus(current, task, status, destination.name), scope, tab, { taskOrder: order }, true,
      ));
      setAnnouncement(`${task.title} em ${destination.name}.`);
      return;
    }
    const taskStatuses = demoDrStatusViews(demoDrPipelineSettings(state, task.pipeline));
    const destination = taskStatuses.find((entry) => entry.id === status && !entry.deleted);
    if (!destination) return;
    const origin = taskStatuses.find((entry) => entry.id === task.status)?.name ?? task.status;
    const saved = saveDemoDrMove((state) => {
      const ordered = targetId ? withBoardPreferences(state, scope, tab, {
        taskOrder: reorderDemoDrTask({ ...state, drTaskOrder: taskOrder }, task.id, targetId, side).drTaskOrder,
      }) : state;
      if (task.status === status) return ordered;
      return withDemoDrMove(ordered, task.id, task.status, status, `Moveu de ${origin} para ${destination.name}.`);
    }, setMoveError);
    if (!saved) return;
    setAnnouncement(task.status === status ? `${task.title} foi reordenada.` : `${task.title} foi movida para ${destination.name}.`);
  }

  function openTask(taskId: string, trigger: HTMLButtonElement, comments = false) {
    // Uma tarefa do portfólio de ofertas abre a página da oferta; as demais tarefas abrem na modal.
    const offerCard = tasks.find((task) => task.id === taskId && task.pipeline === "kickoff" && task.offerId);
    if (offerCard?.offerId) {
      router.push(demoDrOfferHref(offerCard.offerId));
      return;
    }
    opener.current = trigger;
    setFocusComments(comments);
    setSelectedTaskId(taskId);
    setTaskOpen(true);
  }

  function duplicateTask(task: DemoDrTask) {
    const title = duplicateDemoDrTask(task);
    setAnnouncement(title ? `${title} foi criada.` : "Limite de tarefas criadas atingido.");
  }

  function toggleArchive(task: DemoDrTask) {
    const archived = state.drArchivedTaskIds?.includes(task.id);
    updateDemo((current) => withDemoDrActivity(
      changeDemoDrTaskLifecycle(current, task.id, archived ? "restore" : "archive"),
      task.id, archived ? "Restaurou a tarefa." : "Arquivou a tarefa.",
    ));
    setAnnouncement(`${task.title} foi ${archived ? "restaurada" : "arquivada"}.`);
    boardTabs.current?.focus();
  }

  function cardContent(task: DemoDrTask, overlay = false) {
    const priority = taskField(task.id, "priority") ?? "Normal";
    const dateRange = taskDateRange(task.id);
    const dates = formatDemoDrCardDates(dateRange);
    const shownProperties = visibleProperties(task.pipeline);
    const people = shownProperties.filter((property) => property.type === "person")
      .flatMap((property) => taskField(task.id, "people")?.[property.id] ?? []);
    const chips = shownProperties.flatMap((property) => propertyChips(task.id, property, overlay));
    const offer = offers.find((entry) => entry.id === task.offerId);
    const avatars = Array.from(new Set([...(shows("owner") ? [task.owner] : []), ...people]));
    const subtasks = editingSubtasks(state, task).filter(view => !state.drArchivedTaskIds?.includes(view.id));
    const done = subtasks.filter((item) => item.status === "Concluída").length;
    const related = (taskField(task.id, "relatedTaskIds") ?? []).filter((id) => tasks.some((entry) => entry.id === id));
    const meta = [
      task.taskType && <span key="task-type">{demoDrTaskTypeLabels[task.taskType]}</span>,
      showPipeline && <span key="pipeline">{demoDrBoardIdentity(task.pipeline, state.drBoardViews).name}</span>,
      shows("offer") && offer && (
        <span key="offer" className="inline-flex min-w-0 items-center gap-1.5"><DemoDrOfferIcon offer={offer} className="size-3.5" /><span className="truncate">{offer.name}</span></span>
      ),
      readyAds && shows("dates") && <span key="arrival">{adArrival(task)}</span>,
      !readyAds && shows("dates") && dates && (
        <span key="dates" className="inline-flex shrink-0 items-center gap-1.5 font-medium whitespace-nowrap tabular-nums"
          title={describeDemoDrDateRange(dateRange) ?? undefined}>
          <CalendarDays aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
          <span aria-hidden="true">{dates}</span>
          <span className="sr-only">{describeDemoDrDateRange(dateRange)}</span>
        </span>
      ),
    ].filter(Boolean);
    const work = demoTaskAgentWork(task);
    const hasFooter = !!work || avatars.length > 0 || subtasks.length > 0 || related.length > 0;
    return (
      <>
        <div className="flex items-start justify-between gap-1">
          <button type="button" onClick={(event) => openTask(task.id, event.currentTarget)}
            className="min-w-0 cursor-pointer rounded text-left text-ui-title leading-snug font-semibold outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">
            {task.title}
          </button>
          {!readyAds && !overlay && <TaskMenu task={task} onDuplicate={duplicateTask} onArchive={toggleArchive} onDelete={setDeleteTask}
            className="relative z-10 -mr-1 -mt-1 shrink-0" />}
        </div>
        <div className="mt-2 space-y-3 text-xs text-muted-foreground">
          {(meta.length > 0 || (shows("priority") && priority)) && (
            <p className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              {shows("priority") && priority && (
                <span className="inline-flex" title={`Prioridade ${priority}`}>
                  <DemoDrPriorityIcon priority={priority} /><span className="sr-only">Prioridade {priority}</span>
                </span>
              )}
              {meta}
            </p>
          )}
          {readyAds && !view.hideAdUrl && <DemoDrAdUrl task={task} />}
          {task.pipeline === "kickoff" && task.offerId && <DemoDrOfferCardMetrics offerId={task.offerId} />}
          {chips.length > 0 && (
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {chips}
            </div>
          )}
          {hasFooter && (
            <div className="flex flex-wrap items-center gap-2">
              {avatars.length > 0 && peopleAvatars(avatars)}
              {work && <DemoDrTaskAgent work={work} onOpen={trigger => openTask(task.id, trigger, true)} />}
              <span className="ml-auto inline-flex items-center gap-3 tabular-nums">
                {subtasks.length > 0 && (
                  <span className="inline-flex items-center gap-1" title="Subtarefas concluídas">
                    <GitBranch className="size-3.5" aria-hidden="true" />{done}/{subtasks.length}
                    <span className="sr-only">subtarefas concluídas</span>
                  </span>
                )}
                {related.length > 0 && (
                  <span className="inline-flex items-center gap-1" title="Tarefas relacionadas">
                    <Link2 className="size-3.5" aria-hidden="true" />{related.length}
                    <span className="sr-only">tarefas relacionadas</span>
                  </span>
                )}
              </span>
            </div>
          )}
        </div>
      </>
    );
  }

  const emptyCell = <span className="text-muted-foreground">—</span>;

  function saveListFields(taskId: string, fields: Partial<DemoDrTaskFields>, message: string) {
    const saved = saveDemoDrTaskFields(taskId, fields, message);
    setAnnouncement(saved ? message : "Não foi possível salvar esse valor.");
    return saved;
  }

  function statusCell(task: DemoDrTask) {
    const taskStatuses = readyAds ? statuses.available
      : demoDrStatusViews(demoDrPipelineSettings(state, task.pipeline)).filter((entry) => !entry.deleted);
    const statusName = taskStatuses.find(({ id }) => id === task.status)?.name ?? task.status;
    const control = <DemoDrChipSelect label="Status" value={task.status} className={listCellControl}
      options={taskStatuses.map(({ id, name }) => ({ value: id, label: name }))}
      onChange={value => {
        const next = taskStatuses.find(entry => entry.id === value);
        if (!next) return;
        if (!readyAds) return moveTask(task, next.id);
        updateDemo(current => withReadyAdStatus(current, task, next.id, next.name));
        setAnnouncement(`${task.title} passou para ${next.name}.`);
      }}
      display={<><DemoDrStatusMarker status={task.status} />{statusName}</>}
      renderOption={(value, label) => <span className="inline-flex items-center gap-2"><DemoDrStatusMarker status={value as DemoDrStatus} />{label}</span>} />;
    return readyAds ? <DemoDrBoardViewProvider scope="trafego">{control}</DemoDrBoardViewProvider> : control;
  }

  function systemCell(task: DemoDrTask, field: (typeof demoDrSystemFields)[number]) {
    switch (field) {
      case "owner":
        if (readyAds) return <span className="inline-flex items-center gap-1.5 px-1.5"><DemoDrAvatar name={task.owner} />{task.owner}</span>;
        return <DemoDrOwnerCell value={task.owner} className={listCellControl}
          onChange={(owner) => saveListFields(task.id, { owner }, `Atribuiu a ${owner}.`)} />;
      case "offer":
        if (readyAds) return offers.find(offer => offer.id === task.offerId)?.name ?? emptyCell;
        return <DemoDrOfferPicker value={task.offerId} className={listCellControl} onChange={(offerId) => {
          const offer = offers.find((entry) => entry.id === offerId);
          saveListFields(task.id, { offerId }, offer ? `Vinculou à oferta ${offer.name}.` : "Removeu a oferta.");
        }} />;
      case "priority":
        return <DemoDrPriorityPicker value={taskField(task.id, "priority") ?? "Normal"} className={listCellControl}
          onChange={(priority) => saveListFields(task.id, { priority }, `Alterou a prioridade para ${priority}.`)} />;
      case "dates":
        return <DemoDrDateRangePicker value={taskDateRange(task.id)} className={listCellControl} onSave={(range) => {
          const label = describeDemoDrDateRange(range);
          return saveListFields(task.id, range, label ? `Definiu o período ${label}.` : "Removeu as datas.");
        }} />;
    }
  }

  function customCell(task: DemoDrTask, property?: DemoDrTagProperty) {
    if (!property) return emptyCell;
    const chips = propertyChips(task.id, property, true);
    const trigger = {
      triggerClassName: listCellControl,
      triggerContent: chips.length ? <span className="inline-flex items-center gap-1 [&>*]:max-w-52">{chips}</span> : emptyCell,
    };
    switch (property.type) {
      case "person": {
        const people = taskField(task.id, "people") ?? {};
        const selected = people[property.id] ?? [];
        return <DemoDrPersonProperty property={property} selected={selected} {...trigger}
          triggerContent={selected.length ? peopleAvatars(selected) : emptyCell}
          onChange={(next, message) => saveListFields(task.id, { people: { ...people, [property.id]: next } }, message)} />;
      }
      case "url": {
        const urls = taskField(task.id, "urls") ?? {};
        return <DemoDrUrlProperty property={property} selected={urls[property.id] ?? []} {...trigger}
          onChange={(next, message) => saveListFields(task.id, { urls: { ...urls, [property.id]: next } }, message)} />;
      }
      case "file": {
        const files = taskField(task.id, "files") ?? {};
        return <DemoDrFileProperty property={property} selected={files[property.id] ?? []} {...trigger}
          onChange={(next, message) => saveListFields(task.id, { files: { ...files, [property.id]: next } }, message)} />;
      }
      case "tags":
      case "category":
        return <DemoDrOptionsProperty property={property} selected={taskField(task.id, "tags") ?? []} {...trigger}
          onChange={(tags, message) => saveListFields(task.id, { tags }, message)} />;
    }
  }

  /** Grupos da Lista pela escolha em Configurações. Tags com várias opções põem a tarefa em cada grupo. */
  function listGroups(rows: DemoDrTask[]) {
    const group = view.listGroup;
    if (!group) return null;
    const groups: { key: string; label: ReactNode; rows: DemoDrTask[] }[] = [];
    if (group === "status") {
      for (const status of statuses.available) groups.push({ key: status.id, label: <><DemoDrStatusMarker status={status.id} />{status.name}</>, rows: rows.filter((task) => task.status === status.id) });
      const known = new Set(statuses.available.map(({ id }) => id));
      const rest = rows.filter((task) => !known.has(task.status));
      if (rest.length) groups.push({ key: "status:outros", label: "Outros status", rows: rest });
    } else if (group === "offer") {
      for (const offer of offers) groups.push({ key: offer.id, label: <><DemoDrOfferIcon offer={offer} className="size-3.5" />{offer.name}</>, rows: rows.filter((task) => task.offerId === offer.id) });
      groups.push({ key: "offer:none", label: "Sem oferta", rows: rows.filter((task) => !offers.some(({ id }) => id === task.offerId)) });
    } else {
      // `prop:<id>` vale para a esteira e para a consolidada: cada tarefa usa a propriedade de mesmo ID da sua esteira.
      const propertyId = group.slice("prop:".length);
      const byPipeline = new Map<DemoDrPipelineId, DemoDrTagProperty>();
      for (const pipeline of sources) {
        const property = propertiesOf(pipeline).find(({ id, type }) => id === propertyId && (type === "tags" || type === "category"));
        if (property) byPipeline.set(pipeline, property);
      }
      const first = byPipeline.values().next().value;
      if (!first) return null;
      const options = [...byPipeline.values()].flatMap((property) => property.options.map((option) => ({ ...option, color: option.color ?? property.color })))
        .filter((option, index, list) => list.findIndex(({ id }) => id === option.id) === index);
      const selectedIds = (task: DemoDrTask) => {
        const property = byPipeline.get(task.pipeline);
        const tags = taskField(task.id, "tags") ?? [];
        return property ? property.options.map(({ id }) => id).filter((id) => tags.includes(id)) : [];
      };
      for (const option of options) {
        groups.push({
          key: `${propertyId}:${option.id}`,
          label: <span className={cn(tagStyles.tag, demoDrTagToneClass[option.color])}>{option.label}</span>,
          rows: rows.filter((task) => selectedIds(task).includes(option.id)),
        });
      }
      groups.push({ key: `${propertyId}:none`, label: `Sem ${first.name.toLowerCase()}`, rows: rows.filter((task) => !selectedIds(task).length) });
    }
    return groups.filter((entry) => entry.rows.length > 0);
  }

  // Uma sequência única mantém os cabeçalhos e as células alinhados, inclusive após ocultar campos.
  const columns: { id: string; label: string; visible: boolean; render: (task: DemoDrTask, archived: boolean) => ReactNode }[] = [
    { id: "pipeline", label: "Esteira", visible: showPipeline, render: (task) => demoDrBoardIdentity(task.pipeline, state.drBoardViews).name },
    { id: "status", label: "Status", visible: true, render: statusCell },
    ...demoDrSystemFields.map((field) => ({
      id: field, label: demoDrBoardFieldMeta[field].label, visible: shows(field), render: (task: DemoDrTask) => systemCell(task, field),
    })),
    ...Array.from(customColumns.values(), (column) => ({
      id: column.id, label: column.name, visible: column.byPipeline.size > 0,
      render: (task: DemoDrTask) => customCell(task, column.byPipeline.get(task.pipeline)),
    })),
    { id: "actions", label: "Ações", visible: !readyAds, render: (task, archived) =>
      <TaskMenu task={task} onMove={moveTask} archived={archived} onDuplicate={duplicateTask} onArchive={toggleArchive} onDelete={setDeleteTask} /> },
  ];
  if (readyAds) {
    const dates = columns.findIndex(column => column.id === "dates");
    columns[dates] = { id: "createdAt", label: "Data de chegada", visible: shows("dates"), render: adArrival };
    for (const { id, label } of adColumns) {
      columns.push({ id, label, visible: true, render: task =>
        <span className="block text-right tabular-nums" title="Simulação local · ROI indisponível sem os custos totais">
          {formatAdValue(id, performanceByAd?.get(adResultKey(task.id, task.offerId)))}
        </span> });
    }
    columns.push({ id: "adUrl", label: "URL", visible: !view.hideAdUrl, render: task => <DemoDrAdUrl task={task} /> });
    const first = ["status", ...adColumns.map(c => c.id), "owner", "offer", "adUrl", "createdAt"];
    const rank = (id: string) => first.includes(id) ? first.indexOf(id) : id.endsWith(":links") ? first.length : first.length + 1;
    columns.sort((a, b) => rank(a.id) - rank(b.id));
  }
  const byId = new Map(columns.map((column) => [column.id, column]));
  const order = (view.columnOrder ?? []).filter((id) => byId.has(id));
  if (readyAds && order.includes("status")) {
    if (!order.includes("adUrl") && order.includes("offer")) order.splice(order.indexOf("offer") + 1, 0, "adUrl");
    const metrics = adColumns.map(c => c.id).filter(id => !order.includes(id));
    order.splice(order.indexOf("status") + 1, 0, ...metrics);
  }
  const missing = columns.filter(({ id }) => !order.includes(id)).map(({ id }) => id);
  order.splice(order.at(-1) === "actions" ? order.length - 1 : order.length, 0, ...missing);
  const visibleColumns = order.flatMap((id) => {
    const column = byId.get(id);
    return column?.visible ? [column] : [];
  });

  function moveListColumn(from: string, to: string) {
    const start = order.indexOf(from);
    const end = order.indexOf(to);
    if (start < 0 || end < 0 || start === end) return;
    const columnOrder = [...order];
    columnOrder.splice(start, 1);
    columnOrder.splice(end, 0, from);
    save({ columnOrder });
    setAnnouncement(`Coluna ${byId.get(from)?.label} movida para a posição ${visibleColumns.findIndex(({ id }) => id === to) + 2}.`);
  }

  function taskRow(task: DemoDrTask, archived: boolean, checkbox: ReactNode, key = task.id) {
    const work = demoTaskAgentWork(task, archived);
    return (
      <DemoDrBoardViewProvider key={key} scope={task.pipeline}>
      <TableRow>
        <TableCell className="relative min-w-56 bg-background font-medium md:sticky md:left-0 md:z-20">
          <div className="flex items-center">{checkbox}
          <TaskListTitle task={task} onOpen={(trigger) => openTask(task.id, trigger)}
            onRename={(title) => saveListFields(task.id, { title }, `Renomeou para "${title}".`)} />
          {work && <DemoDrTaskAgent work={work} onOpen={trigger => openTask(task.id, trigger, true)} />}
          </div>
        </TableCell>
        {visibleColumns.map((column, index) => (
          <TableCell key={column.id} className={cn(column.id === "actions" && "w-px bg-background",
            column.id === "actions" && index === visibleColumns.length - 1 && "md:sticky md:right-0 md:z-20")}>
            {column.render(task, archived)}
          </TableCell>
        ))}
      </TableRow>
      </DemoDrBoardViewProvider>
    );
  }

  function toggleGroup(key: string) {
    const next = new Set(collapsedGroups);
    if (next.has(key)) next.delete(key); else next.add(key);
    save({ collapsedGroups: [...next] });
  }

  function taskTable(rows: DemoDrTask[], archived = false) {
    const columnCount = 1 + visibleColumns.length;
    const ads = !archived && !activeOwner && !activeOffer ? meta.data?.rows ?? [] : [];
    const metric = adColumns.find(column => column.id === sort?.field);
    const sortedAds = sort ? [...ads].sort((a, b) => {
      const direction = sort.direction === "asc" ? 1 : -1;
      if (metric) {
        const left = a.metrics[metric.id];
        const right = b.metrics[metric.id];
        if (left == null || right == null) return Number(left == null) - Number(right == null);
        return (left - right) * direction;
      }
      if (sort.field === "title") return a.name.localeCompare(b.name, "pt-BR") * direction;
      if (sort.field === "status") return (metaStatuses[a.status] ?? a.status).localeCompare(metaStatuses[b.status] ?? b.status, "pt-BR") * direction;
      return 0;
    }) : ads;
    const metaRows = sortedAds.map(ad => (
      <TableRow key={`meta:${ad.id}`}>
        <TableCell className="min-w-56 bg-background font-medium md:sticky md:left-0 md:z-20">
          <div className="flex items-center gap-2" title={`Meta Ads · ID ${ad.id} · Últimos 30 dias`}>
            <span className="max-w-80 truncate">{ad.name}</span>
            <span className="text-xs text-muted-foreground">Meta</span>
          </div>
        </TableCell>
        {visibleColumns.map(column => {
          const field = adColumns.find(item => item.id === column.id);
          return <TableCell key={column.id}>
            {field ? <span className="block text-right tabular-nums">{formatAdValue(field.id, ad.metrics)}</span>
              : column.id === "status" ? metaStatuses[ad.status] ?? ad.status
              : column.id === "pipeline" || column.label === "Canal" ? "Meta Ads" : emptyCell}
          </TableCell>;
        })}
      </TableRow>
    ));
    const groups = archived ? null : listGroups(rows);
    const visibleRows = groups ? groups.flatMap((group) => collapsedGroups.has(group.key) ? [] : group.rows) : rows;
    return (
      <TaskSelection meta={localMetaOrigin ? meta : undefined} key={JSON.stringify([meta.account?.account_id, pipelineId, archived, activeOwner, activeOffer, view.listGroup])}
        rows={visibleRows} readyAds={readyAds} archived={archived} announce={setAnnouncement}>
        {(checkbox) => (
        <ListColumnDrag columns={visibleColumns} move={moveListColumn}>
        <Table variant="operational" density="compact" selectionGutter aria-label={readyAds ? "Ads prontos" : archived ? "Tarefas arquivadas" : "Tarefas da esteira"}>
          <TableHeader><TableRow>
            <TaskTitleHead label={readyAds ? "Anúncio" : "Tarefa"}>{checkbox()}</TaskTitleHead>
            {visibleColumns.map((column, index) => (
              <ListColumnHead key={column.id} columns={visibleColumns} index={index} move={moveListColumn} />
            ))}
          </TableRow></TableHeader>
          <TableBody>
            {metric && metaRows}
            {groups ? groups.flatMap((group) => {
              const collapsed = collapsedGroups.has(group.key);
              return [
                // Cabeçalho do grupo: nome e contagem, recolhe e expande. O título fica preso à esquerda ao rolar na horizontal.
                <TableRow key={`group:${group.key}`} className="[&>td]:h-11 [&>td]:pt-4">
                  <TableCell colSpan={columnCount} className="p-0">
                    <button type="button" aria-expanded={!collapsed} onClick={() => toggleGroup(group.key)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-md text-sm font-medium outline-none md:sticky md:left-3 focus-visible:ring-2 focus-visible:ring-ring">
                      <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-150", collapsed && "-rotate-90")} aria-hidden="true" />
                      <span className="inline-flex items-center gap-2">{group.label}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{group.rows.length}</span>
                    </button>
                  </TableCell>
                </TableRow>,
                ...(collapsed ? [] : group.rows.map((task) => taskRow(task, archived, checkbox(task), `${group.key}:${task.id}`))),
              ];
            }) : rows.map((task) => taskRow(task, archived, checkbox(task)))}
            {!metric && metaRows}
            {!rows.length && !ads.length && <TableRow><TableCell colSpan={columnCount}>{readyAds ? archived ? "Nenhum anúncio arquivado para esta visualização." : activeOffer || activeOwner ? "Nenhum anúncio para os filtros atuais." : "Nenhum anúncio pronto." : archived ? "Nenhuma tarefa arquivada nesta esteira." : "Nenhuma tarefa para os filtros atuais."}</TableCell></TableRow>}
          </TableBody>
        </Table>
        </ListColumnDrag>
        )}
      </TaskSelection>
    );
  }

  const deleteDialog = (
    <Dialog open={!!deleteTask} onOpenChange={(open) => { if (!open) setDeleteTask(undefined); }}>
      <DialogContent initialFocus={cancelDelete} finalFocus={() => boardTabs.current}>
        <DialogHeader>
          <DialogTitle>Excluir tarefa?</DialogTitle>
          <DialogDescription>
            A tarefa “{deleteTask?.title}”, suas subtarefas, comentários e histórico serão excluídos. Esta ação não pode ser desfeita.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancelDelete} variant="outline" onClick={() => setDeleteTask(undefined)}>Cancelar</Button>
          <Button variant="destructive" onClick={() => {
            if (!deleteTask) return;
            updateDemo((current) => changeDemoDrTaskLifecycle(current, deleteTask.id, "delete"));
            setAnnouncement(`${deleteTask.title} foi excluída.`);
            setDeleteTask(undefined);
          }}>Excluir tarefa</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  /** Uma linha por oferta, com os indicadores da página da oferta. A linha abre a página. */
  function kickoffTable(rows: DemoDrTask[]) {
    return (
      <Table variant="operational" aria-label="Ofertas"
        className="[&_thead_th]:h-11 [&_thead_th]:px-2 [&_tbody_td]:h-11 [&_tbody_td]:px-2 [&_tbody_td]:py-1">
        <TableHeader><TableRow>
          <TableHead scope="col" className="min-w-36 md:sticky md:left-0 md:z-20">Oferta</TableHead>
          <TableHead scope="col">Etapa</TableHead>
          <TableHead scope="col">Responsável</TableHead>
          <TableHead scope="col">Prioridade</TableHead>
          {demoDrOfferMetricLabels.map((label) => <TableHead key={label} scope="col" className="max-w-32 text-right leading-tight whitespace-normal">{label}</TableHead>)}
          <TableHead scope="col" className="w-px md:sticky md:right-0 md:z-20"><span className="sr-only">Ações</span></TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {rows.map((task) => (
            <TableRow key={task.id}>
              <TableCell className="min-w-36 bg-background font-medium md:sticky md:left-0 md:z-20">
                <TaskListTitle task={task} onOpen={(trigger) => openTask(task.id, trigger)}
                  onRename={(title) => saveListFields(task.id, { title }, `Renomeou para "${title}".`)} />
              </TableCell>
              <TableCell>{statusCell(task)}</TableCell>
              <TableCell>{systemCell(task, "owner")}</TableCell>
              <TableCell>{systemCell(task, "priority")}</TableCell>
              <DemoDrOfferMetricCells allocation={allocation} now={now} offerId={task.offerId ?? undefined} />
              <TableCell className="w-px bg-background md:sticky md:right-0 md:z-20"><TaskMenu task={task} onMove={moveTask} onDuplicate={duplicateTask} onArchive={toggleArchive} onDelete={setDeleteTask} /></TableCell>
            </TableRow>
          ))}
          {!rows.length && <TableRow><TableCell colSpan={10}>Nenhuma oferta disponível.</TableCell></TableRow>}
        </TableBody>
      </Table>
    );
  }

  if (pipelineId === "kickoff") {
    return (
      <div className="flex min-w-0 flex-col gap-5">
        <DemoDrBoardCover scope="kickoff">{allocation && <DemoDrCostSettings allocation={allocation} />}</DemoDrBoardCover>
        <p role="status" className="sr-only">{announcement}</p>
        {kickoffTable(pipelineTasks.filter((task) => !state.drArchivedTaskIds?.includes(task.id)))}
        {deleteDialog}
      </div>
    );
  }

  const listControls = (
    <>
      <DemoDrBoardSort className={styles.coverTab} />
      <DemoDrBoardFilter owners={owners} offerId={activeOffer} className={styles.coverTab} onOfferChange={(nextOffer) => {
        save({ offerId: nextOffer });
        if (offerId) onOfferChange("");
      }} />
      <DemoDrBoardSettings className={styles.coverTab} layout={layout}
        properties={visibilityOptions} visibleIds={visibleCustomIds} onToggleCustom={toggleCustom}
        onLayout={next => saveBoard({ tabs: tabs.map(entry => entry === activeTab ? { ...entry, layout: next } : entry) })} />
    </>
  );

  return (
    <>
    <Tabs value={tab} onValueChange={value => selectBoardTab(String(value))} className="min-w-0 gap-5">
      <DemoDrBoardCover scope={pipelineId ?? "all"}
        actions={<>
          {readyAds && (localMetaOrigin ? <LocalMetaControls meta={meta} origin={localMetaOrigin} /> : <MetaAds />)}
          {alert ? <ClearPerformanceAlert title={alert.title} href={"/demo/operacoes/esteiras/"+alert.pipeline} /> : listControls}
          {!readyAds && <DemoDrNewTaskButton pipeline={pipelineId} owner={activeOwner || demoUser.name} offerId={activeOffer || null}
            onCreated={(title) => {
              if (tab === "arquivadas") selectBoardTab(activeTab.id);
              setAnnouncement(`${title} foi criada.`);
            }} />}
        </>}>
        <div className="min-w-0 overflow-x-auto py-1 -my-1 [scrollbar-width:none]">
          <TabsList ref={boardTabs} tabIndex={-1} variant="selector" aria-label="Visualização das tarefas" className="w-max gap-1">
            {orderedTabs.map(entry => (
              <div key={entry.id} role="presentation" className="relative flex h-full">
                <TabsTrigger value={entry.id} className={cn(styles.coverTab, "transition-none", tab === entry.id && styles.withMenu)}>
                  <span className="max-w-48 truncate" title={entry.name}>{entry.name}</span>
                </TabsTrigger>
                {tab === entry.id && <BoardTabActions tabs={tabs} target={entry} onSelect={selectBoardTab} />}
              </div>
            ))}
            <TabsTrigger value="arquivadas" className={styles.coverTab}>Arquivadas{archivedTasks.length > 0 && ` (${archivedTasks.length})`}</TabsTrigger>
          </TabsList>
        </div>
        <BoardTabActions className={styles.coverTab} tabs={tabs} onSelect={selectBoardTab} />
      </DemoDrBoardCover>

      <p role="status" className="sr-only">{announcement}</p>
      {moveError && <p role="alert" className="text-sm text-destructive">{moveError}</p>}
      <TabsContent key={tab} value={tab} className="min-w-0">
        {layout === "kanban" ? (
        <DndContext id="demo-dr-kanban" sensors={sensors} collisionDetection={boardCollisionDetection}
          onDragStart={({ active }) => setActiveId(String(active.id))}
          onDragOver={({ over }) => setOverId(over ? String(over.id) : undefined)}
          onDragCancel={() => { setActiveId(undefined); setOverId(undefined); }}
          onDragEnd={({ active, over }) => {
            setActiveId(undefined);
            setOverId(undefined);
            if (!over) return;
            // Coluna arrastada pelo cabeçalho: ocupa a posição da coluna onde foi solta.
            const columnId = String(active.id);
            if (columnId.startsWith(columnDragPrefix)) {
              statuses.move(columnId.slice(columnDragPrefix.length) as DemoDrStatus, over.id as DemoDrStatus);
              return;
            }
            const task = filtered.find((entry) => entry.id === active.id);
            if (!task) return;
            const target = filtered.find((entry) => entry.id === over.data.current?.taskId);
            if (sorting) {
              moveTask(task, target?.status ?? over.id as DemoDrStatus);
              return;
            }
            if (target) {
              moveTask(task, target.status, target.id, over.data.current?.side);
              return;
            }
            const status = over.id as DemoDrStatus;
            const last = orderDemoDrTasks(filtered.filter((entry) => entry.status === status && entry.id !== task.id), taskOrder).at(-1);
            moveTask(task, status, last?.id);
          }}>
        <div ref={measureBoard} role="region" aria-label="Kanban por status" tabIndex={0}
          className={cn(styles.board, styles.fullBleed, "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>
          {statuses.available.map((statusView) => {
            const status = statusView.id;
            const columnTasks = filtered.filter((task) => task.status === status);
            const inColumn = sorting ? columnTasks : orderDemoDrTasks(columnTasks, taskOrder);
            const tone = view.colorColumns ? columnTone[statusView.color] : undefined;
            // Arraste de coluna: linha no vão onde ela vai entrar (à direita se vier da esquerda, e vice-versa).
            const dragged = activeId?.startsWith(columnDragPrefix) ? activeId.slice(columnDragPrefix.length) : undefined;
            const columnOrder = statuses.available.map(({ id }) => id as string);
            const dropSide = dragged && overId === status && dragged !== status
              ? (columnOrder.indexOf(dragged) < columnOrder.indexOf(status) ? "right" : "left")
              : undefined;
            const dropLine = dropSide && (
              <span aria-hidden="true" className={cn(
                "pointer-events-none absolute inset-y-0 z-20 w-[3px] rounded-full bg-foreground",
                dropSide === "left" ? "-left-[7.5px]" : "-right-[7.5px]",
              )} />
            );
            if (statusView.hidden) return (
              <DroppableColumn key={status} id={status} className={cn(
                styles.collapsedColumn, styles.columnSurface, "relative rounded-lg", tone,
              )}>
                {dropLine}
                <button type="button" onClick={() => statuses.display(status, { hidden: false })}
                  aria-label={`Mostrar a coluna ${statusView.name}, ${inColumn.length} tarefas`} title="Mostrar coluna"
                  className="flex h-full w-full cursor-pointer flex-col items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <DemoDrStatusMarker status={status} />
                  <DemoDrStatusLabel status={statusView} className={cn(styles.collapsedName, "text-sm")} />
                  <span className="text-xs text-muted-foreground tabular-nums">{inColumn.length}</span>
                </button>
              </DroppableColumn>
            );
            return (
              <DroppableColumn key={status} id={status} className={cn(
                styles.column, styles.columnSurface, "relative rounded-lg",
                tone, dragged === status && "opacity-40",
              )}>
                {dropLine}
                <header className="mb-3 flex items-center gap-2 px-1 pt-1">
                  <ColumnHandle status={status}>
                    <DemoDrStatusMarker status={status} />
                    <h2 className="min-w-0 truncate"><DemoDrStatusLabel status={statusView} /></h2>
                    <span className="text-xs text-muted-foreground tabular-nums" aria-label={`${inColumn.length} tarefas`}>{inColumn.length}</span>
                  </ColumnHandle>
                  {pipelineId && <span className="ml-auto"><DemoDrColumnMenu status={statusView} /></span>}
                </header>
                {/* A coluna cresce com os cartões até o limite da tela; daí, os cartões rolam por dentro. */}
                <ColumnTaskList>
                  {inColumn.map((task) => (
                    <DraggableCard key={task.id} id={task.id} dragging={activeId === task.id} overId={overId}
                      className="relative cursor-grab rounded-lg bg-background p-3">
                      {cardContent(task)}
                    </DraggableCard>
                  ))}
                </ColumnTaskList>
                {pipelineId && (
                  <DemoDrNewTask pipeline={pipelineId} status={status} owner={activeOwner || demoUser.name}
                    offerId={activeOffer || null}
                    onCreated={(title) => setAnnouncement(`${title} foi criada em ${statusView.name}.`)} />
                )}
              </DroppableColumn>
            );
          })}
          {pipelineId && <DemoDrNewStatusColumn />}
        </div>
        {/* Cartão em movimento opaco, com a sombra dos elementos elevados; sem destaque na coluna de destino. */}
        <DragOverlay dropAnimation={null}>
          {activeId?.startsWith(columnDragPrefix) && (() => {
            const status = activeId.slice(columnDragPrefix.length) as DemoDrStatus;
            return (
              <div aria-hidden="true" className={cn(styles.column, styles.columnSurface,
                "cursor-grabbing rounded-lg shadow-[0_12px_36px_rgb(0_0_0/0.12)]",
                view.colorColumns && columnTone[statuses.color(status)])}>
                <div className="flex items-center gap-2 px-1 pt-1">
                  <DemoDrStatusMarker status={status} /><span className="font-medium">{statuses.name(status)}</span>
                </div>
              </div>
            );
          })()}
          {activeId && !activeId.startsWith(columnDragPrefix) && (() => {
            const task = filtered.find((entry) => entry.id === activeId);
            return task && (
              <div aria-hidden="true" className="relative cursor-grabbing rounded-lg bg-background p-3 shadow-[0_12px_36px_rgb(0_0_0/0.12)]">
                {cardContent(task, true)}
              </div>
            );
          })()}
        </DragOverlay>
        </DndContext>
        ) : layout === "lista" ? taskTable(filtered) : taskTable(archivedTasks, true)}
      </TabsContent>
    </Tabs>
    {deleteDialog}
    {selected && (!readyAds || selectedAd) && (
      <DemoDrBoardViewProvider scope={selected.task.pipeline}>
      <DemoDrTaskDialog now={now} key={(selected.parent ?? selected.task).id} task={selected.task} parent={selected.parent}
        focusComments={focusComments}
        readyAd={selectedAd && { status: statusCell(selectedAd), arrival: adArrival(selectedAd) }}
        onOpenTask={setSelectedTaskId} open={taskOpen} onOpenChange={setTaskOpen}
        onClosed={() => setSelectedTaskId(undefined)}
        finalFocus={() => opener.current?.isConnected ? opener.current : boardTabs.current} />
      </DemoDrBoardViewProvider>
    )}
    </>
  );
}

function DroppableColumn({ id, className, children }: { id: DemoDrStatus; className?: string; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id });
  return <section ref={setNodeRef} data-task-column={id} aria-label={id} className={className}>{children}</section>;
}

const columnDragPrefix = "coluna:";

const boardCollisionDetection: CollisionDetection = (args) => {
  const columns = args.droppableContainers.filter((container) => !container.data.current?.taskId);
  if (String(args.active.id).startsWith(columnDragPrefix)) {
    return rectIntersection({ ...args, droppableContainers: columns });
  }
  const hits = pointerWithin(args);
  const cardHits = hits.filter(({ id }) => args.droppableContainers.find((container) => container.id === id)?.data.current?.taskId);
  return cardHits.length ? cardHits : hits;
};

// Cabeçalho da coluna como alça de arraste: soltar sobre outra coluna troca a posição.
function ColumnHandle({ status, children }: { status: DemoDrStatus; children: ReactNode }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `${columnDragPrefix}${status}` });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} role="presentation" tabIndex={-1}
      className="flex min-w-0 cursor-grab items-center gap-2 outline-none">{children}</div>
  );
}

// O original vira espaço vazio enquanto o cartão opaco acompanha o ponteiro.
function DraggableCard({ id, dragging, overId, className, children }: { id: string; dragging: boolean; overId?: string; className?: string; children: ReactNode }) {
  const { setNodeRef, listeners } = useDraggable({ id });
  return (
    <li ref={setNodeRef} {...listeners} className={cn(className, dragging && "opacity-0")}>
      {children}
      <CardDropZone taskId={id} side="before" overId={dragging ? undefined : overId} />
      <CardDropZone taskId={id} side="after" overId={dragging ? undefined : overId} />
    </li>
  );
}

function CardDropZone({ taskId, side, overId }: { taskId: string; side: "before" | "after"; overId?: string }) {
  const id = `${side}:${taskId}`;
  const { setNodeRef } = useDroppable({ id, data: { taskId, side } });
  return (
    <span ref={setNodeRef} aria-hidden="true" className={cn(
      "pointer-events-none absolute inset-x-0 z-10",
      side === "before" ? "-top-1 bottom-1/2" : "top-1/2 -bottom-1",
    )}>
      {overId === id && <span className={cn("absolute inset-x-0 h-0.5 rounded-full bg-foreground", side === "before" ? "top-0" : "bottom-0")} />}
    </span>
  );
}
