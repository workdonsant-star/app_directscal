import { useRef, useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { Archive, ArchiveRestore, CircleDashed, Ellipsis, Flag, Target, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { PopoverContent } from "@/components/ui/popover";
import { DemoDrDateRangePicker } from "@/components/demo/demo-dr-date-range";
import { DemoDrPriorityIcon } from "@/components/demo/demo-dr-priority";
import type { WorkItem } from "@/lib/contracts/mappers";
import { cn } from "@/lib/utils";
import { dateFields, itemDates } from "./dates";
import { LocalMetaPublish, type useLocalMeta } from "@/components/demo/local-meta-ads";
import { BulkFiles } from "./file-field";
import { PropertyInput, setProperty } from "./properties";
import { waitingForCopy, type Pipeline, editCommand, priorities } from "./controls";
import { StageMarker } from "./stage-marker";
import { statusId } from "./stages";

type Option = { id: string; title: string };
type Props = {
  localMeta?: ReturnType<typeof useLocalMeta>;
  ads?: boolean; subtasks?: boolean; properties: Pipeline["properties"]; selected: WorkItem[];
  people: Option[]; offers: Option[]; busy: boolean; change: (commands: object[]) => void;
  stages: Pipeline["stages"]; move: (stage:Option)=>void; clear:()=>void;
};

const action="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 outline-none hover:bg-action-neutral-hover aria-expanded:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:stroke-[1.75] [&_svg]:text-muted-foreground hover:[&_svg]:text-current";

function Menu({icon,label,children,busy}:{icon:ReactNode;label:string;children:ReactNode;busy:boolean}) {
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger disabled={busy} className={action}>{icon}{label}</DropdownMenuTrigger>
    <DropdownMenuContent side="top" align="start" className={cn(menuSurfaceClass,"max-h-72 w-auto min-w-44 overflow-y-auto")}>
      {children}
    </DropdownMenuContent>
  </DropdownMenu>;
}

type Apply = (patch:(row:WorkItem)=>object)=>void;

function More({selected,properties,people,ads,subtasks,busy,apply,tasksOnly}:Pick<Props,"selected"|"properties"|"people"|"ads"|"subtasks"|"busy">&{
  apply:Apply; tasksOnly:boolean;
}) {
  const [open,setOpen]=useState(false);
  const [field,setField]=useState("");
  const [title,setTitle]=useState("");
  const [values,setValues]=useState<string[]>([]);
  const custom=properties.find(p=>p.id===field);
  const noun=ads?"anúncios":subtasks?"subtarefas":"tarefas";
  const item=cn(action,"w-full justify-start");
  function choose(id:string) {
    setField(id);
    setValues([]);
    setTitle("");
  }
  return <Popover.Root open={open} onOpenChange={next=>{if(next)choose("");setOpen(next);}}>
    <Popover.Trigger disabled={busy} aria-label="Mais propriedades" title="Mais propriedades" className={action}><Ellipsis/></Popover.Trigger>
    <PopoverContent side="top" align="end" className={cn(menuSurfaceClass,"max-h-[60vh] w-72 overflow-y-auto p-1.5 text-sm")}>
      {!field ? <>
        {!ads&&<button type="button" className={item} onClick={()=>{apply(()=>dateFields(itemDates()));setOpen(false);}}>Limpar datas</button>}
        {tasksOnly&&<button type="button" className={item} onClick={()=>choose("title")}>Renomear {noun}</button>}
        {properties.map(p=><button type="button" key={p.id} className={item} onClick={()=>choose(p.id)}>{p.title}</button>)}
      </> : <div className="grid gap-2 p-1">
        <p className="font-medium">{custom?.title ?? (ads?"Nome do anúncio":subtasks?"Nome da subtarefa":"Nome da tarefa")}</p>
        <p className="text-xs text-muted-foreground">O novo valor substitui o atual em todos os itens selecionados.</p>
        {custom?.type==="file" ? <BulkFiles field={field} ids={selected.map(row=>row.id)} title={custom.title}
          busy={busy} back={()=>choose("")} close={()=>setOpen(false)}/> : <>
        {custom ? <PropertyInput field={custom} people={people.filter(p=>p.id)} values={values} change={setValues} disabled={busy}/>
          : <Input autoFocus aria-label="Novo nome" maxLength={160} placeholder="Digite o novo nome" value={title} onChange={e=>setTitle(e.target.value)}/>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={()=>choose("")}>Voltar</Button>
          <Button type="button" size="sm" disabled={busy||(!custom&&!title.trim())} onClick={()=>{
            apply(row=>custom?{properties:setProperty(row.properties,custom.id,values)}:{title:title.trim()});
            setOpen(false);
          }}>{custom&&!values.length?"Limpar campo":"Aplicar"}</Button>
        </div>
        </>}
      </div>}
    </PopoverContent>
  </Popover.Root>;
}

export function BulkEdit(props:Props) {
  const {ads,subtasks,selected,people,offers,busy,change,clear,stages,move}=props;
  const [deleting,setDeleting]=useState(false);
  const cancel=useRef<HTMLButtonElement>(null);
  const count=selected.length;
  const archived=selected[0].archived;
  const tasksOnly=selected.every(row=>row.kind==="task");
  const required=selected.some(row=>row.taskType==="vsl"||row.taskType==="creative_batch");
  const noun=ads?"anúncio":subtasks?"subtarefa":"tarefa";
  const suffix=count===1?"":"s";
  const apply:Apply=patch=>change(selected.map(row=>({...editCommand(row),...patch(row)})));
  function lifecycle(action:"archive"|"restore"|"delete") {
    setDeleting(false);
    change(selected.map(({pipelineId,id,version})=>({action,pipelineId,id,version,...(action==="delete"&&{confirmDecisions:true as const})})));
  }
  const archive=archived?"Restaurar":"Arquivar";
  return <>
    <div role="group" aria-label="Ações em lote" className={cn("flex w-max max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border/70 bg-popover p-1 text-xs font-medium whitespace-nowrap text-popover-foreground shadow-md",subtasks&&"w-full flex-wrap")}>
      {props.localMeta?.account && count===1 && !selected[0].archived &&
        <LocalMetaPublish key={props.localMeta.account.account_id+":"+selected[0].id} meta={props.localMeta} title={selected[0].title} className={action}/>}
      <span aria-live="polite" className="flex items-center px-2 text-brand-600 tabular-nums dark:text-brand-300">{count} {ads?"selecionado":"selecionada"}{suffix}</span>
      {!archived&&<>
        <Menu icon={<CircleDashed/>} label="Status" busy={busy || selected.some(waitingForCopy)}>
          {!stages.length&&<DropdownMenuItem disabled>Sem status em comum</DropdownMenuItem>}
          {stages.map(stage=><DropdownMenuItem key={stage.id} onClick={()=>move(stage)}>
            <StageMarker phase={statusId(stage.title,!!stage.completed,!!ads)}/>{stage.title}
          </DropdownMenuItem>)}
        </Menu>
        {!ads&&<>
          {!busy&&<DemoDrDateRangePicker className={action} value={itemDates()} onSave={range=>{apply(()=>dateFields(range));return true;}}/>}
          <Menu icon={<Users/>} label="Responsável" busy={busy}>
            {people.filter(p=>!required||p.id).map(p=><DropdownMenuItem key={p.id} onClick={()=>apply(()=>({assigneeId:p.id||null}))}>{p.title}</DropdownMenuItem>)}
          </Menu>
        </>}
        <Menu icon={<Flag/>} label="Prioridade" busy={busy}>
          {priorities.map(priority=><DropdownMenuItem key={priority} onClick={()=>apply(()=>({priority}))}><DemoDrPriorityIcon priority={priority}/>{priority}</DropdownMenuItem>)}
          <DropdownMenuItem onClick={()=>apply(()=>({priority:null}))}>Sem prioridade</DropdownMenuItem>
        </Menu>
        {!ads&&tasksOnly&&selected.every(row=>!row.parentId&&!row.batch&&!row.transfer)&&<Menu icon={<Target/>} label="Oferta" busy={busy}>
          {!required&&<DropdownMenuItem onClick={()=>apply(()=>({offerId:null}))}>Sem oferta</DropdownMenuItem>}
          {offers.map(o=><DropdownMenuItem key={o.id} onClick={()=>apply(()=>({offerId:o.id}))}>{o.title}</DropdownMenuItem>)}
        </Menu>}
        <More {...props} tasksOnly={tasksOnly} apply={apply}/>
      </>}
      <button type="button" disabled={busy} className={action} title={archive} aria-label={ads?archive+" anúncios selecionados":archive+" selecionadas"}
        onClick={()=>lifecycle(archived?"restore":"archive")}>{archived?<ArchiveRestore/>:<Archive/>}</button>
      {tasksOnly&&<button type="button" disabled={busy} className={cn(action,"hover:text-destructive")} title="Excluir"
        aria-label={ads?"Excluir anúncios selecionados":"Excluir selecionadas"} onClick={()=>setDeleting(true)}><Trash2/></button>}
      <button type="button" className={action} aria-label="Limpar seleção" title="Limpar seleção" onClick={clear}><X/></button>
    </div>
    <Dialog open={deleting} onOpenChange={setDeleting}>
      <DialogContent initialFocus={cancel}>
        <DialogHeader>
          <DialogTitle>Excluir {count} {noun}{suffix}?</DialogTitle>
          <DialogDescription>{ads
            ? "Os anúncios serão excluídos das esteiras de origem, com seus comentários e histórico. As levas serão mantidas."
            : subtasks ? "As subtarefas selecionadas serão excluídas com seus comentários e histórico."
            : "As tarefas selecionadas serão excluídas com suas subtarefas, comentários e histórico. Peças já entregues em Vídeo serão mantidas se não estiverem selecionadas."} As decisões registradas nos itens excluídos também serão apagadas do histórico da oferta. Esta ação não pode ser desfeita.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancel} variant="ghost" onClick={()=>setDeleting(false)}>Cancelar</Button>
          <Button variant="destructive" disabled={busy} onClick={()=>lifecycle("delete")}>Excluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
