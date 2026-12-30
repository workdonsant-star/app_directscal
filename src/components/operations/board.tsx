import { QuickTask } from "./quick-task";
import type { ComponentProps } from "react";
import { StageMenu, NewStage, type StageControls } from "./stage-controls";
import { StageMarker, stageTone, stageColor } from "./stage-marker";
import { TaskMenu } from "./task-menu";
import { WorkDates, dateFields, itemDates } from "./dates";
import { subtaskStyles } from "@/components/task-fields";
import { TaskOwner, TaskPriority, TaskChip } from "./task-properties";
import { ListHead } from "./list-head";
import type { ViewFilters } from "@/lib/contracts/work-pipelines";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DemoDrPriorityIcon } from "@/components/demo/demo-dr-priority";
import type { useLocalMeta } from "@/components/demo/local-meta-ads";
import { metaStatuses } from "@/components/meta-ads-table";
import type { LocalMetaResult } from "@/lib/contracts/meta-ads";
import { adColumns as metrics, formatAdValue } from "@/lib/ad-performance";
import { videoSource } from "./ad-views";
import { statusId, trafficStages } from "./stages";
import { AdUrl } from "@/components/ad-url";
import { FilePicker, useFileDirectory } from "./file-field";
import { FieldPicker, type EditOption } from "./field-picker";
import { Fragment, memo, useLayoutEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { CalendarDays, ChevronDown, ChevronsRight, GripVertical, Link2, Paperclip, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDemoDrCardDates, describeDemoDrDateRange } from "@/components/demo/demo-dr-date-range";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSelectionBar, TableSelectionCheckbox } from "@/components/ui/table-selection";
import type { WorkItem } from "@/lib/contracts/mappers";
import { cn } from "@/lib/utils";
import { waitingForCopy, Choice, editCommand, kindLabels, taskTypes, nameOf, priorities, type Person, type Pipeline } from "./controls";
import { OptionTag, displayValue, setProperty } from "./properties";
import { BulkEdit } from "./bulk-edit";
import { ColumnTaskList, measureBoard } from "@/components/demo/board-scroll";
import tagStyles from "@/components/demo/demo-dr-task-dialog.module.css";
import styles from "@/components/demo/demo-dr-board.module.css";

type Counts = Map<string,{done:number;total:number}>;
function SubtaskCount({counts,id}:{counts?:Counts;id:string}) {
  const value=counts?.get(id);
  return value ? <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums"
    aria-label={value.done+" de "+value.total+" subtarefas concluídas"}>{value.done}/{value.total}</span> : null;
}

type Props = {
  counts?: Counts;
  board: Pipeline; rows: WorkItem[]; people: Person[]; busy: boolean;
  open: (row: WorkItem) => void; change: (commands: object[]) => void;
};
export const columns = { kind: "Tipo", offer: "Oferta", stage: "Etapa", assignee: "Responsável", priority: "Prioridade", deadline: "Datas" };

const collator = new Intl.Collator("pt-BR",{numeric:true,sensitivity:"base"});

export function compareValues(a?: string, b?: string, direction="asc") {
  if (!a || !b) return Number(!a) - Number(!b);
  return collator.compare(a,b) * (direction==="desc" ? -1 : 1);
}

export function workSortValue(row:WorkItem,key:string,board:Pipeline,people:Person[],offers:WorkItem[]) {
  switch(key) {
    case "stage": return board.stages.find(s=>s.id===row.stageId)?.title;
    case "assignee": return row.assigneeId ? nameOf(people,row.assigneeId) : undefined;
    case "priority": return row.priority ? String(priorities.length-priorities.indexOf(row.priority)) : undefined;
    case "offer": return offers.find(o=>o.id===row.offerId)?.title;
    case "kind": return kindLabels[row.kind];
    case "startOn": return row.schedule?.startOn ? row.schedule.startOn + row.schedule.startTime : undefined;
    case "deadline": {
      const dates = itemDates(row);
      return dates.dueOn ? dates.dueOn + dates.dueTime : undefined;
    }
    case "title": return row.title;
    case "createdAt": return row.createdAt;
    default: {
      const field = board.properties.find(f=>f.id===key);
      return field && displayValue(field,row.properties[key] ?? [],people);
    }
  }
}

function listGroups(rows: WorkItem[], board: Pipeline, groupBy: string | undefined, offers: WorkItem[], people: Person[], stageOf=(row:WorkItem)=>row.stageId) {
  type Group = { id:string; label:string; items:WorkItem[] };
  const groups = new Map<string,Group>();
  function add(id:string, label:string, row:WorkItem) {
    if (!groups.has(id)) groups.set(id,{id,label,items:[]});
    groups.get(id)!.items.push(row);
  }
  const field = board.properties.find(f=>f.id===groupBy && (f.type==="tags" || f.type==="category"));
  const order: readonly string[] = field ? field.options.map(value=>"value:"+value) :
    groupBy==="stage" ? board.stages.map(s=>s.id) : groupBy==="offer" ? offers.map(o=>o.id) :
    groupBy==="priority" ? priorities : [];
  for (const row of rows) {
    if (field) {
      const values = (row.properties[field.id] ?? []).filter(value=>field.options.includes(value));
      for (const value of values) add("value:"+value, value, row);
      if (!values.length) add("none", "Sem "+field.title.toLocaleLowerCase("pt-BR"), row);
    } else if (groupBy==="offer") {
      const offer = offers.find(o=>o.id===row.offerId);
      add(offer?.id ?? "none",offer?.title ?? "Sem oferta",row);
    } else if (groupBy==="stage") add(stageOf(row),board.stages.find(s=>s.id===stageOf(row))?.title ?? "Outras etapas",row);
    else if (groupBy==="assignee") add(row.assigneeId ?? "none",nameOf(people,row.assigneeId),row);
    else if (groupBy==="priority") add(row.priority ?? "none",row.priority ?? "Sem prioridade",row);
    else add("all","",row);
  }
  const rank=(id:string)=>id==="none" ? Infinity : order.includes(id) ? order.indexOf(id) : order.length;
  return [...groups.values()].sort((a,b)=>rank(a.id)-rank(b.id));
}

type DraftRow = { title: React.ReactNode; fields: Record<string, React.ReactNode>; actions: React.ReactNode };

// Os seletores são a parte mais cara da linha. As ações consultam o
// último quadro no clique, mesmo quando os valores da linha não mudaram.
const ListCells = memo(function ListCells({ children }: {
  children: React.ReactNode; row: WorkItem; busy: boolean; people: Person[];
  stages: Pipeline["stages"]; properties: Pipeline["properties"]; participants: Pipeline["participants"];
  menus: boolean; order: string; offers: WorkItem[]; editable: boolean; dynamic: boolean;
}) {
  return children;
}, (a, b) => !a.dynamic && !b.dynamic && a.row === b.row && a.busy === b.busy &&
  a.people === b.people && a.stages === b.stages && a.properties === b.properties &&
  a.participants === b.participants && a.menus === b.menus && a.order === b.order && a.editable === b.editable &&
  a.offers.length === b.offers.length && a.offers.every((offer, index) => offer === b.offers[index]));

export function WorkList({ draftRow, localMeta, mediaRows, stageOf, editOption, counts, board, rows, people, busy, open, change, offers, ads, subtasks, sources, saveView }: Props & { draftRow?: DraftRow; editOption?:EditOption; saveView?: (filters:ViewFilters)=>void; offers: WorkItem[]; ads?: boolean; subtasks?:boolean; sources?: Pipeline[]; localMeta?:ReturnType<typeof useLocalMeta>; mediaRows?:LocalMetaResult["rows"]; stageOf?:(row:WorkItem)=>string }) {
  const fileDirectory=useFileDirectory();
  const [selected, setSelected] = useState(new Map<string,string>());
  const [fromHeader, setFromHeader] = useState(false);
  const anchor = useRef<HTMLInputElement>(null);
  const headerCheck = useRef<HTMLInputElement>(null);
  const sensors = useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
  const [local, setLocal] = useState<ViewFilters>({});
  const prefs = saveView ? board.preferences : local;
  const update = saveView ?? setLocal;
  const boards = new Map((sources ?? [board]).map(source => [source.id, source]));
  const sourceOf = (row: WorkItem) => boards.get(row.pipelineId) ?? board;
  const custom = board.properties.filter(f=>!board.preferences.hiddenColumns?.includes(f.id));
  const visible: (keyof typeof columns)[] = subtasks ? ["assignee", "priority", "deadline"] : ads ? ["stage","assignee"] : Object.keys(columns).filter(key =>
    key === "stage" || (!(key === "offer" && !offers.length) && !board.preferences.hiddenColumns?.includes(key))
  ) as (keyof typeof columns)[];
  const personsOf = (source: Pipeline) => [{id:"",title:"Sem responsável"},
    ...people.filter(p=>p.owner || source.participants[p.id]).map(p=>({id:p.id,title:p.name}))];
  const videoAd = (row: WorkItem) => ads && videoSource(row,sourceOf(row));
  const tests = trafficStages.map(title=>({id:title,title}));
  const stagesOf = (row: WorkItem) => videoAd(row) ? tests : sourceOf(row).stages;
  const status = (row: WorkItem) => videoAd(row) ? row.adStatus ?? trafficStages[0] : row.stageId;

  function move(items: WorkItem[], stageId: string) {
    const edits = items.filter(row => status(row) !== stageId).map(row => videoAd(row)
      ? { action: "adStatus", id: row.id, version: row.version, pipelineId: row.pipelineId, status: stageId }
      : { ...editCommand(row), stageId });
    if (edits.length) change(edits);
  }
  const actions = useRef({ change, move, editOption });
  useLayoutEffect(() => { actions.current = { change, move, editOption }; });
  const groupBy = (ads && !sources) || rows[0]?.archived ? undefined : board.preferences.groupBy;
  const groupPrefix = groupBy+":";
  const collapsed = (!groupBy || groupBy==="none" ? [] : prefs.collapsedGroups??[]).filter(key=>key.startsWith(groupPrefix)).map(key=>key.slice(groupPrefix.length));
  const stageName = (row: WorkItem) => stagesOf(row).find(stage => stage.id === status(row))?.title;
  const offerName = (row: WorkItem) => offers.find(offer => offer.id === row.offerId)?.title;
  const details = [
    ...visible.flatMap(id=>[
      {id:String(id), label:ads && id==="stage" ? "Status" : columns[id]},
      ...(sources && id==="stage" && !rows[0]?.archived ? metrics : []),
    ]),
    ...(ads ? [{id:"offer",label:"Oferta"},{id:"url",label:"URL"},{id:"arrival",label:"Data de chegada"}] : []),
    ...(sources ? [{id:"priority",label:columns.priority}] : []),
    ...custom.map(field=>({id:field.id,label:field.title})),
  ].filter(({id}) => subtasks
    ? !board.preferences.hiddenColumns?.includes(id)
    : !sources || id === "stage" || !prefs.hiddenColumns?.includes(id));
  const rank = (id:string) => {
    const index=prefs.columnOrder?.indexOf(id) ?? -1;
    return index<0 ? Infinity : index;
  };
  details.sort((a,b)=>rank(a.id)-rank(b.id));
  const order=details.map(d=>d.id);
  const cellOrder = JSON.stringify(order);
  function moveColumn(from:string,to:string) {
    if (busy || from===to || !order.includes(from) || !order.includes(to)) return;
    const next=order.filter(id=>id!==from);
    next.splice(order.indexOf(to),0,from);
    const hidden=prefs.columnOrder?.filter(id=>!order.includes(id)) ?? [];
    update({...prefs,columnOrder:[...next,...hidden].slice(0,100)});
  }
  function header(id:string,label:string) {
    const sort = id==="deadline" && prefs.sort==="startOn" ? "startOn" : id;
    const direction = prefs.sort===sort ? prefs.direction ?? "asc" : undefined;
    return {id,label,direction,order,busy,subtasks,move:moveColumn,
      sort:()=>update({...prefs,sort,direction:direction==="asc"||(!direction&&["priority","arrival"].includes(sort))?"desc":"asc"})};
  }
  function value(row:WorkItem,key:string) {
    if(key==="stage") return stageName(row);
    if(key==="arrival") return videoAd(row) ? row.completedAt ?? undefined : row.createdAt;
    if(key==="url") return row.offerId ? row.id : undefined;
    return fileDirectory.fields.get(row.id+key)?.map(file=>file.filename).join(", ") ?? workSortValue(row,key,sourceOf(row),people,offers);
  }
  const media = [...(mediaRows??[])];
  const metric = metrics.find(m=>m.id===prefs.sort);
  const statusLabel = (value:string)=>metaStatuses[value]??value;
  media.sort((a,b)=>{
    if (metric) {
      const x=a.metrics[metric.id], y=b.metrics[metric.id];
      if (x===undefined || y===undefined) return Number(x===undefined)-Number(y===undefined);
      return (x-y)*(prefs.direction==="desc"?-1:1);
    }
    if (prefs.sort==="title") return compareValues(a.name,b.name,prefs.direction);
    if (prefs.sort==="stage") return compareValues(statusLabel(a.status),statusLabel(b.status),prefs.direction);
    return 0;
  });
  const menus = !!draftRow || !ads && rows.some(row => row.kind === "task");
  const ordered = [...rows];
  if (prefs.sort) {
    const sort=prefs.sort;
    const values=new Map(rows.map(row=>[row.id,value(row,sort)]));
    ordered.sort((a,b)=>compareValues(values.get(a.id),values.get(b.id),prefs.direction));
  }
  const groupingField=board.properties.find(f=>f.id===groupBy);
  const groups = listGroups(ordered,board,groupBy,offers,people,stageOf);
  const visibleRows = (hidden:string[]) => [...new Set(groups.flatMap(group=>hidden.includes(group.id) ? [] : group.items))];
  const shown = visibleRows(collapsed).filter(row => row.version > 0);
  const visibleById = new Map(shown.map(row=>[row.id,row]));
  const selection = Array.from(selected.keys()).flatMap(key=>visibleById.get(key) ?? []);
  const all=!!shown.length && shown.length===selection.length;
  const selectedBoards = [...new Set(selection.map(sourceOf))];
  const sharedFields = (selectedBoards[0]?.properties ?? []).filter(field=>selectedBoards.every(source=>
    source.properties.some(other=>other.id===field.id && other.type===field.type && other.title===field.title &&
      JSON.stringify(field.options)===JSON.stringify(other.options))));
  const eligiblePeople = selection.length ? personsOf(selectedBoards[0]).filter(p=>!p.id||
    selectedBoards.every(source=>personsOf(source).some(person=>person.id===p.id))) : [];
  const combinedAds = ads && (selectedBoards.length>1 || selection.some(videoAd));
  const sharedStages = combinedAds ? tests.filter(test=>selection.every(row=>videoAd(row)||
    stagesOf(row).filter(stage=>stage.title===test.title).length===1)) : selection.length?stagesOf(selection[0]):[];
  function moveSelected(stage:{id:string;title:string}) {
    if(!combinedAds) return move(selection,stage.id);
    const edits=selection.filter(row=>stageName(row)!==stage.title).map(row=>({
      action:"adStatus", id:row.id, version:row.version, pipelineId:row.pipelineId, status:stage.title,
    }));
    if(edits.length) change(edits);
  }
  const anchorHeader = all && fromHeader;
  const firstGroup = groups.find(group=>group.id===selected.get(selection[0]?.id) && !collapsed.includes(group.id) && group.items.includes(selection[0]))
    ?? groups.find(group=>!collapsed.includes(group.id) && group.items.includes(selection[0]));
  function toggleGroup(id:string) {
    const next=collapsed.includes(id) ? collapsed.filter(key=>key!==id) : [...collapsed,id];
    const remaining = new Set(visibleRows(next).map(row=>row.id));
    setSelected(new Map([...selected].filter(([key])=>remaining.has(key))));
    const other = (prefs.collapsedGroups??[]).filter(key=>!key.startsWith(groupPrefix));
    update({...prefs,collapsedGroups:[...other,...next.map(key=>groupPrefix+key)].slice(-500)});
  }
  return <>
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={({active,over})=>{
      if(over) moveColumn(String(active.id),String(over.id));
    }}>
    <div className={subtasks ? cn(tagStyles.subtaskGrid, "-mx-1") : "contents"}>
    <Table variant={subtasks ? "default" : "operational"} density="compact" selectionGutter
      className={subtasks ? cn(subtaskStyles.table, "[&_tr:hover]:bg-transparent [&_td]:h-10 [&_td]:py-0 [&_td:first-child]:pl-1 [&_td:first-child]:max-w-72 [&_td:last-child]:px-0") : undefined}
      aria-label={subtasks ? "Subtarefas" : ads ? "Ads prontos" : "Itens da esteira"}>
      <TableHeader><TableRow>
        <ListHead {...header("title",subtasks ? "Nome" : ads ? "Anúncio" : "Tarefa")}>
          <TableSelectionCheckbox compact aria-label="Selecionar todos" ref={node=>{
              headerCheck.current=node;
              if(node) node.indeterminate=selection.length>0 && !all;
            }} checked={all}
            disabled={busy || !shown.length || shown.length > 100} onChange={() => {
              setFromHeader(!all);
              setSelected(all ? new Map() : new Map(shown.map(row=>[row.id,""])));
            }} />
        </ListHead>
        {details.map(({id,label})=><ListHead key={id} {...header(id,label)}/>)}
        {menus && <TableHead className={subtasks ? "h-8 w-8 px-0" : "w-px bg-muted md:sticky md:right-0 md:z-20"}><span className="sr-only">Ações</span></TableHead>}
      </TableRow></TableHeader>
      <TableBody>{groups.map(({id,label,items}) => <Fragment key={id}>
        {label && <TableRow><TableCell className="font-medium" colSpan={order.length + 1 + Number(menus)}>
          <button type="button" disabled={busy} aria-expanded={!collapsed.includes(id)} onClick={()=>toggleGroup(id)}
            className="inline-flex items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown aria-hidden="true" className={cn("size-4",collapsed.includes(id) && "-rotate-90")} />
            {groupingField && id.startsWith("value:") ? <OptionTag field={groupingField} option={label}/> : label}<span className="text-muted-foreground tabular-nums">{items.length}</span>
          </button>
        </TableCell></TableRow>}
        {!collapsed.includes(id) && items.map(row => {
          const persons = personsOf(sourceOf(row));
          const arrival = videoAd(row) ? row.completedAt : row.createdAt;
          const checked = selected.has(row.id);
          const busyRow = busy || !row.version;
          const disabled = busyRow || row.archived;
          const patch = (fields: object) => actions.current.change([{ ...editCommand(row), ...fields }]);
          const cells: Record<string, React.ReactNode> = {
              kind: <TableCell className="text-muted-foreground">{kindLabels[row.kind]}</TableCell>,
              offer: <TableCell>{!ads && row.kind === "task" && !row.parentId && !row.transfer && !row.batch ?
              <Choice label={"Oferta de " + row.title} disabled={disabled} value={row.offerId ?? ""}
                items={[...(row.taskType === "vsl" ? [] : [{id:"",title:"Sem oferta"}]), ...offers]}
                change={id=>patch({offerId:id||null})}/> : offerName(row) ?? "—"}</TableCell>,
              stage: <TableCell><Choice disabled={disabled || waitingForCopy(row)} label={(ads ? "Status de " : "Etapa de ") + row.title} value={status(row)} items={stagesOf(row)} change={stageId => actions.current.move([row], stageId)} /></TableCell>,
              assignee: <TableCell>{ads ? nameOf(people,row.assigneeId) : subtasks ?
                <TaskOwner cell disabled={disabled} label={`Responsável de ${row.title}`} items={persons}
                  value={row.assigneeId ?? ""} fallback={nameOf(people,row.assigneeId)} change={id => patch({ assigneeId: id || null })} />
                : <Choice disabled={disabled} label={`Responsável de ${row.title}`} className="max-w-48 bg-transparent" items={persons} value={row.assigneeId ?? ""} change={id => patch({ assigneeId: id || null })} />}</TableCell>,
              priority: <TableCell>{subtasks ?
                <TaskPriority cell optional disabled={disabled} label={`Prioridade de ${row.title}`} value={row.priority ?? ""}
                  change={priority => patch({ priority: priority || null })} />
                : <Choice disabled={disabled} label={`Prioridade de ${row.title}`} className="bg-transparent" value={row.priority ?? ""}
              items={[{ id: "", title: "Sem prioridade" }, ...priorities.map(title => ({ id: title, title }))]} change={priority => patch({ priority: priority || null })} />}</TableCell>,
              deadline: <TableCell><WorkDates className={subtasks ? cn(subtaskStyles.control, "max-w-none") : undefined} key={row.version} disabled={disabled} value={itemDates(row)}
                onSave={dates => patch(dateFields(dates))} /></TableCell>,
              adOffer: <TableCell>{offers.find(offer=>offer.id===row.offerId)?.title??"—"}</TableCell>,
              url: <TableCell><AdUrl task={row}/></TableCell>,
              arrival: <TableCell className="tabular-nums">{arrival ? new Date(arrival).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}) : "—"}</TableCell>,
            };
            const source = sourceOf(row);
            const fields = new Map(custom.map(({id})=>{
              const field = source.properties.find(f=>f.id===id);
              return [id,<TableCell key={id}>
              {!field ? "—" : field.type==="file" ?
                <FilePicker item={row.id} field={field.id} title={field.title} cell label={field.title+" de "+row.title} archived={row.archived} busy={busyRow}/> : <FieldPicker cell field={field} disabled={disabled} label={field.title+" de "+row.title} values={row.properties[field.id]??[]} people={persons.slice(1)}
                editOption={editOption&&!row.archived?(option,label,color)=>actions.current.editOption?.(source.id,field.id,option,label,color) ?? Promise.resolve(false):undefined}
                change={values => patch({properties:setProperty(row.properties,field.id,values)})}/>}
            </TableCell>] as const;
            }));
          return <TableRow key={row.id} className={subtasks ? "group/item" : undefined}>
            <TableCell className="relative bg-background md:sticky md:left-0 md:z-20">
              <TableSelectionCheckbox compact aria-label={`Selecionar ${row.title}`} checked={checked}
                disabled={busyRow || (!checked && selection.length >= 100)} ref={!anchorHeader && firstGroup?.id === id && selection[0]?.id === row.id ? anchor : undefined}
                onChange={() => {
                  const next = new Map(selected);
                  if (checked) next.delete(row.id);
                  else next.set(row.id, id);
                  setFromHeader(false);
                  setSelected(next);
                }} />
              <div className={subtasks ? "flex min-w-0 items-center gap-1.5" : "contents"}>
                {subtasks && <TaskChip label={"Etapa de " + row.title} value={row.stageId} items={board.stages}
                  disabled={disabled || waitingForCopy(row)} change={stageId => move([row], stageId)}
                  iconOnly className="size-6 shrink-0 justify-center gap-0 px-0"
                  icon={stage => <StageMarker phase={statusId(stage.title, !!stage.completed, false)} color={board.preferences.stageColors?.[stage.id]} />} />}
                <button type="button" disabled={busyRow} data-work-task={row.id} aria-label={row.title} onClick={() => open(row)} className={cn("block truncate text-left", subtasks ? "min-w-0 max-w-64 cursor-pointer rounded outline-none focus-visible:ring-2 focus-visible:ring-ring" : "max-w-96 font-medium hover:underline")}>{row.title}<SubtaskCount counts={counts} id={row.id}/></button>
              </div>
            </TableCell>
            <ListCells row={row} busy={busyRow} people={people} stages={source.stages} properties={source.properties}
              participants={source.participants} menus={menus} order={cellOrder} offers={offers} editable={!!editOption}
              dynamic={!!(ads || subtasks || sources || stageOf)}>
            {order.map(key=><Fragment key={key}>{cells[ads && key==="offer" ? "adOffer" : key] ?? fields.get(key) ?? <TableCell className="text-right">—</TableCell>}</Fragment>)}
            {menus && <TableCell className={subtasks ? "w-8 text-right" : "w-px bg-background md:sticky md:right-0 md:z-20"}>
              <TaskMenu subtask={subtasks} row={row} stages={board.stages} busy={busyRow} change={commands => actions.current.change(commands)} />
            </TableCell>}
            </ListCells>
          </TableRow>;
        })}
      </Fragment>)}
      {draftRow && <TableRow>
        <TableCell className="bg-background md:sticky md:left-0 md:z-20">{draftRow.title}</TableCell>
        {order.map(id => <TableCell key={id}>{draftRow.fields[id] ?? "—"}</TableCell>)}
        <TableCell className="w-8 text-right text-muted-foreground">{draftRow.actions}</TableCell>
      </TableRow>}
      {media.map(ad=><TableRow key={"meta:"+ad.id}>
        <TableCell className="bg-background font-medium md:sticky md:left-0 md:z-20">
          <div className="flex items-center gap-2" title={"Meta Ads · ID "+ad.id+" · Últimos 30 dias"}>
            <span className="max-w-80 truncate">{ad.name}</span>
            <span className="text-xs text-muted-foreground">Meta</span>
          </div>
        </TableCell>
        {order.map(key=>{
          const field=metrics.find(m=>m.id===key);
          return <TableCell key={key}>{field ? <span className="block text-right tabular-nums">{formatAdValue(field.id,ad.metrics)}</span>
            : key==="stage" ? statusLabel(ad.status) : "—"}</TableCell>;
        })}
      </TableRow>)}
      </TableBody>
    </Table>
    </div>
    </DndContext>
    {selection.length > 0 && <TableSelectionBar inline={subtasks} anchor={anchorHeader ? headerCheck : anchor}>
      <BulkEdit localMeta={localMeta} ads={ads} subtasks={subtasks} key={selection.map(row=>row.id).join(",")}
        selected={selection} people={eligiblePeople} properties={sharedFields} offers={offers}
        busy={busy} change={change} stages={sharedStages} move={moveSelected} clear={()=>{
          setSelected(new Map());
          headerCheck.current?.focus({preventScroll:true});
        }}/>
    </TableSelectionBar>}
  </>;
}

type AdActions = {
  status:(row:WorkItem)=>string;
  arrival:(row:WorkItem)=>string|null|undefined;
  move:(row:WorkItem,id:string)=>void;
};
type CardData = Pick<Props, "counts" | "board" | "people"> & {
  ads?: AdActions; offer?: string; row: WorkItem; hidden: string[];
};

function CardProperties({ board, row, hidden, preview }: Pick<CardData, "board" | "row" | "hidden"> & { preview: boolean }) {
  const { fields } = useFileDirectory();
  const className = cn(tagStyles.tag, tagStyles.tagGray, "min-w-0 max-w-full");
  const chips = board.properties.flatMap(field => {
    if (hidden.includes(field.id) || field.type === "person") return [];
    if (field.type === "file") {
      return (fields.get(row.id + field.id) ?? []).map(file => (
        <span key={file.id} title={field.title + ": " + file.filename} className={className}>
          <Paperclip className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{file.filename}</span>
        </span>
      ));
    }
    const values = row.properties[field.id] ?? [];
    if (field.type !== "url") {
      return values.map(option => <OptionTag key={field.id + ":" + option} field={field} option={option} />);
    }
    return values.map((url, index) => {
      const label = field.title + ": " + url;
      const key = field.id + ":" + index;
      const content = <><Link2 className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{url.replace(/^https?:\/\//i, "")}</span></>;
      if (preview || !/^https?:\/\//i.test(url) || !URL.canParse(url))
        return <span key={key} className={className}>{content}</span>;
      return <a key={key} href={url} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}
        className={cn(className, "relative z-10 hover:underline focus-visible:ring-2 focus-visible:ring-ring")}>{content}</a>;
    });
  });
  return chips.length ? <div className="flex min-w-0 flex-wrap items-center gap-1">{chips}</div> : null;
}

function CardContent({ ads, offer, counts, row, people, hidden, board, preview = false }: CardData & { preview?: boolean }) {
  const arrival = ads?.arrival(row);
  const fields = board.properties.filter(f => !hidden.includes(f.id) && row.properties[f.id]);
  const ids = new Set([...(row.assigneeId && !hidden.includes("assignee") ? [row.assigneeId] : []),
    ...fields.filter(f=>f.type==="person").flatMap(f=>row.properties[f.id])]);
  return <div className="mt-2 space-y-3 text-xs text-muted-foreground">
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 empty:hidden">
      {!hidden.includes("priority") && row.priority && <span title={"Prioridade "+row.priority}><DemoDrPriorityIcon priority={row.priority}/><span className="sr-only">{row.priority}</span></span>}
      {!hidden.includes("kind") && <span>{row.taskType ? taskTypes[row.taskType] : kindLabels[row.kind]}</span>}
      {!hidden.includes("offer") && offer && <span className="truncate">{offer}</span>}
      {arrival && !hidden.includes("arrival") && <span title="Data de chegada" className="tabular-nums">{new Date(arrival).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</span>}
      {!ads && !hidden.includes("deadline") && (row.deadline || row.schedule?.startOn) && <span title={describeDemoDrDateRange(itemDates(row)) ?? undefined} className="inline-flex shrink-0 items-center gap-1.5 font-medium whitespace-nowrap tabular-nums"><CalendarDays className="size-3.5" />{formatDemoDrCardDates(itemDates(row))}</span>}
    </div>
    <CardProperties board={board} row={row} hidden={hidden} preview={preview} />
    {(ids.size>0 || counts?.has(row.id) || row.relatedTaskIds.length>0) && <span className="flex flex-wrap items-center gap-2">
      <span className="pointer-events-none inline-flex -space-x-1.5">{Array.from(ids,id=>{
        const name=nameOf(people,id);
        return <span key={id} title={name}><Avatar size="sm" className="ring-2 ring-background data-[size=sm]:size-5"><AvatarFallback>
          {name.split(" ").slice(0,2).map(word=>word[0]).join("").toUpperCase()}
        </AvatarFallback></Avatar><span className="sr-only">{name}</span></span>;
      })}</span>
      <span className="ml-auto inline-flex items-center gap-3 tabular-nums">
        <SubtaskCount counts={counts} id={row.id}/>
        {row.relatedTaskIds.length > 0 && <span className="inline-flex items-center gap-1" title="Tarefas relacionadas">
          <Link2 className="size-3.5" aria-hidden="true" />{row.relatedTaskIds.length}
          <span className="sr-only">tarefas relacionadas</span>
        </span>}
      </span>
    </span>}
  </div>;
}

const cardTitle = "block max-w-full break-words pr-7 text-left text-ui-title leading-snug font-semibold";

function Card({ move, open, busy, change, ...data }: CardData & Pick<Props,"change"|"open"|"busy"> & {
  move?: (direction: number) => void;
}) {
  const { row,board } = data;
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: row.id, disabled: busy });
  return <div ref={setNodeRef} className={cn("relative rounded-lg bg-background p-3", isDragging && "opacity-40")}>
    <button type="button" data-work-task={row.id} {...attributes} {...listeners} onClick={() => !busy && open(row)}
    aria-disabled={busy}
    aria-keyshortcuts={move ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
    title={move ? "Para reordenar, arraste ou use Alt e as setas para cima ou para baixo" : undefined}
    onKeyDown={event => {
      if (busy || !move || !event.altKey || !["ArrowUp","ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      move(event.key === "ArrowUp" ? -1 : 1);
    }}
    className={cn(cardTitle, "cursor-grab touch-manipulation rounded after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring")}>
      {row.title}
    </button>
    <CardContent {...data} />
    <TaskMenu ad={data.ads} row={row} stages={board.stages} busy={busy} change={change} card />
  </div>;
}

function CardTarget({ id, side }: { id: string; side: "before" | "after" }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: side+":"+id, data: { targetId:id, side } });
  return <span ref={setNodeRef} aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 z-10",
    side === "before" ? "-top-1 bottom-1/2 group-first/item:top-0" : "top-1/2 -bottom-1")}>
    {isOver && active?.id !== id && <span data-card-insertion={side}
      className={cn("absolute inset-x-0 h-0.5 rounded-full bg-foreground", side === "before" ? "top-0" : "bottom-0")} />}
  </span>;
}

type KanbanActions = {
  ads?:AdActions;
  controls:StageControls;
  quick?: ComponentProps<typeof QuickTask>;
  position?: (row:WorkItem,target:WorkItem,side:"before"|"after")=>void;
  offers: WorkItem[]; toggle:(id:string)=>void; createItem:(stage:string)=>void; reorder?:(stages:Pipeline["stages"])=>void };

function Column({ ads, controls, quick, position, offers, toggle, counts, createItem, reorder, stage, rows, people, open, busy, board, change }: Props & KanbanActions & { stage: Pipeline["stages"][number] }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: stage.id });
  const source = board.stages.findIndex(entry => "column-" + entry.id === active?.id);
  const target = board.stages.indexOf(stage);
  const indicator = isOver && source >= 0 && source !== target && (
    <span aria-hidden="true" data-insertion={source < target ? "right" : "left"}
      className={cn("pointer-events-none absolute inset-y-0 z-20 w-[3px] bg-foreground",
        source < target ? "-right-[7.5px]" : "-left-[7.5px]")} />
  );
  const { setNodeRef: setHandle, attributes, listeners } = useDraggable({ id: "column-" + stage.id, disabled: busy || !reorder });
  const phase = statusId(stage.title, !!stage.completed, !!ads || board.title.localeCompare("Tráfego","pt-BR",{sensitivity:"base"})===0);
  const color=board.preferences.stageColors?.[stage.id] ?? stageColor(phase);
  const [tone] = stageTone(color);
  const surface = cn(styles.columnSurface, "relative rounded-lg", board.preferences.colorColumns && tone, source === target && "opacity-40", source < 0 && isOver && "ring-2 ring-inset ring-ring");
  if(board.preferences.collapsedStages?.includes(stage.id)) return <button ref={setNodeRef} type="button" disabled={busy}
    aria-label={"Expandir "+stage.title} onClick={()=>toggle(stage.id)}
    className={cn(styles.collapsedColumn,surface,"flex flex-col items-center gap-2 text-sm")}>
    {indicator}<ChevronsRight className="size-4"/><span className={styles.collapsedName}>{stage.title}</span><span>{rows.length}</span>
  </button>;
  return <section ref={setNodeRef} className={cn(styles.column, surface,"gap-2")}>
    {indicator}
    <div className="group flex items-center gap-2 px-1 pt-1">
      <StageMarker color={color} phase={phase} />
      <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium"><span className="truncate">{stage.title}</span><span className="text-xs text-muted-foreground tabular-nums">{rows.length}</span></h2>
      {reorder && <button ref={setHandle} {...attributes} {...listeners} type="button" disabled={busy}
        className="cursor-grab touch-none text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        aria-label={"Reordenar "+stage.title} title="Arraste ou use as setas para a esquerda e direita"
        onKeyDown={event=>{
          if(event.key!=="ArrowLeft" && event.key!=="ArrowRight")return;
          event.preventDefault();
          const stages=[...board.stages], index=stages.indexOf(stage);
          const destination=index+(event.key==="ArrowLeft"?-1:1);
          if(destination<0||destination>=stages.length)return;
          stages.splice(index,1);
          stages.splice(destination,0,stage);
          reorder(stages);
        }}><GripVertical className="size-4"/></button>}
      <StageMenu stage={stage} controls={controls} busy={busy} color={color} hide={()=>toggle(stage.id)}/>
    </div>
    <ColumnTaskList>{rows.map((row,index) =>
      <li key={row.id} className="group/item relative">
        <Card ads={ads} change={change} offer={offers.find(o=>o.id===row.offerId)?.title} counts={counts} board={board}
          row={row} people={people} busy={busy || !row.version} open={open} hidden={board.preferences.hiddenColumns ?? []}
          move={position && (direction => {
            const target = rows[index + direction];
            if (target) position(row,target,direction < 0 ? "before" : "after");
          })} />
        {position && <><CardTarget id={row.id} side="before"/><CardTarget id={row.id} side="after"/></>}
      </li>)}</ColumnTaskList>
    {ads ? null : quick ? <QuickTask {...quick} stage={stage} /> : <Button variant="ghost" className="justify-start text-muted-foreground" disabled={busy} aria-label={"Adicionar em "+stage.title} onClick={()=>createItem(stage.id)}><Plus />Nova tarefa</Button>}
  </section>;
}

export function WorkKanban(props: Props & KanbanActions) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [dragging, setDragging] = useState<WorkItem>();
  const [column,setColumn]=useState<string>();
  return <DndContext sensors={sensors} collisionDetection={args => {
    const hits = pointerWithin(args);
    const columns = hits.filter(hit => props.board.stages.some(stage => stage.id === hit.id));
    if (String(args.active.id).startsWith("column-")) return columns;
    const cards = hits.filter(hit => hit.data?.droppableContainer.data.current?.targetId);
    return cards.length ? cards : columns;
  }}
    onDragStart={({active})=>{
      setColumn(props.board.stages.find(s=>"column-"+s.id===active.id)?.title);
      setDragging(props.rows.find(row=>row.id===active.id));
    }}
    onDragCancel={() => {setDragging(undefined);setColumn(undefined);}} onDragEnd={({ active, over }) => {
    setDragging(undefined);
    setColumn(undefined);
    const stages=[...props.board.stages];
    const index=stages.findIndex(s=>"column-"+s.id===active.id);
    const destination=stages.findIndex(s=>s.id===over?.id);
    if(index>=0 && destination>=0 && index!==destination){
      const [stage]=stages.splice(index,1);
      stages.splice(destination,0,stage);
      props.reorder?.(stages);
      return;
    }
    const row = props.rows.find(item => item.id === active.id);
    if (!row || !over) return;
    const targetId = over.data.current?.targetId;
    if (targetId === row.id) return;
    const target = targetId ? props.rows.find(item => item.id === targetId)
      : props.rows.filter(item => item.stageId === over.id && item.id !== row.id).at(-1);
    if (waitingForCopy(row) && (target?.stageId ?? over.id) !== row.stageId) return;
    if (target && props.position) {
      props.position(row,target,over.data.current?.side === "before" ? "before" : "after");
    } else if (destination >= 0 && props.ads) {
      if (props.ads.status(row)!==over.id) props.ads.move(row,String(over.id));
    } else if (destination >= 0 && row.stageId !== over.id) {
      props.change([{ ...editCommand(row), stageId: over.id }]);
    }
  }}>
    <div ref={measureBoard} className={cn(styles.board, styles.fullBleed, "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")} role="region" aria-label="Kanban por etapa" tabIndex={0}>
      {props.board.stages.map(stage => <Column key={stage.id} {...props} stage={stage} rows={props.rows.filter(row => (props.ads?.status(row)??row.stageId) === stage.id)} />)}
      <NewStage controls={props.controls} busy={props.busy}/>
    </div>
    <DragOverlay dropAnimation={null}>
      {dragging && <div aria-hidden="true" className="relative cursor-grabbing rounded-lg bg-background p-3">
        <span className={cardTitle}>{dragging.title}</span>
        <CardContent preview ads={props.ads} row={dragging} counts={props.counts} board={props.board} people={props.people}
          offer={props.offers.find(o=>o.id===dragging.offerId)?.title} hidden={props.board.preferences.hiddenColumns ?? []} />
      </div>}
      {column && <div aria-hidden="true" className="rounded-lg bg-background p-3 text-sm shadow-md">{column}</div>}
    </DragOverlay>
  </DndContext>;
}
