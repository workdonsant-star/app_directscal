import { useRef, useState, type RefObject } from "react";
import { Download, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { attachmentLimit, type WorkAttachment } from "@/lib/contracts/work-attachments";

export function Attachments({ taskPicker, pending, files, busy, archived, actor, owner, upload, remove, download }: {
  taskPicker?: RefObject<HTMLInputElement | null>;
  pending: boolean; files: WorkAttachment[]; busy: boolean; archived: boolean; actor: string; owner: boolean;
  upload: (file: File) => void; remove: (file: WorkAttachment) => void; download: (file: WorkAttachment) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const empty = taskPicker && !files.length;
  if (empty && archived) return null;
  return <section aria-label="Anexos" aria-busy={pending} className={empty && !error ? "sr-only" : "space-y-2"}>
    <div className="flex items-center justify-between">
      {!empty && <h3 className="font-heading text-ui-title">Anexos{!pending && ` (${files.length})`}</h3>}
      {!archived && <>
        <input hidden ref={taskPicker ?? picker} type="file" aria-label="Selecionar anexo" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            if (file.size === 0 || file.size > attachmentLimit) {
              setError("Escolha um arquivo não vazio de até 4 MiB.");
              return;
            }
            setError("");
            upload(file);
          }} />
        {!taskPicker && <Button variant="ghost" size="sm" disabled={busy || pending} onClick={() => picker.current?.click()}><Paperclip />Anexar arquivo</Button>}
      </>}
    </div>
    {!taskPicker && !archived && <p className="text-xs text-muted-foreground">PDF, PNG, JPEG, WebP ou TXT de até 4 MiB.</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {files.map(file => <div key={file.id} className="flex flex-wrap items-center gap-2">
      <Button className="min-w-0 max-w-full shrink justify-start" variant="outline" disabled={busy}
        aria-label={`Baixar ${file.filename}`} onClick={() => download(file)}>
        <Download /><span className="truncate">{file.filename}</span>
      </Button>
      <span className="text-xs text-muted-foreground tabular-nums">{Math.ceil(file.size / 1024)} KiB</span>
      {!archived && (owner || file.authorId === actor) && (confirm === file.id
        ? <div className="flex items-center gap-1">
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => { setConfirm(""); remove(file); }}>Confirmar remoção</Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm("")}>Cancelar</Button>
        </div>
        : <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={`Remover ${file.filename}`} onClick={() => setConfirm(file.id)}><Trash2 /></Button>)}
    </div>)}
  </section>;
}
