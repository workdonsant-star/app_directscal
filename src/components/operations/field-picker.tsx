import { useState } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { ArrowLeft, Trash2, Check, ExternalLink, Link2, Plus, X } from "lucide-react";
import { z } from "zod";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { PropertyOptionRow } from "@/components/property-picker";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import styles from "@/components/demo/demo-dr-task-dialog.module.css";
import { cn } from "@/lib/utils";
import type { StageColor } from "@/lib/contracts/work-pipelines";
import { normalize, optionColor, OptionTag, palette, type Field } from "./properties";

const web = z.url({protocol:/^https?$/i}).max(2048).regex(/^https?:\/\/[a-z0-9][a-z0-9.-]*(:[0-9]+)?([/?#][^\s]*)?$/i);
type Person = { id:string; title:string };

function PersonIcon({ name }: { name:string }) {
  return <Avatar aria-hidden="true" size="sm" title={name} className="ring-2 ring-background">
    <AvatarFallback>{name.split(/\s+/).slice(0,2).map(word=>word[0]).join("").toUpperCase()}</AvatarFallback>
  </Avatar>;
}

export type EditOption = (boardId:string, fieldId:string, option:string, label:string|null, color:StageColor|null)=>Promise<boolean>;
type SaveOption = (option:string,label:string|null,color:StageColor|null)=>Promise<boolean>;

function OptionEditor({field,option,back,save,disabled,onColorError}:{
  onColorError: () => void;
  field:Field;option:string;back:()=>void;save:SaveOption;disabled:boolean;
}) {
  const [name,setName]=useState(option);
  const [error,setError]=useState("");
  const current=optionColor(field,option);
  async function commit(color:StageColor|null) {
    if(disabled) return;
    const value=name.trim();
    if(color && (!value || value.includes(","))) return setError("Informe uma opção sem vírgulas.");
    if(color && value!==option && field.options.some(o=>o!==option && normalize(o)===normalize(value)))
      return setError("Essa opção já existe.");
    if(color===current && value===option) return back();
    if (color && value === option) {
      back();
      if (!await save(option, value, color)) onColorError();
      return;
    }
    if(await save(option,color ? value : null,color)) back();
    else setError(color ? "Não foi possível salvar. Confira a versão da esteira." : "Confira se a opção continua em uso nas esteiras vinculadas.");
  }
  return <div className="space-y-2">
    <button type="button" onClick={back}
      className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
      <ArrowLeft className="size-3.5" aria-hidden="true" />Opções
    </button>
    <Input autoFocus aria-label="Nome da opção" maxLength={100} value={name} readOnly={disabled}
      onFocus={e=>e.target.select()} onChange={e=>{setName(e.target.value);setError("");}}
      onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();void commit(current);}}}/>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <div role="group" aria-label="Cor" className="space-y-0.5">
      {(Object.keys(palette) as StageColor[]).map(color=><button type="button" key={color} disabled={disabled}
        aria-pressed={current===color} onClick={()=>void commit(color)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring">
        <span className={cn("size-4 rounded",palette[color][1])}/>{palette[color][0]}
        {current===color&&<Check className="ml-auto size-4 text-muted-foreground"/>}
      </button>)}
    </div>
    {name.trim()!==option && <Button type="button" size="sm" disabled={disabled} onClick={()=>void commit(current)}>Salvar nome</Button>}
    <Button type="button" size="sm" variant="ghost" className="w-full justify-start text-sm text-destructive hover:bg-destructive/10" disabled={disabled||field.options.length===1}
      onClick={()=>void commit(null)}><Trash2/>Excluir opção</Button>
  </div>;
}

export function FieldPicker({ editOption, field, label, people, values, change, disabled, addOption, cell=false }: {
  field: Field; label: string; people: Person[]; values: string[]; change: (values:string[])=>void;
  disabled: boolean; editOption?:SaveOption; addOption?: (option:string)=>Promise<boolean>; cell?: boolean;
}) {
  const [editing,setEditing]=useState("");
  const [open,setOpen] = useState(false);
  const [query,setQuery] = useState("");
  const [error,setError] = useState("");
  const person = field.type === "person";
  const url = field.type === "url";
  const single = field.type === "category";
  const options = single || field.type === "tags";
  const choices = person ? [...people,...values.filter(id=>!people.some(p=>p.id===id))
    .map(id=>({id,title:"Pessoa indisponível"}))] : field.options.map(title=>({id:title,title}));
  const matches = choices.filter(option=>normalize(option.title).includes(normalize(query)));
  const exact = choices.find(option=>normalize(option.title)===normalize(query));
  const canAdd = addOption && !person && !url && !exact && query.trim() && field.options.length < 50;
  function apply(next: string[]) {
    if (disabled) return;
    if (next.length>50) { setError("Limite de 50 valores por campo."); return; }
    change(next);
    setQuery("");
    setError("");
    if (cell || single) setOpen(false);
  }
  function toggle(id: string) {
    apply(values.includes(id) ? values.filter(v=>v!==id) : single ? [id] : [...values,id]);
  }
  async function submit() {
    const value=query.trim();
    if (disabled) return;
    if (!value) { if (options && matches[0]) toggle(matches[0].id); return; }
    if (url) {
      if (!web.safeParse(value).success) return setError("Informe uma URL HTTP ou HTTPS válida.");
      if (values.includes(value)) return setError("Este link já está no campo.");
      apply([...values,value]);
    } else if (exact) toggle(exact.id);
    else if (canAdd && addOption) {
      if (value.includes(",")) return setError("Informe uma opção por vez, sem vírgulas.");
      if (await addOption(value)) apply(single ? [value] : [...values,value]);
      else setError("Não foi possível adicionar esta opção. Confira a configuração da esteira.");
    } else if (matches.length===1 || (options && matches.length)) toggle(matches[0].id);
  }
  const titles = values.map(id=>person ? choices.find(p=>p.id===id)?.title ?? "Pessoa indisponível" : id);
  const display = values.length ? titles.map((name,index)=>person ?
    <span key={values[index]} className={cn("inline-flex shrink-0 items-center gap-2",index>0 && "-ml-2")}>
      <PersonIcon name={name}/><span className={titles.length>1 ? "sr-only" : "max-w-40 truncate"}>{name}</span>
    </span> : !url ? <OptionTag key={name} field={field} option={name}/> : <span key={name} className="inline-flex max-w-full shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs">
      {url && <Link2 className="size-3.5 shrink-0" />}<span className="truncate">{name}</span>
    </span>) : <span className="text-muted-foreground">{cell ? "—" : "Vazio"}</span>;
  return <Popover open={open} onOpenChange={next=>{setOpen(next); setEditing(""); setQuery(""); setError("");}}>
    <BasePopover.Trigger type="button" aria-label={label} title={titles.join(", ") || field.title} disabled={disabled && !open}
      className={options ? cn("flex min-h-8 w-full min-w-0 cursor-pointer items-center rounded-md px-1 py-1 text-left text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
        cell && "min-w-20 max-w-44 hover:bg-action-neutral-hover") : cn("flex h-8 min-w-0 items-center gap-1 overflow-hidden rounded-sm text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:cursor-pointer",
        cell ? "w-full max-w-60" : "w-full",values.length>1 && "[mask-image:linear-gradient(to_right,black_90%,transparent)]")}>
      {options ? values.length
        ? <span className={cn("flex min-w-0 flex-1 gap-1 overflow-hidden", styles.tagsFade)}>{display}</span>
        : <span className="px-1">Vazio</span>
        : display}
    </BasePopover.Trigger>
    <PopoverContent side="bottom" aria-label={field.title} onKeyDown={event=>{
      if(event.key==="Escape"){event.stopPropagation();setEditing("");setOpen(false);}
    }} className={options ? cn(menuSurfaceClass, "max-h-[var(--available-height)] w-64 overflow-y-auto p-1.5")
      : "grid max-h-[min(22rem,var(--available-height))] gap-1 overflow-auto p-2 text-sm"}>
      {editing && editOption && field.options.includes(editing) ? <OptionEditor field={field} option={editing}
        save={editOption} disabled={disabled} back={() => { setEditing(""); setQuery(""); setError(""); }}
        onColorError={() => setError("Não foi possível salvar a cor. A cor anterior foi restaurada.")} /> : <>
      <Input autoFocus value={query} maxLength={url?2048:100} readOnly={disabled} aria-label={url?"Adicionar URL":"Buscar em "+field.title}
        placeholder={url ? "Cole a URL e pressione Enter" : person ? "Buscar…" : addOption ? "Buscar ou criar opção" : "Buscar opção"}
        onChange={event=>{setQuery(event.target.value);setError("");}}
        onKeyDown={event=>{if(event.key==="Enter"&&!event.nativeEvent.isComposing){event.preventDefault();void submit();}}}/>
      {error && <p className="p-1 text-xs text-destructive" role="alert">{error}</p>}
      {url ? <>
        {query.trim() && <Button type="button" disabled={disabled} size="sm" variant="ghost" onClick={()=>void submit()}><Plus/>Adicionar link</Button>}
        {values.map(value=><div key={value} className="flex min-w-0 items-center gap-1">
          {web.safeParse(value).success ? <a href={value} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2 p-1 hover:underline">
            <ExternalLink className="size-4 shrink-0"/><span className="truncate">{value}</span>
          </a> : <span className="truncate">{value}</span>}
          <Button type="button" size="icon-sm" variant="ghost" disabled={disabled} aria-label={"Remover "+value} onClick={()=>toggle(value)}><X/></Button>
        </div>)}
      </> : <div className={options ? "mt-1.5 max-h-64 overflow-y-auto" : undefined}>
        {matches.map(({id,title}) => <PropertyOptionRow key={id} name={title} checkbox={!single}
          active={values.includes(id)} disabled={disabled} toggle={() => toggle(id)}
          edit={options && editOption ? () => setEditing(id) : undefined}>
          {person ? <span className="flex min-w-0 items-center gap-2"><PersonIcon name={title}/><span className="truncate">{title}</span></span>
            : <OptionTag field={field} option={title} />}
        </PropertyOptionRow>)}
        {canAdd ? <button type="button" disabled={disabled} onClick={() => void submit()}
          className="flex w-full cursor-pointer items-center gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring">
          <span className="text-muted-foreground">Criar</span>
          <span className="min-w-0"><OptionTag field={field} option={query.trim()} /></span>
        </button> : !matches.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">
          {addOption && !field.options.length ? "Nenhuma opção ainda. Digite para criar." : "Nenhuma opção encontrada."}
        </p>}
      </div>}
      {!options && values.length>0 && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>apply([])}>Limpar campo</Button>}
      </>}
    </PopoverContent>
  </Popover>;
}
