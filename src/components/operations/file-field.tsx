import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { Paperclip, Plus, X } from "lucide-react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { attachmentLimit, type FieldFile, type FieldWrite } from "@/lib/contracts/work-attachments";
import { cn } from "@/lib/utils";
import { request, uploadAttachments } from "./client";

type Directory = {
  fields: Map<string,FieldFile[]>;
  canRemove:(file:FieldFile)=>boolean;
  download:(file:FieldFile)=>void;
  remove:(file:FieldFile)=>Promise<boolean>;
  save:(ids:string[],field:string,files:File[],mode:FieldWrite["mode"])=>Promise<boolean>;
};
const FileContext=createContext<Directory|null>(null);
export function useFileDirectory() {
  const directory=useContext(FileContext);
  if(!directory) throw new Error("Diretório de arquivos indisponível.");
  return directory;
}

export function FileFields({files,actor,owner,download,run,refresh,children}:{
  files:FieldFile[];actor:string;owner:boolean;download:Directory["download"];
  run:(action:()=>Promise<void>)=>Promise<boolean>;refresh:()=>Promise<void>;children:ReactNode;
}){
  const fields=new Map<string,FieldFile[]>();
  for(const file of files){
    const key=file.itemId+file.fieldId;
    const list=fields.get(key)??[];
    list.push(file);
    fields.set(key,list);
  }
  const directory:Directory={
    fields,download,canRemove:file=>owner||file.authorId===actor,
    remove:file=>run(async()=>{
      await request(`attachments?itemId=${file.itemId}&fieldId=${file.fieldId}&id=${file.id}`,"DELETE");
      await refresh();
    }),
    save:(ids,field,chosen,mode)=>run(async()=>{
      const batch:FieldWrite={mode,targets:ids.map(id=>({id,expected:(fields.get(id+field)??[]).map(f=>f.id)}))};
      const form=new FormData();
      form.append("batch",JSON.stringify(batch));
      for(const file of chosen) form.append("files",file);
      await uploadAttachments(ids[0], {fieldId: field, form});
      await refresh();
    }),
  };
  return <FileContext.Provider value={directory}>{children}</FileContext.Provider>;
}

function Size({bytes}:{bytes:number}){
  return <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{Math.ceil(bytes/1024)} KiB</span>;
}

function ChooseFiles({title,busy,count,targets,choose,staged=[]}:{
  title:string;busy:boolean;count:number;targets:number;staged?:File[];choose:(files:File[])=>void;
}){
  const input=useRef<HTMLInputElement>(null);
  const [error,setError]=useState("");
  return <>
    <input hidden ref={input} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" aria-label={"Escolher arquivos para "+title}
      onChange={event=>{
        const files=Array.from(event.target.files??[]);
        event.target.value="";
        if(!files.length)return;
        if(files.length+staged.length>10||count+files.length>30) return setError("Escolha até 10 arquivos por envio e até 30 por campo.");
        if(files.some(f=>!f.size||f.size>attachmentLimit))return setError("Escolha arquivos não vazios de até 4 MiB cada.");
        if([...staged,...files].reduce((sum,f)=>sum+f.size,0)*targets>10*attachmentLimit)return setError("O total de cópias do lote excede 40 MiB.");
        setError("");
        choose(files);
      }}/>
    <Button type="button" size="sm" variant="ghost" className="justify-start" aria-disabled={busy||count>=30}
      onClick={()=>{if(!busy&&count<30)input.current?.click();}}><Plus/>Escolher arquivo</Button>
    <p className="px-2 pb-1 text-xs text-muted-foreground">PDF, PNG, JPEG, WebP ou TXT de até 4 MiB.</p>
    {error&&<p role="alert" className="px-2 text-xs text-destructive">{error}</p>}
  </>;
}

export function FileLabels({item,field}:{item:string;field:string}){
  const files=useFileDirectory().fields.get(item+field);
  return files?.map(f=><span key={f.id} title={f.filename} className="inline-flex max-w-full shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-1 text-xs">
    <Paperclip className="size-3.5 shrink-0 text-muted-foreground"/><span className="truncate">{f.filename}</span>
  </span>);
}

export function FilePicker({item,field,title,label,cell,archived,busy}:{
  item:string;field:string;title:string;label:string;cell?:boolean;archived:boolean;busy:boolean;
}){
  const directory=useFileDirectory();
  const [open,setOpen]=useState(false);
  const [confirm,setConfirm]=useState("");
  const files=directory.fields.get(item+field)??[];
  return <Popover open={open} onOpenChange={(next,details)=>{
    if(details.reason==="escape-key")details.event.stopPropagation();
    setOpen(next);setConfirm("");
  }}>
    <BasePopover.Trigger type="button" aria-label={label} onFocus={event=>{if(cell)event.currentTarget.scrollIntoView({block:"nearest",inline:"center"});}} className={cn("flex h-8 w-full min-w-0 cursor-pointer items-center gap-1 overflow-hidden rounded-sm text-sm focus-visible:ring-2 focus-visible:ring-ring",cell&&"max-w-60")}>
      {files.length?<FileLabels item={item} field={field}/>:<span className="text-muted-foreground">{cell?"—":"Vazio"}</span>}
    </BasePopover.Trigger>
    <PopoverContent aria-label={title} onKeyDown={event=>{
      if(event.key==="Escape"){event.stopPropagation();setOpen(false);setConfirm("");}
    }} className="grid max-h-[min(22rem,var(--available-height))] w-80 gap-1 overflow-auto p-1.5 text-sm">
      {files.map(file=><div key={file.id} className="flex min-w-0 flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="sm" className="min-w-0 flex-1 justify-start" disabled={busy}
          aria-label={"Baixar "+file.filename} onClick={()=>directory.download(file)}>
          <Paperclip/><span className="truncate">{file.filename}</span>
        </Button>
        <Size bytes={file.size}/>
        {!archived&&directory.canRemove(file)&&<Button type="button" size="icon-sm" variant="ghost"
          aria-label={"Remover "+file.filename} disabled={busy} onClick={()=>setConfirm(file.id)}><X/></Button>}
        {confirm===file.id&&<div className="flex w-full justify-end gap-1">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>setConfirm("")}>Cancelar</Button>
          <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={()=>void directory.remove(file)}>Confirmar remoção</Button>
        </div>}
      </div>)}
      {archived ? !files.length&&<p className="p-2 text-muted-foreground">Nenhum arquivo.</p> :
        <ChooseFiles title={title} count={files.length} targets={1} busy={busy} choose={chosen=>void directory.save([item],field,chosen,"append")}/>}
    </PopoverContent>
  </Popover>;
}

export function BulkFiles({ids,field,title,busy,back,close}:{
  ids:string[];field:string;title:string;busy:boolean;back:()=>void;close:()=>void;
}){
  const directory=useFileDirectory();
  const [files,setFiles]=useState<File[]>([]);
  const [confirm,setConfirm]=useState(false);
  const existing=ids.flatMap(id=>directory.fields.get(id+field)??[]);
  const locked=existing.some(f=>!directory.canRemove(f));
  async function apply(){
    if(existing.length&&!confirm){setConfirm(true);return;}
    if(await directory.save(ids,field,files,"replace"))close();
  }
  return <>
    {files.map((file,i)=><div key={i} className="flex min-w-0 items-center gap-1">
      <span className="flex-1 truncate">{file.name}</span><Size bytes={file.size}/>
      <Button size="icon-sm" variant="ghost" type="button" aria-label={"Remover "+file.name} onClick={()=>{
        setFiles(files.filter((_,index)=>index!==i));setConfirm(false);
      }}><X/></Button>
    </div>)}
    {locked?<p role="alert" className="text-xs text-destructive">Só o dono pode substituir arquivos de outros participantes.</p>:
      <ChooseFiles title={title} busy={busy} count={files.length} staged={files} targets={ids.length}
        choose={next=>{setConfirm(false);setFiles([...files,...next]);}}/>}
    {confirm&&<p role="alert" className="text-xs text-destructive">Os arquivos atuais serão excluídos de todas as tarefas selecionadas.</p>}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" size="sm" onClick={back}>Voltar</Button>
      <Button type="button" size="sm" disabled={locked||busy||(!files.length&&!existing.length)||files.length>10||
        files.reduce((sum,f)=>sum+f.size,0)*ids.length>10*attachmentLimit}
        onClick={()=>void apply()}>{confirm?"Confirmar":files.length?"Aplicar":"Limpar campo"}</Button>
    </div>
  </>;
}
