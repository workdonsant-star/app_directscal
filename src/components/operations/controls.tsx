import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import styles from "@/components/demo/demo-dr-task-dialog.module.css";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";
import type { WorkItem } from "@/lib/contracts/mappers";
import { cn } from "@/lib/utils";

export type Pipeline = PipelineWorkspace["pipelines"][number];
export type Person = PipelineWorkspace["people"][number];
export const kindLabels = { task: "Tarefa", offer: "Oferta", product: "Produto" };
export const priorities = ["Urgente", "Alta", "Normal", "Baixa"] as const;
export const taskTypes = { operational: "Operacional", mother: "Tarefa mãe", creative_batch: "Leva de criativos", creative: "Criativo", vsl: "VSL" };
export function options(entries: Record<string, string>) {
  return Object.entries(entries).map(([id, title]) => ({ id, title }));
}
export function nameOf(people: Person[], id: string | null) {
  if (id === "00000000-0000-4000-8000-000000000008") return "Gestor de projetos";
  return id ? people.find(person => person.id === id)?.name || "Pessoa indisponível" : "Sem responsável";
}
export function waitingForCopy(row: WorkItem) {
  return row.transfer?.side === "video" && row.transfer.returned;
}

export function readyAd(row: WorkItem, board: Pipeline) {
  if (board.title.localeCompare("Tráfego","pt-BR",{sensitivity:"base"})===0 && !row.transfer) {
    return row.taskType === "creative" || row.taskType === "operational";
  }
  return row.taskType === "creative" && !row.transfer?.returned &&
    (row.transfer?.side === "video" || (!row.transfer && board.title.localeCompare("Vídeo","pt-BR",{sensitivity:"base"})===0)) &&
    board.stages.some(stage => stage.id === row.stageId && stage.completed);
}
export function editCommand(row: WorkItem) {
  const { id, version, pipelineId, title, description, stageId, deadline, priority, assigneeId } = row;
  return { action: "update", id, version, pipelineId, title, description, stageId, deadline, priority, assigneeId,
    kind: row.kind, ...(row.kind === "task" ? { taskType: row.taskType, offerId: row.offerId }
      : row.kind === "offer" ? { productId: row.productId } : {}) };
}

export function Choice({ renderOption, popupId, onOpenChangeComplete, placeholder, label, value, items, change, className, disabled }: {
  renderOption?: (id:string)=>ReactNode; popupId?: string; onOpenChangeComplete?: (open:boolean)=>void; placeholder?:string; label: string; value: string; items: { id: string; title: string }[];
  change: (value: string) => void; className?: string; disabled?: boolean;
}) {
  return <Select value={value} onOpenChangeComplete={onOpenChangeComplete} disabled={disabled} onValueChange={next => { if (next !== null) change(next); }}>
    <SelectTrigger aria-label={label} className={cn("max-w-full", className)}>
      <SelectValue>{(value && renderOption ? renderOption(value) : null) ?? items.find(item => item.id === value)?.title ?? placeholder ?? label}</SelectValue>
    </SelectTrigger>
    <SelectContent data-task-creation-popup={popupId}>{items.map(item => <SelectItem key={item.id} value={item.id}>{item.id && renderOption ? renderOption(item.id) : item.title}</SelectItem>)}</SelectContent>
  </Select>;
}

function sourceComment() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("comentario");
  return id && params.has("tarefa") ? document.getElementById("comentario-" + id) : null;
}

export function Panel({ title, children, close, busy, sidebar }: {
  sidebar?: ReactNode;
  title: string; children: ReactNode; close: () => void; busy: boolean;
}) {
  if (sidebar) return <Sheet open onOpenChange={open => { if (!open && !busy) close(); }}
    onOpenChangeComplete={open => {
      if (!open) return;
      const target = sourceComment();
      if (!target) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    }}>
    <SheetContent side="right" initialFocus={() => sourceComment() ?? true} showCloseButton={false} overlayClassName={styles.backdrop}
      className={cn(styles.sheet, "gap-0 bg-background text-foreground shadow-none data-[side=right]:rounded-lg data-[side=right]:w-full data-[side=right]:sm:w-[1200px] data-[side=right]:sm:max-w-[min(1200px,100vw)]")}>
      <SheetClose render={<Button variant="ghost" disabled={busy} size="icon-sm" aria-label="Fechar tarefa" className="absolute top-3 right-3 z-10"/>}><X/></SheetClose>
      <SheetTitle className="sr-only">{title}</SheetTitle>
      <div className={styles.body}>
        <div className={cn(styles.details,"min-w-0 space-y-5 px-6 py-6 sm:px-8 sm:pt-7")}>{children}</div>
        {sidebar}
      </div>
    </SheetContent>
  </Sheet>;
  return <Sheet open onOpenChange={open => { if (!open && !busy) close(); }}>
    <SheetContent className="data-[side=right]:w-[38rem] data-[side=right]:sm:max-w-[38rem]">
      <SheetHeader className="px-6 pb-0"><SheetTitle>{title}</SheetTitle></SheetHeader>
      <div className="min-h-0 overflow-y-auto px-6 pb-6">{children}</div>
    </SheetContent>
  </Sheet>;
}
