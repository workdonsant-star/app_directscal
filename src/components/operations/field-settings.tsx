import { useRef, useState } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { PropertyPicker } from "@/components/property-picker";
import type { Pipeline } from "./controls";
import { FieldSharing, availableFields, normalize, types, type Field } from "./properties";

export type UpdateFields = (fields: Field[], sharing?:Pipeline["sharing"]) => Promise<boolean>;

type SettingsProps = {
  board: Pipeline; pipelines: Pipeline[]; update: UpdateFields; disabled: boolean;
};

export function AddField({ board, pipelines, update, disabled, findControl }: SettingsProps & {
  findControl: (id: string) => HTMLElement | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const selected = useRef<string | null>(null);
  const fields = board.properties;
  const query = normalize(title);
  const shared = open ? availableFields(board, fields, pipelines.filter(p => p.id !== board.id))
    .filter(({ field }) => normalize(field.title).includes(query)) : [];

  async function add(field: Field) {
    if (disabled || fields.length >= 30) return;
    if (await update([...fields, field])) setOpen(false);
    else setError("Não foi possível salvar. Confira se a esteira mudou.");
  }

  function create(type: Field["type"]) {
    if (query && shared.some(({ field }) => normalize(field.title) === query)) {
      return setError("Selecione o campo disponível para reutilizá-lo.");
    }
    const base = title.trim() || types[type];
    let name = base;
    for (let index = 2; fields.some(field => normalize(field.title) === normalize(name)); index++) {
      if (title.trim()) return setError("Já existe uma propriedade com esse nome.");
      name = base + " " + index;
    }
    void add({ id: crypto.randomUUID(), title: name, type, options: [] });
  }

  return <PropertyPicker open={open} onOpenChange={next => {
    if (next) { selected.current = null; setTitle(""); setError(""); }
    setOpen(next);
  }} disabled={disabled} name={title} onNameChange={value => { setTitle(value); setError(""); }}
    maxLength={100} error={error} full={fields.length >= 30} create={create}
    existing={fields.filter(field => normalize(field.title).includes(query))
      .map(field => ({ id: field.id, type: field.type, name: field.title }))}
    onChoose={id => { selected.current = id; setOpen(false); }}
    finalFocus={() => selected.current ? findControl(selected.current) : undefined}
    available={shared.map(({ source, field }) => ({
      key: source.id + field.id, field: { id: field.id, type: field.type, name: field.title },
      source: source.title, action: "Vincular", link: () => void add(field),
    }))} />;
}

export function FieldSettings({ field, board, pipelines, update, disabled }: SettingsProps & { field: Field }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const type = field.type;
  const [choices, setChoices] = useState("");
  const [targets,setTargets]=useState<string[]>();
  const [error, setError] = useState("");
  const fields = board.properties;
  const name = title.trim() || types[type];
  const selectable = type === "tags" || type === "category";
  const others = pipelines.filter(p => p.id !== board.id);
  const linked = others.filter(p => p.properties.some(f=>f.id===field.id));
  function toggle(next: boolean) {
    if (next) {
      setTargets(undefined);
      setTitle(field.title ?? "");
      setChoices(field.options.join(", ") ?? "");
      setError("");
    }
    setOpen(next);
  }
  async function save(next: Field[]) {
    if (disabled) return;
    const sharing=targets && next.some(f=>f.id===field.id)
      ? {...board.sharing,[field.id]:targets} : undefined;
    if (await update(next,sharing)) setOpen(false);
    else setError("Não foi possível salvar. Confira se o campo ou a opção ainda está em uso e se a esteira mudou.");
  }
  function submit() {
    if (fields.some(f=>f.id!==field.id && normalize(f.title)===normalize(name))) {
      setError("Já existe uma propriedade com esse nome.");
      return;
    }
    const list = selectable ? choices.split(",").map(value=>value.trim()).filter(Boolean) : [];
    if (selectable && (list.length>50 || list.some(value=>value.length>100) || new Set(list).size!==list.length)) {
      setError("Informe até 50 opções distintas de até 100 caracteres.");
      return;
    }
    const next = { id:field.id, title:name, type, options:list, colors:field.colors?.filter(c=>list.includes(c.option)) };
    void save(fields.map(f=>f.id===field.id ? next : f));
  }
  return <Popover open={open} onOpenChange={toggle}>
    <BasePopover.Trigger type="button" aria-label={"Editar propriedade "+field.title} disabled={disabled}
      className="min-h-8 min-w-0 cursor-pointer rounded-md px-1.5 py-1 text-left text-sm wrap-anywhere whitespace-normal text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground">
      {field.title}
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
      <span className="text-muted-foreground">{types[type]}</span>
      {selectable && <label className="grid gap-1">Opções separadas por vírgula
        <Input disabled={disabled} value={choices} onChange={e=>setChoices(e.target.value)} />
      </label>}
      <FieldSharing targets={targets??board.sharing?.[field.id]??[]} others={others} change={setTargets} disabled={disabled}/>
      {linked.length>0 && <p>Nome e opções também mudam em {linked.map(p=>p.title).join(", ")}.</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={disabled} className="mr-auto text-destructive"
          onClick={()=>{if(window.confirm("Remover "+field.title+" desta esteira?")) void save(fields.filter(f=>f.id!==field.id));}}>
          <Trash2 />Excluir propriedade</Button>
        <Button type="button" size="sm" disabled={disabled} onClick={submit}>Salvar</Button>
      </div>
    </PopoverContent>
  </Popover>;
}
