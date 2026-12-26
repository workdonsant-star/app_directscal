"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Check, ImageUp, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { AppPageHeader } from "@/components/app-page-header";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import styles from "./demo/demo-dr-board.module.css";

const demoDrColorLabel = {
  gray: "Cinza", blue: "Azul", purple: "Roxo", teal: "Verde", orange: "Laranja", red: "Vermelho",
};
type DemoDrTagColor = keyof typeof demoDrColorLabel;
const demoDrTagColors = Object.keys(demoDrColorLabel) as DemoDrTagColor[];
const coverClass: Record<DemoDrTagColor, string> = {
  gray: styles.coverGray, blue: styles.coverBlue, purple: styles.coverPurple,
  teal: styles.coverTeal, orange: styles.coverOrange, red: styles.coverRed,
};

// Reduz a imagem no navegador (até 1600px de largura, JPEG) para limitar o tamanho da preferência.
async function compressCover(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / bitmap.width, 1600 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1,Math.round(bitmap.width * scale));
  canvas.height = Math.max(1,Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.8, 0.65, 0.5]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= 1_000_000) return url;
  }
  return undefined;
}

export type BoardAppearance = { cover?: DemoDrTagColor; coverImage?: string; description?: string };
type Save = (patch: BoardAppearance) => void;

export function BoardCover({ title, cover, coverImage, description, save, leading, children, actions, busy, shared }: BoardAppearance & {
  busy?:boolean; shared?:boolean;
  title: string; save?: Save; leading?: ReactNode; children?: ReactNode; actions?: ReactNode;
}) {
  const kind = coverImage ? "image" : cover ?? "none";
  return (
    <AppPageHeader variant="cover" title={title} data-cover={kind}
      className={cn(styles.cover, !coverImage && cover && coverClass[cover], coverImage && styles.coverImage, "group/cover")}
      style={coverImage ? { backgroundImage: `var(--cover-scrim), url(${coverImage})` } : undefined}
      leading={leading ?? (
        <>
          {save && <CoverPicker busy={busy} shared={shared} saveView={save} cover={cover} hasImage={!!coverImage} />}
          <SidebarTrigger aria-label="Abrir navegação" className="-ml-1 mb-2 cursor-pointer md:hidden" />
        </>
      )}
      description={save ? <CoverDescription busy={busy} shared={shared} saveView={save} value={description ?? ""} /> : description}
    >
      <div className="mt-5 flex flex-wrap items-center gap-1">
        {children}
        {actions && <div className="ml-auto flex items-center">{actions}</div>}
      </div>
    </AppPageHeader>
  );
}

// Descrição da esteira: campo sem caixa, no tamanho do texto; grava ao sair (Esc desfaz).
function CoverDescription({ value, saveView, busy, shared }: { busy?:boolean; shared?:boolean; value: string; saveView: Save }) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (value !== synced) { setSynced(value); setDraft(value); }
  const save = () => {
    const next = draft.trim();
    if (next !== value) saveView({ description: next });
    setDraft(next);
  };
  return (
    <textarea disabled={busy} title={shared?"Descrição visível para os participantes da esteira":undefined} aria-label="Descrição da esteira" placeholder="Adicionar descrição" rows={1} maxLength={280}
      value={draft} onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))} onBlur={save}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === "Escape") { event.preventDefault(); setDraft(value); }
      }}
      className="block w-full resize-none overflow-hidden rounded-sm bg-transparent p-0 outline-none [field-sizing:content] placeholder:text-muted-foreground/60 focus:text-foreground focus-visible:ring-2 focus-visible:ring-ring" />
  );
}

function CoverPicker({ cover, hasImage, saveView, busy, shared }: { busy?:boolean; shared?:boolean; saveView: Save; cover?: DemoDrTagColor; hasImage: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = (next?: DemoDrTagColor) => {
    saveView({ cover: next, coverImage: undefined });
    setOpen(false);
  };
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    const url = await compressCover(file).catch(() => undefined);
    if (!url) { setError("Não foi possível usar essa imagem."); return; }
    saveView({ coverImage: url });
    setOpen(false);
  }
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setError(""); }}>
      <PopoverPrimitive.Trigger disabled={busy} className={cn(
        "absolute top-7 right-6 cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-muted-foreground opacity-0 outline-none transition-opacity",
        "group-hover/cover:opacity-100 hover:bg-background/70 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:opacity-100 lg:right-10",
      )}>
        {cover || hasImage ? "Trocar capa" : "Adicionar capa"}
      </PopoverPrimitive.Trigger>
      <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass, "w-56 p-1.5")}>
        {shared && <p className="px-2 py-1.5 text-xs text-muted-foreground">A capa fica visível para os participantes da esteira.</p>}
        <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">Imagem</p>
        <CoverOption label={hasImage ? "Trocar imagem" : "Enviar imagem"} onSelect={() => fileInput.current?.click()}>
          <ImageUp aria-hidden="true" className="size-4 text-muted-foreground" />
        </CoverOption>
        {hasImage && (
          <CoverOption label="Remover imagem" onSelect={() => { saveView({ coverImage: undefined }); setOpen(false); }}>
            <Trash2 aria-hidden="true" className="size-4 text-muted-foreground" />
          </CoverOption>
        )}
        {error && <p role="alert" className="px-2 py-1 text-xs text-destructive">{error}</p>}
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
        <p className="mt-1 px-2 pt-1 pb-1.5 text-xs text-muted-foreground">Cor</p>
        <CoverOption label="Sem capa" selected={!cover && !hasImage} onSelect={() => choose(undefined)}>
          <span className="size-4 rounded-full border border-dashed border-border" />
        </CoverOption>
        {demoDrTagColors.map((color) => (
          <CoverOption key={color} label={demoDrColorLabel[color]} selected={!hasImage && cover === color} onSelect={() => choose(color)}>
            <span className={cn("size-4 rounded-full", styles.coverSwatch, coverClass[color])} />
          </CoverOption>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function CoverOption({ label, selected, onSelect, children }: { label: string; selected?: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-action-neutral-hover focus-visible:bg-action-neutral-hover">
      {children}
      <span className="flex-1 text-left">{label}</span>
      {selected && <Check aria-hidden="true" className="size-4 text-muted-foreground" />}
    </button>
  );
}
