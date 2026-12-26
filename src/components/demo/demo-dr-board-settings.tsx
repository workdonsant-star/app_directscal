"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import {
  Calendar, ChevronRight, CircleDot, Columns3, Link2, List, ListFilter, Settings2, Tags, Target, UserRound,
  type LucideIcon,
} from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";

import { adColumns } from "@/lib/ad-performance";
import { ViewTabActions } from "../view-tab-actions";
import { BoardSort, Option, SectionLabel, VisibilityRow, rowClass, triggerClass } from "@/components/board-view-controls";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import {
  type DemoDrBoardPreferences, type DemoDrBoardTab, demoDrDefaultBoardView, demoDrBoardFields, demoDrSortLabels, type DemoDrBoardField, type DemoDrBoardScope, type DemoDrBoardView, type DemoDrTagProperty,
} from "@/lib/data/demo/demo-dr-operations";
import { getDemoDrBoardView, type DemoState } from "@/lib/data/demo/demo-state";
import { cn } from "@/lib/utils";
import { DemoDrPriorityIcon } from "./demo-dr-priority";
import { demoDrPropertyTypeMeta, useDemoDrTagProperties } from "./demo-dr-tag-properties";
import { useDemoDrOffers } from "./demo-dr-offer-picker";
import { DemoDrStatusPanel } from "./demo-dr-status-panel";
import { useDemoDrStatuses } from "./demo-dr-statuses";
import { updateDemo, useDemo } from "./demo-store";

export const demoDrBoardFieldMeta: Record<DemoDrBoardField, { label: string; icon: LucideIcon }> = {
  owner: { label: "Responsável", icon: UserRound },
  offer: { label: "Oferta", icon: Target },
  priority: { label: "Prioridade", icon: Settings2 },
  dates: { label: "Datas", icon: Calendar },
  tags: { label: "Propriedades personalizadas", icon: Tags }, // legado: substituído pela lista por propriedade
};

export const demoDrSystemFields = demoDrBoardFields.filter((field) => field !== "tags");

/** Propriedades personalizadas visíveis na visualização. Sem escolha salva, segue o antigo interruptor único. */
export function visibleDemoDrCustomIds(view: DemoDrBoardView, properties: DemoDrTagProperty[]) {
  const ids = properties.map(({ id }) => id);
  if (view.customVisible) return ids.filter((id) => view.customVisible?.includes(id));
  return view.visible.includes("tags") ? ids : [];
}

const BoardScope = createContext<DemoDrBoardScope>("copywriting");

const ReadyAds = createContext(false);
const TabSelection = createContext<{ scope?: DemoDrBoardScope; id?: string; select: (id: string) => void }>({ select: () => {} });

export function DemoDrBoardViewProvider({ scope, children, readyAds = false }: { scope: DemoDrBoardScope; children: ReactNode; readyAds?: boolean }) {
  const parent = useContext(TabSelection);
  const [id, select] = useState<string>();
  return (
    <BoardScope.Provider value={scope}>
      <TabSelection.Provider value={parent.scope === scope ? parent : { scope, id, select }}>
        <ReadyAds.Provider value={readyAds}>{children}</ReadyAds.Provider>
      </TabSelection.Provider>
    </BoardScope.Provider>
  );
}

export function saveDemoDrBoardView(scope: DemoDrBoardScope, change: Partial<DemoDrBoardView>) {
  updateDemo((current) => ({
    ...current,
    drBoardViews: { ...current.drBoardViews, [scope]: { ...getDemoDrBoardView(current, scope), ...change } },
  }));
}

export function useDemoDrBoardScope() {
  return useContext(BoardScope);
}

function readyAdsBoard(state: DemoState): DemoDrBoardView {
  return { ...demoDrDefaultBoardView, ...state.drReadyAdsView };
}

export function withBoardPreferences(state: DemoState, scope: DemoDrBoardScope, id: string, change: Partial<DemoDrBoardPreferences>, readyAds = false) {
  const board = readyAds ? readyAdsBoard(state) : getDemoDrBoardView(state, scope);
  const next = id === "todas" ? { ...board, ...change }
    : id === "arquivadas" ? { ...board, archivedPreferences: { ...(board.archivedPreferences ?? demoDrDefaultBoardView), ...change } }
    : { ...board, tabs: board.tabs?.map(tab => tab.id === id
      ? { ...tab, preferences: { ...(tab.preferences ?? demoDrDefaultBoardView), ...change } } : tab) };
  if (readyAds) return { ...state, drReadyAdsView: next };
  return { ...state, drBoardViews: { ...state.drBoardViews, [scope]: next } };
}

export function useDemoDrBoardView() {
  const scope = useDemoDrBoardScope();
  const { state } = useDemo();
  const readyAds = useContext(ReadyAds);
  const selection = useContext(TabSelection);
  const board = readyAds ? readyAdsBoard(state) : getDemoDrBoardView(state, scope);
  const preferredId = board.preferredTab === "lista" || board.preferredTab === "kanban" ? "todas" : board.preferredTab;
  const selected = selection.id ?? preferredId;
  const active = board.tabs?.find(entry => entry.id === selected);
  const tab = selected === "arquivadas" ? selected : active?.id ?? "todas";
  const view = tab === "todas" ? board
    : (tab === "arquivadas" ? board.archivedPreferences : active?.preferences) ?? demoDrDefaultBoardView;

  function save(change: Partial<DemoDrBoardPreferences>) {
    updateDemo(current => withBoardPreferences(current, scope, tab, change, readyAds));
  }

  function saveBoard(change: Partial<DemoDrBoardView>) {
    if (!readyAds) return saveDemoDrBoardView(scope, change);
    updateDemo(current => ({ ...current, drReadyAdsView: { ...current.drReadyAdsView, ...change } }));
  }

  return { scope, view, readyAds, save, board, tab, setTab: selection.select, preferredId, saveBoard };
}

function useBoardProperties() {
  // Na visão consolidada, a mesma propriedade em várias esteiras vira uma opção só (ID sem o prefixo da esteira).
  const { readyAds } = useDemoDrBoardView();
  return useDemoDrTagProperties(readyAds)
    .map((property) => ({ ...property, id: property.id.split(":").pop()!, name: property.name.split(" · ")[0] }))
    .filter((property, index, list) => list.findIndex(({ id }) => id === property.id) === index);
}

export function nextTaskSort(field: string, current?: DemoDrBoardView["sort"]): DemoDrBoardView["sort"] {
  if (current?.field === field) return { field, direction: current.direction === "asc" ? "desc" : "asc" };
  return { field, direction: field === "createdAt" || field === "priority" ? "desc" : "asc" };
}

export function DemoDrBoardSort({ className }: { className?: string }) {
  const { scope, view, save, readyAds } = useDemoDrBoardView();
  const properties = useBoardProperties();
  const choices = [
    { value: "default", label: "Ordem padrão" },
    ...Object.entries(demoDrSortLabels).filter(([key]) => key !== "pipeline" || scope === "all")
      .filter(([key]) => !readyAds || (key !== "startOn" && key !== "dueOn"))
      .map(([value, label]) => ({ value, label: readyAds && value === "createdAt" ? "Data de chegada" : label })),
    ...(readyAds ? adColumns.map(({ id, label }) => ({ value: id, label })) : []),
    ...properties.map(({ id, name }) => ({ value: `prop:${id}`, label: name })),
  ];
  const sort = choices.some(({ value }) => value === view.sort?.field) ? view.sort : undefined;
  return <BoardSort choices={choices} sort={sort} className={className}
    onChange={(field,direction)=>save({sort:field ? direction ? {field,direction} : nextTaskSort(field) : undefined})} />;
}

/** Filtros por oferta e responsável por visualização e agrupamento da Lista. Só o ícone; um ponto indica filtro ativo. */
export function DemoDrBoardFilter({ owners, offerId, onOfferChange, className }: {
  owners: string[];
  offerId: string;
  onOfferChange: (offerId: string) => void;
  className?: string;
}) {
  const { view, save } = useDemoDrBoardView();
  const offers = useDemoDrOffers();
  const offerName = offers.find(({ id }) => id === offerId)?.name;
  const owner = owners.includes(view.owner) ? view.owner : "";
  const active = [offerName, owner].filter(Boolean);
  const groupable = useBoardProperties().filter(({ type }) => type === "tags" || type === "category");
  const highlighted = active.length > 0;
  return (
    <Popover>
      <PopoverPrimitive.Trigger aria-label={active.length ? `Filtrar e agrupar: ${active.join(", ")}` : "Filtrar e agrupar"} title="Filtrar e agrupar"
        className={cn(triggerClass, highlighted && "text-foreground dark:text-foreground", className)}>
        <ListFilter aria-hidden="true" />
        {highlighted && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" aria-hidden="true" />}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass, "max-h-[min(70svh,36rem)] w-64 overflow-y-auto p-1.5")}>
        <SectionLabel first>Oferta</SectionLabel>
        <Option selected={!offerName} onSelect={() => onOfferChange("")}>Todas as ofertas</Option>
        {offers.map((offer) => (
          <Option key={offer.id} selected={offer.id === offerId} onSelect={() => onOfferChange(offer.id)}>
            <span className="truncate">{offer.name}</span>
          </Option>
        ))}
        <SectionLabel>Responsável</SectionLabel>
        <Option selected={!owner} onSelect={() => save({ owner: "" })}>Todos os responsáveis</Option>
        {owners.map((entry) => (
          <Option key={entry} selected={entry === owner} onSelect={() => save({ owner: entry })}>
            <span className="truncate">{entry}</span>
          </Option>
        ))}
        {/* Agrupamento só da Lista; o Kanban já agrupa por status nas colunas. */}
        <SectionLabel>Agrupar a lista por</SectionLabel>
        <Option selected={!view.listGroup} onSelect={() => save({ listGroup: undefined })}>Sem agrupamento</Option>
        <Option selected={view.listGroup === "status"} onSelect={() => save({ listGroup: "status" })}>
          <CircleDot className="size-4 text-muted-foreground" aria-hidden="true" />Status
        </Option>
        <Option selected={view.listGroup === "offer"} onSelect={() => save({ listGroup: "offer" })}>
          <Target className="size-4 text-muted-foreground" aria-hidden="true" />Oferta
        </Option>
        {groupable.map((property) => {
          const Icon = demoDrPropertyTypeMeta[property.type].icon;
          const value = `prop:${property.id}`;
          return (
            <Option key={property.id} selected={view.listGroup === value} onSelect={() => save({ listGroup: value })}>
              <Icon className="size-4 text-muted-foreground" aria-hidden="true" /><span className="truncate">{property.name}</span>
            </Option>
          );
        })}
        {active.length > 0 && (
          <button type="button" className={cn(rowClass, "mt-2 text-muted-foreground")}
            onClick={() => { onOfferChange(""); save({ owner: "" }); }}>
            Limpar filtros
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function BoardTabActions({ tabs, target, className, onSelect }: {
  tabs: DemoDrBoardTab[];
  target?: DemoDrBoardTab;
  className?: string;
  onSelect: (id: string, announcement: string) => void;
}) {
  const { saveBoard: save, preferredId, readyAds } = useDemoDrBoardView();
  return <ViewTabActions {...{ tabs, target, className, onSelect, save, preferredId, readyAds }} />;
}

export function DemoDrBoardSettings({ className, layout, onLayout, properties, visibleIds, onToggleCustom }: {
  properties: (Pick<DemoDrTagProperty, "id" | "name" | "type"> & { ids: string[] })[];
  visibleIds: ReadonlySet<string>;
  onToggleCustom: (ids: string[]) => void;
  className?: string;
  layout?: DemoDrBoardTab["layout"];
  onLayout: (layout: DemoDrBoardTab["layout"]) => void;
}) {
  const { scope, view, save, readyAds } = useDemoDrBoardView();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"main" | "status">("main");

  const statuses = useDemoDrStatuses(scope);

  function toggle(field: DemoDrBoardField) {
    const visible = view.visible.includes(field)
      ? view.visible.filter((entry) => entry !== field)
      : demoDrBoardFields.filter((entry) => entry === field || view.visible.includes(entry));
    save({ visible });
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setPanel("main"); }}>
      {/* Mesma geometria das abas do seletor (32px, raio de 6px), para alinhar com Kanban e Lista. */}
      <PopoverPrimitive.Trigger aria-label="Configurações da visualização" title="Configurações" className={cn(triggerClass, className)}>
        <Settings2 aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      {/* Um painel só, como o menu de visão do Notion: o que aparece nos cartões e os filtros. */}
      <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass, "max-h-[min(70svh,36rem)] w-72 overflow-y-auto p-1.5")}>
        {panel === "status" ? (
          <DemoDrStatusPanel colorColumns={!!view.colorColumns}
            onColorColumnsChange={(colorColumns) => save({ colorColumns })} onBack={() => setPanel("main")} />
        ) : (<>
        {layout && <>
          <SectionLabel first>Formato da visualização</SectionLabel>
          <Option selected={layout === "kanban"} onSelect={() => onLayout("kanban")}>
            <Columns3 className="size-4 text-muted-foreground" aria-hidden="true" />Kanban
          </Option>
          <Option selected={layout === "lista"} onSelect={() => onLayout("lista")}>
            <List className="size-4 text-muted-foreground" aria-hidden="true" />Lista
          </Option>
        </>}
        <SectionLabel first={!layout}>Sistema</SectionLabel>
        {demoDrSystemFields.map((field) => {
          const { label, icon: Icon } = demoDrBoardFieldMeta[field];
          return (
            <VisibilityRow key={field} label={readyAds && field === "dates" ? "Data de chegada" : label} shown={view.visible.includes(field)} onToggle={() => toggle(field)}
              icon={field === "priority"
                ? <DemoDrPriorityIcon priority="Normal" className="mx-px text-muted-foreground" />
                : <Icon className="size-4 text-muted-foreground" aria-hidden="true" />} />
          );
        })}
        {readyAds && <VisibilityRow label="URL" shown={!view.hideAdUrl} onToggle={() => save({ hideAdUrl: !view.hideAdUrl })}
          icon={<Link2 className="size-4 text-muted-foreground" aria-hidden="true" />} />}
        {/* Toda propriedade personalizada criada na tarefa aparece aqui, com o ícone do tipo. */}
        <SectionLabel>Personalizadas</SectionLabel>
        {properties.map((property) => {
          const Icon = demoDrPropertyTypeMeta[property.type].icon;
          return (
            <VisibilityRow key={property.id} label={property.name} shown={property.ids.every(id => visibleIds.has(id))}
              onToggle={() => onToggleCustom(property.ids)}
              icon={<Icon className="size-4 text-muted-foreground" aria-hidden="true" />} />
          );
        })}
        {!properties.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nenhuma propriedade personalizada.</p>}
        {/* Status abre o painel dos grupos: cores, visibilidade, ordem e a coloração das colunas. */}
        {scope !== "all" && <>
        <SectionLabel>Colunas</SectionLabel>
        <button type="button" className={rowClass} onClick={() => setPanel("status")}>
          <CircleDot className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Status</span>
          <span className="text-xs text-muted-foreground tabular-nums">{statuses.available.length}</span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </button>
        </>}
        </>)}
      </PopoverContent>
    </Popover>
  );
}
