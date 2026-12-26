"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import {
  ArrowLeft, ArrowUpRight, Check, CircleDot, Copy, Eye, EyeOff, Link2, MoreHorizontal, Paperclip, Plus, Share2, SquarePen, Tags, Trash2, Users, X, type LucideIcon,
} from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuCheckboxItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PopoverContent, Popover } from "@/components/ui/popover";
import {
  orderTaskProperties, manualPropertyCount, demoDrPropertyLimit, demoDrLegacyProperties, demoDrDefaultTagProperties, demoDrBoardIdentity, demoDrPipelineIds, demoDrOwners, type DemoDrPipelineId, demoDrTagColors, demoDrTagPropertySchema, demoDrTaskLinkSchema,
  type DemoDrPropertyType, type DemoDrTaskFields, type DemoDrTagColor, type DemoDrTagProperty,
} from "@/lib/data/demo/demo-dr-operations";
import { authorizeProperty, linkSharedProperty, propertyConflict, propertyKey, propertyPipelines, updatePropertyCatalog } from "@/lib/data/demo/demo-dr-property-sharing";
import { demoDrTaskProperties, type DemoState } from "@/lib/data/demo/demo-state";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";
import { useDemoDrBoardScope, useDemoDrBoardView, visibleDemoDrCustomIds } from "./demo-dr-board-settings";
import { DemoDrAvatar } from "./demo-dr-person";
import styles from "./demo-dr-task-dialog.module.css";
import { getDemoState, updateDemo, useDemo } from "./demo-store";

type Option = DemoDrTagProperty["options"][number];

export const demoDrTagToneClass: Record<DemoDrTagColor, string> = {
  gray: styles.tagGray, blue: styles.tagBlue, purple: styles.tagPurple,
  teal: styles.tagTeal, orange: styles.tagOrange, red: styles.tagRed,
};
export const demoDrColorLabel: Record<DemoDrTagColor, string> = {
  gray: "Cinza", blue: "Azul", purple: "Roxo", teal: "Verde", orange: "Laranja", red: "Vermelho",
};
export const demoDrPropertyTypeMeta: Record<DemoDrPropertyType, { label: string; hint: string; icon: LucideIcon }> = {
  tags: { label: "Tags", hint: "Várias opções por tarefa", icon: Tags },
  category: { label: "Categoria", hint: "Uma opção por tarefa", icon: CircleDot },
  person: { label: "Pessoa", hint: "Pessoas da equipe", icon: Users },
  url: { label: "URL", hint: "Links de documentos e páginas", icon: Link2 },
  file: { label: "Arquivo", hint: "Arquivos anexados à tarefa", icon: Paperclip },
};
// Pessoas que podem entrar numa propriedade do tipo Pessoa: os responsáveis e quem apresenta a demo.
const demoDrPeople = Array.from(new Set([...demoDrOwners, demoUser.name]));

// Sem fundo no hover ou aberto: só o foco de teclado aparece.
const valueTriggerClass = "flex min-h-8 w-full min-w-0 cursor-pointer items-center rounded-md px-1 py-1 text-left text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";
const listItemClass = "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring";

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("pt-BR");
}

function typeOf(property: DemoDrTagProperty): DemoDrPropertyType {
  return property.type;
}

export function demoDrPropertiesForPipeline(state: DemoState, pipeline: DemoDrPipelineId, readyAds = false) {
  const own = demoDrTaskProperties(state, pipeline);
  if (!readyAds) return own;
  const copy = demoDrTaskProperties(state, "copywriting");
  const fields = new Map(own.map(property => [property.id, property]));
  for (const property of [...copy, ...demoDrDefaultTagProperties.filter(field => field.id === "links")]) {
    if (!fields.has(property.id)) fields.set(property.id, property);
  }
  return [...fields.values()];
}

export const readyAdPipelines: DemoDrPipelineId[] = ["video", "trafego"];

export function useDemoDrTagProperties(readyAds = false): DemoDrTagProperty[] {
  const { state } = useDemo();
  const scope = useDemoDrBoardScope();
  if (scope !== "all") return demoDrPropertiesForPipeline(state, scope, readyAds);
  const sources = readyAds ? readyAdPipelines : demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds);
  return sources.flatMap((id) => demoDrPropertiesForPipeline(state, id, readyAds).map((property) => ({
    ...property, id: `${id}:${property.id}`, name: `${property.name} · ${demoDrBoardIdentity(id, state.drBoardViews).name}`,
  })));
}

function saveProperties(scope: DemoDrPipelineId | "all", change: (properties: DemoDrTagProperty[]) => DemoDrTagProperty[]) {
  if (scope === "all") return false;
  const before = getDemoState();
  updateDemo(current => updatePropertyCatalog(current, scope, change(demoDrTaskProperties(current, scope))));
  return before !== getDemoState();
}

function saveProperty(scope: DemoDrPipelineId | "all", property: DemoDrTagProperty) {
  if (!demoDrTagPropertySchema.safeParse(property).success) return false;
  // Uma propriedade exclusiva de Copywriting conserva o catálogo de opções de origem.
  const owner = scope !== "all" && !demoDrPropertiesForPipeline(getDemoState(), scope).some(entry => entry.id === property.id)
    ? "copywriting" : scope;
  return saveProperties(owner, properties => properties.map(entry => entry.id === property.id ? property : entry));
}

function TagValue({ label, color }: { label: string; color: DemoDrTagColor }) {
  return <span className={cn(styles.tag, "shrink-0", demoDrTagToneClass[color])}>{label}</span>;
}

function optionColor(property: DemoDrTagProperty, option: Option) {
  return option.color ?? property.color;
}

function PropertySharing({ property, pipeline }: { property: DemoDrTagProperty; pipeline: DemoDrPipelineId }) {
  const { state } = useDemo();
  const targets = propertyPipelines(state).filter(id => id !== pipeline);
  const grants = (state.drPropertyShares ?? []).filter(item => item.propertyId === property.id && item.source === pipeline);
  const selected = grants.map(item => item.target);
  const all = targets.every(id => selected.includes(id));
  function apply(ids: DemoDrPipelineId[]) {
    updateDemo(current => authorizeProperty(current, pipeline, property.id, ids));
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Share2 aria-hidden="true" />Disponibilizar em esteiras
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className={cn(menuSurfaceClass, "max-h-[70svh] w-64 overflow-y-auto p-1.5")}>
        <p className="px-2 py-1.5 text-xs text-muted-foreground">As esteiras selecionadas podem adicionar este campo pelo +.</p>
        <DropdownMenuCheckboxItem checked={all} disabled={!targets.length} onCheckedChange={checked => apply(checked ? targets : [])}>
          Todas as esteiras
        </DropdownMenuCheckboxItem>
        {targets.map(id => (
          <DropdownMenuCheckboxItem key={id} checked={selected.includes(id)}
            onCheckedChange={checked => apply(checked ? [...selected, id] : selected.filter(item => item !== id))}>
            <span className="truncate">{demoDrBoardIdentity(id, state.drBoardViews).name}</span>
            {grants.some(item => item.target === id && item.linked) && <span className="ml-auto shrink-0 text-xs text-muted-foreground">Em uso</span>}
          </DropdownMenuCheckboxItem>
        ))}
        {grants.some(item => item.linked) && (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Ao desmarcar, a esteira mantém uma cópia independente com os valores atuais.</p>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function PropertyName({ property }: { property: DemoDrTagProperty }) {
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState(false);
  const [name, setName] = useState(property.name);
  const meta = demoDrPropertyTypeMeta[typeOf(property)];
  const properties = useDemoDrTagProperties();
  const { scope, view, save } = useDemoDrBoardView();
  const { state } = useDemo();
  const links = state.drPropertyShares?.filter(item => item.linked && item.propertyId === property.id);
  const received = links?.find(item => item.target === scope);
  const shared = links?.some(item => item.source === scope);
  const visibleIds = visibleDemoDrCustomIds(view, properties);
  const shown = visibleIds.includes(property.id);

  // Cópia logo abaixo da original, com nome livre e opções com IDs novos (os valores das tarefas não vêm junto).
  function duplicate() {
    let name = `${property.name} (cópia)`;
    for (let index = 2; properties.some((entry) => normalize(entry.name) === normalize(name)); index += 1) name = `${property.name} (cópia ${index})`;
    const copy: DemoDrTagProperty = {
      ...property, importedFromVsl: undefined, id: `prop-${crypto.randomUUID()}`, name: name.slice(0, 40),
      options: property.options.map((option) => ({ ...option, id: `opt-${crypto.randomUUID()}` })),
    };
    if (manualPropertyCount(properties) >= demoDrPropertyLimit || !demoDrTagPropertySchema.safeParse(copy).success) return;
    saveProperties(scope, (current) => current.flatMap((entry) => entry.id === property.id ? [entry, copy] : [entry]));
  }

  function rename() {
    const trimmed = name.trim();
    setRenaming(false);
    if (!trimmed || trimmed === property.name) return setName(property.name);
    const next = { ...property, name: trimmed };
    if (!demoDrTagPropertySchema.safeParse(next).success) return setName(property.name);
    if (properties.some(entry => entry.id !== property.id && propertyKey(entry.name) === propertyKey(trimmed)) ||
      !saveProperties(scope, current => current.map(entry => entry.id === property.id ? next : entry))) {
      setName(property.name);
      setRenameError(true);
    }
  }

  if (renaming) {
    return (
      <Input autoFocus value={name} maxLength={40} aria-label="Nome da propriedade"
        onFocus={(event) => event.currentTarget.select()} onChange={(event) => setName(event.target.value)} onBlur={rename}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") { setName(property.name); setRenaming(false); }
        }}
        className="h-8 px-1.5 text-sm" />
    );
  }

  return (
    <div className="grid min-w-0">
      <DropdownMenu>
        <DropdownMenuTrigger title={`${property.name} · ${meta.label}`}
          className="min-h-8 min-w-0 cursor-pointer rounded-md px-1.5 py-1 text-left text-sm wrap-anywhere whitespace-normal text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground">
          {property.name}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={cn(menuSurfaceClass, "min-w-64 p-1.5")}>
          {(shared || received) && (
            <p className="max-w-60 px-1.5 py-1 text-xs text-muted-foreground">
              {received && `Origem: ${demoDrBoardIdentity(received.source, state.drBoardViews).name}. `}
              Nome e opções são compartilhados.
            </p>
          )}
          <DropdownMenuItem onClick={() => { setRenameError(false); setName(property.name); setRenaming(true); }}>
            <SquarePen aria-hidden="true" />Renomear
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => save({ customVisible: shown ? visibleIds.filter((id) => id !== property.id) : [...visibleIds, property.id] })}>
            {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}{shown ? "Ocultar no cartão" : "Mostrar no cartão"}
          </DropdownMenuItem>
          {!received && scope !== "all" && scope !== "kickoff" && <PropertySharing property={property} pipeline={scope} />}
          <DropdownMenuItem disabled={manualPropertyCount(properties) >= demoDrPropertyLimit} onClick={duplicate}>
            <Copy aria-hidden="true" />Duplicar propriedade
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => saveProperties(scope, (current) => current.filter((entry) => entry.id !== property.id))}>
            <Trash2 aria-hidden="true" />{received ? "Remover desta esteira" : "Excluir propriedade"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {renameError && <span className="px-1.5 text-xs text-destructive" role="alert">Nome já usado em uma das esteiras.</span>}
    </div>
  );
}

// Edição de uma opção dentro do seletor: nome, cor e exclusão. Vale para todas as tarefas.
function OptionEditor({ property, option, onBack }: { property: DemoDrTagProperty; option: Option; onBack: () => void }) {
  const [label, setLabel] = useState(option.label);
  const scope = useDemoDrBoardScope();
  const current = optionColor(property, option);

  function update(change: Partial<Option>) {
    saveProperty(scope, { ...property, options: property.options.map((entry) => entry.id === option.id ? { ...entry, ...change } : entry) });
  }

  function commitLabel() {
    const trimmed = label.trim();
    const taken = property.options.some((entry) => entry.id !== option.id && normalize(entry.label) === normalize(trimmed));
    if (!trimmed || taken || trimmed === option.label) return setLabel(option.label);
    update({ label: trimmed });
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={onBack}
        className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft className="size-3.5" aria-hidden="true" />Opções
      </button>
      <Input autoFocus value={label} maxLength={40} aria-label="Nome da opção"
        onFocus={(event) => event.currentTarget.select()} onChange={(event) => setLabel(event.target.value)} onBlur={commitLabel}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
      <div role="radiogroup" aria-label="Cor" className="space-y-0.5">
        {demoDrTagColors.map((color) => (
          <button key={color} type="button" role="radio" aria-checked={color === current} onClick={() => update({ color })}
            className={listItemClass}>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-4 rounded", demoDrTagToneClass[color])} />{demoDrColorLabel[color]}
            </span>
            {color === current && <Check className="size-4 text-muted-foreground" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <button type="button"
        onClick={() => { saveProperty(scope, { ...property, options: property.options.filter((entry) => entry.id !== option.id) }); onBack(); }}
        className={cn(listItemClass, "justify-start text-destructive hover:bg-destructive/10")}>
        <Trash2 className="size-4" aria-hidden="true" />Excluir opção
      </button>
    </div>
  );
}

type PropertyTriggerProps = { triggerClassName?: string; triggerContent?: ReactNode };

export const batchFieldClass = "h-9 w-full rounded-lg border border-muted-foreground/60 bg-input px-2.5 focus:ring-2 focus:ring-ring";

export function DemoDrOptionsProperty({ property, selected, onChange, triggerClassName, triggerContent, allowManage = true }: {
  allowManage?: boolean;
  property: DemoDrTagProperty;
  selected: string[];
  onChange: (next: string[], message: string) => void;
} & PropertyTriggerProps) {
  const scope = useDemoDrBoardScope();
  const single = typeOf(property) === "category";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const values = property.options.filter(({ id }) => selected.includes(id));
  const visible = property.options.filter(({ label }) => !normalize(query) || normalize(label).includes(normalize(query)));
  const canCreate = allowManage && !!normalize(query) && !property.options.some(({ label }) => normalize(label) === normalize(query));
  const editingOption = property.options.find(({ id }) => id === editing);

  // Categoria troca a opção anterior; Tags acumulam. Os IDs de outras propriedades ficam intactos.
  function toggle(option: Pick<Option, "id" | "label">) {
    const own = new Set(property.options.map(({ id }) => id));
    const active = selected.includes(option.id);
    if (active) onChange(selected.filter((id) => id !== option.id), `Removeu ${option.label} de ${property.name}.`);
    else if (single) {
      onChange([...selected.filter((id) => !own.has(id)), option.id], `Definiu ${property.name} como ${option.label}.`);
      setOpen(false);
    } else onChange([...selected, option.id], `Adicionou ${option.label} em ${property.name}.`);
  }

  function create() {
    const label = query.trim().slice(0, 40);
    const option = { id: `opt-${crypto.randomUUID()}`, label, color: property.color };
    if (!saveProperty(scope, { ...property, options: [...property.options, option] })) return;
    setQuery("");
    toggle(option);
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setQuery(""); setEditing(null); } }}>
      <PopoverPrimitive.Trigger className={cn(valueTriggerClass, triggerClassName)}
        aria-label={`${property.name}: ${values.length ? values.map(({ label }) => label).join(", ") : "vazio"}`}>
        {triggerContent ?? (values.length
          ? (
            // Uma linha só; o excedente é cortado com um esmaecimento da direita para a esquerda.
            <span className={cn("flex min-w-0 flex-1 gap-1 overflow-hidden", styles.tagsFade)}>
              {values.map((option) => <TagValue key={option.id} label={option.label} color={optionColor(property, option)} />)}
            </span>
          )
          : <span className="px-1">Vazio</span>)}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, "w-64 p-1.5")}>
        {editingOption ? (
          <OptionEditor key={editingOption.id} property={property} option={editingOption} onBack={() => setEditing(null)} />
        ) : (
          <>
            <Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} maxLength={40}
              placeholder={allowManage ? "Buscar ou criar opção" : "Buscar opção"} aria-label={`Buscar opção de ${property.name}`}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (canCreate) create();
                else if (visible[0]) toggle(visible[0]);
              }} />
            <div className="mt-1.5 max-h-64 overflow-y-auto">
              {visible.map((option) => {
                const active = selected.includes(option.id);
                return (
                  <div key={option.id} className="group/option flex items-center rounded-md hover:bg-action-neutral-hover">
                    <button type="button" aria-pressed={active} onClick={() => toggle(option)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <TagValue label={option.label} color={optionColor(property, option)} />
                      {active && <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    </button>
                    {allowManage && <button type="button" aria-label={`Editar opção ${option.label}`} title="Editar opção"
                      onClick={() => setEditing(option.id)}
                      className="mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 outline-none group-hover/option:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                      <MoreHorizontal className="size-4" aria-hidden="true" />
                    </button>}
                  </div>
                );
              })}
              {canCreate && (
                <button type="button" onClick={create} className={cn(listItemClass, "justify-start")}>
                  <span className="text-muted-foreground">Criar</span>
                  <TagValue label={query.trim()} color={property.color} />
                </button>
              )}
              {!visible.length && !canCreate && (
                <p className="px-2 py-1.5 text-sm text-muted-foreground">{allowManage ? "Nenhuma opção ainda. Digite para criar." : "Nenhuma opção encontrada."}</p>
              )}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function DemoDrPersonProperty({ property, selected, onChange, triggerClassName, triggerContent }: {
  property: DemoDrTagProperty;
  selected: string[];
  onChange: (next: string[], message: string) => void;
} & PropertyTriggerProps) {
  const people = selected.filter((name) => demoDrPeople.includes(name));
  return (
    <Popover>
      <PopoverPrimitive.Trigger className={cn(valueTriggerClass, triggerClassName)}
        aria-label={`${property.name}: ${people.length ? people.join(", ") : "vazio"}`}>
        {triggerContent ?? (people.length > 1 ? (
          <span className="inline-flex min-w-0 -space-x-1.5" aria-hidden="true">
            {people.map((name) => (
              <span key={name} className="inline-flex shrink-0" title={name}>
                <DemoDrAvatar name={name} className="ring-2 ring-background" />
              </span>
            ))}
          </span>
        ) : people.length === 1 ? (
          <span className="flex min-w-0 items-center gap-1.5 text-foreground">
            <DemoDrAvatar name={people[0]} /><span className="truncate">{people[0]}</span>
          </span>
        ) : <span className="px-1">Vazio</span>)}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, "w-60 p-1.5")}>
        {demoDrPeople.map((name) => {
          const active = people.includes(name);
          return (
            <button key={name} type="button" aria-pressed={active} className={listItemClass}
              onClick={() => onChange(active ? people.filter((entry) => entry !== name) : [...people, name],
                active ? `Removeu ${name} de ${property.name}.` : `Adicionou ${name} em ${property.name}.`)}>
              <span className="flex items-center gap-2"><DemoDrAvatar name={name} />{name}</span>
              {active && <Check className="size-4 text-muted-foreground" aria-hidden="true" />}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

type UrlValue = DemoDrTaskFields["urls"][string][number];
type FileValue = DemoDrTaskFields["files"][string][number];

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

// Itens de URL e Arquivo no campo: etiqueta com ícone e nome curto, numa linha só, como as tags.
function ItemsTrigger({ property, icon: Icon, labels, triggerClassName, triggerContent }: { property: DemoDrTagProperty; icon: LucideIcon; labels: string[] } & PropertyTriggerProps) {
  return (
    <PopoverPrimitive.Trigger className={cn(valueTriggerClass, triggerClassName)} aria-label={`${property.name}: ${labels.length ? labels.join(", ") : "vazio"}`}>
      {triggerContent ?? (labels.length
        ? (
          <span className={cn("flex min-w-0 flex-1 gap-1 overflow-hidden", styles.tagsFade)}>
            {labels.map((label, index) => (
              <span key={`${label}-${index}`} className={cn(styles.tag, demoDrTagToneClass.gray, "shrink-0 gap-1")}>
                <Icon className="size-3 text-muted-foreground" aria-hidden="true" />{label}
              </span>
            ))}
          </span>
        )
        : <span className="px-1">Vazio</span>)}
    </PopoverPrimitive.Trigger>
  );
}

type UrlEditorProps = {
  property: DemoDrTagProperty;
  selected: UrlValue[];
  onChange: (next: UrlValue[], message: string) => void;
};

export function DemoDrUrlProperty({ property, selected, onChange, triggerClassName, triggerContent }: UrlEditorProps & PropertyTriggerProps) {
  return (
    <Popover>
      <ItemsTrigger property={property} icon={Link2} labels={selected.map(({ url }) => triggerContent === undefined ? hostOf(url) : url)}
        triggerClassName={triggerClassName} triggerContent={triggerContent} />
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, "w-80 p-1.5")}>
        <DemoDrUrlEditor property={property} selected={selected} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}

export function DemoDrUrlEditor({ property, selected, onChange, batch }: UrlEditorProps & {
  batch?: { back: () => void; apply: (links: UrlValue[]) => void };
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  function withLink() {
    const parsed = demoDrTaskLinkSchema.safeParse(value.trim());
    if (!parsed.success) return setError("Informe um endereço HTTP ou HTTPS válido.");
    if (selected.some(({ url }) => url === parsed.data)) return setError("Esse link já está na propriedade.");
    return [...selected, { id: crypto.randomUUID(), url: parsed.data }];
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = withLink();
    if (!next) return;
    onChange(next, `Adicionou um link em ${property.name}.`);
    setValue(""); setError("");
  }
  return <>
    {selected.map((link) => (
      <div key={link.id} className="group/row flex items-center gap-1">
        <a href={link.url} target="_blank" rel="noopener noreferrer" className={cn(listItemClass, "min-w-0 flex-1 justify-start")}>
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{link.url}</span>
        </a>
        <button type="button" aria-label={`Remover ${link.url}`} title="Remover"
          onClick={() => onChange(selected.filter(({ id }) => id !== link.id), `Removeu um link de ${property.name}.`)}
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    ))}
    <form noValidate onSubmit={add} className={cn(selected.length > 0 && "pt-1")}>
      <Input autoFocus className={batch && batchFieldClass}
        aria-invalid={!!error} value={value} onChange={(event) => { setValue(event.target.value); setError(""); }}
        type="url" maxLength={2048} placeholder={batch ? "Cole ou digite o link" : "Colar link e Enter"} aria-label={`Adicionar link em ${property.name}`} />
      {error && <p role="alert" className="px-1 pt-1.5 text-sm text-destructive">{error}</p>}
    </form>
    {batch && <>
      <p className="text-xs text-muted-foreground">Para adicionar outro link, pressione Enter.</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={batch.back}>Voltar</Button>
        <Button size="sm" onClick={() => {
          const next = value.trim() ? withLink() : selected;
          if (next) batch.apply(next);
        }}>{selected.length || value.trim() ? "Aplicar" : "Limpar campo"}</Button>
      </div>
    </>}
  </>;
}

export function DemoDrFileProperty({ property, selected, onChange, triggerClassName, triggerContent }: {
  property: DemoDrTagProperty;
  selected: FileValue[];
  onChange: (next: FileValue[], message: string) => void;
} & PropertyTriggerProps) {
  const input = useRef<HTMLInputElement>(null);
  function attach(list: FileList | null) {
    const added = Array.from(list ?? []).slice(0, 10).map((file) => ({
      id: crypto.randomUUID(), name: file.name.slice(0, 200) || "arquivo", size: file.size,
    }));
    if (!added.length) return;
    onChange([...selected, ...added].slice(-30),
      added.length === 1 ? `Anexou ${added[0].name} em ${property.name}.` : `Anexou ${added.length} arquivos em ${property.name}.`);
  }
  return (
    <Popover>
      <ItemsTrigger property={property} icon={Paperclip} labels={selected.map(({ name }) => name)}
        triggerClassName={triggerClassName} triggerContent={triggerContent} />
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, "w-80 p-1.5")}>
        {selected.map((file) => (
          <div key={file.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm">
            <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatSize(file.size)}</span>
            <button type="button" aria-label={`Remover ${file.name}`} title="Remover"
              onClick={() => onChange(selected.filter(({ id }) => id !== file.id), `Removeu ${file.name} de ${property.name}.`)}
              className="-mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
        <button type="button" onClick={() => input.current?.click()} className={cn(listItemClass, "justify-start gap-2 text-muted-foreground")}>
          <Plus className="size-4" aria-hidden="true" />Escolher arquivo
        </button>
        <p className="px-2 pt-1 pb-0.5 text-xs text-muted-foreground">Anexo simulado: a demo guarda só o nome e o tamanho.</p>
        <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(event) => { attach(event.currentTarget.files); event.currentTarget.value = ""; }} />
      </PopoverContent>
    </Popover>
  );
}

function LocalProperties({ fields, onChoose }: { fields: DemoDrTagProperty[]; onChoose: (id: string) => void }) {
  return <>
    <p className="px-2 pt-2.5 pb-1 text-xs text-muted-foreground">Nesta esteira</p>
    {fields.map(field => {
      const { icon: Icon } = demoDrPropertyTypeMeta[field.type];
      return (
        <button key={field.id} type="button" className={cn(listItemClass, "justify-start gap-2.5")}
          onClick={() => onChoose(field.id)}>
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{field.name}</span>
          <Check className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      );
    })}
  </>;
}

function AddProperty({ properties, reveal }: { properties: DemoDrTagProperty[]; reveal: (id: string) => void }) {
  const scope = useDemoDrBoardScope();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const { state } = useDemo();
  const query = propertyKey(name);
  const matches = (field: DemoDrTagProperty) => propertyKey(field.name).includes(query);
  const full = manualPropertyCount(properties) >= demoDrPropertyLimit;
  const pipelines = propertyPipelines(state);
  const available = (state.drPropertyShares ?? []).flatMap(share => {
    if (share.target !== scope || share.linked || !pipelines.includes(share.source)) return [];
    const field = demoDrTaskProperties(state, share.source).find(item => item.id === share.propertyId);
    if (!field || !matches(field)) return [];
    const busy = state.drPropertyShares?.some(item => item.propertyId === field.id &&
      (item.source === scope || (item.target === scope && item.linked)));
    const conflict = busy ? "Campo já compartilhado" : propertyConflict(properties, field);
    return [{ field, source: share.source, conflict }];
  });
  const existing = properties.filter(field => matches(field) && !available.some(item => item.field.id === field.id && !item.conflict));

  function link(source: DemoDrPipelineId, field: DemoDrTagProperty) {
    if (scope === "all") return;
    const current = getDemoState();
    updateDemo(state => linkSharedProperty(state, source, scope, field.id));
    if (getDemoState() === current) return setError("Não foi possível vincular o campo. Confira a autorização na origem.");
    setOpen(false);
    reveal(field.id);
  }

  // Escolher o tipo cria a propriedade; sem nome, usa o nome do tipo, como no Notion.
  function create(type: DemoDrPropertyType) {
    if (full) return setError("Limite de campos atingido.");
    if (query && available.some(item => propertyKey(item.field.name) === query && !item.conflict)) {
      return setError("Selecione o campo disponível para reutilizá-lo.");
    }
    const base = name.trim() || demoDrPropertyTypeMeta[type].label;
    let label = base;
    for (let index = 2; properties.some((entry) => propertyKey(entry.name) === propertyKey(label)); index += 1) {
      if (name.trim()) return setError("Já existe uma propriedade com esse nome.");
      label = `${base} ${index}`;
    }
    // Cinza por padrão: cor fica para os pontos importantes, escolhida opção a opção.
    const color: DemoDrTagColor = "gray";
    const next: DemoDrTagProperty = { id: `prop-${crypto.randomUUID()}`, name: label, type, color, options: [] };
    if (!demoDrTagPropertySchema.safeParse(next).success) return setError("Use um nome de até 40 caracteres.");
    saveProperties(scope, (current) => [...current, next]);
    setOpen(false);
    reveal(next.id);
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); setName(""); setError(""); }}>
      <PopoverPrimitive.Trigger aria-label="Adicionar propriedade" title="Adicionar propriedade"
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-action-neutral-hover disabled:cursor-not-allowed disabled:opacity-50">
        <Plus className="size-4" aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass, "w-80 p-1.5")}>
        <Input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(""); }}
          maxLength={40} placeholder="Buscar ou criar propriedade" aria-label="Nome da propriedade" />
        {error && <p role="alert" className="px-2 pt-1.5 text-sm text-destructive">{error}</p>}
        <div className="max-h-[min(60svh,25rem)] overflow-y-auto">
          {available.length > 0 && <>
            <p className="px-2 pt-2.5 pb-1 text-xs text-muted-foreground">Disponíveis em outras esteiras</p>
            {available.map(({ field, source, conflict }) => {
              const meta = demoDrPropertyTypeMeta[field.type];
              const origin = demoDrBoardIdentity(source, state.drBoardViews).name;
              const action = properties.some(item => item.id === field.id) ? "Vincular" : "Adicionar";
              return (
                <button key={source + ":" + field.id} type="button" disabled={!!conflict}
                  aria-label={`${action} ${field.name} de ${origin}`}
                  onClick={() => link(source, field)}
                  className={cn(listItemClass, "justify-start gap-2.5 disabled:cursor-default disabled:text-muted-foreground")}>
                  <meta.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{field.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{origin} · {meta.label}</span>
                    {conflict && <span className="text-xs">{conflict}</span>}
                  </span>
                  {!conflict && <span className="text-xs text-muted-foreground">{action}</span>}
                </button>
              );
            })}
            <p className="px-2 py-1 text-xs text-muted-foreground">Nome e opções ficam sincronizados. Os valores são de cada tarefa.</p>
          </>}
          {query && existing.length > 0 && <LocalProperties fields={existing} onChoose={id => { setOpen(false); reveal(id); }} />}
          <p className="px-2 pt-2.5 pb-1 text-xs text-muted-foreground">{full ? "Limite de campos atingido" : "Criar propriedade"}</p>
          {!full && (Object.keys(demoDrPropertyTypeMeta) as DemoDrPropertyType[]).map((type) => {
            const meta = demoDrPropertyTypeMeta[type];
            return (
              <button key={type} type="button" onClick={() => create(type)} className={cn(listItemClass, "justify-start gap-2.5")}>
                <meta.icon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{meta.label}</span>
                  <span className="text-xs text-muted-foreground">{meta.hint}</span>
                </span>
              </button>
            );
          })}
          {!query && existing.length > 0 && <LocalProperties fields={existing} onChoose={id => { setOpen(false); reveal(id); }} />}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Propriedades personalizadas no estilo Notion, abaixo das propriedades do sistema: Tags (várias opções),
 * Categoria (uma opção), Pessoa, URL e Arquivo. Valem para todas as tarefas da demo.
 */
export function DemoDrTagProperties({ readyAds, tags, people, urls, files, onTagsChange, onPeopleChange, onUrlsChange, onFilesChange }: {
  readyAds?: boolean;
  tags: string[];
  people: Record<string, string[]>;
  urls: DemoDrTaskFields["urls"];
  files: DemoDrTaskFields["files"];
  onTagsChange: (next: string[], message: string) => void;
  onPeopleChange: (propertyId: string, next: string[], message: string) => void;
  onUrlsChange: (propertyId: string, next: UrlValue[], message: string) => void;
  onFilesChange: (propertyId: string, next: FileValue[], message: string) => void;
}) {
  const section = useRef<HTMLElement>(null);
  const catalog = useDemoDrTagProperties(readyAds);
  const [expanded, setExpanded] = useState(false);
  const ordered = orderTaskProperties(catalog);
  const primary = ordered.filter(field => !demoDrLegacyProperties.some(old => old.id === field.id && old.name === field.name)
    || field.options.some(option => tags.includes(option.id)) || people[field.id]?.length || urls[field.id]?.length || files[field.id]?.length);
  const properties = expanded || readyAds ? ordered : primary;

  const grid = (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(17rem,45%)),1fr))] gap-x-6 gap-y-0.5">
      {properties.map(property => (
        <div key={property.id} data-field-id={property.id} className="grid min-h-8 min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-start gap-1">
          {readyAds ? <span className="wrap-anywhere px-1.5 py-1.5 text-sm text-muted-foreground">{property.name}</span> : <PropertyName property={property} />}
          {typeOf(property) === "person"
            ? <DemoDrPersonProperty property={property} selected={people[property.id] ?? []}
                onChange={(next, message) => onPeopleChange(property.id, next, message)} />
            : typeOf(property) === "url"
              ? <DemoDrUrlProperty property={property} selected={urls[property.id] ?? []}
                  onChange={(next, message) => onUrlsChange(property.id, next, message)} />
              : typeOf(property) === "file"
                ? <DemoDrFileProperty property={property} selected={files[property.id] ?? []}
                    onChange={(next, message) => onFilesChange(property.id, next, message)} />
                : <DemoDrOptionsProperty property={property} selected={tags} onChange={onTagsChange} />}
        </div>
      ))}
    </div>
  );

  return (
    <section ref={section} aria-labelledby="demo-dr-custom-properties" className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 id="demo-dr-custom-properties" className="px-1.5 text-xs font-medium text-muted-foreground">Personalizadas</h3>
        {!readyAds && <AddProperty properties={catalog} reveal={fieldId => {
          if (!primary.some(field => field.id === fieldId) && demoDrLegacyProperties.some(field => field.id === fieldId)) setExpanded(true);
          requestAnimationFrame(() => {
            const cell = section.current?.querySelector<HTMLElement>(`[data-field-id="${CSS.escape(fieldId)}"]`);
            cell?.scrollIntoView({ block: "nearest" });
            cell?.querySelector<HTMLElement>("button:last-child")?.focus();
          });
        }} />}
      </div>
      {properties.length ? grid : !catalog.length && (
        <p className="px-1.5 text-sm text-muted-foreground">Nenhuma propriedade. Use + para criar Tags, Categoria, Pessoa, URL ou Arquivo.</p>
      )}
      {!readyAds && primary.length < catalog.length && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="cursor-pointer rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {expanded ? "Ocultar campos extras vazios" : "Mostrar outros campos"}
        </button>
      )}
    </section>
  );
}
