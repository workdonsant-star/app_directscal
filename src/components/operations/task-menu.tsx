import { Archive, ArchiveRestore, Copy, Ellipsis, TextCursorInput, Trash2 } from "lucide-react";
import { createContext, useContext, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { WorkItem } from "@/lib/contracts/mappers";
import { evaluateName, example } from "@/lib/contracts/nomenclature";
import { cn } from "@/lib/utils";
import { waitingForCopy, editCommand, type Pipeline } from "./controls";

export const TaskDirectory = createContext<ReadonlyMap<string, WorkItem>>(new Map());

function suggestedVslTitle(row: WorkItem, directory: ReadonlyMap<string, WorkItem>) {
  if (row.archived || row.taskType !== "vsl" || !row.offerId) return;
  const offer = directory.get(row.offerId);
  const product = offer?.productId && directory.get(offer.productId);
  if (!offer?.code || !product) return;
  const result = evaluateName({ ...example("vsl"), active: true }, {
    custom: row.title, offerCode: offer.code, product: product.title,
  });
  if ("error" in result) return;
  const prefix = result.name.slice(0, -row.title.trim().length);
  if (prefix && !row.title.startsWith(prefix)) return result.name;
}

function VslAction({ row, change }: { row: WorkItem; change: (commands: object[]) => void }) {
  const title = suggestedVslTitle(row, useContext(TaskDirectory));
  return title ? <DropdownMenuItem title={title} onClick={() => change([{ ...editCommand(row), title }])}>
    <TextCursorInput />Aplicar padrão de VSL
  </DropdownMenuItem> : null;
}

export function TaskMenu({ ad, row, stages, busy, change, card, subtask }: {
  ad?: { status:(row:WorkItem)=>string; move:(row:WorkItem,id:string)=>void };
  row: WorkItem; stages: Pipeline["stages"]; busy: boolean; card?: boolean; subtask?: boolean;
  change: (commands: object[]) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  if (row.kind !== "task") return null;
  function apply(action: "duplicate" | "archive" | "restore" | "delete") {
    change([{ action, ...(action === "delete" && { confirmDecisions: true as const }), id: row.id, pipelineId: row.pipelineId, version: row.version }]);
  }
  return <>
    {subtask && <Button type="button" variant="ghost" size="icon-xs" aria-label={"Excluir " + row.title}
      title="Excluir" disabled={busy} onClick={() => setDeleting(true)}
      className="text-muted-foreground pointer-fine:opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100">
      <Trash2 className="size-3.5" />
    </Button>}
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={"Opções de " + row.title} disabled={busy}
        render={<Button type="button" variant="ghost" size="icon-sm" className={cn("text-muted-foreground",
          subtask && "size-6 pointer-fine:opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100",
          card && "absolute right-2 top-2 z-10 border-0")} />}>
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44" finalFocus={deleting ? false : undefined}>
        {!row.archived && !waitingForCopy(row) && stages.length > 1 && <DropdownMenuGroup>
          <DropdownMenuLabel>Mover para</DropdownMenuLabel>
          {stages.filter(stage => stage.id !== (ad?.status(row)??row.stageId)).map(stage =>
            <DropdownMenuItem key={stage.id} onClick={() => ad ? ad.move(row,stage.id) : change([{ ...editCommand(row), stageId: stage.id }])}>
              {stage.title}
            </DropdownMenuItem>)}
        </DropdownMenuGroup>}
        {row.taskType === "vsl" && <VslAction row={row} change={change} />}
        {!ad && <DropdownMenuItem onClick={() => apply("duplicate")}><Copy />Duplicar tarefa</DropdownMenuItem>}
        <DropdownMenuItem onClick={() => apply(row.archived ? "restore" : "archive")}>
          {row.archived ? <ArchiveRestore /> : <Archive />}{row.archived ? "Restaurar tarefa" : "Arquivar tarefa"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}><Trash2 />Excluir tarefa</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={deleting} onOpenChange={setDeleting}>
      <DialogContent initialFocus={cancel}>
        <DialogHeader>
          <DialogTitle>Excluir tarefa?</DialogTitle>
          <DialogDescription>A tarefa “{row.title}”, suas subtarefas, comentários, arquivos e histórico serão excluídos. Peças já entregues a Ads prontos permanecem disponíveis. As decisões registradas nos itens excluídos também serão apagadas do histórico da oferta. Esta ação não pode ser desfeita.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancel} variant="outline" onClick={() => setDeleting(false)}>Cancelar</Button>
          <Button variant="destructive" disabled={busy} onClick={() => { setDeleting(false); apply("delete"); }}>Excluir tarefa</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
