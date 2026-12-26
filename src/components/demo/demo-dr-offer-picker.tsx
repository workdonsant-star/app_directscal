"use client";

import { TaskOfferPicker } from "@/components/task-offer-picker";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { BoardIcon as DemoDrOfferIcon, BoardIconPicker as DemoDrIconPicker } from "@/components/board-icon";
import {
  resolveDemoDrOffers, type DemoDrOfferView,
} from "@/lib/data/demo/demo-dr-operations";
import { updateDemo, useDemo } from "./demo-store";

export { DemoDrOfferIcon, DemoDrIconPicker };

export function useDemoDrOffers() {
  const { state } = useDemo();
  return resolveDemoDrOffers(state.drOfferEdits, state.drCreatedOffers);
}

export function saveDemoDrOffer(id: string, change: Partial<Pick<DemoDrOfferView, "name" | "icon" | "color" | "description">>) {
  updateDemo((current) => ({
    ...current,
    drOfferEdits: { ...current.drOfferEdits, [id]: { ...current.drOfferEdits?.[id], ...change } },
  }));
}

// Editor da oferta: nome, cor do ícone e ícone do catálogo Lucide com busca e carregamento por página.
function OfferEditor({ offer, onBack }: { offer: DemoDrOfferView; onBack: () => void }) {
  const [name, setName] = useState(offer.name);
  function commitName() {
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed || trimmed === offer.name) return setName(offer.name);
    saveDemoDrOffer(offer.id, { name: trimmed });
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={onBack}
        className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft className="size-3.5" aria-hidden="true" />Ofertas
      </button>
      <Input value={name} maxLength={60} aria-label="Nome da oferta"
        onChange={(event) => setName(event.target.value)} onBlur={commitName}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
      <DemoDrIconPicker value={offer} onChange={(change) => saveDemoDrOffer(offer.id, change)} />
    </div>
  );
}

/** Propriedade Oferta: escolhe a oferta da tarefa e edita nome, ícone e cor de cada oferta. */
export function DemoDrOfferPicker({ value, onChange, className }: {
  value: string | null;
  onChange: (offerId: string | null) => void;
  className?: string;
}) {
  const offers = useDemoDrOffers();
  return <TaskOfferPicker offers={offers} value={value} onChange={onChange} className={className}
    editor={(offer, back) => <OfferEditor key={offer.id} offer={offer} onBack={back} />} />;
}
