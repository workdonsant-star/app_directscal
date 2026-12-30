"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Check, CircleDot, Link2, Paperclip, Plus, Tags, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PopoverContent, Popover } from "@/components/ui/popover";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";

export const propertyTypeMeta = {
  tags: { label: "Tags", hint: "Várias opções por tarefa", icon: Tags },
  category: { label: "Categoria", hint: "Uma opção por tarefa", icon: CircleDot },
  person: { label: "Pessoa", hint: "Pessoas da equipe", icon: Users },
  url: { label: "URL", hint: "Links de documentos e páginas", icon: Link2 },
  file: { label: "Arquivo", hint: "Arquivos anexados à tarefa", icon: Paperclip },
};

type PropertyType = keyof typeof propertyTypeMeta;
type Property = { id: string; name: string; type: PropertyType };
const listItemClass = "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring";

function LocalProperties({ fields, onChoose }: { fields: Property[]; onChoose: (id: string) => void }) {
  return <>
    <p className="px-2 pt-2.5 pb-1 text-xs text-muted-foreground">Nesta esteira</p>
    {fields.map(field => {
      const { icon: Icon } = propertyTypeMeta[field.type];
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

export function PropertyPicker({
  open, onOpenChange, name, onNameChange, maxLength, error, full, disabled, available, existing, create, onChoose, finalFocus,
}: {
  finalFocus?: () => HTMLElement | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (name: string) => void;
  maxLength: number;
  error: string;
  full: boolean;
  disabled?: boolean;
  available: {
    key: string; field: Property; source: string; conflict?: string | null;
    action: string; link: () => void;
  }[];
  existing: Property[];
  create: (type: PropertyType) => void;
  onChoose: (id: string) => void;
}) {
  const query = name.trim();
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Trigger disabled={disabled && !open} aria-label="Adicionar propriedade" title="Adicionar propriedade"
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-action-neutral-hover disabled:cursor-not-allowed disabled:opacity-50">
        <Plus className="size-4" aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="end" finalFocus={finalFocus} className={cn(menuSurfaceClass, "w-80 p-1.5")}>
        <Input autoFocus readOnly={disabled} value={name} onChange={(event) => onNameChange(event.target.value)}
          maxLength={maxLength} placeholder="Buscar ou criar propriedade" aria-label="Nome da propriedade" />
        {error && <p role="alert" className="px-2 pt-1.5 text-sm text-destructive">{error}</p>}
        <div className="max-h-[min(60svh,25rem)] overflow-y-auto">
          {available.length > 0 && <>
            <p className="px-2 pt-2.5 pb-1 text-xs text-muted-foreground">Disponíveis em outras esteiras</p>
            {available.map(({ key, field, source, conflict, action, link }) => {
              const meta = propertyTypeMeta[field.type];
              return (
                <button key={key} type="button" disabled={disabled || !!conflict || (full && action === "Adicionar")}
                  aria-label={`${action} ${field.name} de ${source}`}
                  onClick={link}
                  className={cn(listItemClass, "justify-start gap-2.5 disabled:cursor-default disabled:text-muted-foreground")}>
                  <meta.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{field.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{source} · {meta.label}</span>
                    {conflict && <span className="text-xs">{conflict}</span>}
                  </span>
                  {!conflict && <span className="text-xs text-muted-foreground">{action}</span>}
                </button>
              );
            })}
            <p className="px-2 py-1 text-xs text-muted-foreground">Nome e opções ficam sincronizados. Os valores são de cada tarefa.</p>
          </>}
          {query && existing.length > 0 && <LocalProperties fields={existing} onChoose={onChoose} />}
          <p className="px-2 pt-2.5 pb-1 text-xs text-muted-foreground">{full ? "Limite de campos atingido" : "Criar propriedade"}</p>
          {!full && (Object.keys(propertyTypeMeta) as PropertyType[]).map((type) => {
            const meta = propertyTypeMeta[type];
            return (
              <button key={type} type="button" disabled={disabled} onClick={() => create(type)} className={cn(listItemClass, "justify-start gap-2.5")}>
                <meta.icon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{meta.label}</span>
                  <span className="text-xs text-muted-foreground">{meta.hint}</span>
                </span>
              </button>
            );
          })}
          {!query && existing.length > 0 && <LocalProperties fields={existing} onChoose={onChoose} />}
        </div>
      </PopoverContent>
    </Popover>
  );
}
