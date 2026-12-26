import { useState } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import {
  Calendar, ChartColumn, ChevronRight, CircleDot, Columns3, Folder, Link2, List, ListFilter,
  Paperclip, Settings2, SlidersHorizontal, Tags, Target, UserRound, type LucideIcon,
} from "lucide-react";
import { BoardStatusPanel } from "@/components/board-status-panel";
import { StageColors, StagePill, type StageControls } from "./stage-controls";
import { stageColor } from "./stage-marker";
import { statusId } from "./stages";
import { BoardSort, Option, SectionLabel, VisibilityRow, rowClass, triggerClass } from "@/components/board-view-controls";
import styles from "@/components/demo/demo-dr-board.module.css";
import { DemoDrPriorityIcon } from "@/components/demo/demo-dr-priority";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { adColumns as metrics } from "@/lib/ad-performance";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { ViewFilters } from "@/lib/contracts/work-pipelines";
import { cn } from "@/lib/utils";
import { adColumns } from "./ad-views";
import { columns } from "./board";
import type { Person, Pipeline } from "./controls";

const icons:Record<string,LucideIcon> = {
  kind:List, offer:Target, assignee:UserRound, deadline:Calendar, arrival:Calendar,
  url:Link2, person:UserRound, file:Paperclip, tags:Tags, category:Folder,
};

export function ViewControls({archived,board,people,offers,busy,ads,filtered,save,advanced,toggleStage,colorStage,restore}:{
  archived:boolean; board:Pipeline; people:Person[]; offers:WorkItem[]; busy:boolean; ads:boolean; filtered:boolean;
  colorStage:StageControls["color"]; toggleStage:(id:string)=>void;
  restore?:(stage:Pipeline["stages"][number])=>void;
  save:(prefs:ViewFilters)=>void; advanced:()=>void;
}) {
  const [settings,setSettings]=useState(false);
  const [statusPanel,setStatusPanel]=useState(false);
  const view=board.preferences;
  function group(stage:Pipeline["stages"][number]) {
    const traffic=board.title.localeCompare("Tráfego","pt-BR",{sensitivity:"base"})===0;
    const phase=statusId(stage.title,!!stage.completed,traffic);
    return {stage,id:stage.id,name:stage.title,hidden:!!view.collapsedStages?.includes(stage.id),
      color:view.stageColors?.[stage.id]??stageColor(phase)};
  }
  function move(from:string,to:string) {
    const order=board.stages.map(stage=>stage.id);
    const start=order.indexOf(from), end=order.indexOf(to);
    if (start<0 || end<0 || start===end) return;
    order.splice(start,1);
    order.splice(end,0,from);
    change({stageOrder:order});
  }
  const eligible=people.filter(p=>p.owner || board.participants[p.id]);
  const owners=eligible.map(p=>({id:p.id,title:p.name}));
  const active=[offers.find(o=>o.id===view.offer)?.title,owners.find(o=>o.id===view.assignee)?.title].filter(Boolean);
  const fields=board.properties.filter(field=>field.type==="tags" || field.type==="category");
  const choices=[
    {value:"default",label:"Ordem padrão"},
    {value:ads?"arrival":"createdAt",label:ads?"Data de chegada":"Data de criação"},
    {value:"title",label:"Nome"}, {value:"offer",label:"Oferta"},
    {value:"assignee",label:"Responsável"}, {value:"priority",label:"Prioridade"},
    ...(!ads ? [{value:"startOn",label:"Data de início"},{value:"deadline",label:"Prazo"},{value:"kind",label:"Tipo"}] : []),
    {value:"stage",label:"Status"},
    ...(ads ? metrics.map(m=>({value:m.id,label:m.label})) : []),
    ...board.properties.map(field=>({value:field.id,label:field.title})),
  ];
  const sort=view.sort && choices.some(choice=>choice.value===view.sort)
    ? {field:view.sort,direction:view.direction??"asc"} : undefined;
  const hidden=view.hiddenColumns??[];
  function change(patch:ViewFilters) { if (!busy) save({...view,...patch}); }
  function property(id:string,label:string,type=id) {
    const Icon=icons[type]??ChartColumn;
    return <VisibilityRow key={id} label={label} shown={!hidden.includes(id)}
      icon={type==="priority"?<DemoDrPriorityIcon priority="Normal"/>:<Icon className="size-4 text-muted-foreground" aria-hidden/>}
      onToggle={()=>change({hiddenColumns:hidden.includes(id)?hidden.filter(key=>key!==id):[...hidden,id]})}/>;
  }
  return <>
    <BoardSort choices={choices} sort={sort} className={styles.coverTab} busy={busy}
      onChange={(field,direction)=>change({sort:field,direction:field ?
        direction??(["createdAt","priority","arrival"].includes(field)?"desc":"asc") : undefined})}/>
    <Popover>
      <BasePopover.Trigger disabled={busy} aria-label={active.length?"Filtrar e agrupar: "+active.join(", "):"Filtrar e agrupar"}
        title="Filtrar e agrupar" className={cn(triggerClass,filtered&&"text-foreground dark:text-foreground",styles.coverTab)}>
        <ListFilter aria-hidden/>
        {filtered && <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary"/>}
      </BasePopover.Trigger>
      <PopoverContent align="end" side="bottom" className={cn(menuSurfaceClass,"max-h-[min(70svh,36rem)] w-64 overflow-y-auto p-1.5")}>
        <fieldset disabled={busy} className="min-w-0">
          <SectionLabel first>Oferta</SectionLabel>
          <Option selected={!view.offer} onSelect={()=>change({offer:null})}>Todas as ofertas</Option>
          {offers.map(o=><Option key={o.id} selected={view.offer===o.id} onSelect={()=>change({offer:o.id})}>
            <span className="truncate">{o.title}</span></Option>)}
          <SectionLabel>Responsável</SectionLabel>
          <Option selected={!view.assignee} onSelect={()=>change({assignee:null})}>Todos os responsáveis</Option>
          {owners.map(p=><Option key={p.id} selected={view.assignee===p.id} onSelect={()=>change({assignee:p.id})}>
            <span className="truncate">{p.title}</span></Option>)}
          {!archived && <>
          <SectionLabel>Agrupar a lista por</SectionLabel>
          <Option selected={!view.groupBy||view.groupBy==="none"} onSelect={()=>change({groupBy:"none"})}>Sem agrupamento</Option>
          <Option selected={view.groupBy==="stage"} onSelect={()=>change({groupBy:"stage"})}><CircleDot aria-hidden className="size-4 text-muted-foreground"/>Status</Option>
          <Option selected={view.groupBy==="offer"} onSelect={()=>change({groupBy:"offer"})}><Target aria-hidden className="size-4 text-muted-foreground"/>Oferta</Option>
          {fields.map(field=>{
            const Icon=icons[field.type];
            return <Option key={field.id} selected={view.groupBy===field.id} onSelect={()=>change({groupBy:field.id})}>
              <Icon aria-hidden className="size-4 text-muted-foreground"/><span className="truncate">{field.title}</span>
            </Option>;
          })}
          </>}
          {filtered && <button type="button" className={cn(rowClass,"mt-2 text-muted-foreground")}
            onClick={()=>change({offer:null,assignee:null,priority:null,stages:[],search:""})}>Limpar filtros</button>}
        </fieldset>
      </PopoverContent>
    </Popover>
    <Popover open={settings} onOpenChange={open=>{setSettings(open);setStatusPanel(false);}}>
      <BasePopover.Trigger disabled={busy} aria-label="Configurações da visualização" title="Configurações da visualização"
        className={cn(triggerClass,styles.coverTab)}><Settings2 aria-hidden/></BasePopover.Trigger>
      <PopoverContent align="end" side="bottom" className={cn(menuSurfaceClass,"max-h-[min(70svh,36rem)] w-72 overflow-y-auto p-1.5")}>
        <fieldset disabled={busy} className="min-w-0">
          {statusPanel && !ads && !archived ? <BoardStatusPanel
            available={board.stages.map(group)} deleted={(board.retiredStages??[]).map(group)}
            onBack={()=>setStatusPanel(false)} busy={busy} move={move}
            toggle={status=>toggleStage(status.id)} restore={restore ? status=>restore(status.stage) : undefined}
            colorColumns={!!view.colorColumns} onColorColumnsChange={colorColumns=>change({colorColumns})}
            pill={(status,className)=><StagePill name={status.name} color={status.color} className={className}/>}
            colors={status=><StageColors color={status.color} disabled={busy} onChange={color=>colorStage(status.id,color)}/>}
          /> : <>
          {!archived && <>
          <SectionLabel first>Formato da visualização</SectionLabel>
          <Option selected={view.favorite==="kanban"} onSelect={()=>change({favorite:"kanban"})}><Columns3 className="size-4 text-muted-foreground" aria-hidden/>Kanban</Option>
          <Option selected={view.favorite==="list"} onSelect={()=>change({favorite:"list"})}><List className="size-4 text-muted-foreground" aria-hidden/>Lista</Option>
          </>}
          <SectionLabel first={archived}>Sistema</SectionLabel>
          {Object.entries(ads?adColumns:columns).map(([id,label])=>id!=="stage"&&property(id,label))}
          {!!board.properties.length && <SectionLabel>Personalizadas</SectionLabel>}
          {board.properties.map(field=>property(field.id,field.title,field.type))}
          {!ads && !archived && <>
            <SectionLabel>Colunas</SectionLabel>
            <button type="button" className={rowClass} onClick={()=>setStatusPanel(true)}>
              <CircleDot className="size-4 text-muted-foreground" aria-hidden/>
              <span className="min-w-0 flex-1 truncate">Status</span>
              <span className="text-xs text-muted-foreground tabular-nums">{board.stages.length}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden/>
            </button>
          </>}
          {ads && view.favorite==="kanban" && <Option selected={!!view.colorColumns} onSelect={()=>change({colorColumns:!view.colorColumns})}>Colorir colunas</Option>}
          <button type="button" className={cn(rowClass,"mt-2")} onClick={()=>{setSettings(false);advanced();}}>
            <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden/>Visualização avançada
          </button>
          </>}
        </fieldset>
      </PopoverContent>
    </Popover>
  </>;
}
