"use client";

import { LocalMetaControls, useLocalMeta } from "@/components/demo/local-meta-ads";
import { adColumns, adWorkspace } from "./ad-views";
import { insertStage, type StageControls } from "./stage-controls";
import { ViewControls } from "./view-controls";
import { ProjectRecovery } from "@/components/operations/project-recovery";
import { Portfolio } from "./portfolio";
import { withTaskFields } from "./properties";
import { ClearPerformanceAlert, performanceAlert } from "../performance-alert";
import { initialStages, statusId } from "./stages";
import { AccessDenied, OperationError, UnconfirmedCreation, checkResponse, loadData, request, uploadAttachments } from "./client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { matchingTemplate, templates, usePipelineNavigation, workPath } from "./navigation";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ViewTabActions } from "@/components/view-tab-actions";
import { cn } from "@/lib/utils";
import { BoardCover, type BoardAppearance } from "@/components/board-cover";
import styles from "@/components/demo/demo-dr-board.module.css";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppPageHeaderSkeleton } from "@/components/app-page-header";
import { previewChanges, previewOptionColor, projectTasks, TaskWrites } from "./task-changes";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { workReceiptsSchema } from "@/lib/contracts/work-items";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { PipelineCommand, PipelineWorkspace, ViewFilters, WorkTab } from "@/lib/contracts/work-pipelines";
import { TaskDirectory } from "./task-menu";
import type { EditOption } from "./field-picker";
import { WorkKanban, WorkList, columns, compareValues, workSortValue } from "./board";
import { readyAd, Choice, Panel, options, priorities, type Pipeline } from "./controls";
import type { WorkConversation, WorkCommentInput } from "@/lib/contracts/work-comments";
import { FileFields } from "./file-field";
import { Attachments } from "./attachments";
import type { WorkAttachment } from "@/lib/contracts/work-attachments";
import { Checklist, Conversation, type SharedThread } from "./conversation";
import { QuickTask } from "./quick-task";
import { pendingTask, type TaskDraft } from "./task-creation";
import { CopyTaskCache, MissingTask, readPart } from "./copy-task-cache";
import { ItemEditor } from "./item-editor";

const authenticatedMeta = {authenticated:true} as const;

type Data = PipelineWorkspace & { rows: WorkItem[] };
type Section = "detalhes" | "comentários" | "anexos" | "conversas relacionadas";
type Editor = "new" | "view" | WorkItem;

async function readEditor(row: WorkItem, data: Data) {
  const [[item], thread, attachments] = await Promise.all([
    request<WorkItem[]>(`items?pipelineId=${row.pipelineId}&id=${row.id}`),
    request<WorkConversation>("comments?itemId=" + row.id),
    request<WorkAttachment[]>("attachments?itemId=" + row.id),
  ]);
  if (!item || item.id !== row.id || item.pipelineId !== row.pipelineId)
    throw new OperationError("Item indisponível nesta esteira.");
  return { item, thread, attachments, shared: await sharedThreads(item, data) };
}

async function sharedThreads(item: WorkItem, data: Data, signal?: AbortSignal): Promise<SharedThread[]> {
  const transfer = item.transfer;
  if (!transfer) return [];
  const sources = new Map<string, string>();
  const counterpart = data.rows.find(row => row.id === transfer.counterpart);
  if (transfer.side === "copy") {
    if (counterpart) sources.set(counterpart.id, "Edição em Vídeo");
  } else {
    if (item.parentId) sources.set(item.parentId, "Leva de edição");
    if (counterpart) {
      const label = counterpart.taskType === "creative_batch" ? "Leva de Copywriting"
        : counterpart.taskType === "vsl" ? "Copy da VSL" : "Copy do criativo";
      sources.set(counterpart.id, label);
      if (counterpart.parentId) sources.set(counterpart.parentId, "Leva de Copywriting");
    }
  }
  return Promise.all([...sources].flatMap(([id, label]) => {
    const source = data.rows.find(row => row.id === id);
    const board = data.pipelines.find(entry => entry.id === source?.pipelineId);
    if (!source || !board || id === item.id) return [];
    const participants = data.people.filter(person => person.owner || board.participants[person.id]);
    return [request<WorkConversation>("comments?itemId=" + id, "GET", undefined, undefined, signal).then(thread =>
      ({ id, label, archived: source.archived, participants, data: thread }))];
  }));
}

function ViewEditor({ archived, ads, offers, board, people, close, busy, save, error }: {
  archived:boolean; ads: boolean; offers: WorkItem[]; board: Pipeline; people: Data["people"]; close: () => void; busy: boolean;
  save: (filters: ViewFilters) => void; error: string;
}) {
  const [prefs, set] = useState<ViewFilters>(board.preferences);
  const hidden = prefs.hiddenColumns ?? [];
  const visibleColumns = ads ? adColumns : columns;
  const groups = [...options({ none: "Sem agrupamento", offer:"Oferta", stage: ads ? "Status" : "Etapa", assignee: "Responsável", priority: "Prioridade" }),
    ...board.properties.filter(field=>field.type==="tags" || field.type==="category")];
  return <Panel title="Minha visualização" close={close} busy={busy}>
    <div className="grid gap-4">
      <label className="grid gap-1">Buscar por título<Input value={prefs.search ?? ""} maxLength={200} onChange={e => set({ ...prefs, search: e.target.value })} /></label>
      {!archived && <div className="grid gap-1">Formato<Choice label="Formato" value={prefs.favorite ?? "list"} items={options({ list: "Lista", kanban: "Kanban" })} change={favorite => set({ ...prefs, favorite: favorite === "list" ? "list" : "kanban" })} /></div>}
      <div className="grid gap-1">Responsável<Choice label="Filtrar responsável" value={prefs.assignee ?? ""} items={[{ id: "", title: "Todos" }, ...people.filter(p => p.owner || board.participants[p.id]).map(p => ({ id: p.id, title: p.name }))]} change={id => set({ ...prefs, assignee: id || null })} /></div>
      {prefs.favorite === "kanban" && <label className="flex gap-2">
        <input type="checkbox" checked={!!prefs.colorColumns}
          onChange={e=>set({...prefs,colorColumns:e.target.checked})}/>Colorir colunas
      </label>}
      <div className="grid gap-1">Oferta<Choice label="Filtrar oferta" value={prefs.offer ?? ""}
        items={[{id:"",title:"Todas"}, ...offers]} change={offer=>set({...prefs,offer:offer||null})} /></div>
      <div className="grid gap-1">Prioridade<Choice label="Filtrar prioridade" value={prefs.priority ?? ""}
        items={[{id:"",title:"Todas"}, ...priorities.map(title=>({id:title,title}))]}
        change={priority=>set({...prefs,priority:priority as ViewFilters["priority"] || null})} /></div>
      <div className="grid gap-1">Ordenar por<Choice label="Ordenar por" value={prefs.sort ?? "manual"} items={[...options({ manual: !ads && prefs.favorite === "kanban" ? "Manual" : "Sem ordenação", createdAt: "Criação", title:"Nome", ...visibleColumns, ...(ads ? {} : {startOn:"Data de início", deadline:"Prazo"}) }), ...board.properties]} change={sort => set(sort === "manual" ? { ...prefs, sort: undefined, direction: undefined } : { ...prefs, sort, direction:["createdAt","arrival","priority"].includes(sort) ? "desc" : "asc" })} /></div>
      {prefs.sort && <div className="grid gap-1">Direção<Choice label="Direção" value={prefs.direction ?? "asc"} items={options({asc:"Crescente",desc:"Decrescente"})}
        change={direction=>set({...prefs,direction:direction==="desc"?"desc":"asc"})}/></div>}
      {!archived && <div className="grid gap-1">Agrupar lista por<Choice label="Agrupar lista por"
        value={groups.find(group=>group.id===prefs.groupBy)?.id ?? "none"} items={groups}
        change={groupBy => set({ ...prefs, groupBy })} /></div>}
      <fieldset className="grid gap-1"><legend className="mb-2 font-medium">{ads ? "Filtrar status" : "Filtrar etapas"}</legend>
        {board.stages.map(({ id, title }) => <label key={id} className="flex gap-2">
          <input type="checkbox" checked={prefs.stages?.includes(id) ?? false}
            onChange={e => set({ ...prefs, stages: e.target.checked ? [...(prefs.stages ?? []), id] : prefs.stages?.filter(key => key !== id) })} />{title}</label>)}
      </fieldset>
      <fieldset className="grid gap-1"><legend className="mb-2 font-medium">Propriedades visíveis</legend>
        {[...Object.entries(visibleColumns), ...board.properties.map(f => [f.id, f.title])].filter(([key]) => key !== "stage").map(([key, title]) => <label key={key} className="flex gap-2">
          <input type="checkbox" checked={!hidden.includes(key)} onChange={e => set({ ...prefs, hiddenColumns: e.target.checked ? hidden.filter(id => id !== key) : [...hidden, key] })} />{title}</label>)}
      </fieldset>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex gap-2"><Button disabled={busy} onClick={() => save(prefs)}>Aplicar</Button>
        <Button variant="ghost" onClick={() => set({})}>Redefinir</Button></div>
    </div>
  </Panel>;
}

function useCopyCache(boardId: string | undefined, snapshot: Data | undefined, denied: (error: AccessDenied) => void) {
  const board = snapshot?.pipelines.find(entry => entry.id === boardId);
  const scope = board && snapshot && JSON.stringify([snapshot.actorId, snapshot.owner, board.id, board.role, board.participants]);
  const cache = useMemo(() => scope ? new CopyTaskCache(denied) : undefined, [scope, denied]);
  useLayoutEffect(() => {
    if (cache && snapshot) cache.reconcile(snapshot.rows.filter(row =>
      row.pipelineId === boardId && row.kind === "task" && !row.archived && row.version > 0));
  }, [cache, snapshot, boardId]);
  useEffect(() => () => cache?.clear(), [cache]);
  return cache;
}

function useTaskDirectory(rows?: WorkItem[]) {
  return useMemo(() => new Map(rows?.map(row => [row.id, row])), [rows]);
}

// O painel é modal. Preserve as linhas montadas enquanto apenas os detalhes
// mudam. Atualize ao receber dados, trocar de aba ou terminar uma gravação.
const BoardRows = memo(function BoardRows({ children }: {
  children: ReactNode; data: Data; busy: boolean; overlay: boolean; live: boolean;
}) {
  return children;
}, (previous, next) => !next.live && !previous.overlay &&
  previous.data === next.data && previous.busy === next.busy);

export function WorkWorkspace({localOrigin}:{localOrigin?:string}) {
  const params = useSearchParams();
  return <Workspace changed={params.has("revisao")} localOrigin={localOrigin} key={params.toString()} taskId={params.get("tarefa")} alertId={params.get("alerta")} detail={params.get("oferta")} scope={params.get("quadro")} current={params.get("esteira")} />;
}

function Workspace({ changed, localOrigin, scope, current, detail, alertId, taskId }: { changed: boolean; taskId: string | null; alertId: string | null; localOrigin?:string; detail: string | null; scope: string | null; current: string | null }) {
  const { cached, cachedAt, remember, publish, position, savePosition } = usePipelineNavigation();
  const [snapshot, storeSnapshot] = useState<Data | undefined>(() => {
    if (!cachedAt || Date.now()-cachedAt >= 30000 || changed || taskId || (current && !cached?.pipelines.some(board => board.id === current))) return;
    return cached;
  });
  const [writes] = useState(() => new TaskWrites(snapshot));
  const [unsaved, setUnsaved] = useState<WorkItem[]>([]);
  const setData = useCallback((update: Data | undefined | ((previous: Data | undefined) => Data | undefined)) => {
    const next = typeof update === "function" ? update(writes.read()) : update;
    if (!next) setUnsaved([]);
    writes.replace(next);
    storeSnapshot(next);
  }, [writes]);
  const [pending, setPending] = useState<object[][]>([]);
  const [creatingRows, setCreatingRows] = useState<WorkItem[]>();
  const [resumed] = useState(!!snapshot);
  const revalidate = useRef(resumed);
  const [restoredAt] = useState(cachedAt);
  useEffect(() => {
    if (snapshot) remember(snapshot);
  }, [snapshot, remember]);
  const [projection, setProjection] = useState<{ rows: WorkItem[]; pipelines?: Data["pipelines"] }>();
  const waiting = !!pending.length || !!creatingRows;
  useEffect(() => {
    if (!waiting && !unsaved.length) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [waiting, unsaved.length]);
  const data = useMemo(() => {
    if (!snapshot) return;
    const base = pending.reduce((value, commands) => projectTasks(value, commands) ?? value, snapshot);
    if (projection) return { ...base, ...projection };
    return creatingRows ? { ...base, rows: [...creatingRows, ...base.rows] } : base;
  }, [snapshot, pending, creatingRows, projection]);
  const template = templates.find(entry => entry.id === scope);
  const ready = scope === "ads-prontos";
  const route = JSON.stringify([scope,current,detail,alertId]);
  const [restored] = useState(resumed && position?.route === route ? position : undefined);
  const [tab, setTab] = useState(restored?.tab ?? "");
  const tabsRoot = useRef<HTMLDivElement>(null);
  const loaded = !!snapshot;
  const selectedTab = useRef(tab);
  useLayoutEffect(() => { selectedTab.current = tab; }, [tab]);
  useLayoutEffect(() => {
    const main = tabsRoot.current?.closest("main");
    if (!main || !loaded || taskId) return;
    if (restored) main.scrollTop = restored.scrollTop;
    return () => savePosition({ route, tab: selectedTab.current, scrollTop: main.scrollTop });
  }, [loaded, restored, route, savePosition, taskId]);
  const taskAttachment = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<WorkAttachment[]>([]);
  const [decisionRevision, refreshDecisions] = useState(0);
  const [shared, setShared] = useState<SharedThread[]>([]);
  const [conversation, setConversation] = useState<WorkConversation>();
  const [posting, setPosting] = useState<{ itemId: string; comment: WorkConversation["comments"][number] }>();
  const [commentError, setCommentError] = useState("");
  const [catalogRevision,setCatalogRevision]=useState(0);
  const [opening, setOpening] = useState<AbortController>();
  const [openingDetail, setOpeningDetail] = useState<WorkItem>();
  const [sections, setSections] = useState<Partial<Record<Section, "loading" | "failed">>>({});
  useEffect(() => () => opening?.abort(), [opening]);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const sendingDraft = typeof editor === "object" && pending.some(batch => batch.some(cmd => "id" in cmd && cmd.id === editor.id));
  const [saving, setBusy] = useState(false);
  const busy = saving || (!data && !error);
  const [revision, setRevision] = useState(0);
  const [draft] = useState<Pipeline | undefined>(() => template && ({
    title: template.title, stages: initialStages(template.title), role: "owner", participants: {},
    id: "", version: 0, preferences: {}, properties: withTaskFields(),
  }));
  const saved = ready ? undefined : template ? data?.pipelines.find(p => matchingTemplate(p.title) === template)
    : current ? data?.pipelines.find(p => p.id === current) : data?.pipelines[0];
  const ads = ready && data ? adWorkspace(data) : undefined;
  const board = ads?.board ?? saved ?? (data?.owner ? draft : undefined);
  const boardTitle = board?.title;
  useEffect(() => {
    if (!boardTitle) return;
    const previous = document.title;
    const title = boardTitle + " | Symbach";
    document.title = title;
    return () => {
      if (document.title === title) document.title = previous;
    };
  }, [boardTitle]);
  const [initialStage, setInitialStage] = useState<string>();
  const [initialDraft,setInitialDraft]=useState<TaskDraft>();
  function createItem(stage?: string, draft?: TaskDraft) {
    setInitialDraft(draft);
    setInitialStage(stage);
    setEditor("new");
  }
  async function persistBoard(target: Pipeline) {
    if (target.id) return target.id;
    const { id } = await request<{ id: string }>("pipelines", "POST", {
      action: "create", title: target.title, stages: target.stages, participants: {}, properties: target.properties,
    });
    const created = { ...target, id, version: 1 };
    setCreatingRows(rows => rows?.map(row => row.pipelineId ? row : { ...row, pipelineId: id }));
    setData(previous => previous && ({ ...previous, pipelines: [...previous.pipelines, created] }));
    return id;
  }
  const kickoff = matchingTemplate(board?.title)?.id === "kickoff";
  const editingBoard = typeof editor === "object" ? data?.pipelines.find(p => p.id === editor.pipelineId) : board;
  const { tabs, preferredTab, cover, coverImage, description, archivedPreferences, ...legacy } = board?.preferences ?? {};
  const appearance=board?.appearance;
  const background=appearance?.background;
  const sharedImage=background==="image" && board && appearance
    ? "/api/operations/pipelines?cover="+board.id+"&version="+appearance.version : undefined;
  const editableCover=!ready && !!board && board.role==="owner";
  const personalBackground=background===undefined && !!(cover || coverImage);
  const personalDescription=appearance?.description===undefined && description!==undefined;
  const [coverRevision,resetCover]=useState(0);
  function saveAppearance(patch:BoardAppearance) {
    if (!editableCover || !board || busy) return;
    const version=appearance?.version??0;
    void run(async()=>{
      const id=await persistBoard(board);
      const change=patch.description!==undefined
        ? {description:patch.description.trim()}
        : {background:patch.coverImage??patch.cover??null};
      await request("pipelines","PATCH",{action:"appearance",id,version,change});
      const next:Pipeline["appearance"]={
        ...appearance,version:version+1,
        ...(patch.description!==undefined ? {description:patch.description.trim()} :
          {background:patch.coverImage ? "image" : patch.cover??null}),
      };
      setData(previous=>previous && ({...previous,pipelines:previous.pipelines.map(entry=>
        entry.id===id ? {...entry,appearance:next} : entry)}));
      announce("Cabeçalho atualizado para a equipe.");
    }).then(ok=>{ if (!ok) resetCover(current=>current+1); });
  }
  const views: WorkTab[] = tabs ?? [{
    id: "todas", name: "Todas", filters: legacy,
    layout: legacy.favorite === "kanban" || (!legacy.favorite && !ready && !kickoff && matchingTemplate(board?.title)) ? "kanban" : "lista",
  }];
  const favorite = views.find(entry => entry.id === preferredTab);
  const ordered = favorite ? [favorite, ...views.filter(entry => entry !== favorite)] : views;
  const active = views.find(entry => entry.id === tab) ?? ordered[0];
  const selected = tab === "archived" || tab === "ready" ? tab : active.id;
  const view = selected === "archived" || selected === "ready" ? selected : active.layout;
  const copyBoard = matchingTemplate(saved?.title)?.id === "copywriting" ? saved?.id : undefined;
  const revokeCache = useCallback((failure: AccessDenied) => {
    setEditor(undefined);
    setData(undefined);
    setFiles([]);
    setConversation(undefined);
    setOpeningDetail(undefined);
    setShared([]);
    publish(undefined);
    setError(failure.message);
  }, [publish, setData]);
  const cache = useCopyCache(copyBoard, snapshot, revokeCache);
  useEffect(() => {
    if (!cache || !snapshot || !tabsRoot.current || editor || busy || waiting || projection || view === "archived" ||
      typeof IntersectionObserver === "undefined") return;
    return cache.observe(tabsRoot.current, snapshot.rows.filter(row =>
      row.pipelineId === copyBoard && row.kind === "task" && !row.archived && row.version > 0));
  }, [cache, snapshot, copyBoard, editor, busy, waiting, projection, selected, view]);

  function taskCache(row: WorkItem) {
    return row.pipelineId === copyBoard && row.kind === "task" && !row.archived ? cache : undefined;
  }

  const prefs: ViewFilters = view==="archived" ? {...archivedPreferences,favorite:"list"} : { ...active.filters, favorite: active.layout === "lista" ? "list" : "kanban" };
  const stageIds = new Set(board?.stages.map(s=>s.id));
  if (prefs.stages) prefs.stages=prefs.stages.filter(id=>stageIds.has(id));
  const orderedStages = board?.stages.slice() ?? [];
  if (prefs.stageOrder) {
    const rank = new Map(prefs.stageOrder.map((id,index)=>[id,index]));
    const pending = orderedStages.filter(stage=>!rank.has(stage.id));
    const known = orderedStages.filter(stage=>rank.has(stage.id)).sort((a,b)=>rank.get(a.id)!-rank.get(b.id)!);
    const end = known.findIndex(stage=>stage.completed);
    known.splice(end<0 ? known.length : end,0,...pending);
    orderedStages.splice(0,orderedStages.length,...known);
  }
  const [announcement, announce] = useState("");
  function savePreferences(patch: Pipeline["preferences"]) {
    if (!board) return;
    const preferences = { ...board.preferences, ...patch };
    void run(async () => {
      if (ready) {
        await request("pipelines","PATCH",{action:"adPreferences",version:board.version,preferences});
        setData(previous=>previous && {...previous,adView:{version:board.version+1,preferences}});
        if (editor==="view") close();
        return;
      }
      const id = await persistBoard(board);
      await request("pipelines", "PATCH", { action: "preferences", id, preferences });
      setData(previous => previous && ({ ...previous, pipelines: previous.pipelines.map(entry =>
        entry.id === id ? { ...entry, preferences } : entry) }));
      if (editor === "view") close();
    });
  }
  const tabActions = {
    readyAds:ready, tabs: views, preferredId: preferredTab, save: savePreferences,
    onSelect: (id: string, message: string) => { setTab(id); announce(message); },
  };
  function saveFilters({ favorite: format, ...filters }: ViewFilters) {
    if (view==="archived") {
      savePreferences({archivedPreferences:filters});
      return;
    }
    savePreferences({ tabs: views.map(entry => entry !== active ? entry : {
      ...entry, filters, layout: format === "kanban" ? "kanban" : "lista",
    }) });
  }
  const colorStage:StageControls["color"]=(id,color)=>{
    const colors=Object.fromEntries(Object.entries(prefs.stageColors ?? {}).filter(([key])=>stageIds.has(key)));
    saveFilters({...prefs,stageColors:{...colors,[id]:color}});
  };
  function toggleStage(id:string) {
    const collapsed=prefs.collapsedStages?.filter(key=>stageIds.has(key)) ?? [];
    saveFilters({...prefs,collapsedStages:collapsed.includes(id)?collapsed.filter(key=>key!==id):[...collapsed,id]});
  }
  useEffect(() => {
    if (resumed && !revision) return;
    const controller = new AbortController();
    loadData(controller.signal).then(async result => {
      if (controller.signal.aborted) return;
      if (taskId && !detail && !scope) {
        const target = result.rows.find(row => row.pipelineId === current && row.id === taskId && row.kind === "task");
        if (target && !target.archived && result.pipelines.some(p => p.id === current)) {
          const opened = await readEditor(target, result);
          if (controller.signal.aborted) return;
          if (opened.item.archived) setError("Esta tarefa foi arquivada.");
          else {
            setShared(opened.shared);
            setFiles(opened.attachments);
            setConversation(opened.thread);
            setOpening(new AbortController());
            setEditor(opened.item);
          }
        } else {
          setError(target?.archived ? "Esta tarefa foi arquivada." : "Tarefa indisponível. Confira a empresa ativa e o acesso à esteira.");
        }
      }
      publish({ owner: result.owner, pipelines: result.pipelines, people: result.people });
      setData(result);
    })
      .catch(failure => {
        if (controller.signal.aborted) return;
        publish(undefined);
        setError(failure instanceof OperationError
          ? failure.message
          : "Falha na comunicação com o servidor. Tente novamente.");
      });
    return () => controller.abort();
  }, [resumed, revision, publish, current, taskId, detail, scope, setData]);

  useEffect(() => {
    if (!snapshot || saving || editor || waiting || projection) return;
    const actorId = snapshot.actorId;
    const controller = new AbortController();
    let reading = false;
    const paused = () => document.hidden ||
      document.activeElement?.matches("input, textarea, [contenteditable=true]") ||
      document.querySelector('[role="dialog"], [data-popup-open], [role="tabpanel"] form, [aria-grabbed="true"]');

    async function refresh() {
      if (reading || paused()) return;
      reading = true;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const next = await loadData(signal);
        if (signal.aborted) return;
        if (next.actorId !== actorId) throw new AccessDenied("A conta mudou. Recarregue a esteira.");
        if (paused()) return;
        if (JSON.stringify(snapshot) === JSON.stringify(next)) {
          cache?.renewAccess();
          return;
        }
        setData(next);
        publish({ owner: next.owner, pipelines: next.pipelines, people: next.people });
      } catch (failure) {
        // Falhas transitórias preservam o quadro até a próxima leitura.
        if (controller.signal.aborted || !(failure instanceof AccessDenied)) return;
        setData(undefined);
        publish(undefined);
        setError(failure.message);
      } finally {
        reading = false;
      }
    }

    const onReturn = revalidate.current ? window.setTimeout(() => {
      revalidate.current = false;
      void refresh();
    }, Math.max(0, (restoredAt ?? 0) + 3000 - Date.now())) : undefined;
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(onReturn);
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [snapshot, saving, editor, waiting, projection, publish, restoredAt, cache, setData]);

  function close() {
    opening?.abort();
    setPosting(undefined);
    setCommentError("");
    setOpeningDetail(undefined);
    setSections({});
    if (taskId && typeof editor === "object") {
      const url = new URL(window.location.href);
      if (url.searchParams.get("tarefa") === taskId) {
        url.searchParams.delete("tarefa");
        url.searchParams.delete("comentario");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    }
    setFiles([]); setShared([]); setConversation(undefined); setEditor(undefined); setError("");
  }
  function reload() { close(); setData(undefined); setRevision(value => value + 1); }
  async function run(action: () => Promise<void>) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try { await writes.enqueue(action); return true; }
    catch (failure) {
      if (failure instanceof AccessDenied) { setData(undefined); publish(undefined); close(); }
      if (!writes.read() && !(failure instanceof AccessDenied)) return false;
      setError(failure instanceof Error && !(failure instanceof TypeError) ? failure.message : "Falha de comunicação. Recarregue antes de tentar novamente.");
      return false;
    } finally {
      setProjection(undefined);
      setBusy(false);
    }
  }
  function changeStages(stages:Pipeline["stages"], remove?:string) {
    if (!data?.owner || !board) return Promise.resolve(false);
    const {id,version,title,participants,properties,editingMode}=board;
    return run(async ()=>{
      const config={title,participants,properties,editingMode,stages};
      const command:PipelineCommand=remove ? {action:"removeStage",id,version,stageId:remove}
        : id ? {action:"update",id,version,...config} : {action:"create",...config};
      await request("pipelines",id ? "PATCH" : "POST",command);
      const next=await loadData();
      setData(next);
      publish({owner:next.owner,pipelines:next.pipelines,people:next.people});
      announce(remove ? "Status excluído. Os itens voltaram à etapa inicial." : "Etapas atualizadas.");
    });
  }
  const editOption:EditOption = async (id,fieldId,option,label,color)=>{
    const source=data?.pipelines.find(p=>p.id===id);
    if(!source || !data?.owner) return false;
    return run(async()=>{
      const command:PipelineCommand={action:"editOption",id,version:source.version,fieldId,option,label,color};
      const preview = color && label === option
        ? previewOptionColor(data.pipelines, fieldId, option, color)
        : undefined;
      if (preview) setProjection({ rows: data.rows, pipelines: preview });
      const receipt = await request<{ id: string }>("pipelines", "PATCH", command);
      if (preview && receipt?.id === id) {
        setData(previous => previous && { ...previous, pipelines: preview });
        publish({ owner: data.owner, pipelines: preview, people: data.people });
        announce("Cor atualizada.");
        return;
      }
      const next=await loadData();
      if(typeof editor==="object" && label && label!==option && editor.properties[fieldId]?.includes(option)){
        const [detail]=await request<WorkItem[]>(`items?pipelineId=${editor.pipelineId}&id=${editor.id}`);
        if(!detail) return reload();
        setEditor(current=>current===editor?detail:current);
        setCatalogRevision(n=>n+1);
      }
      setData(next);
      publish({owner:next.owner,pipelines:next.pipelines,people:next.people});
      announce(label?"Opção atualizada.":"Opção excluída.");
    });
  };
  function updateFields(properties: Pipeline["properties"],sharing?:Pipeline["sharing"]) {
    if (!data?.owner || !editingBoard?.id || typeof editor !== "object") return Promise.resolve(false);
    const { id, title, participants, version, stages, editingMode } = editingBoard;
    return run(async () => {
      const command: PipelineCommand = { action:"update", id, title, participants, version, stages, editingMode, properties, sharing };
      await request("pipelines", "PATCH", command);
      const next = await loadData();
      setData(next);
      publish({ owner: next.owner, pipelines: next.pipelines, people: next.people });
      announce("Propriedades atualizadas.");
    });
  }
  function positionCard(row: WorkItem, target: WorkItem, side: "before" | "after") {
    void queuePatch([{ action:"position", id:row.id, version:row.version,
        pipelineId:row.pipelineId, stageId:target.stageId, targetId:target.id, side, tabId:active.id }]).then(ok => {
      if (ok) announce(`${row.title} movido para ${side === "before" ? "antes" : "depois"} de ${target.title}.`);
    });
  }
  const [uncertain, setUncertain] = useState<{command: string; previous: Set<string>}>();
  async function quickSave(command: object) {
    if (!data || !board || busy) throw new OperationError("Aguarde o carregamento da esteira.");
    const tasks = pendingTask(command, board, data);
    if (!tasks || creatingRows) throw new OperationError("Confira os dados da tarefa.");
    setError("");
    setCreatingRows(tasks);
    if (view === "archived") setTab("");
    try {
      const saved = await writes.enqueue(async () => {
        const data = writes.read();
        if (!data) throw new OperationError("Recarregue a esteira.");
        const pipelineId=await persistBoard(board);
        const payload = [{ ...command, pipelineId }];
        const key = JSON.stringify(payload);
        let result: unknown;
        try {
          if (uncertain?.command === key) throw new UnconfirmedCreation();
          result = await request("items", "POST", payload);
        } catch (failure) {
          if (failure instanceof OperationError && !(failure instanceof UnconfirmedCreation)) throw failure;
          // Uma resposta perdida não autoriza repetir o POST. Confira apenas por leitura.
          const previous = uncertain?.command === key
            ? uncertain.previous : new Set(data.rows.map(row => row.id));
          setUncertain({command:key,previous});
          const next = await loadData().catch(error => {
            if (error instanceof AccessDenied) throw error;
            throw new OperationError("Sem confirmação. Tente novamente para consultar o quadro sem reenviar.");
          });
          if (next.actorId !== data.actorId) throw new AccessDenied("A conta mudou. Recarregue a esteira.");
          setData(next);
          publish({owner:next.owner,people:next.people,pipelines:next.pipelines,actorId:next.actorId});
          const matches = next.rows.filter(row => !previous.has(row.id) && row.pipelineId === pipelineId &&
            row.createdBy === data.actorId && row.title === tasks[0].title && row.taskType === tasks[0].taskType);
          if (!matches.length) throw new OperationError("Criação sem confirmação. Confira o quadro antes de reenviar. Tentar novamente apenas consulta a esteira.");
          setError("Há uma nova tarefa com esse título. Confira o quadro antes de repetir a criação.");
          return {};
        }
        setUncertain(undefined);
        const receipts = workReceiptsSchema.safeParse(result);
        const receipt = receipts.success ? receipts.data[0] : undefined;
        const [task] = tasks;
        // O recibo basta quando não há peças, ofertas novas ou transferências a reconciliar.
        if (receipt && receipts.data?.length === 1 && tasks.length === 1 && board.id &&
            (task.taskType === "operational" || task.taskType === "vsl") && !task.parentId && !task.offerId &&
            board.stages.some(stage => stage.id === task.stageId && !stage.completed) &&
            !data.rows.some(row => row.id === receipt.id)) {
          const created = { ...task, ...receipt };
          setData({ ...data, rows: [created, ...data.rows] });
          announce("Tarefa criada · " + created.title);
          return { id: created.id, offerId: created.offerId };
        }
        try {
          const next=await loadData();
          setData(next);
          publish({owner:next.owner,pipelines:next.pipelines,people:next.people});
          if (!receipt) {
            setError("Confira a tarefa no quadro antes de tentar novamente.");
            return {};
          }
          const created=next.rows.find(row=>row.id===receipt.id);
          announce(created ? "Tarefa criada · "+created.title : "Tarefa criada.");
          return {id:receipt.id,offerId:created?.offerId};
        } catch (failure) {
          if (failure instanceof AccessDenied) throw failure;
          setError("Tarefa criada. Recarregue para atualizar o quadro.");
          return receipt ?? {};
        }
      });
      if (editor === "new") setEditor(current => current === "new" ? undefined : current);
      return saved;
    } catch (failure) {
      if (failure instanceof AccessDenied) { setData(undefined); publish(undefined); close(); setError(failure.message); }
      throw failure;
    } finally { setCreatingRows(undefined); }
  }
  async function refreshRows() {
    const next = await loadData();
    setData(next);
    publish({ owner: next.owner, pipelines: next.pipelines, people: next.people });
  }
  async function queuePatch(commands: object[], draft?: WorkItem) {
    if (!data || busy) return false;
    const projected = projectTasks(data, commands);
    if (!projected) {
      setError("Confira a versão da tarefa e recarregue a esteira.");
      return false;
    }
    const optimistic = draft && projected.rows.find(row => row.id === draft.id);
    if (optimistic) setEditor(current => current === draft ? optimistic : current);
    setPending(previous => [...previous, commands]);
    setError("");
    try {
      await writes.enqueue(async () => {
        const base = writes.read();
        const preview = base && previewChanges(base, commands);
        if (!base || !preview?.confirm) throw new OperationError("Alteração pendente em conflito. Confira a tarefa.");
        const result = await request("items", "PATCH", commands);
        const accepted = preview.confirm(result);
        let next: Data | undefined = accepted;
        if (!accepted || preview.refresh) {
          try {
            next = await loadData();
            if (next.actorId !== base.actorId) throw new AccessDenied("A conta mudou. Recarregue a esteira.");
            publish({ owner: next.owner, pipelines: next.pipelines, people: next.people });
          } catch (failure) {
            if (failure instanceof AccessDenied || !accepted) throw failure;
            setError("Alterações salvas. Recarregue para conferir o quadro atualizado.");
          }
        }
        if (!next || writes.read()?.actorId !== base.actorId) throw new OperationError("Confira o quadro antes de continuar.");
        setData(next);
        if (draft) {
          const row = next.rows.find(entry => entry.id === draft.id);
          if (!row || !accepted || row.version !== optimistic?.version) throw new OperationError("A tarefa mudou. Recarregue antes de editar.");
          setEditor(current => current === optimistic ? row : current);
          if (opening && !opening.signal.aborted) {
            taskCache(row)?.confirmEdit(row);
            void loadSection("detalhes", row, opening, true);
          }
        }
      });
      return true;
    } catch (failure) {
      if (failure instanceof AccessDenied) revokeCache(failure);
      else {
        const rows = writes.read()?.rows;
        if (!rows) return false;
        if (optimistic && opening?.signal.aborted) {
          setUnsaved(previous => [...previous.filter(row => row.id !== optimistic.id), optimistic]);
        }
        setEditor(current => typeof current === "object" && commands.some(cmd => "id" in cmd && cmd.id === current.id)
          ? rows.find(row => row.id === current.id) : current);
        setError(failure instanceof OperationError ? failure.message : "Sem confirmação. Confira a esteira antes de repetir a alteração.");
      }
      return false;
    } finally {
      setPending(previous => previous.filter(batch => batch !== commands));
    }
  }
  async function patchRows(commands: object[], closeEditor = false) {
    const current = writes.read();
    const preview = current && previewChanges(current, commands);
    if (preview) setProjection(preview.next);
    await request("items", "PATCH", commands);
    if (closeEditor) close();
    try { await refreshRows(); }
    catch (failure) {
      if (failure instanceof AccessDenied) throw failure;
      setError("Alterações salvas. Recarregue para conferir o quadro atualizado.");
    }
  }
  function saveRows(commands: object[]) {
    const first = commands[0];
    if (editor === "new" && "action" in first && first.action === "create" && "kind" in first && first.kind === "task") {
      void quickSave(first).catch(failure => setError(failure instanceof Error && !(failure instanceof TypeError)
        ? failure.message : "Falha de comunicação. Confira o quadro antes de tentar novamente."));
      return;
    }
    if (data && projectTasks(data, commands)) {
      if (typeof editor === "object") close();
      void queuePatch(commands);
      return;
    }
    void run(async () => {
      if (editor === "new" && board) {
        const pipelineId = await persistBoard(board);
        await request("items", "POST", commands.map(command => ({ ...command, pipelineId })));
        if (view === "archived") setTab("");
        close();
        await refreshRows();
        return;
      }
      await patchRows(commands, !!editor);
    });
  }
  async function readRevision(current: () => boolean, afterWrite = false) {
    if (typeof editor !== "object" || !editor.transfer) return;
    const [updated] = await request<WorkItem[]>(`items?pipelineId=${editor.pipelineId}&id=${editor.id}`);
    if (!current() || (!afterWrite && updated.transfer?.returned === editor.transfer.returned)) return;
    const next = await loadData();
    if (!current()) return;
    const threads = await sharedThreads(updated, next);
    if (!current()) return;
    setShared(threads);
    setData(next);
    publish({ owner: next.owner, pipelines: next.pipelines, people: next.people });
    setEditor(previous => previous === editor ? updated : previous);
  }
  function revise(command: object) {
    void run(async () => {
      await request("items", "PATCH", [command]);
      await readRevision(() => true, true);
    });
  }
  async function checkRevision(current: () => boolean) {
    try { await readRevision(current); }
    catch (failure) {
      if (!current()) return;
      if (failure instanceof AccessDenied) {
        setData(undefined);
        publish(undefined);
        close();
        setError(failure.message);
      } else setError("Não foi possível consultar a correção. Recarregue a tarefa.");
    }
  }
  function prepareVideo() {
    void run(async () => {
      await request("pipelines","POST",{action:"create",title:"Vídeo",stages:initialStages("Vídeo"),participants:{}});
      const next=await loadData();
      setData(next);
      publish({owner:next.owner,pipelines:next.pipelines,people:next.people});
    });
  }
  async function updateDetail(command: object, message = "Alterações salvas.") {
    if (typeof editor !== "object") return false;
    const { id, pipelineId, version } = editor;
    const commands = [{ ...command, id, pipelineId, version }];
    if ("action" in command && command.action === "update") return queuePatch(commands, editor);
    return run(async () => {
      const [receipt] = await request<{ id:string; version:number }[]>("items", "PATCH", commands);
      const [[detail], next] = await Promise.all([
        request<WorkItem[]>(`items?pipelineId=${pipelineId}&id=${id}`), loadData(),
      ]);
      setData(next);
      publish({ owner: next.owner, pipelines: next.pipelines, people: next.people });
      if (receipt.id !== id || detail.version !== receipt.version) throw new Error("A tarefa mudou. Recarregue antes de editar.");
      setEditor(current => current === editor ? detail : current);
      announce(message);
    });
  }
  function changeRelation(action: "link" | "unlink", targetId: string) {
    void updateDetail({ action, targetId }, action === "link" ? "Tarefa vinculada." : "Vínculo removido.");
  }
  function saveChildren(commands: object[], create=false) {
    if (!create && data && projectTasks(data, commands)) return queuePatch(commands);
    return run(async () => {
      if (!create) return patchRows(commands);
      await request("items", "POST", commands);
      await refreshRows();
    });
  }
  function open(row: WorkItem) {
    if (!data || busy || !row.version) return;
    opening?.abort();
    const controller = new AbortController();
    row = data.rows.find(item => item.id === row.id && item.pipelineId === row.pipelineId) ?? row;
    const source = taskCache(row);
    const cached = source?.peek(row.id);
    setPosting(undefined);
    setCommentError("");
    setOpening(controller);
    setError("");
    setFiles(cached?.anexos ?? []);
    setConversation(cached?.comentários);
    setShared([]);
    setEditor(row);
    setOpeningDetail(cached?.detalhes);
    setSections({});
    void loadSection("detalhes", row, controller);
    if (!source || (cached?.comentários && cached.anexos)) {
      void loadSection("comentários", row, controller);
      void loadSection("anexos", row, controller);
      return;
    }

    // A rede nunca bloqueia o editor. Aplique as partes ausentes em um único render.
    setSections(old => ({
      ...old, comentários: cached?.comentários ? undefined : "loading", anexos: cached?.anexos ? undefined : "loading",
    }));
    const needsThread = !cached?.comentários;
    const needsFiles = !cached?.anexos;
    void source.prepare(row).then(({ thread, files }) => {
      if (controller.signal.aborted) return;
      if (needsThread && thread.status === "fulfilled") setConversation(thread.value);
      if (needsFiles && files.status === "fulfilled") setFiles(files.value);
      setSections(old => ({
        ...old, comentários: thread.status === "rejected" ? "failed" : undefined,
        anexos: files.status === "rejected" ? "failed" : undefined,
      }));
    });
  }

  async function loadSection(section: Section, row: WorkItem, controller: AbortController, silent = false) {
    const { signal } = controller;
    if (!data || signal.aborted) return;
    const source = taskCache(row);
    const cached = section !== "conversas relacionadas" && source?.peek(row.id)?.[section];
    if (!silent) setSections(old => ({ ...old, [section]: cached ? undefined : "loading" }));
    try {
      if (section === "detalhes") {
        const item = await (source?.read(row, section) ?? readPart(row, section, signal));
        if (signal.aborted) return;
        // A leitura de abertura nunca substitui a base de uma edição em curso.
        setOpeningDetail(item);
        if (item.transfer && item.version === row.version) void loadSection("conversas relacionadas", item, controller);
      } else if (section === "comentários") {
        const thread = await (source?.read(row, section) ?? readPart(row, section, signal));
        if (!signal.aborted) setConversation(thread);
      } else if (section === "anexos") {
        const attachments = await (source?.read(row, section) ?? readPart(row, section, signal));
        if (!signal.aborted) setFiles(attachments);
      } else {
        const threads = await sharedThreads(row, data, signal);
        if (!signal.aborted) setShared(threads);
      }
      if (!signal.aborted) setSections(old => ({ ...old, [section]: undefined }));
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof MissingTask) {
        controller.abort();
        close();
        setError("Item indisponível nesta esteira.");
        return;
      }
      if (source && failure instanceof DOMException && failure.name === "AbortError" && (cached || section === "detalhes")) return;
      if (failure instanceof AccessDenied) {
        controller.abort();
        close();
        publish(undefined);
        setData(undefined);
        setError(failure.message);
        return;
      }
      setSections(old => ({ ...old, [section]: "failed" }));
    }
  }

  function sectionStatus(section: Section) {
    if (sections[section] !== "failed" || typeof editor !== "object") return null;
    return (
      <div role="alert" className="p-4 text-sm">Não foi possível carregar {section}.
        <Button type="button" variant="ghost" disabled={busy} onClick={() => {
          if (opening) void loadSection(section, editor, opening);
        }}>Recarregar {section}</Button>
      </div>);
  }

  function upload(itemId: string, file: File) {
    void run(async () => {
      cache?.invalidate(itemId, "anexos");
      const added = await uploadAttachments(itemId, file);
      cache?.confirm(itemId, "anexos", [...files, ...added]);
      setFiles(previous => [...previous, ...added]);
    });
  }

  function download(itemId: string, file: WorkAttachment, fieldId?:string) {
    void run(async () => {
      const response = await fetch(`/api/operations/attachments?itemId=${itemId}&id=${file.id}${fieldId?"&fieldId="+fieldId:""}`, { cache: "no-store" });
      await checkResponse(response);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function remove(itemId: string, file: WorkAttachment) {
    void run(async () => {
      cache?.invalidate(itemId, "anexos");
      await request(`attachments?itemId=${itemId}&id=${file.id}`, "DELETE");
      cache?.confirm(itemId, "anexos", files.filter(row => row.id !== file.id));
      setFiles(previous => previous.filter(row => row.id !== file.id));
    });
  }

  async function postComment(id: string, input: Extract<WorkCommentInput, { action: "create" }>) {
    if (!opening || opening.signal.aborted || !data || busy || posting) return false;
    const pending = {
      itemId: id,
      comment: {
        id: crypto.randomUUID(), authorId: data.actorId, parentId: input.parentId ?? null,
        body: input.body.trim(), version: 0, createdAt: new Date().toISOString(), editedAt: null, deletedAt: null,
      },
    };
    setPosting(pending);
    setCommentError("");
    cache?.invalidate(id, "comentários");
    try {
      const confirmed = await request<WorkConversation>("comments?itemId=" + id, "POST", input);
      if (opening.signal.aborted) return false;
      cache?.confirm(id, "comentários", confirmed);
      if (typeof editor === "object" && id !== editor.id) {
        setShared(previous => previous.map(thread => thread.id === id ? { ...thread, data: confirmed } : thread));
      } else {
        setConversation(confirmed);
        setSections(previous => ({ ...previous, comentários: undefined }));
      }
      return true;
    } catch (failure) {
      if (opening.signal.aborted) return false;
      if (failure instanceof AccessDenied) {
        close();
        revokeCache(failure);
      } else {
        setCommentError("Não foi possível confirmar o envio. Atualize a conversa antes de tentar novamente.");
      }
      return false;
    } finally {
      setPosting(current => current === pending ? undefined : current);
    }
  }

  function sendComment(id: string, input?: WorkCommentInput) {
    if (posting) return Promise.resolve(false);
    if (input?.action === "create" && typeof editor === "object" && taskCache(editor)) {
      return postComment(id, input);
    }
    return run(async () => {
      const method = !input ? "GET" : ["create","add"].includes(input.action) ? "POST" : ["delete","remove"].includes(input.action) ? "DELETE" : "PATCH";
      cache?.invalidate(id, "comentários");
      const conversation = await request<WorkConversation>("comments?itemId=" + id, method, input);
      if (typeof editor === "object" && id !== editor.id) {
        setShared(previous => previous.map(thread => thread.id === id ? { ...thread, data: conversation } : thread));
        return;
      }
      if (!input && data && typeof editor === "object") setShared(await sharedThreads(editor, data));
      cache?.confirm(id, "comentários", conversation);
      setCommentError("");
      setConversation(conversation);
      if (detail && (!input || (input.action === "create" && input.body.startsWith("[Decisão] ")))) {
        refreshDecisions(n => n + 1);
      }
    });
  }

  const activeParents = new Set(data?.rows.filter(row => row.pipelineId===board?.id && !row.archived && !row.parentId).map(row=>row.id));
  const counts = new Map<string,{done:number;total:number}>();
  const completedStages = new Set(board?.stages.filter(stage=>stage.completed).map(stage=>stage.id));
  for (const row of data?.rows ?? []) {
    if (!row.parentId || row.archived || !activeParents.has(row.parentId)) continue;
    const count = counts.get(row.parentId) ?? { done:0, total:0 };
    count.total++;
    if (completedStages.has(row.stageId)) count.done++;
    counts.set(row.parentId,count);
  }
  const offers = data?.rows.filter(row => row.kind === "offer" && !row.archived) ?? [];
  const alert = view==="archived" || view==="ready" ? undefined : performanceAlert(template?.id, alertId);
  const alertStages = new Set(board?.stages.filter(stage =>
    statusId(stage.title,!!stage.completed,scope==="trafego")===alert?.status).map(stage=>stage.id));
  const nested = !prefs.offer && !prefs.priority && !prefs.search && !prefs.stages?.length && !prefs.assignee && view!=="ready" && view!=="archived";
  const inBoard = (row:WorkItem)=>ads ? !!ads.status(row) : row.pipelineId===board?.id;
  const archivedCount=data?.rows.filter(row=>row.archived && inBoard(row)).length??0;
  const rows = (data?.rows ?? []).filter(row => {
    if (!inBoard(row) || row.archived !== (view === "archived")) return false;
    if (alert) return row.kind==="task" && (scope!=="trafego" || row.taskType!=="operational") && alertStages.has(row.stageId);
    return (!nested || !row.parentId || !activeParents.has(row.parentId)) &&
    (view !== "ready" || (board && readyAd(row, board))) &&
    (!prefs.offer || row.offerId === prefs.offer) && (!prefs.priority || row.priority === prefs.priority) &&
    (!prefs.stages?.length || prefs.stages.includes(ads?.status(row)??row.stageId)) && (!prefs.assignee || row.assigneeId === prefs.assignee) &&
    row.title.toLocaleLowerCase("pt-BR").includes(prefs.search?.toLocaleLowerCase("pt-BR") ?? "");
  });
  if (view === "kanban" && board && !prefs.sort) {
    const order = board.taskOrders?.[active.id] ?? [];
    const rank = new Map(order.map((id, index) => [id,index]));
    rows.sort((a,b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
  } else if (view === "kanban" && data && board) {
    const fileNames=new Map<string,string>();
    for(const file of data.fieldFiles??[]) if(file.fieldId===prefs.sort){
      const previous=fileNames.get(file.itemId);
      fileNames.set(file.itemId,previous ? previous+", "+file.filename : file.filename);
    }
    const sort = prefs.sort ?? "createdAt";
    const values = new Map(rows.map(row => [row.id,
      sort==="arrival" && ads ? ads.arrival(row)??undefined :
      sort==="url" ? (row.offerId ? row.id : undefined) :
      sort==="stage" && ads ? ads.board.stages.find(stage=>stage.id===ads.status(row))?.title :
      fileNames.get(row.id)??workSortValue(row,sort,board,data.people,offers)]));
    rows.sort((a,b)=>compareValues(values.get(a.id),values.get(b.id),prefs.direction));
  }
  const mediaList = ready && data?.owner && view==="lista";
  const meta = useLocalMeta(mediaList ? localOrigin??authenticatedMeta : undefined);
  const mediaRows = mediaList && !prefs.offer && !prefs.assignee && !prefs.priority && !prefs.stages?.length ?
    meta.data?.rows.filter(ad=>ad.name.toLocaleLowerCase("pt-BR").includes(prefs.search?.toLocaleLowerCase("pt-BR")??"")) : undefined;
  const filtered = !!(prefs.offer || prefs.priority || prefs.assignee || prefs.stages?.length || prefs.search);
  const props = board && data && { board: { ...board, preferences: prefs }, rows, people: data.people, busy, open, change: saveRows };
  const quick = props && data && !ready && !kickoff ? {
    board:props.board, pipelines:data.pipelines, rows:data.rows, people:data.people, actorId:data.actorId,
    rules:data.naming.rules, busy:busy || !!creatingRows, expand:createItem, save:quickSave,
  } : undefined;
  const directory = useTaskDirectory(data?.rows);
  if (!data && busy) return <>
    <AppPageHeaderSkeleton />
    <div role="status" aria-label="Carregando esteiras" className="space-y-3">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  </>;
  return <FileFields files={data?.fieldFiles??[]} actor={data?.actorId??""} owner={!!data?.owner} run={run}
    download={file=>download(file.itemId,file,file.fieldId)} refresh={async()=>{
      const next=await loadData();
      setData(next);
      publish({owner:next.owner,pipelines:next.pipelines,people:next.people});
    }}>
  <TaskDirectory.Provider value={directory}>
  <Tabs ref={tabsRoot} value={selected} onValueChange={value => setTab(String(value))} className="min-w-0 gap-5">
    {board && !(detail && kickoff) && <BoardCover busy={busy} shared={editableCover} key={(template?.id ?? board?.id ?? scope)+":"+coverRevision} title={board.title}
      description={ready ? "Gerencie os criativos prontos e acompanhe o desempenho dos anúncios." :
        appearance?.description ?? description ?? (template ?? matchingTemplate(board?.title))?.description}
      cover={ready ? undefined : background===undefined ? cover : background==="image" ? undefined : background??undefined}
      coverImage={ready ? undefined : background===undefined ? coverImage : sharedImage}
      save={editableCover ? saveAppearance : undefined}
      actions={<>
        {editableCover && personalBackground && <Button disabled={busy} variant="ghost"
          onClick={()=>saveAppearance({cover,coverImage})}>Compartilhar capa com a equipe</Button>}
        {editableCover && personalDescription && <Button disabled={busy} variant="ghost"
          onClick={()=>saveAppearance({description})}>Compartilhar descrição com a equipe</Button>}
        {kickoff && data?.owner && <Link className={buttonVariants({variant:"ghost"})} href="/configuracoes/custos">Custos</Link>}
        {mediaList && <LocalMetaControls meta={meta} />}
        {ready && data?.owner && <Link className={buttonVariants({variant:"ghost"})} href="/configuracoes?secao=meta">Meta Ads</Link>}
        {props && alert && <ClearPerformanceAlert title={alert.title} href={workPath+"?quadro="+alert.pipeline} />}
        {props && !alert && <ViewControls archived={view==="archived"} board={{...props.board,stages:orderedStages}} people={props.people}
          toggleStage={toggleStage} colorStage={colorStage}
          restore={data.owner && !ready && props.board.stages.length<100
            ? stage=>void changeStages(insertStage(props.board.stages,stage)) : undefined}
          offers={offers} busy={busy} ads={ready} filtered={filtered} save={saveFilters} advanced={()=>setEditor("view")} />}
        {!ready && board && view !== "ready" && (quick ? <QuickTask key={board.title+selected} {...quick} /> : <Button className="ml-2 px-4" disabled={busy} onClick={() => createItem()}>Nova</Button>)}
      </>}>
      {board && <div className="min-w-0 overflow-x-auto py-1 -my-1 [scrollbar-width:none]">
        <TabsList variant="selector" aria-label={ready?"Visualização de anúncios":"Visualização das tarefas"} className="w-max gap-1">
          {ordered.map(entry => (
            <div key={entry.id} role="presentation" className="relative flex h-full">
              <TabsTrigger value={entry.id} className={cn(styles.coverTab, "transition-none", selected === entry.id && styles.withMenu)}>
                <span className="max-w-48 truncate" title={entry.name}>{entry.name}</span>
              </TabsTrigger>
              {selected === entry.id && !busy && <ViewTabActions {...tabActions} target={entry} />}
            </div>
          ))}
          {(matchingTemplate(board.title)?.id==="video" || data?.rows.some(row => row.pipelineId === board.id && row.transfer?.side === "video")) &&
            <TabsTrigger className={styles.coverTab} value="ready">Ads prontos</TabsTrigger>}
          <TabsTrigger className={styles.coverTab} value="archived" aria-label="Arquivadas">Arquivadas{archivedCount>0 && " ("+archivedCount+")"}</TabsTrigger>
        </TabsList>
      </div>}
      {board && !busy && views.length < 50 && <ViewTabActions {...tabActions} className={styles.coverTab} />}
    </BoardCover>}
    <ProjectRecovery />
    <p role="status" className="sr-only">{announcement}</p>
    {error && !editor && <div role="alert" className="text-sm text-destructive">{error} <Button variant="ghost" disabled={waiting} onClick={reload}>Recarregar</Button></div>}
    {data && !editor && unsaved.map(draft => data.rows.some(row => row.id === draft.id) &&
      <details key={draft.id} className="text-sm">
        <summary className="cursor-pointer text-destructive">Gravação não confirmada. Ver texto de “{draft.title}”</summary>
        <p className="mt-2">Copie o texto antes de recarregar ou sair da esteira.</p>
        <p className="my-2 whitespace-pre-wrap wrap-anywhere">{draft.title}{"\n"}{draft.description}</p>
        <Button variant="outline" onClick={() => setUnsaved(previous => previous.filter(row => row !== draft))}>Dispensar rascunho</Button>
      </details>)}
    {(projection || waiting) && <p role="status" className="sr-only">Salvando alterações.</p>}
    {data && ready && rows.length>0 && view!=="kanban" && <p className="text-xs text-muted-foreground">URLs ilustrativas. Substitua o domínio antes de usar os parâmetros na sua página de vendas.</p>}
    {data && !board && !ready && <p className="text-sm text-muted-foreground">{current ? "Esteira indisponível para esta conta."
      : data.owner ? "Crie uma esteira para organizar o trabalho da equipe." : "Você ainda não participa de uma esteira."}</p>}
    {!scope && !board && data?.owner && <Link className={buttonVariants({variant:"ghost",className:"self-start"})} href="/operacoes/relatorio">Relatório gerencial</Link>}
    {props && <TabsContent value={selected} key={(template?.id ?? props.board.id) + selected + view} className="min-w-0">
      <BoardRows data={data} busy={busy} overlay={!!editor} live={ready || kickoff || !!alert}>
      {kickoff && (detail || (view === "lista" && active.id === "todas")) ? <Portfolio pipelines={data.pipelines} decisionRevision={decisionRevision} {...props} detail={detail} all={data.rows}/> : view === "kanban" ? <WorkKanban {...props}
        ads={ads && {status:ads.status,arrival:ads.arrival,move:(row,id)=>{
          const command=ads.move(row,id);
          if (command) saveRows([command]);
          else setError("Status indisponível na esteira de origem. Escolha outro status ou use a lista.");
        }}} board={{...props.board,stages:orderedStages}}
        controls={{
          stages:props.board.stages, edit:data.owner && !ready ? changeStages : undefined,
          remove:data.owner && board?.id ? id=>changeStages(props.board.stages,id) : undefined,
          color:colorStage,
        }} position={ready || prefs.sort ? undefined : positionCard} offers={offers} toggle={toggleStage} counts={counts} quick={quick} createItem={createItem} reorder={stages=>saveFilters({...prefs,stageOrder:stages.map(s=>s.id)})} /> : rows.length || mediaRows?.length ? <WorkList localMeta={mediaList && localOrigin && meta.account ? meta : undefined} mediaRows={mediaRows} editOption={data.owner ? editOption : undefined} key={prefs.groupBy} {...props} saveView={view === "ready" ? undefined : saveFilters} counts={counts} ads={ready || view==="ready"} sources={ads?.sources} stageOf={ads?.status} offers={offers} /> :
        <p className="text-sm text-muted-foreground">{filtered || alert ? "Nenhum item corresponde aos filtros." : ready ? (view==="archived"?"Nenhum anúncio arquivado.":"Nenhum criativo concluído nas esteiras disponíveis.") : view === "ready" ? "Nenhum criativo concluído nesta esteira." : view === "archived" ? "Nenhum item arquivado." : "Nenhum item nesta esteira."}</p>}
      </BoardRows>
    </TabsContent>}
    {props && editor === "view" && <ViewEditor archived={view==="archived"} ads={ready} offers={offers} {...props} close={close} save={saveFilters} error={error} />}
    {editingBoard && data && (editor === "new" || typeof editor === "object") &&
      <ItemEditor actorId={data.actorId} fieldVisibility={editingBoard.id === board?.id && !ready && view !== "ready" ? {
        hidden: prefs.hiddenColumns ?? [],
        save: hiddenColumns => saveFilters({ ...prefs, hiddenColumns }),
      } : undefined} taskActions={editor !== "new" && editor.kind === "task" ? {
          attach: !sections.anexos && !editor.archived ? () => taskAttachment.current?.click() : undefined,
          refresh: conversation && !posting ? () => void sendComment(editor.id) : undefined,
          prepareVideo: !editor.archived && data.owner && (editingBoard.editingMode || editor.taskType === "vsl") &&
            !data.pipelines.some(p => matchingTemplate(p.title)?.id === "video") ? prepareVideo : undefined,
        } : undefined} creating={editor === "new" && !!creatingRows} overrides={data.creativeOverrides} checklist={conversation && editor !== "new" && <Checklist key={editor.id} data={conversation}
          busy={busy || !!posting} archived={editor.archived} send={input => sendComment(editor.id, input)} />}
        revisions={{ revise, check: checkRevision }} editOption={data.owner ? editOption : undefined} initialDraft={editor==="new"?initialDraft:undefined} updateFields={data.owner ? updateFields : undefined} ads={ready || view === "ready"} sendingDraft={sendingDraft} instantDraft={editor !== "new" && !!taskCache(editor)} updateDetail={updateDetail} rules={data.naming.rules} changeRelation={changeRelation} pipelines={data.pipelines} change={saveRows} sidebar={editor !== "new" && <Conversation
          posting={posting} commentError={commentError}
          historyPending={!!sections.detalhes} failure={sectionStatus("comentários")}
          shared={shared} sendShared={sendComment} key={editor.id}
          item={openingDetail?.version === editor.version ? openingDetail : editor} rows={data.rows}
          isLeader={editingBoard.role !== "member"} canDecide={editingBoard.role !== "member" && data.rows.some(row => row.kind === "offer" && !row.archived && row.id === editor.offerId)} data={conversation} people={data.people} actor={data.actorId}
          participants={data.people.filter(p=>p.owner || editingBoard.participants[p.id])}
          busy={busy || !!posting} archived={editor.archived} send={input => sendComment(editor.id, input)} />} changeChildren={saveChildren} key={editor==="new"?"new":editor.id+":"+catalogRevision} open={open} initialStage={initialStage} board={board?.id===editingBoard.id ? {...editingBoard,preferences:prefs} : editingBoard} people={data.people} busy={busy} rows={data.rows} item={editor === "new" ? undefined : editor} close={close} save={cmd => saveRows([cmd])} error={error || (editor !== "new" && openingDetail && openingDetail.version > editor.version
          ? "A tarefa mudou. Recarregue para ver a versão atual." : "")} reload={reload}>
        {sectionStatus("detalhes")}
        {sectionStatus("conversas relacionadas")}
        {sectionStatus("anexos")}
        {editor !== "new" && (sections.anexos !== "failed" || files.length > 0) && <Attachments taskPicker={editor.kind === "task" ? taskAttachment : undefined} pending={sections.anexos === "loading"} files={files} owner={data.owner} actor={data.actorId} busy={busy} archived={editor.archived}
          upload={file => upload(editor.id, file)} remove={file => remove(editor.id, file)} download={file => download(editor.id, file)} />}
      </ItemEditor>}
  </Tabs>
  </TaskDirectory.Provider>
  </FileFields>;
}
