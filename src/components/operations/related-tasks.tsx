import { TaskSectionAction } from "@/components/task-fields";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Paperclip, Plus, X } from "lucide-react";
import { useState } from "react";
import styles from "@/components/demo/demo-dr-task-dialog.module.css";
import { Button } from "@/components/ui/button";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import type { WorkItem } from "@/lib/contracts/mappers";
import { cn } from "@/lib/utils";
import type { Pipeline } from "./controls";

export function RelatedTasks({ item, rows, pipelines, busy, sendingDraft = false, open, change }: {
  item: WorkItem; rows: WorkItem[]; pipelines: Pipeline[]; busy: boolean; sendingDraft?: boolean;
  open: (item: WorkItem) => void;
  change: (action: "link" | "unlink", targetId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const titles = new Map(pipelines.map(p => [p.id, p.title]));
  const tasks = new Map(rows.filter(row => row.kind === "task" && row.id !== item.id).map(row => [row.id, row]));
  const linked = item.relatedTaskIds.flatMap(id => tasks.get(id) ?? []);
  for (const row of linked) tasks.delete(row.id);
  const available = Array.from(tasks.values()).filter(row => !row.archived);
  if (!linked.length && item.archived) return null;
  if (!linked.length && !expanded) return <TaskSectionAction section="related"
    disabled={busy && !sendingDraft} onClick={() => setExpanded(true)} />;

  return <section aria-label="Tarefas relacionadas" className="space-y-3">
    <div className="flex items-center gap-3">
      <h3 className="font-heading text-ui-title">Tarefas relacionadas</h3>
      {!item.archived && available.length > 0 && <Select value={null} disabled={busy}
        items={available.map(row => ({ value: row.id, label: row.title }))}
        onValueChange={id => { if (id) change("link", id); }}>
        <SelectPrimitive.Trigger aria-label="Vincular tarefa" title="Vincular tarefa"
          render={<Button type="button" variant="ghost" size="icon-sm" className="ml-auto" />}>
          <Plus aria-hidden="true" />
        </SelectPrimitive.Trigger>
        <SelectContent align="end" className={cn(menuSurfaceClass, "min-w-72")}>
          {available.map(row => <SelectItem key={row.id} value={row.id}>
            {row.title} <span className="text-muted-foreground">· {titles.get(row.pipelineId)}</span>
          </SelectItem>)}
        </SelectContent>
      </Select>}
    </div>
    {!linked.length && <p className="text-sm text-muted-foreground">{available.length
      ? "Use o botão + para escolher uma tarefa." : "Nenhuma outra tarefa disponível."}</p>}
    {!!linked.length && <ul className="flex flex-wrap gap-1.5">
      {linked.map(row => <li key={row.id} className={cn(styles.tag, "group/rel max-w-full gap-1.5 pr-1 text-sm")}>
        <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <button type="button" disabled={busy} onClick={() => open(row)} title={titles.get(row.pipelineId)}
          className="truncate rounded hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          {row.title}{row.archived && " · Arquivada"}
        </button>
        {!item.archived && <button type="button" disabled={busy} aria-label={`Desvincular ${row.title}`} title="Desvincular"
          onClick={() => change("unlink", row.id)}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-fine:opacity-0 group-hover/rel:opacity-100 focus-visible:opacity-100">
          <X className="size-3" aria-hidden="true" />
        </button>}
      </li>)}
    </ul>}
  </section>;
}
