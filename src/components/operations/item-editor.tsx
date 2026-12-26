import { TaskTitleButton, TaskTitleInput } from "@/components/task-fields";
import { cn } from "@/lib/utils";
import { activeRule, fields, type Rules, type Values } from "@/lib/contracts/nomenclature";
import { initialOfferProperties } from "@/lib/contracts/work-generation";
import { previewTask, sourceOptions, type BriefInput, type TaskDraft } from "./task-creation";
import { RelatedTasks } from "./related-tasks";
import { CommentDraftCount } from "./conversation";
import { WorkDates, dateFields, itemDates } from "./dates";
import { describeDemoDrDateRange } from "@/components/demo/demo-dr-date-range";
import { TaskChip, TaskProperties } from "./task-properties";
import dynamic from "next/dynamic";
import { CopyRevision, Transfer, type RevisionActions } from "./transfer";
import { Subtasks } from "./subtasks";
import { AdUrl } from "@/components/ad-url";
import { FilePicker } from "./file-field";
import { FieldPicker, type EditOption } from "./field-picker";
import { FieldSettings, type UpdateFields } from "./field-settings";
import { orderedFields, PropertyInput, setProperty } from "./properties";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WorkItem } from "@/lib/contracts/mappers";
import { readyAd, editCommand, Choice, Panel, kindLabels, nameOf, options, priorities, taskTypes, type Person, type Pipeline } from "./controls";

const WorkDescription = dynamic(() => import("./work-description").then(module => module.WorkDescription), {
  loading: () => <div className="min-h-40 rounded-lg bg-input" role="status"><span className="sr-only">Carregando descrição</span></div>,
});

type Kind = WorkItem["kind"];

function sameProperties(a: WorkItem["properties"], b: WorkItem["properties"]) {
  return Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(id => JSON.stringify(a[id]) === JSON.stringify(b[id]));
}

export function ItemEditor({ checklist, revisions, initialDraft, editOption, updateFields, ads, updateDetail, rules, changeRelation, pipelines, change, sidebar, changeChildren, open: navigate, initialStage, item, board, people, rows, busy, close, save, error, reload, children }: {
  revisions: RevisionActions;
  initialDraft?: TaskDraft;
  rules: Rules;
  ads: boolean;
  updateFields?: UpdateFields;
  editOption?: EditOption;
  updateDetail: (command: object, message?: string) => Promise<boolean>;
  changeRelation: (action: "link" | "unlink", targetId: string) => void;
  pipelines: Pipeline[]; change: (commands: object[]) => void;
  checklist?: ReactNode; sidebar?: ReactNode; changeChildren: (commands:object[],create?:boolean)=>Promise<boolean>;
  open: (row: WorkItem) => void; initialStage?: string; children?: ReactNode; item?: WorkItem; board: Pipeline; people: Person[]; rows: WorkItem[]; busy: boolean;
  close: () => void; save: (command: object) => void; error: string; reload: () => void;
}) {
  const [properties, setProperties] = useState(item?.properties ?? {});
  const [customized, setCustomized] = useState<Set<string>>(() => new Set());
  const [inputs, setInputs] = useState<Values>(initialDraft?.inputs ?? {});
  const [offerName, setOfferName] = useState(initialDraft?.offerName ?? "");
  const [sourceId, setSourceId] = useState<string | null>(initialDraft?.sourceId ?? null);
  const [code, setCode] = useState(initialDraft?.code ?? "");
  const [ad, setAd] = useState("");
  const [hook, setHook] = useState("");
  const [briefInput, setBrief] = useState<BriefInput>(initialDraft?.briefInput ?? { batch: null, firstAd: null, hooks: "1", bodies: "1" });
  const [kind, setKind] = useState<Kind>(item?.kind ?? (board.title.toLowerCase() === "ofertas" ? "offer" : "task"));
  const [stageId, setStage] = useState(item?.stageId ?? initialStage ?? board.stages[0].id);
  const [assigneeId, setPerson] = useState(initialDraft?.assigneeId ?? item?.assigneeId ?? "");
  const [taskType, setType] = useState<string>(initialDraft?.taskType ?? item?.taskType ?? (board.title.localeCompare("Tráfego", "pt-BR", { sensitivity: "base" }) === 0 ? "creative" : "operational"));
  const [priority, setPriority] = useState<string>(item?.priority ?? "");
  const [offerId, setOffer] = useState(initialDraft?.offerId ?? item?.offerId ?? "");
  const [productId, setProduct] = useState(initialDraft?.productId ?? item?.productId ?? "");
  const [parentId, setParent] = useState("");
  const [title, setTitle] = useState(initialDraft?.title ?? item?.title ?? "");
  const [taskDescription, setTaskDescription] = useState(item?.kind === "task" ? item.description : "");
  const [plainDescription, setPlainDescription] = useState(item?.kind === "task" ? "" : item?.description ?? "");
  const description = kind === "task" ? taskDescription : plainDescription;
  const [dates, setDates] = useState(() => itemDates(item));
  const archived = !!item?.archived;
  const adjustment = board.stages.find(s => !s.completed && s.title.toLowerCase() === "ajuste") ?? board.stages.find(s => !s.completed);
  const ready = item && readyAd(item,board);
  const datesChanged = JSON.stringify(dates) !== JSON.stringify(itemDates(item));
  const propertiesChanged = item && !sameProperties(properties, item.properties);
  const changed = item ? (item.title!==title || item.description!==description || stageId!==item.stageId ||
      (item.assigneeId??"")!==assigneeId || priority!==(item.priority??"") || datesChanged ||
      offerId!==(item.offerId??"") || productId!==(item.productId??"") || (kind==="task"&&taskType!==item.taskType) ||
      propertiesChanged)
    : Boolean(title || description || offerName || sourceId !== null || code || ad || hook || assigneeId || priority || offerId || productId ||
        parentId || dates.startOn || dates.dueOn || Object.keys(properties).length);
  const [commentDrafts, setCommentDrafts] = useState(0);
  const unsaved = changed || commentDrafts > 0;
  useEffect(() => {
    if (!unsaved) return;
    function preserveDraft(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", preserveDraft);
    return () => window.removeEventListener("beforeunload", preserveDraft);
  }, [unsaved]);
  function open(row:WorkItem) {
    if (!unsaved || window.confirm("Descartar as alterações não salvas e abrir a outra tarefa?")) navigate(row);
  }
  const parent = item?.parentId ? rows.find(row => row.id===item.parentId) : undefined;
  const links = item ? rows.filter(row => row.offerId === item.id || row.productId === item.id) : [];
  const available = (type: Kind, current: string) => [
    { id: "", title: "Nenhum vínculo" },
    ...rows.filter(row => row.kind === type && (!row.archived || row.id === current)),
  ];
  const creative = !item && kind === "task" && taskType === "creative";
  const generate = !item && kind === "task" && taskType === "creative_batch";
  const canCreateOffer = board.role === "owner" || pipelines.some(p => p.title.localeCompare("Ofertas", "pt-BR", { sensitivity: "base" }) === 0);
  const mother = !item && kind === "task" && taskType === "mother";
  const creatingOffer = (generate || mother) && offerId === "new";
  const { directory, sources, sourceLabel } = sourceOptions(rows,pipelines,generate && sourceId !== null);
  const reference = item?.creativeBrief?.sourceId && directory.get(item.creativeBrief.sourceId);
  const vsl = !item && kind === "task" && taskType === "vsl";
  const operational = mother || (!item && kind === "task" && taskType === "operational" && !parentId);
  const { offerRule, needsName, preview, existingOffer, brief, total, taskPreview, generatedTitle, missing, namingValues, incomplete } =
    previewTask({ operational, vsl, inputs, generate, creatingOffer, rows, people, rules, offerName, code, productId, offerId, title, assigneeId, briefInput });
  const selectedOfferId = creatingOffer ? existingOffer?.id : offerId;
  const inherited = mother && selectedOfferId ? initialOfferProperties(board, selectedOfferId, rows) : {};
  for (const id of customized) delete inherited[id];
  const draftProperties = { ...inherited, ...properties };
  const requiresOffer = mother || generate || (kind === "task" && taskType === "vsl");
  const automatic = item?.kind === "task" && !archived;
  const [originalTitle, setOriginalTitle] = useState<string | null>(null);
  const [editingText, setEditingText] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const writing = useRef(false);
  const [returned, setReturned] = useState(!!item?.transfer?.returned);
  // A devolução atualiza a tarefa sem desmontar a conversa nem perder seus rascunhos.
  if (item && returned !== !!item.transfer?.returned) {
    setReturned(!!item.transfer?.returned);
    setTitle(item.title);
    setType(item.taskType ?? "operational");
    setStage(item.stageId);
    setTaskDescription(item.description);
    setOffer(item.offerId ?? "");
    setPerson(item.assigneeId ?? "");
    setPriority(item.priority ?? "");
    setProperties(item.properties);
    setDates(itemDates(item));
    setSaved(false);
    setFailed(false);
  }
  const overLimit = description.length > 20000;
  const validTask = !overLimit && !!title.trim() && (!requiresOffer || !!(offerId && assigneeId));
  const draft = automatic && item ? {
    ...editCommand(item), title: title.trim(), description, stageId, taskType,
    offerId: offerId || null, assigneeId: assigneeId || null, priority: priority || null,
    ...(datesChanged ? dateFields(dates) : {}), ...(propertiesChanged ? { properties } : {}),
  } : null;
  async function persist(exit = false) {
    if (!draft || !validTask || busy || writing.current || !changed) return;
    writing.current = true;
    try {
      const ok = await updateDetail(draft);
      setFailed(!ok);
      if (ok) {
        setTitle(draft.title);
        setSaved(true);
      }
      if (ok && exit) close();
    } finally {
      writing.current = false;
    }
  }
  const savePending = useEffectEvent(() => { void persist(); });
  const pending = automatic && changed && validTask && !failed && !busy && !editingText;
  const fingerprint = pending ? JSON.stringify(draft) : "";
  useEffect(() => {
    if (!fingerprint) return;
    const timer = window.setTimeout(() => savePending(), 140);
    return () => window.clearTimeout(timer);
  }, [fingerprint]);
  function dismiss() {
    if (busy || writing.current) return;
    if (automatic && changed && (!validTask || failed)) {
      if (window.confirm("Descartar as alterações não salvas desta tarefa e da conversa?")) close();
      return;
    }
    if (commentDrafts && !window.confirm("Descartar os comentários não enviados e fechar a tarefa?")) return;
    if (!automatic || !changed) return close();
    void persist(true);
  }
  const field = "grid min-w-0 content-start gap-1.5";
  return <Panel sidebar={sidebar && <CommentDraftCount.Provider value={setCommentDrafts}>{sidebar}</CommentDraftCount.Provider>} title={item ? item.title : "Novo item"} busy={busy} close={dismiss}>
    {item && (item.kind === "task" ?
      <TaskChip label="Tipo de tarefa" value={taskType} items={options(taskTypes)} change={setType}
        className="mb-2! flex h-auto px-0 text-xs text-muted-foreground" disabled={archived || busy || !!item.transfer || !!item.batch || !!(ads && ready)} />
      : <p className="text-xs text-muted-foreground">{kindLabels[kind]}</p>)}
    {parent && <Button className="mb-3 max-w-full" variant="ghost" disabled={busy} onClick={()=>open(parent)}>
      <span className="truncate">Subtarefa de {parent.title}</span></Button>}
    <form className="space-y-5" onFocus={event => {
      if (automatic && event.currentTarget.contains(event.target) && event.target.matches("textarea, [contenteditable=true], input[type=text], input:not([type])")) setEditingText(true);
    }} onBlur={() => setEditingText(false)} onSubmit={event => {
      event.preventDefault();
      if (overLimit) return;
      if (automatic) { void persist(); return; }
      const newOffer = creatingOffer ? { title:offerName.trim() || preview?.title, productId:productId || null,
        ...(code.trim() ? { code } : {}) } : undefined;
      const data = { kind, properties: draftProperties, pipelineId: board.id, stageId, title: title.trim() || generatedTitle, description,
        assigneeId: assigneeId || null, priority: priority || null, ...dateFields(dates),
        ...(!item && kind !== "task" && code.trim() ? { code } : {}),
        ...(creative && (ad || hook) ? { ad: Number(ad), hook: Number(hook) } : {}),
        ...(missing.length ? { namingValues } : {}),
        ...(mother && newOffer ? { newOffer } : {}),
        ...(generate ? { brief: { sourceId, newOffer,
          batch: Number(brief.batch), firstAd: Number(brief.firstAd), hooks: Number(brief.hooks), bodies: Number(brief.bodies) } } : {}),
        ...(kind === "offer" ? { productId: productId || null } : {}),
        ...(kind === "task" ? { taskType, offerId: creatingOffer ? null : offerId || null, ...(!item && !generate && parentId ? { parentId } : {}) } : {}),
      };
      save(item ? { ...data, action: "update", id: item.id, version: item.version } : { ...data, action: "create" });
    }}>
      <fieldset className={cn("grid grid-cols-2 gap-4", item?.kind === "task" && "gap-y-5")} disabled={archived || busy}>
        {!item && <div className={field}>Tipo de item<Choice label="Tipo de item" value={kind} items={options(kindLabels)} change={value => setKind(value as Kind)} /></div>}
        {!item && kind === "task" && <div className={field}>Tipo de tarefa<Choice label="Tipo de tarefa" value={taskType} items={options(taskTypes)} change={next => { setType(next); setInputs({}); if (next === "creative_batch" || next === "mother") setParent(""); if (offerId === "new") setOffer(""); }} /></div>}
        {item?.kind === "task" ? (
          <div className="col-span-2 -order-2 min-w-0 break-words font-heading text-2xl font-bold leading-tight">
            {archived ? item.title : originalTitle !== null ? (
              <TaskTitleInput value={title} change={setTitle} limit={200}
                commit={() => {
                  setTitle(value => value.trim() || item.title);
                  setOriginalTitle(null);
                  setEditingText(false);
                }}
                cancel={() => {
                  setTitle(originalTitle);
                  setOriginalTitle(null);
                  setEditingText(false);
                }} />
            ) : <TaskTitleButton title={title} edit={() => setOriginalTitle(title)} />}
          </div>
        ) : <label className={item ? "col-span-2 -order-2 grid min-w-0" : "col-span-2 grid gap-1.5"}>
          <span className={item?"sr-only":""}>Título</span>
          {item ? <textarea aria-label="Título" rows={1} required maxLength={200} value={title}
            className="block w-full min-w-0 resize-none rounded-md bg-transparent p-0 font-heading text-2xl leading-tight font-bold break-words text-foreground outline-none [field-sizing:content] hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
            onChange={event => setTitle(event.target.value.replace(/\n/g, " "))}
            onFocus={event => event.currentTarget.select()}
            onBlur={() => { if (automatic) setTitle(value => value.trim() || item.title); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && title !== item.title) {
                event.preventDefault();
                event.stopPropagation();
                setTitle(item.title);
                event.currentTarget.blur();
              } else if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }} /> : <Input required={!generatedTitle} maxLength={200} value={title}
              placeholder={vsl && activeRule(rules,"vsl") ? "Nome personalizado" : generatedTitle || undefined}
              onChange={event => setTitle(event.target.value)} />}
        </label>}
        {item?.transfer && <CopyRevision key={String(returned)} item={item} board={board} people={people}
          rows={rows} pipelines={pipelines} busy={busy || !!changed} actions={revisions} />}
        <div className={item ? "col-span-2 order-last min-w-0" : "col-span-2 min-w-0"}>
          {kind === "task" ? <WorkDescription key={String(returned)} value={description} change={setTaskDescription} disabled={busy || archived} />
            : <label className="grid gap-1.5">Descrição<textarea className="min-h-24 rounded-lg bg-input p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring" maxLength={20000} value={description} onChange={e => setPlainDescription(e.target.value)} /></label>}
          {overLimit && <p role="alert" className="text-sm text-destructive">A descrição ultrapassa 20 mil caracteres com a formatação. Reduza o conteúdo para salvar.</p>}
        </div>
        {item?.kind === "task" ? <TaskProperties item={item} board={board} people={people} ads={ads && !!ready}
          offers={available("offer",offerId)} stage={stageId} person={assigneeId} priority={priority} dates={dates} offer={offerId}
          setStage={setStage} setPerson={setPerson} setPriority={setPriority} setDates={setDates} setOffer={setOffer}
          pending={!!changed || busy} setAdStatus={status=>{ void updateDetail({action:"adStatus",status}, "Status atualizado."); }} /> : <>
        <div className={field}>Etapa<Choice disabled={archived} label="Etapa" value={stageId} items={board.stages} change={setStage} /></div>
        <div className={field}>Responsável<Choice disabled={archived} label="Responsável" value={assigneeId} change={setPerson}
          items={[{ id: "", title: "Sem responsável" }, ...people.filter(p => p.owner || board.participants[p.id]).map(p => ({ id: p.id, title: p.name }))]} /></div>
        <div className={field}>Prioridade<Choice disabled={archived} label="Prioridade" value={priority} change={setPriority}
          items={[{ id: "", title: "Sem prioridade" }, ...priorities.map(title => ({ id: title, title }))]} /></div>
        <div className={field}>Prazo<WorkDates value={dates} onSave={setDates} disabled={archived} /></div>
        {kind === "offer" && <div className={field}>Produto<Choice disabled={archived} label="Produto" items={available("product", productId)} value={productId} change={setProduct} /></div>}
        {kind === "task" && <div className={field}>Oferta<Choice disabled={archived} label="Oferta" items={[...available("offer", offerId), ...((generate || mother) && canCreateOffer ? [{id:"new", title:"Nova oferta"}] : [])]} value={offerId} change={value => { setOffer(value); setParent(""); setInputs({});
          setBrief({ ...briefInput, batch: null, firstAd: null }); }} /></div>}
        </>}
        {creatingOffer && <>
          <p className="col-span-2 text-muted-foreground">A nova oferta será registrada no portfólio de Ofertas.</p>
          {needsName && <label className={field}>Nome da nova oferta<Input required maxLength={60} value={offerName} onChange={event => setOfferName(event.target.value)} /></label>}
          <label className={field}>Sigla da oferta<Input maxLength={30} value={code} onChange={event => setCode(event.target.value)} /></label>
          <div className={field}>Produto<Choice label="Produto" items={available("product", productId)} value={productId} change={setProduct} /></div>
          {preview?.error && <p className="col-span-2 text-muted-foreground">{preview.error}</p>}
          {preview?.title && (offerRule || existingOffer) && <p className="col-span-2 text-muted-foreground">
            {existingOffer ? "Usar oferta existente" : "Nova oferta"} · {preview.title}
          </p>}
        </>}
        {!item && kind !== "task" && <label className={field}>Sigla<Input maxLength={30} value={code} onChange={e => setCode(e.target.value)} /></label>}
        {item?.code && <p>Sigla · {item.code}</p>}
        {creative && <>
          <label className={field}>Número do anúncio<Input type="number" min={1} max={999999900} required={!!hook}
            value={ad} onChange={e => setAd(e.target.value)} /></label>
          <label className={field}>Número do hook<Input type="number" min={1} max={999999900} required={!!ad}
            value={hook} onChange={e => setHook(e.target.value)} /></label>
          {(ad || hook) && !offerId && <p className="col-span-2">Selecione a oferta para reservar a combinação.</p>}
        </>}
        {item?.ad && item.hook && <p>Anúncio {item.ad} · Hook {item.hook}</p>}
        {missing.map(key => <label key={key} className={field}>{key === "product" && creatingOffer ? "Nome do produto" : fields[key]}
          <Input required maxLength={60} value={inputs[key] ?? ""} onChange={event => setInputs({...inputs,[key]:event.target.value})} />
        </label>)}
        {(vsl || operational) && generatedTitle && <p aria-live="polite" className="col-span-2 break-words font-medium">{generatedTitle}</p>}
        {generate && <>
          {([["batch", "Número da leva"], ["firstAd", "Primeiro anúncio"], ["bodies", "Bodies"], ["hooks", "Hooks"]] as const).map(([key, label]) =>
            <label key={key} className={cn(field, key === "batch" && "col-start-1")}>{label}<Input required type="number" min={1} max={999999900} value={brief[key]}
              onChange={e => setBrief({ ...briefInput, [key]: e.target.value })} /></label>)}
          {taskPreview && <p className="col-span-2 break-words text-muted-foreground" aria-live="polite">
            {"name" in taskPreview ? "Nome da leva · " + taskPreview.name : taskPreview.error}
          </p>}
          <p aria-live="polite" className="col-span-2 text-muted-foreground tabular-nums">
            {total > 500 ? "Limite de 500 criativos por leva." : brief.bodies + " × " + brief.hooks + " = " + total + (total === 1 ? " criativo" : " criativos")}
          </p>
          <label className="col-span-2 flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-4 accent-primary" checked={sourceId !== null}
              onChange={event => setSourceId(event.target.checked ? "" : null)} />Modelagem
          </label>
          {sourceId !== null && <div className="col-span-2 grid min-w-0 gap-1.5">
            <Choice label="Criativo de referência" value={sourceId} disabled={!sources.length} items={sources} change={setSourceId} />
            {!sources.length && <p>Nenhum criativo disponível</p>}
          </div>}
        </>}
        {kind === "task" && !item && !generate && taskType !== "mother" && <div className={field}>Tarefa mãe<Choice label="Tarefa mãe" value={parentId} change={setParent}
          items={available("task", "").filter(row => !("pipelineId" in row) || (!row.parentId && row.pipelineId === board.id && row.offerId === (offerId || null)))} /></div>}
        {item && ready && <div className="col-span-2 min-w-0"><AdUrl task={item} detail /><p className="text-xs text-muted-foreground">URL ilustrativa. Substitua o domínio pelo endereço da página de vendas.</p></div>}
        {item?.kind === "task" ? (board.properties.length > 0 || (updateFields && !archived)) &&
          <section className="rule-fade-t col-span-2 -mt-2 min-w-0 space-y-1 pt-2" aria-label="Personalizadas">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h3 className="px-1.5 text-xs font-medium text-muted-foreground">Personalizadas</h3>
              {updateFields && !archived && <FieldSettings board={board} pipelines={pipelines} update={updateFields} disabled={busy || !!changed}/>}
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(17rem,45%)),1fr))] gap-x-6 gap-y-0.5">
              {orderedFields(board.properties).map(property=><div key={property.id} className="grid min-h-8 min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-start gap-1">
                {updateFields && !archived ? <FieldSettings field={property} board={board} pipelines={pipelines}
                  update={updateFields} disabled={busy || !!changed}/> :
                  <span className="wrap-anywhere px-1.5 py-1.5 text-sm text-muted-foreground" title={property.title}>{property.title}</span>}
                {property.type==="file" ? <FilePicker item={item.id} field={property.id} title={property.title}
                  label={"Editar "+property.title} archived={archived} busy={busy}/> : <FieldPicker field={property} label={"Editar "+property.title} disabled={busy || archived}
                  values={properties[property.id] ?? []}
                  people={people.filter(p => p.owner || board.participants[p.id]).map(p => ({id:p.id,title:p.name}))}
                  editOption={editOption && !archived && !changed ? (option,label,color)=>editOption(board.id,property.id,option,label,color) : undefined}
                  addOption={updateFields && !archived && !changed ? option=>updateFields(board.properties.map(f=>
                    f.id===property.id ? {...f,options:[...f.options,option]} : f)) : undefined}
                  change={values=>setProperties(current=>setProperty(current,property.id,values))}/>}
              </div>)}
            </div>
          </section> : <>
          {board.properties.length > 0 && <h3 className="rule-fade-t col-span-2 pt-2 font-medium">Personalizadas</h3>}
          {orderedFields(board.properties).map(property => <div key={property.id} className={field}>
            <span className="break-words">{property.title}</span>
            {item && property.type==="file" ? <FilePicker item={item.id} field={property.id} title={property.title}
              label={"Editar "+property.title} archived={archived} busy={busy}/> : <PropertyInput field={property} disabled={busy || archived} values={draftProperties[property.id] ?? []}
              people={people.filter(p => p.owner || board.participants[p.id]).map(p => ({ id: p.id, title: p.name }))}
              change={values => {
                setCustomized(previous => new Set(previous).add(property.id));
                setProperties(previous => setProperty(previous, property.id, values));
              }} />}
          </div>)}
        </>}
      </fieldset>
      {item?.creativeBrief && <div className="space-y-1 text-sm">
        <p>{item.creativeBrief.bodies} {item.creativeBrief.bodies === 1 ? "body" : "bodies"} × {item.creativeBrief.hooks} {item.creativeBrief.hooks === 1 ? "hook" : "hooks"}</p>
        {item.creativeBrief.modeled && <p className="break-words">Modelagem de {reference
          ? <button type="button" className="text-left underline" onClick={() => open(reference)}>{sourceLabel(reference)}</button>
          : "criativo indisponível"}</p>}
      </div>}
      {requiresOffer && (!offerId || !assigneeId) && <p>Escolha uma oferta e um responsável para esta tarefa.</p>}
      {error && <div role="alert" className="text-destructive">{error} <Button type="button" variant="ghost" disabled={busy} onClick={() => {
        if (!unsaved || window.confirm("Descartar as alterações não salvas e recarregar as esteiras?")) reload();
      }}>Recarregar</Button></div>}
      <div className="flex gap-2 empty:hidden">
        {automatic && (failed || changed || saved) && <p role="status" className="self-center text-xs text-muted-foreground">
          {failed ? "Alterações não salvas." : changed ? (busy ? "Salvando…" : "Alterações pendentes") : saved ? "Alterações salvas." : ""}
        </p>}
        {automatic && failed && changed && <Button type="submit" variant="outline" disabled={busy || !validTask}>Tentar novamente</Button>}
        {!automatic && !archived && <Button type="submit" disabled={busy || overLimit || !!(creative && (ad || hook) && !offerId) || (!title.trim() && !generatedTitle) || incomplete || (generate && (total > 500 || sourceId === "")) || (creatingOffer && !preview?.title) || (requiresOffer && (!offerId || !assigneeId))}>Salvar</Button>}
        {item && ready && (item.transfer?.side === "video" || board.title.localeCompare("Vídeo", "pt-BR", { sensitivity: "base" }) === 0) && !archived && adjustment && <Button type="button" variant="outline" disabled={busy || changed}
          onClick={() => save({ ...editCommand(item), stageId: adjustment.id })}>Devolver para edição</Button>}
      </div>
    </form>
    {item && <div className="mt-5 space-y-5">
      {links.length > 0 && <section><h3 className="mb-2 font-medium">Itens vinculados</h3>
        {links.map(link => <button type="button" key={link.id} disabled={busy} onClick={()=>open(link)} className="block break-words py-1 text-left hover:underline">{link.title}{link.archived && " · Arquivado"}</button>)}</section>}
      <div className="-mx-2 flex flex-wrap gap-x-1 gap-y-5 empty:hidden [&>section]:order-first [&>section]:mx-2 [&>section]:min-w-0 [&>section]:basis-full">
        <Subtasks rules={rules} item={item} rows={rows} board={board} people={people} busy={busy} open={open} change={changeChildren} />
        {checklist}
        {item.kind === "task" && <RelatedTasks item={item} rows={rows} pipelines={pipelines} busy={busy} open={open} change={changeRelation} />}
      </div>
      <Transfer open={open} item={item} pipelines={pipelines} people={people} rows={rows} busy={busy || Boolean(automatic && changed)} change={change} />
      {children}
      <Button type="button" variant="outline" disabled={busy || (automatic && changed)} onClick={() => save({
          action: archived ? "restore" : "archive", pipelineId: board.id, id: item.id, version: item.version,
        })}>{archived ? "Restaurar" : "Arquivar"}</Button>
      <section><h3 className="mb-2 font-medium">Histórico</h3>
        <p className="text-xs text-muted-foreground">O tempo por etapa inclui espera e não mede esforço.</p>
        <ol>{item.events.map((event, index) => {
          const last = item.events[index - 1];
          const next = item.events.slice(index + 1).find(e => e.currentStage !== event.currentStage || e.snapshot.archived);
          const duration = next && !event.snapshot.archived && (!last || last.snapshot.archived || last.currentStage !== event.currentStage)
            ? Math.floor((Date.parse(next.recordedAt) - Date.parse(event.recordedAt)) / 1000) : null;
          const related = event.relation && rows.find(row => row.id === event.relation?.targetId);
          const action = !last ? "Criação" : event.snapshot.archived !== last.snapshot.archived
            ? event.snapshot.archived ? "Arquivamento" : "Restauração"
            : event.completed !== last.completed ? event.completed ? "Conclusão" : "Reabertura"
            : event.previousStage === event.currentStage ? "Edição" : "Mudança de etapa";
          return <li className="border-b py-3" key={event.version}>
            <p>{action} · {last && event.previousStage !== event.currentStage && last.stageTitle + " → "}{event.stageTitle}</p>
            {related && <p>{event.relation?.linked ? "Vinculou" : "Desvinculou"} {related.title}.</p>}
            {JSON.stringify(itemDates(event.snapshot)) !== JSON.stringify(itemDates(last?.snapshot)) &&
              <p>Datas · {describeDemoDrDateRange(itemDates(event.snapshot)) ?? "Sem datas"}</p>}
            {event.snapshot.adStatus && event.snapshot.adStatus !== last?.snapshot.adStatus &&
              <p>Ads prontos · {event.snapshot.adStatus}</p>}
            {duration !== null && <p className="text-xs tabular-nums">{Math.floor(duration / 3600)} h {Math.floor(duration / 60) % 60} min {duration % 60} s na etapa</p>}
            <p className="text-xs text-muted-foreground">{nameOf(people, event.actorId)} · {new Date(event.recordedAt).toLocaleString("pt-BR")} · v{event.version}</p>
          </li>;
        }).reverse()}</ol>
      </section>
    </div>}
  </Panel>;
}
