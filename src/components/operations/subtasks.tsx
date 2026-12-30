import { SubtaskColumns, useSubtaskColumns } from "@/components/subtask-columns";
import { subtaskStyles, TaskSectionAction } from "@/components/task-fields";
import { useLayoutEffect, useRef, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import type { WorkItem } from "@/lib/contracts/mappers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WorkList } from "./board";
import { TaskOwner, TaskPriority } from "./task-properties";
import type { Pipeline, Person } from "./controls";
import { dateFields, itemDates, WorkDates } from "./dates";
import { orderedFields } from "./properties";
import { StageMarker } from "./stage-marker";
import { statusId } from "./stages";
import { activeRule, withNamingDefaults, fields, numeric, requiredFields, type Rules, type Values } from "@/lib/contracts/nomenclature";
import { evaluateWorkName, linkedTaskValues } from "@/lib/contracts/work-generation";
import { workCommandsSchema } from "@/lib/contracts/work-items";

export function Subtasks({
  actorId,
  rules,
  item,
  rows,
  board,
  people,
  busy,
  sendingDraft = false,
  open,
  change,
}: {
  actorId: string;
  rules: Rules;
  item: WorkItem;
  rows: WorkItem[];
  board: Pipeline;
  people: Person[];
  busy: boolean;
  sendingDraft?: boolean;
  open: (row: WorkItem) => void;
  change: (commands: object[], create?: boolean) => Promise<boolean>;
}) {
  const columns = useSubtaskColumns("app:" + actorId + ":" + board.id);
  const properties = orderedFields(board.properties);
  const [showArchived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [creative, setCreative] = useState(item.taskType === "creative_batch");
  const [values, setValues] = useState<Values>({});
  const [owner, setOwner] = useState(item.assigneeId ?? "");
  const [priority, setPriority] = useState("Normal");
  const [dates, setDates] = useState(() => itemDates());
  const [failure, setFailure] = useState("");
  const [announcement, announce] = useState("");
  const [sequence, setSequence] = useState(0);
  const section = useRef<HTMLElement>(null);
  const saving = useRef(false);
  useLayoutEffect(() => {
    if (adding) section.current?.querySelector<HTMLInputElement>("input[data-subtask-input]")?.focus();
  }, [adding, creative, sequence]);
  if (item.parentId || item.kind !== "task") return null;
  const children = rows.filter(row => row.parentId === item.id);
  const archivedCount = children.filter(row => row.archived).length;
  const archived = showArchived && archivedCount > 0;
  if (showArchived && !archivedCount && !busy) setArchived(false);
  const visible = children.filter(row => row.archived === archived);
  if (item.taskType === "creative_batch") {
    const byId = new Map(rows.map(row => [row.id, row]));
    const source = (row: WorkItem) => row.transfer?.side === "video" && row.transfer.counterpart
      ? byId.get(row.transfer.counterpart) ?? row : row;
    visible.sort((left,right) => {
      const a = source(left), b = source(right);
      return (a.ad ?? Infinity) - (b.ad ?? Infinity) || (a.hook ?? Infinity) - (b.hook ?? Infinity) ||
        a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title,"pt-BR",{numeric:true});
    });
  }
  const stage = board.stages.find(s => !s.completed);
  const canAdd = !item.archived && !archived && !!stage;
  if (!children.length && !canAdd) return null;
  const participants = people.filter(person => person.owner || board.participants[person.id]);
  const offer = rows.find(row => row.id === item.offerId && row.kind === "offer");
  const product = rows.find(row => row.id === offer?.productId);
  const rule = creative ? activeRule(withNamingDefaults(rules), "creative") : undefined;
  const required = requiredFields(rule);
  const titled = !rule || required.includes("custom");
  const linked = linkedTaskValues(offer, product, item, participants.find(person => person.id === owner)?.name);
  const numbered = required.includes("ad") || required.includes("hook");
  const missing = (["batch"] as const)
    .filter(field => required.includes(field) && !linked[field]);
  const inputs = [...missing, ...(numbered ? ["ad", "hook"] as const : [])];
  const namingValues = Object.fromEntries(missing.map(field => [field, values[field]?.trim() ?? ""]));
  const result = rule ? evaluateWorkName(rule, { ...values, ...linked, custom: title.trim() }) : { name: title.trim() };
  const name = "name" in result ? result.name : "";
  const ad = Number(values.ad), hook = Number(values.hook);
  const error = (numbered || required.includes("offer")) && !offer
    ? "Vincule uma oferta à tarefa mãe para criar este criativo."
    : numbered && ![values.ad, values.hook].every(value => /^\d{1,9}$/.test(value ?? "") && Number(value) >= 1 && Number(value) <= 999999900)
      ? "Informe anúncio e hook de 1 a 999999900."
      : numbered && rows.some(row => row.taskType === "creative" && row.offerId === item.offerId && row.ad === ad && row.hook === hook)
        ? "Esta oferta já tem um criativo com esse anúncio e hook."
        : "error" in result ? result.error : "";

  function reset() {
    setFailure("");
    setTitle("");
    setOwner(item.assigneeId ?? "");
    setPriority("Normal");
    setDates(itemDates());
    setValues({});
  }
  function cancel() {
    reset();
    setAdding(false);
    announce("");
  }
  async function create() {
    if (busy || saving.current || !canAdd || !stage || error || !name) return;
    const commands = workCommandsSchema.safeParse([{
      action: "create", kind: "task", taskType: creative ? "creative" : "operational",
      title: titled ? title.trim() : name, pipelineId: board.id, stageId: stage.id,
      parentId: item.id, offerId: item.offerId, priority, assigneeId: owner || null,
      ...dateFields(dates), ...(numbered && { ad, hook }), ...(missing.length && { namingValues }),
    }]);
    if (!commands.success) return setFailure("Confira os dados da subtarefa.");
    setFailure("");
    saving.current = true;
    try {
      if (!await change(commands.data, true)) {
        setFailure("Não foi possível salvar esta subtarefa. O preenchimento foi mantido.");
        return;
      }
      announce("Subtarefa " + name + " criada.");
      reset();
      setSequence(previous => previous + 1);
    } finally {
      saving.current = false;
    }
  }
  const draftRow = adding && canAdd && stage ? {
    title: <div className="flex min-w-0 items-center gap-1.5">
      <span className="inline-flex size-6 shrink-0 items-center justify-center" title={stage.title}>
        <StageMarker phase={statusId(stage.title, false, false)} color={board.preferences.stageColors?.[stage.id]} />
      </span>
      {titled ? <input data-subtask-input aria-label="Nome da subtarefa" placeholder="Nome da subtarefa"
        className={subtaskStyles.input} maxLength={160} value={title} readOnly={busy && !sendingDraft}
        onChange={event => setTitle(event.target.value)} /> :
        <span className="max-w-64 truncate" title={name}>{name || "Nome automático"}</span>}
    </div>,
    fields: {
      assignee: <TaskOwner cell label="Responsável da subtarefa" disabled={busy} value={owner} change={setOwner}
        items={[{ id: "", title: "Sem responsável" }, ...participants.map(p => ({ id: p.id, title: p.name }))]} />,
      priority: <TaskPriority cell label="Prioridade da subtarefa" disabled={busy} value={priority} change={setPriority} />,
      deadline: <WorkDates className={subtaskStyles.control + " max-w-none"} key={sequence} value={dates} onSave={setDates} disabled={busy} />,
    },
    actions: <div className="group/draft flex flex-row-reverse text-muted-foreground">
      <Button type="button" size="icon-xs" variant="ghost" disabled={!name || busy || !!error} aria-label="Criar subtarefa"
        title="Criar (Enter)" onClick={() => void create()}><Check className="size-3.5" /></Button>
      <Button type="button" size="icon-xs" variant="ghost" disabled={busy} aria-label="Cancelar subtarefa" className="pointer-fine:opacity-0 group-hover/draft:opacity-100 focus-visible:opacity-100" onClick={cancel}><X className="size-3.5" /></Button>
    </div>,
  } : undefined;
  if (!children.length && !adding) return <TaskSectionAction section="subtasks" disabled={busy && !sendingDraft}
    onClick={() => { reset(); setAdding(true); }} />;
  return (
    <section ref={section} aria-label="Subtarefas" className="min-w-0 space-y-3" onKeyDown={event => {
      if (!adding || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement) ||
          !event.target.hasAttribute("data-subtask-input")) return;
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!busy && event.key === "Escape") cancel();
        if (event.key === "Enter") void create();
      }
    }}>
      <div className="flex items-center gap-2">
        {(children.length > 0 || adding) && <h3 className="font-heading text-ui-title">
          {archived ? "Subtarefas arquivadas" : "Subtarefas"}
        </h3>}
        {!!archivedCount && !adding && <Button disabled={busy} variant="ghost" size="sm" className="text-xs text-muted-foreground tabular-nums" onClick={() => setArchived(!archived)}>
          {archived ? "Ver ativas" : "Arquivadas (" + archivedCount + ")"}
        </Button>}
        <div className="ml-auto flex items-center gap-1">
          <SubtaskColumns {...columns} fields={properties.map(({id, title, type}) => ({id, name: title, type}))} />
          {canAdd && !adding && <Button aria-label="Adicionar subtarefa" disabled={busy && !sendingDraft} variant="ghost" size="icon-sm"
            onClick={() => { reset(); setAdding(true); }}>
            <Plus />
          </Button>}
        </div>
      </div>
      {draftRow && <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={creative} disabled={busy}
            onChange={event => { setCreative(event.target.checked); setValues({}); }} />
          Subtarefa de criativo
        </label>
        {inputs.map(field => <Input key={field} data-subtask-input aria-label={fields[field]} placeholder={fields[field]}
          className="w-44" maxLength={numeric(field) ? 9 : 60} inputMode={numeric(field) ? "numeric" : "text"}
          readOnly={busy && !sendingDraft} value={values[field] ?? ""}
          onChange={event => setValues({ ...values, [field]: event.target.value })} />)}
        {rule && <output className="wrap-anywhere text-muted-foreground">{error || name}</output>}
      </div>}
      {(visible.length > 0 || draftRow) && <WorkList subtasks draftRow={draftRow}
        key={String(archived)}
        board={{ ...board, properties, preferences: { hiddenColumns: columns.hidden, stageColors: board.preferences.stageColors } }}
        people={people} rows={visible} busy={busy || item.archived} open={open} offers={[]}
        change={commands => void change(commands)} />}
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <span role="status" className="sr-only">{announcement}</span>
    </section>
  );
}
