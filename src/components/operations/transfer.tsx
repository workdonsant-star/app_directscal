import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type { WorkItem } from "@/lib/contracts/mappers";
import { Choice, editCommand, nameOf, type Person, type Pipeline } from "./controls";

export type RevisionActions = {
  revise: (command: object) => void;
  check: (current: () => boolean) => Promise<void>;
};

export function CopyRevision({ item, board, people, rows, pipelines, busy, actions }: {
  item: WorkItem; board: Pipeline; people: Person[]; rows: WorkItem[]; pipelines: Pipeline[];
  busy: boolean; actions: RevisionActions;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const link = item.transfer;
  const other = rows.find(row => row.id === link?.counterpart);
  const watch = !busy && !!other && !item.archived && !other.archived && reason === null;
  const check = useEffectEvent(actions.check);
  useEffect(() => {
    if (!watch) return;
    let active = true;
    let reading = false;
    async function refresh() {
      if (reading || document.hidden) return;
      reading = true;
      try { await check(() => active); }
      finally { reading = false; }
    }
    const timer = link?.returned ? window.setInterval(refresh, 8000) : undefined;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [watch, item, link?.returned]);

  if (!link || !other) return null;
  const canChange = !item.archived && !other.archived && !rows.some(row =>
    row.archived && (row.id === item.parentId || row.id === other.parentId || row.id === item.offerId));
  if (link.returned) {
    const entry = link.history.findLast(event => event.action === "return");
    const copy = link.side === "copy";
    const completed = board.stages.find(stage => stage.completed);
    const destination = pipelines.find(p => p.id === other.pipelineId);
    const automatic = (item.taskType === "vsl" || (item.parentId && board.editingMode))
      && destination?.title.localeCompare("Vídeo", "pt-BR", { sensitivity: "base" }) === 0;
    return <div role="status" className="col-span-2 -order-1 space-y-1 rounded-md bg-muted p-3 text-sm">
      <p className="font-medium">{copy && entry
        ? "Ajuste solicitado por " + nameOf(people, entry.actorId) : "Aguardando correção de Copywriting"}</p>
      <p className="whitespace-pre-wrap wrap-anywhere">{entry?.reason}</p>
      {copy && canChange && (completed && destination?.stages.some(stage => !stage.completed)
        ? <Button type="button" size="sm" variant="outline" disabled={busy}
            onClick={() => actions.revise(automatic
              ? { ...editCommand(item), stageId: completed.id }
              : { action: "send", id: item.id, version: item.version, pipelineId: item.pipelineId, destination: other.pipelineId })}>
            Reenviar para Vídeo
          </Button>
        : <p>Confira a etapa de conclusão da origem e as etapas abertas de Vídeo.</p>)}
    </div>;
  }
  if (link.side !== "video" || !canChange || !item.offerId || item.taskType === "creative_batch" ||
      board.stages.some(stage => stage.id === item.stageId && stage.completed)) return null;
  return <div className="col-span-2 -order-1 space-y-2">
    {reason === null
      ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setReason("")}>Devolver para Copywriting</Button>
      : <>
        <label className="block text-sm font-medium">Motivo do ajuste
          <textarea autoFocus maxLength={500} value={reason} readOnly={busy}
            onChange={event => setReason(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                setReason(null);
              }
            }}
            className="mt-1 block w-full rounded-md border bg-background p-2 font-normal focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
        <div className="flex gap-2">
          <Button type="button" size="sm" disabled={busy || !reason.trim()} onClick={() => actions.revise({
            action: "return", id: item.id, version: item.version, pipelineId: item.pipelineId, reason: reason.trim(),
          })}>Confirmar devolução</Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setReason(null)}>Cancelar</Button>
        </div>
      </>}
  </div>;
}

export function Transfer({ open, item, rows, pipelines, people, busy, change }: {
  open: (row: WorkItem) => void; item: WorkItem; rows: WorkItem[]; pipelines: Pipeline[]; people: Person[]; busy: boolean;
  change: (commands: object[]) => void;
}) {
  const [destination, setDestination] = useState("");
  const link = item.transfer;
  const other = rows.find(row => row.id === link?.counterpart);
  const batch = item.taskType === "creative_batch";
  const pending = batch ? rows.filter(row => row.parentId === item.id && row.taskType === "creative" && !row.archived && !row.transfer) : [item];
  const options = pipelines.filter(board => board.id !== item.pipelineId && board.stages.some(s => !s.completed));
  const board = pipelines.find(p => p.id === item.pipelineId);
  const isVideo = board?.title.localeCompare("Vídeo", "pt-BR", {sensitivity:"base"}) === 0;
  if (!link && isVideo) return null;
  if (!link && item.taskType==="vsl") return <p className="text-muted-foreground">Ao concluir esta VSL, uma cópia segue para Vídeo com os campos e anexos salvos.</p>;
  if (!link && board?.editingMode && (batch || (item.parentId && item.taskType==="creative") || rows.some(r=>r.parentId===item.id&&r.taskType==="creative"))) {
    return <p className="text-muted-foreground">{board.editingMode==="batch"
      ? "Ao concluir a tarefa principal, os criativos ativos seguem juntos para Vídeo."
      : "Cada criativo concluído segue para Vídeo. Concluir a tarefa envia os restantes."}</p>;
  }
  if (!link && (!item.offerId || (!batch && item.taskType !== "creative" && item.taskType !== "vsl"))) return null;
  return <section className="grid gap-2">
    <h3 className="font-medium">Entrega para Vídeo</h3>
    {link && <>
      <p>{link.returned ? "Devolvida para Copy" : "Enviada para Vídeo"} · {other ? <button type="button" disabled={busy}
        className="underline underline-offset-2" onClick={() => open(other)}
        aria-label={link.side === "video" ? "Abrir tarefa de origem" : "Abrir edição em Vídeo"}>{other.title}</button> : "Vínculo indisponível"}</p>
      <ol>{link.history.map((entry, index) => <li className="py-1 text-xs text-muted-foreground" key={index}>
        {entry.action === "send" ? "Envio" : "Devolução"} · {nameOf(people, entry.actorId)} · {new Date(entry.at).toLocaleString("pt-BR")}
        {entry.reason && !(link.returned && other && index === link.history.length - 1) && <span className="block break-words text-sm text-foreground">{entry.reason}</span>}
      </li>)}</ol>
    </>}
    {!link && !item.archived && !busy &&
        (pending.length === 0 ? <p>Nenhuma peça pendente de envio.</p> :
          !board?.stages.some(s => s.completed) ? <p>Defina uma etapa de conclusão na origem.</p> :
          !options.length ? <p>É preciso ter acesso a outra esteira com uma etapa aberta.</p> : <>
            <Choice label="Esteira de Vídeo" value={destination} items={options} change={setDestination} />
            <p className="text-xs text-muted-foreground">O envio conclui a copy e compartilha o título, a descrição e os anexos salvos com o destino.</p>
            <Button variant="outline" disabled={!destination || pending.length > 100}
              onClick={() => change(pending.map(row => ({ action: "send", id: row.id, version: row.version,
                pipelineId: row.pipelineId, destination })))}>
              {batch ? `Enviar ${pending.length} peças` : "Enviar para Vídeo"}
            </Button>
          </>)}
  </section>;
}
