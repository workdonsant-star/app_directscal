import { Popover as BasePopover } from "@base-ui/react/popover";
import { Check, Ellipsis, EyeOff, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import styles from "@/components/demo/demo-dr-task-dialog.module.css";
import type { StageColor } from "@/lib/contracts/work-pipelines";
import { cn } from "@/lib/utils";
import type { Pipeline } from "./controls";
import { palette } from "./properties";
import { stageTone } from "./stage-marker";

type Stage = Pipeline["stages"][number];
export type StageControls = {
  stages: Stage[];
  edit?: (stages: Stage[]) => Promise<boolean>;
  remove?: (stageId: string) => Promise<boolean>;
  color: (stageId: string, value: StageColor) => void;
};

const action="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50";

export function insertStage(stages: Stage[], stage: Stage) {
  const next=[...stages];
  const end=next.findIndex(entry=>entry.completed);
  next.splice(end<0 ? next.length : end,0,stage);
  return next;
}

function duplicate(stages:Stage[], title:string, id?:string) {
  return stages.some(stage=>stage.id!==id && stage.title.localeCompare(title,"pt-BR",{sensitivity:"base"})===0);
}

export function NewStage({ controls, busy }: { controls:StageControls; busy:boolean }) {
  const [adding,setAdding]=useState(false);
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const trigger=useRef<HTMLButtonElement>(null);
  const {edit,stages}=controls;
  if(!edit)return null;
  function close() {
    setAdding(false);
    setName("");
    setError("");
    requestAnimationFrame(()=>trigger.current?.focus());
  }
  if(!adding)return <button ref={trigger} type="button" disabled={busy||stages.length>=100} onClick={()=>setAdding(true)}
    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-md px-2 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
    <Plus className="size-4"/>Novo status
  </button>;
  return <form className="w-40 shrink-0 self-start" onSubmit={async event=>{
    event.preventDefault();
    if(busy)return;
    const title=name.trim();
    if(!title)return setError("Informe o nome do status.");
    if(duplicate(stages,title))return setError("Já existe um status com esse nome.");
    if(await edit(insertStage(stages,{id:crypto.randomUUID(),title}))) close();
  }}>
    <Input autoFocus maxLength={30} aria-label="Nome do novo status" placeholder="Nome do status" value={name}
      readOnly={busy} onChange={e=>{setName(e.target.value);setError("");}}
      onBlur={()=>{if(!name.trim())setAdding(false);}}
      onKeyDown={e=>{if(e.key==="Escape"&&!busy)close();}}/>
    {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  </form>;
}

export function StageMenu({ stage, controls, busy, color, hide }: {
  stage:Stage; controls:StageControls; busy:boolean; color:StageColor; hide:()=>void;
}) {
  const [open,setOpen]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [name,setName]=useState(stage.title);
  const cancel=useRef<HTMLButtonElement>(null);
  const {stages,edit,remove}=controls;
  const first=stages.find(s=>!s.completed && s.title.localeCompare("A fazer","pt-BR",{sensitivity:"base"})===0)
    ?? stages.find(s=>!s.completed);
  const locked=!first||stage.id===first.id||!!stage.completed;
  const changed=!!name.trim()&&name.trim()!==stage.title;
  const conflict=changed&&duplicate(stages,name.trim(),stage.id);
  async function commit() {
    if(!changed||!edit){setOpen(false);return;}
    if(conflict||busy)return;
    if(await edit(stages.map(s=>s.id===stage.id?{...s,title:name.trim()}:s)))setOpen(false);
  }
  return <>
    <Popover open={open} onOpenChange={(next,details)=>{
      if(next){setName(stage.title);setOpen(true);}
      else if(details.reason==="escape-key")setOpen(false);
      else void commit();
    }}>
      <BasePopover.Trigger aria-label={"Editar a coluna "+stage.title} title="Editar coluna" disabled={busy&&!open}
        className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <Ellipsis className="size-4"/>
      </BasePopover.Trigger>
      <PopoverContent side="bottom" align="start" className={cn(menuSurfaceClass,"w-60 p-1.5")}>
        {edit&&<Input value={name} maxLength={Math.max(30,stage.title.length)} aria-label="Nome do status" readOnly={busy}
          onChange={e=>setName(e.target.value)} onKeyDown={e=>{
            if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();void commit();}
          }}/>}
        {conflict&&<p role="alert" className="px-2 text-xs text-destructive">Já existe um status com esse nome.</p>}
        <button type="button" className={action} disabled={busy||changed} onClick={()=>{setOpen(false);hide();}}>
          <EyeOff className="size-4"/>Ocultar coluna
        </button>
        {remove&&<button type="button" className={action} disabled={busy||changed||locked}
          title={locked?"O início e as etapas de conclusão são protegidos.":undefined}
          onClick={()=>{setOpen(false);setConfirm(true);}}>
          <Trash2 className="size-4"/>Excluir status
        </button>}
        <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">Cores</p>
        <StageColors color={color} disabled={busy||changed} onChange={value=>controls.color(stage.id,value)}/>
      </PopoverContent>
    </Popover>
    {remove&&first&&!locked&&<Dialog open={confirm} onOpenChange={value=>{if(!busy)setConfirm(value);}}>
      <DialogContent initialFocus={cancel}>
        <DialogHeader><DialogTitle>Excluir o status “{stage.title}”?</DialogTitle>
          <DialogDescription>Todos os itens dessa etapa, incluindo subtarefas e arquivados, passarão para “{first.title}” nesta esteira. Restaurar o status depois não devolverá os itens à coluna.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancel} variant="ghost" disabled={busy} onClick={()=>setConfirm(false)}>Cancelar</Button>
          <Button variant="destructive" disabled={busy} onClick={()=>{setConfirm(false);void remove(stage.id);}}>Excluir status</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </>;
}

export function StagePill({ color, name, className }: { color:StageColor; name:string; className?:string }) {
  return <span className={cn(styles.tag,palette[color][1],"min-w-0 gap-1.5 text-sm",className)}>
    <span aria-hidden className={cn("size-2 shrink-0 rounded-full bg-current",stageTone(color)[1])}/>
    <span className="truncate">{name}</span>
  </span>;
}

export function StageColors({ color, disabled, onChange }: {
  color:StageColor; disabled:boolean; onChange:(color:StageColor)=>void;
}) {
  return <>
        {(Object.keys(palette) as StageColor[]).map(value=><button key={value} type="button" className={action} disabled={disabled}
          aria-pressed={color===value} onClick={()=>onChange(value)}>
          <StagePill color={value} name={palette[value][0]} />
          {color===value&&<Check className="ml-auto size-4 text-muted-foreground"/>}
        </button>)}
  </>;
}
