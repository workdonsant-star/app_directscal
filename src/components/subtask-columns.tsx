"use client";

import { Popover as BasePopover } from "@base-ui/react/popover";
import { Calendar, Columns3, Flag, UserRound } from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { SectionLabel, VisibilityRow } from "@/components/board-view-controls";
import { propertyTypeMeta } from "@/components/property-picker";
import { Input } from "@/components/ui/input";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const systemColumns = [
  { id: "assignee", name: "Responsável", icon: UserRound },
  { id: "priority", name: "Prioridade", icon: Flag },
  { id: "deadline", name: "Datas", icon: Calendar },
];
const hiddenSchema = z.array(z.string().min(1).max(100)).max(100);
type Field = { id: string; name: string; type: keyof typeof propertyTypeMeta };

function readHidden(key: string): string[] {
  try {
    return hiddenSchema.parse(JSON.parse(localStorage.getItem(key) ?? "[]"));
  } catch {
    return [];
  }
}

export function useSubtaskColumns(scope: string) {
  const key = "symbach:subtask-columns:" + scope;
  const [hidden, setHidden] = useState(() => readHidden(key));
  function save(next: string[]) {
    setHidden(next);
    try {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      // A tabela continua editável quando o navegador bloqueia o armazenamento.
    }
  }
  return { hidden, save };
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function SubtaskColumns({ fields, hidden, save }: {
  fields: Field[];
  hidden: string[];
  save: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const search = normalize(query);
  const custom = fields.map(field => ({ ...field, icon: propertyTypeMeta[field.type].icon }));
  const available = new Set([...systemColumns, ...custom].map(field => field.id));
  const current = hidden.filter(id => available.has(id));
  function rows(columns: typeof systemColumns) {
    return columns.filter(column => normalize(column.name).includes(search)).map(({ id, name, icon: Icon }) => {
      const shown = !current.includes(id);
      return <VisibilityRow key={id} label={name} shown={shown}
        icon={<Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
        onToggle={() => save(shown ? [...current, id] : current.filter(value => value !== id))} />;
    });
  }
  const systemRows = rows(systemColumns);
  const customRows = rows(custom);
  return (
    <Popover onOpenChange={open => { if (!open) setQuery(""); }}>
      <BasePopover.Trigger type="button" aria-label="Colunas das subtarefas" title="Mostrar ou ocultar colunas"
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-action-neutral-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-action-neutral-hover">
        <Columns3 className="size-4" aria-hidden="true" />
      </BasePopover.Trigger>
      <PopoverContent side="bottom" align="end" aria-label="Colunas das subtarefas"
        className={cn(menuSurfaceClass, "w-80 max-w-[calc(100vw-2rem)] gap-1 p-1.5")}>
        <Input autoFocus value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Buscar coluna" aria-label="Buscar coluna" />
        <div className="max-h-[min(50svh,22rem)] overflow-y-auto">
          {systemRows.length > 0 && <><SectionLabel first>Sistema</SectionLabel>{systemRows}</>}
          {customRows.length > 0 && <><SectionLabel first={!systemRows.length}>Personalizadas</SectionLabel>{customRows}</>}
          {!systemRows.length && !customRows.length && <p className="p-2 text-sm text-muted-foreground">Nenhuma coluna encontrada.</p>}
        </div>
        {current.length > 0 && <button type="button" onClick={() => save([])}
          className="cursor-pointer rounded-md px-2 py-1.5 text-left text-sm font-medium hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring">
          Mostrar todas
        </button>}
      </PopoverContent>
    </Popover>
  );
}
