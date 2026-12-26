"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Check, MoreHorizontal } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { PopoverContent, Popover } from "@/components/ui/popover";
import { BoardIcon } from "@/components/board-icon";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";

type Offer = ComponentProps<typeof BoardIcon>["offer"] & {id:string; name:string};

const listItemClass = "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring";

export function TaskOfferPicker<T extends Offer>({value, onChange, className, offers, editor, disabled, required}: {
  value: string | null;
  onChange: (offerId: string | null) => void;
  className?: string;
  offers: readonly T[];
  editor?: (offer:T, back:()=>void) => ReactNode;
  disabled?: boolean;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const current = offers.find(({ id }) => id === value);
  const editingOffer = offers.find(({ id }) => id === editing);

  const label = current?.name ?? (value ? "Oferta indisponível" : "Sem oferta");
  function choose(id: string | null) {
    if (id !== value) onChange(id);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setEditing(null); }}>
      <PopoverPrimitive.Trigger aria-label={`Oferta: ${value ? label : "sem oferta"}`} title="Oferta" className={className} disabled={disabled}>
        {current ? <BoardIcon offer={current} /> : <BoardIcon offer={{ icon: "target", color: "gray" }} />}
        <span className={cn("truncate", !current && "text-muted-foreground")}>{label}</span>
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" className={cn(menuSurfaceClass, "p-1.5", editingOffer ? "w-72" : "w-60")}>
        {editingOffer && editor ? (
          editor(editingOffer, () => setEditing(null))
        ) : (
          <>
            {offers.map((offer) => (
              <div key={offer.id} className="group/offer flex items-center rounded-md hover:bg-action-neutral-hover">
                <button type="button" aria-pressed={offer.id === value} onClick={() => choose(offer.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex min-w-0 items-center gap-2"><BoardIcon offer={offer} /><span className="truncate">{offer.name}</span></span>
                  {offer.id === value && <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                </button>
                {editor && <button type="button" aria-label={`Editar oferta ${offer.name}`} title="Editar oferta" onClick={() => setEditing(offer.id)}
                  className="mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 outline-none group-hover/offer:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </button>}
              </div>
            ))}
            {!required && <button type="button" aria-pressed={value === null} onClick={() => choose(null)}
              className={cn(listItemClass, "text-muted-foreground")}>
              Sem oferta
              {value === null && <Check className="size-4 shrink-0" aria-hidden="true" />}
            </button>}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
