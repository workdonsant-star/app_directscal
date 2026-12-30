import { useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { DropdownMenuCheckboxItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@/components/ui/dropdown-menu";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { PropertyMenu, PropertyPicker } from "@/components/property-picker";
import type { Pipeline } from "./controls";
import { availableFields, normalize, types, type Field } from "./properties";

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

export function FieldSettings({ field, board, pipelines, update, disabled, visibility }: SettingsProps & {
  field: Field;
  visibility?: { shown: boolean; toggle: () => void };
}) {
  const [title, setTitle] = useState<string | null>(null);
  const [error, setError] = useState("");
  const fields = board.properties;
  const others = pipelines.filter(p => p.id !== board.id);
  const linked = others.filter(p => p.properties.some(f => f.id === field.id));
  const source = linked.find(p => p.sharing?.[field.id]?.includes(board.id));
  const targets = board.sharing?.[field.id] ?? [];
  const all = others.every(p => targets.includes(p.id));
  const taken = (name: string) => fields.some(f => f.id !== field.id && normalize(f.title) === normalize(name));

  async function save(next: Field[], sharing?: Pipeline["sharing"]) {
    if (disabled) return;
    setError("");
    if (!await update(next, sharing)) {
      setError("Não foi possível salvar. Confira se a propriedade está em uso ou se a esteira mudou.");
    }
  }

  function rename() {
    const name = title?.trim();
    setTitle(null);
    if (!name || name === field.title) return;
    if (taken(name)) return setError("Já existe uma propriedade com esse nome.");
    void save(fields.map(f => f.id === field.id ? { ...f, title: name } : f));
  }

  function duplicate() {
    let name = "";
    for (let index = 1; !name || taken(name); index++) {
      const suffix = index === 1 ? " (cópia)" : " (cópia " + index + ")";
      name = field.title.slice(0, 100 - suffix.length).trimEnd() + suffix;
    }
    const copy = { ...field, id: crypto.randomUUID(), title: name };
    void save(fields.flatMap(f => f.id === field.id ? [f, copy] : [f]));
  }

  function share(ids: string[]) {
    void save(fields, { ...board.sharing, [field.id]: ids });
  }

  if (title !== null) return (
    <Input autoFocus value={title} maxLength={100} aria-label="Nome da propriedade" className="h-8 px-1.5 text-sm"
      onFocus={event => event.currentTarget.select()} onChange={event => setTitle(event.target.value)} onBlur={rename}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); setTitle(null); }
      }} />
  );

  return (
    <div className="grid min-w-0">
      <PropertyMenu name={field.title} type={types[field.type]} label={"Editar propriedade " + field.title}
        disabled={disabled} received={!!source} visibility={visibility}
        description={linked.length > 0 && "Nome e opções também mudam em " + linked.map(p => p.title).join(", ") + "."}
        rename={() => { setError(""); setTitle(field.title); }}
        sharing={!source && others.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger><Share2 aria-hidden="true" />Disponibilizar em esteiras</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={cn(menuSurfaceClass, "max-h-[70svh] w-64 overflow-y-auto p-1.5")}>
              <p className="px-2 py-1.5 text-xs text-muted-foreground">As esteiras selecionadas podem adicionar este campo pelo +.</p>
              {others.length <= 100 && <DropdownMenuCheckboxItem disabled={disabled} checked={all}
                onCheckedChange={checked => share(checked ? others.map(p => p.id) : [])}>
                Todas as esteiras
              </DropdownMenuCheckboxItem>}
              {others.map(p => (
                <DropdownMenuCheckboxItem key={p.id} checked={targets.includes(p.id)}
                  disabled={disabled || (!targets.includes(p.id) && targets.length >= 100)}
                  onCheckedChange={checked => share(checked ? [...targets, p.id] : targets.filter(id => id !== p.id))}>
                  <span className="truncate">{p.title}</span>
                  {linked.includes(p) && <span className="ml-auto shrink-0 text-xs text-muted-foreground">Em uso</span>}
                </DropdownMenuCheckboxItem>
              ))}
              {linked.length > 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">Retirar o acesso preserva vínculos existentes.</p>}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        duplicate={fields.length < 30 ? duplicate : undefined}
        remove={() => {
          if (window.confirm("Remover " + field.title + " desta esteira?")) void save(fields.filter(f => f.id !== field.id));
        }} />
      {error && <span role="alert" className="px-1.5 text-xs text-destructive">{error}</span>}
    </div>
  );
}
