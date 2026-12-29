"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { EllipsisVertical, Plus, SquarePen, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const rowClass = "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring";
const triggerClass = "relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 text-sm font-medium whitespace-nowrap text-foreground/60 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:text-foreground dark:text-muted-foreground dark:hover:text-foreground [&_svg]:size-4 [&_svg]:shrink-0";

type ViewTab = { id: string; name: string; layout: "lista" | "kanban" };

export function ViewTabActions<T extends ViewTab>({ tabs, target, className, onSelect, save, preferredId, readyAds }: {
  tabs: T[];
  target?: T;
  className?: string;
  onSelect: (id: string, announcement: string) => void;
  save: (change: { tabs: (T | ViewTab)[]; preferredTab?: string }) => void;
  preferredId?: string;
  readyAds?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"actions" | "name" | "delete">("actions");
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const duplicate = [...tabs.filter(tab => tab.id !== target?.id).map(tab => tab.name), "Arquivadas", "Ads prontos"].some(
    label => label.toLocaleLowerCase("pt-BR") === trimmed.toLocaleLowerCase("pt-BR"),
  );
  const favorite = target?.id === preferredId;
  const label = target ? `Opções de ${target.name}` : "Nova visualização";

  return (
    <Popover open={open} onOpenChange={next => {
      setOpen(next);
      if (next) {
        setPanel(target ? "actions" : "name");
        setName(target?.name ?? "");
      }
    }}>
      <PopoverPrimitive.Trigger aria-label={label} title={label} className={target
        ? "absolute inset-y-0 right-0 flex w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        : cn(triggerClass, className)}>
        {target ? <EllipsisVertical className="size-4" aria-hidden="true" /> : <Plus aria-hidden="true" />}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, panel === "actions" ? "w-56 p-1" : "w-72 p-3")}>
        {target && panel === "actions" ? <>
          <button type="button" className={rowClass} onClick={() => {
            save({ tabs, preferredTab: favorite ? undefined : target.id });
            onSelect(target.id, favorite ? "Preferência removida." : `${target.name} definida como favorita.`);
            setOpen(false);
          }}>
            <Star className="size-4" fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
            {favorite ? "Remover dos favoritos" : "Favoritar"}
          </button>
          {target.id !== "todas" && <>
            <button type="button" className={rowClass} onClick={() => setPanel("name")}>
              <SquarePen className="size-4" aria-hidden="true" />Renomear
            </button>
            <button type="button" className={cn(rowClass, "text-destructive")} onClick={() => setPanel("delete")}>
              <Trash2 className="size-4" aria-hidden="true" />Excluir
            </button>
          </>}
        </> : target && panel === "delete" ? (
          <div className="grid gap-3 text-sm">
            <p className="wrap-anywhere font-medium">Excluir a visualização “{target.name}”?</p>
            <p className="text-muted-foreground">Todas as tarefas serão mantidas.</p>
            <div className="flex justify-end gap-2">
              <Button autoFocus size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button size="sm" variant="destructive" onClick={() => {
                save({ tabs: tabs.filter(tab => tab.id !== target.id), preferredTab: favorite ? undefined : preferredId });
                onSelect("todas", "Visualização excluída.");
                setOpen(false);
              }}>Excluir visualização</Button>
            </div>
          </div>
        ) : (
          <form className="grid gap-3" onSubmit={event => {
            event.preventDefault();
            if (!trimmed || duplicate) return;
            const entry: ViewTab = target ? { ...target, name: trimmed }
              : { id: crypto.randomUUID(), name: trimmed, layout: readyAds ? "lista" : "kanban" };
            save({ tabs: target ? tabs.map(tab => tab.id === target.id ? entry : tab) : [...tabs, entry] });
            onSelect(entry.id, target ? `Visualização renomeada para ${trimmed}.` : `Visualização ${trimmed} criada.`);
            setOpen(false);
          }}>
            <label className="grid gap-2 text-sm font-medium">
              Nome da visualização
              <Input autoFocus value={name} maxLength={60} placeholder="Ex. Revisão semanal"
                onChange={event => setName(event.target.value)} aria-invalid={duplicate} />
            </label>
            {duplicate && <p role="alert" className="text-sm text-destructive">Esse nome já está em uso.</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" size="sm" disabled={!trimmed || duplicate}>{target ? "Salvar" : "Criar visualização"}</Button>
            </div>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}
