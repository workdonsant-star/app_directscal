"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Check, Ellipsis, EyeOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import {
  demoDrCustomStatusesSchema, demoDrStatusDefaultColors, demoDrStatuses, demoDrStatusEditsSchema, demoDrTagColors,
  demoDrAllTasks, demoDrPipelineIds, type DemoDrBoardScope, type DemoDrBaseStatus, type DemoDrStatus, type DemoDrTagColor,
} from "@/lib/data/demo/demo-dr-operations";
import { demoDrPipelineSettings, type DemoState, type DemoDrPipelineSettings } from "@/lib/data/demo/demo-state";
import { cn } from "@/lib/utils";
import { useDemoDrBoardScope, useDemoDrBoardView } from "./demo-dr-board-settings";
import { demoDrTagToneClass } from "./demo-dr-tag-properties";
import tagStyles from "./demo-dr-task-dialog.module.css";
import { updateDemo, useDemo } from "./demo-store";

export type DemoDrStatusView = {
  id: DemoDrStatus;
  name: string;
  color: DemoDrTagColor;
  hidden: boolean;
  deleted: boolean;
  custom: boolean;
};

// A fazer e Concluída são o começo e o fim do fluxo: renomeiam e mudam de cor, mas não saem.
const anchors: DemoDrStatus[] = ["A fazer", "Concluída"];
const colorLabel: Record<DemoDrTagColor, string> = {
  gray: "Cinza", blue: "Azul", purple: "Roxo", teal: "Verde", orange: "Laranja", red: "Vermelho",
};
// Cor sólida do marcador de status (a coluna usa um tom leve da mesma cor).
export const demoDrStatusDotClass: Record<DemoDrTagColor, string> = {
  gray: "text-muted-foreground", blue: "text-[var(--palette-blue-200)]", purple: "text-[var(--palette-purple-200)]",
  teal: "text-[var(--palette-teal-200)]", orange: "text-[var(--palette-orange-200)]", red: "text-[var(--palette-red-200)]",
};

export { demoDrOfferChartClass } from "../offer-chart-colors";

const isBase = (id: DemoDrStatus): id is DemoDrBaseStatus => (demoDrStatuses as readonly string[]).includes(id);

/** Ordem padrão: status fixos, com os criados antes de Concluída; a ordem salva sobrepõe. */
function orderedIds(state: DemoDrPipelineSettings): DemoDrStatus[] {
  const customs = (state.drCustomStatuses ?? []).map(({ id }) => id);
  const fallback: DemoDrStatus[] = [...demoDrStatuses.slice(0, -1), ...customs, "Concluída"];
  const saved = (state.drStatusOrder ?? []).filter((id) => fallback.includes(id));
  return [...saved, ...fallback.filter((id) => !saved.includes(id))];
}

export function demoDrStatusViews(state: DemoDrPipelineSettings): DemoDrStatusView[] {
  return orderedIds(state).map((id) => {
    if (isBase(id)) {
      const edit = state.drStatusEdits?.[id];
      return {
        id, name: edit?.name ?? id, color: edit?.color ?? demoDrStatusDefaultColors[id],
        hidden: !!edit?.hidden, deleted: !!edit?.deleted, custom: false,
      };
    }
    const custom = state.drCustomStatuses!.find((entry) => entry.id === id)!;
    return { id, name: custom.name, color: custom.color, hidden: !!custom.hidden, deleted: false, custom: true };
  });
}

/** Status do quadro com nome, cor e ordem editados; inclui ocultos e excluídos para quem precisar restaurar. */
export function useDemoDrStatuses(pipeline?: DemoDrBoardScope) {
  const board = useDemoDrBoardScope();
  const { view: preferences, save, readyAds } = useDemoDrBoardView();
  const scope = readyAds ? "trafego" : pipeline ?? board;
  const { state } = useDemo();
  const base = scope === "all"
    ? [...demoDrStatusViews({}), ...demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).flatMap((id) =>
        demoDrStatusViews(demoDrPipelineSettings(state, id)).filter((entry) => entry.custom))]
        .filter((entry, index, entries) => entries.findIndex(({ id }) => id === entry.id) === index)
    : demoDrStatusViews(demoDrPipelineSettings(state, scope));
  const order = readyAds || scope === board ? preferences.statusOrder ?? [] : [];
  const all = base.map(status => ({
    ...status, ...(scope === board ? preferences.statusDisplay?.[status.id] : undefined),
  }));
  if (order.length) {
    const position = (id: DemoDrStatus) => order.includes(id) ? order.indexOf(id) : order.length;
    all.sort((a, b) => position(a.id) - position(b.id));
  }
  const view = (id: DemoDrStatus) => all.find((entry) => entry.id === id);
  return {
    display(id: DemoDrStatus, change: Partial<Pick<DemoDrStatusView, "hidden" | "color">>) {
      const current = preferences.statusDisplay;
      save({ statusDisplay: { ...current, [id]: { ...current?.[id], ...change } } });
    },
    move(id: DemoDrStatus, target: DemoDrStatus) {
      const next = all.map(status => status.id);
      const from = next.indexOf(id);
      const to = next.indexOf(target);
      if (from < 0 || to < 0 || from === to) return;
      next.splice(from, 1);
      next.splice(to, 0, id);
      save({ statusOrder: next });
    },
    all, available: all.filter(({ deleted }) => !deleted),
    name: (id: DemoDrStatus) => view(id)?.name ?? id,
    color: (id: DemoDrStatus): DemoDrTagColor => view(id)?.color ?? "gray",
  };
}

function updateStatusSettings(scope: DemoDrBoardScope,
  change: (settings: DemoDrPipelineSettings) => DemoDrPipelineSettings,
  updateTasks?: (state: DemoState) => DemoState["drTaskStatuses"],
) {
  if (scope === "all") return;
  updateDemo((current) => ({
    ...current,
    drPipelineSettings: {
      ...current.drPipelineSettings,
      [scope]: change(demoDrPipelineSettings(current, scope)),
    },
    drTaskStatuses: updateTasks ? updateTasks(current) : current.drTaskStatuses,
  }));
}

function editStatus(scope: DemoDrBoardScope, id: DemoDrStatus, change: Partial<Pick<DemoDrStatusView, "name" | "color" | "hidden" | "deleted">>) {
  updateStatusSettings(scope, (current) => {
    if (!isBase(id)) {
      const next = (current.drCustomStatuses ?? []).map((entry) => entry.id === id
        ? { ...entry, ...(change.name ? { name: change.name } : {}), ...(change.color ? { color: change.color } : {}), ...(change.hidden !== undefined ? { hidden: change.hidden } : {}) }
        : entry);
      const parsed = demoDrCustomStatusesSchema.safeParse(next);
      return parsed.success ? { ...current, drCustomStatuses: parsed.data } : current;
    }
    const next = { ...current.drStatusEdits, [id]: { ...current.drStatusEdits?.[id], ...change } };
    const parsed = demoDrStatusEditsSchema.safeParse(next);
    return parsed.success ? { ...current, drStatusEdits: parsed.data } : current;
  });
}

export function restoreDemoDrStatus(scope: DemoDrBoardScope, id: DemoDrStatus) {
  editStatus(scope, id, { hidden: false, deleted: false });
}

/** Cria um status no fim do fluxo, antes de Concluída, com a próxima cor da paleta. */
export function createDemoDrStatus(scope: DemoDrBoardScope, name: string) {
  const clean = name.trim().slice(0, 30);
  if (!clean) return;
  updateStatusSettings(scope, (current) => {
    const customs = current.drCustomStatuses ?? [];
    const color = demoDrTagColors[(customs.length + 1) % demoDrTagColors.length];
    const id = `st-${crypto.randomUUID().slice(0, 8)}` as const;
    const order = orderedIds(current);
    const end = order.indexOf("Concluída");
    const nextOrder = [...order.slice(0, end), id, ...order.slice(end)];
    const parsed = demoDrCustomStatusesSchema.safeParse([...customs, { id, name: clean, color }]);
    return parsed.success ? { ...current, drCustomStatuses: parsed.data, drStatusOrder: nextOrder } : current;
  });
}

// Excluir manda as tarefas e subtarefas da coluna para A fazer. Status fixo fica restaurável em
// Configurações; status criado sai da lista.
function deleteStatus(scope: DemoDrBoardScope, id: DemoDrStatus) {
  updateStatusSettings(scope, (current) => isBase(id)
    ? { ...current, drStatusEdits: { ...current.drStatusEdits, [id]: { ...current.drStatusEdits?.[id], deleted: true } } }
    : {
        ...current,
        drCustomStatuses: (current.drCustomStatuses ?? []).filter((entry) => entry.id !== id),
        drStatusOrder: current.drStatusOrder?.filter((entry) => entry !== id),
      }, (current) => {
    const statuses = { ...current.drTaskStatuses };
    for (const task of demoDrAllTasks(current.drCreatedTasks, current.drDeletedTaskIds)) {
      if (task.pipeline === scope && (statuses[task.id] ?? task.status) === id) statuses[task.id] = "A fazer";
    }
    const taskIds = new Set(demoDrAllTasks(current.drCreatedTasks, current.drDeletedTaskIds).filter((task) => task.pipeline === scope).map(({ id }) => id));
    for (const [key, value] of Object.entries(statuses)) {
      if (value === id && taskIds.has(key.split("~")[0])) statuses[key] = "A fazer";
    }
    return statuses;
  });
}

/** Nome do grupo, sempre texto solto: a cor escolhida pinta a coluna, não o nome. */
export function DemoDrStatusLabel({ status, className }: { status: DemoDrStatusView; className?: string }) {
  return <span className={cn("font-medium", className)}>{status.name}</span>;
}

const itemClass = "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent";

/** Três pontos da coluna, no padrão do menu de grupo do Notion: nome, ocultar, excluir e cores. */
export function DemoDrColumnMenu({ status }: { status: DemoDrStatusView }) {
  const scope = useDemoDrBoardScope();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(status.name);
  const { display } = useDemoDrStatuses();
  const anchor = anchors.includes(status.id);

  function commitName() {
    const next = name.trim();
    if (!next || next === status.name) { setName(status.name); return; }
    editStatus(scope, status.id, { name: next.slice(0, 30) });
  }

  return (
    <Popover open={open} onOpenChange={(next) => { if (!next) commitName(); else setName(status.name); setOpen(next); }}>
      <PopoverPrimitive.Trigger aria-label={`Editar a coluna ${status.name}`} title="Editar coluna"
        className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground">
        <Ellipsis className="size-4" aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="start" className={cn(menuSurfaceClass, "w-60 p-1.5")}>
        <Input value={name} maxLength={30} aria-label="Nome do status"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); commitName(); setOpen(false); }
            if (event.key === "Escape") { setName(status.name); }
          }} />
        <div className="pt-1.5">
          <button type="button" className={itemClass} onClick={() => { display(status.id, { hidden: true }); setOpen(false); }}>
            <EyeOff className="size-4 text-muted-foreground" aria-hidden="true" />Ocultar coluna
          </button>
          <button type="button" className={itemClass} disabled={anchor}
            title={anchor ? "O primeiro e o último status do fluxo não podem ser excluídos." : undefined}
            onClick={() => { deleteStatus(scope, status.id); setOpen(false); }}>
            <Trash2 className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="flex flex-col">
              <span>Excluir status</span>
              {!anchor && <span className="text-xs text-muted-foreground">Afeta todas as esteiras. As tarefas desse status voltam para A fazer.</span>}
            </span>
          </button>
        </div>
        <p className="mt-1.5 px-2 pt-2.5 pb-1 text-xs font-medium text-muted-foreground rule-fade-t">Cores</p>
        <DemoDrStatusColorOptions status={status} />
      </PopoverContent>
    </Popover>
  );
}

/** Última coluna do quadro: + abre um campo para nomear o novo status (Enter cria, Esc cancela). */
export function DemoDrNewStatusColumn({ className }: { className?: string }) {
  const scope = useDemoDrBoardScope();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  if (!adding) return (
    <button type="button" onClick={() => setAdding(true)}
      className={cn("inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-md px-2 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <Plus className="size-4" aria-hidden="true" />Novo status
    </button>
  );
  return (
    <form className={cn("w-40 shrink-0 self-start", className)}
      onSubmit={(event) => { event.preventDefault(); createDemoDrStatus(scope, name); setName(""); setAdding(false); }}>
      <Input autoFocus value={name} maxLength={30} placeholder="Nome do status" aria-label="Nome do novo status"
        onChange={(event) => setName(event.target.value)}
        onBlur={() => { if (!name.trim()) setAdding(false); }}
        onKeyDown={(event) => { if (event.key === "Escape") { setName(""); setAdding(false); } }} />
    </form>
  );
}

/** Etiqueta de status no padrão dos grupos do Notion: balão no tom da cor, com a bolinha sólida. */
export function DemoDrStatusPill({ name, color, className }: { name: string; color: DemoDrTagColor; className?: string }) {
  return (
    <span className={cn(tagStyles.tag, demoDrTagToneClass[color], "min-w-0 gap-1.5 text-sm", className)}>
      <span className={cn("size-2 shrink-0 rounded-full bg-current", demoDrStatusDotClass[color])} aria-hidden="true" />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Cores de um status, cada uma como o balão que o status vai assumir. */
export function DemoDrStatusColorOptions({ status }: { status: DemoDrStatusView }) {
  const { display } = useDemoDrStatuses();
  return (
    <div className="space-y-0.5">
      {demoDrTagColors.map((color) => (
        <button key={color} type="button" className={itemClass} aria-pressed={status.color === color}
          onClick={() => display(status.id, { color })}>
          <DemoDrStatusPill name={colorLabel[color]} color={color} />
          {status.color === color && <Check className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
