import { useState } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Choice, options, type Pipeline } from "./controls";
import { FieldSharing, availableFields, normalize, types, type Field } from "./properties";

export type UpdateFields = (fields: Field[], sharing?:Pipeline["sharing"]) => Promise<boolean>;

export function FieldSettings({ field, board, pipelines, update, disabled }: {
  field?: Field; board: Pipeline; pipelines: Pipeline[]; update: UpdateFields; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<Field["type"]>("tags");
  const [choices, setChoices] = useState("");
  const [targets,setTargets]=useState<string[]>();
  const [error, setError] = useState("");
  const fields = board.properties;
  const name = title.trim() || types[type];
  const selectable = type === "tags" || type === "category";
  const others = pipelines.filter(p => p.id !== board.id);
  const shared = open && !field ? availableFields(board,fields,others)
    .filter(({field})=>normalize(field.title).includes(normalize(title))) : [];
  const linked = field ? others.filter(p => p.properties.some(f=>f.id===field.id)) : [];
  function toggle(next: boolean) {
    if (next) {
      setTargets(undefined);
      setTitle(field?.title ?? "");
      setType(field?.type ?? "tags");
      setChoices(field?.options.join(", ") ?? "");
      setError("");
    }
    setOpen(next);
  }
  async function save(next: Field[]) {
    if (disabled) return;
    const sharing=field && targets && next.some(f=>f.id===field.id)
      ? {...board.sharing,[field.id]:targets} : undefined;
    if (await update(next,sharing)) setOpen(false);
    else setError("Não foi possível salvar. Confira se o campo ou a opção ainda está em uso e se a esteira mudou.");
  }
  function submit() {
    if (fields.some(f=>f.id!==field?.id && normalize(f.title)===normalize(name))) {
      setError("Já existe uma propriedade com esse nome.");
      return;
    }
    const list = selectable ? choices.split(",").map(value=>value.trim()).filter(Boolean) : [];
    if (selectable && ((type === "tags" && !list.length) || list.length>50 || list.some(value=>value.length>100) || new Set(list).size!==list.length)) {
      setError(type === "tags" ? "Informe de 1 a 50 opções distintas de até 100 caracteres."
        : "Informe até 50 opções distintas de até 100 caracteres.");
      return;
    }
    const next = { id:field?.id ?? crypto.randomUUID(), title:name, type, options:list, colors:field?.colors?.filter(c=>list.includes(c.option)) };
    void save(field ? fields.map(f=>f.id===field.id ? next : f) : [...fields,next]);
  }
  return <Popover open={open} onOpenChange={toggle}>
    <BasePopover.Trigger type="button" aria-label={field ? "Editar propriedade "+field.title : "Adicionar propriedade"}
      disabled={disabled || (!field && fields.length>=30)}
      className={field
        ? "min-h-8 min-w-0 cursor-pointer rounded-md px-1.5 py-1 text-left text-sm wrap-anywhere whitespace-normal text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground"
        : "inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-action-neutral-hover disabled:cursor-not-allowed disabled:opacity-50"}>
      {field ? field.title : <Plus className="size-4" />}
    </BasePopover.Trigger>
    <PopoverContent side="bottom" className="grid max-h-[min(36rem,var(--available-height))] gap-3 overflow-auto text-sm"
      onKeyDown={event=>{
        if(event.key==="Escape"){event.stopPropagation();setOpen(false);return;}
        if (event.key==="Enter" && event.target instanceof HTMLInputElement && event.target.type!=="checkbox" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          submit();
        }
      }}>
      <label className="grid gap-1">Nome da propriedade
        <Input autoFocus maxLength={100} placeholder={types[type]} disabled={disabled} value={title} onChange={e=>setTitle(e.target.value)} />
      </label>
      {field ? <span className="text-muted-foreground">{types[type]}</span> :
        <Choice label="Tipo da propriedade" value={type} items={options(types)} disabled={disabled} change={value=>setType(value as Field["type"])} />}
      {selectable && <label className="grid gap-1">Opções separadas por vírgula
        <Input disabled={disabled} value={choices} onChange={e=>setChoices(e.target.value)} />
      </label>}
      {field&&<FieldSharing targets={targets??board.sharing?.[field.id]??[]} others={others} change={setTargets} disabled={disabled}/>}
      {linked.length>0 && <p>Nome e opções também mudam em {linked.map(p=>p.title).join(", ")}.</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        {field && <Button type="button" size="sm" variant="ghost" disabled={disabled} className="mr-auto text-destructive"
          onClick={()=>{if(window.confirm("Remover "+field.title+" desta esteira?")) void save(fields.filter(f=>f.id!==field.id));}}>
          <Trash2 />Excluir propriedade</Button>}
        <Button type="button" size="sm" disabled={disabled} onClick={submit}>{field ? "Salvar" : "Adicionar"}</Button>
      </div>
      {shared.length>0 && <section className="grid max-h-48 gap-1 overflow-y-auto">
        <h4 className="text-xs text-muted-foreground">Disponíveis em outras esteiras</h4>
        {shared.map(({source,field:entry})=><Button key={source.id+entry.id} type="button" size="sm" variant="ghost"
          className="justify-start" disabled={disabled} onClick={()=>void save([...fields,entry])}>
          <Plus />Vincular {entry.title} de {source.title}
        </Button>)}
      </section>}
    </PopoverContent>
  </Popover>;
}
