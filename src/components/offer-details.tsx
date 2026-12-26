import { useState, type ReactNode, type KeyboardEvent } from "react";
import type { DemoDrOfferPerson } from "@/lib/data/demo/demo-dr-offer-summary";
import { formatDemoDrDuration } from "@/components/demo/demo-dr-lead-time";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const entryDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export function OfferField({ field, value, maxLength, disabled, save }: {
  field: "title" | "description";
  value: string;
  maxLength: number;
  disabled?: boolean;
  save: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }
  function onBlur() {
    const next = draft.trim() || (field === "title" ? value : "");
    if (next !== value && !disabled) save(next);
    setDraft(next);
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setDraft(value);
    }
  }
  const props = { value: draft, maxLength, disabled, onBlur, onKeyDown };
  return field === "title" ? (
    <input {...props} aria-label="Nome da oferta" onChange={event => setDraft(event.target.value)}
      className="w-full min-w-0 rounded-sm bg-transparent p-0 font-heading text-3xl font-bold tracking-tight outline-none [field-sizing:content] focus-visible:ring-2 focus-visible:ring-ring" />
  ) : (
    <textarea {...props} aria-label="Descrição da oferta" placeholder="Adicionar descrição" rows={1}
      onChange={event => setDraft(event.target.value.replace(/\n/g, " "))}
      className="block w-full resize-none overflow-hidden rounded-sm bg-transparent p-0 outline-none [field-sizing:content] placeholder:text-muted-foreground/60 focus:text-foreground focus-visible:ring-2 focus-visible:ring-ring" />
  );
}

export function OfferMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="w-44 min-w-0 rounded-lg bg-card p-4">
      <p className="text-ui-label text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function duration(ms: number | null, now: number | null) {
  return now === null || ms === null ? "—" : ms ? formatDemoDrDuration(ms) : "0 h";
}

export function OfferPeopleTable({ persons: rows, now, avatar }: {
  persons: (DemoDrOfferPerson & { id?: string })[];
  now: number | null;
  avatar: (name: string) => ReactNode;
}) {
  const total = Math.max(...rows.map(({ taskCount }) => taskCount), 1);
  return (
    <Table variant="operational">
      <TableHeader>
        <TableRow>
          <TableHead>Pessoa</TableHead>
          <TableHead className="text-right">Tarefas</TableHead>
          <TableHead className="text-right">Em andamento</TableHead>
          <TableHead className="text-right">Concluídas</TableHead>
          <TableHead className="text-right">Lead time médio</TableHead>
          <TableHead className="text-right">Lead time total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((person) => {
          return (
          <TableRow key={person.id ?? person.name}>
            <TableCell>
              <span className="flex items-center gap-2">{avatar(person.name)}{person.name}</span>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              <span className="inline-flex items-center justify-end gap-3">
                <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted 2xl:block" aria-hidden="true">
                  <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${(person.taskCount / total) * 100}%` }} />
                </span>
                {person.taskCount}
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{person.activeCount}</TableCell>
            <TableCell className="text-right tabular-nums">{person.doneCount}</TableCell>
            <TableCell className="text-right tabular-nums">
              {person.measuredCount ? duration(person.leadTimeMs / person.measuredCount, now) : "Sem início"}
            </TableCell>
            <TableCell className="text-right tabular-nums">{person.measuredCount ? duration(person.leadTimeMs, now) : "—"}</TableCell>
          </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export type DecisionChange = { key: string; delta: number; unit: [string, string]; status: string; colorClass: string };

// Mudança de status desde a decisão: aumentos primeiro, depois quedas, pelo tamanho. No máximo quatro linhas no card.
function DecisionChanges({ changes }: { changes: DecisionChange[] | null }) {
  if (!changes) return null;
  const shown = changes.slice(0, 4);
  return (
    // Fora do card, ligado a ele por uma linha de thread: desce do centro do avatar (24px) e faz curva até o título.
    <div className="relative ml-6 pl-5 pt-2.5">
      <span aria-hidden="true" className="absolute left-0 top-0 h-[19px] w-3.5 rounded-bl-md border-b border-l border-foreground/20" />
      <p className="text-ui-label text-muted-foreground">Desde a decisão</p>
      {shown.length ? (
        <ul className="mt-1.5 space-y-1">
          {shown.map((change) => (
            <li key={change.key} className="flex items-center gap-2 text-xs">
              <span className={cn("size-2 shrink-0 rounded-full bg-current", change.colorClass)} aria-hidden="true" />
              <span className="font-medium tabular-nums">{change.delta > 0 ? "+" : "−"}{Math.abs(change.delta)}</span>
              <span className="text-muted-foreground">{Math.abs(change.delta) === 1 ? change.unit[0] : change.unit[1]} · {change.status}</span>
            </li>
          ))}
          {changes.length > shown.length && <li className="text-xs text-muted-foreground">e mais {changes.length - shown.length}</li>}
        </ul>
      ) : <p className="mt-1 text-xs text-muted-foreground">Sem mudança de status nas tarefas e nos criativos.</p>}
    </div>
  );
}

export function OfferDecisionCard({ author, avatar, createdAt, origin, label, changes, disabled, onOpen, children }: {
  author: string;
  avatar: ReactNode;
  createdAt: string;
  origin: string;
  label: string;
  changes: DecisionChange[] | null;
  disabled?: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
  children: ReactNode;
}) {
  return <>
    <div className="relative rounded-md bg-background p-3 text-sm transition-colors hover:bg-background/70">
      <button type="button" onClick={event => onOpen(event.currentTarget)} disabled={disabled}
        aria-label={label}
        className="absolute inset-0 cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      <div className="pointer-events-none">
        <div className="flex items-center gap-2">
          {avatar}
          <span className="font-medium">{author}</span>
          <time dateTime={createdAt} className="text-xs text-muted-foreground">
            {entryDate.format(new Date(createdAt))}
          </time>
        </div>
        <div className="pl-8">
          {children}
          <p className="mt-2 truncate text-xs text-muted-foreground/80" title={origin}>{origin}</p>
        </div>
      </div>
    </div>
    <DecisionChanges changes={changes} />
  </>;
}
