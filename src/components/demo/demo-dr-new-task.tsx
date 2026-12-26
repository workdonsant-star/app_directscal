"use client";

import { Plus, UserRound } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Popover } from "@base-ui/react/popover";
import { PopoverContent } from "@/components/ui/popover";
import { buttonVariants } from "@/components/ui/button";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { creativeBriefSchema, demoDrBoardIdentity, demoDrPipelineIds, demoDrOwners, demoDrTaskTypeLabels, demoDrTaskTypeSchema, type DemoDrPipelineId, type DemoDrStatus } from "@/lib/data/demo/demo-dr-operations";
import { requiredFields, taskNamingRequirements, type Values } from "@/lib/contracts/nomenclature";
import { NamingInputs } from "./demo-naming";
import { creativeSources, createDemoDrTask, demoNamingRules, maxBatchCreatives, previewTaskNames } from "@/lib/data/demo/demo-state";
import { DemoDrOfferIcon, useDemoDrOffers } from "./demo-dr-offer-picker";
import { withDemoDrMove } from "./demo-dr-subtasks";
import { DemoDrAvatar } from "./demo-dr-person";
import { useDemo, updateDemo, withDemoDrActivity } from "./demo-store";

const emptyBrief = { hooks: "", bodies: "", sourceId: null as string | null };
const newOfferOption = "__new-offer";
const selectableType = demoDrTaskTypeSchema.exclude(["mother"]);
const taskTypes = selectableType.options.map(value => ({ value, label: demoDrTaskTypeLabels[value] }));
const ownerOptions = demoDrOwners.map(value => ({ value, label: value }));

type NewTaskProps = {
  pipeline: DemoDrPipelineId;
  status: DemoDrStatus;
  owner: string;
  offerId: string | null;
  onCreated: (title: string) => void;
};

export function DemoDrNewTaskButton({ pipeline, onCreated, ...defaults }: Omit<NewTaskProps, "status" | "pipeline"> & { pipeline?: DemoDrPipelineId }) {
  const { state } = useDemo();
  const [open, setOpen] = useState(false);
  const [destination, setDestination] = useState<DemoDrPipelineId>();
  const target = pipeline ?? destination;
  return (
    <Popover.Root open={open} onOpenChange={(next) => { if (next) setDestination(undefined); setOpen(next); }}>
      <Popover.Trigger className={buttonVariants({ className: "ml-2 px-4" })}>Nova</Popover.Trigger>
      <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass, "max-h-[70vh] w-80 overflow-y-auto p-3")}>
        {target ? <DemoDrNewTask {...defaults} embedded pipeline={target} status="A fazer"
          onCreated={(title) => { setOpen(false); onCreated(title); }} /> : <>
          <p className="px-2 pb-2 text-sm font-medium">Escolha a esteira</p>
          {demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).filter((id) => id !== "kickoff").map((id) => (
            <button key={id} type="button" className="flex w-full cursor-pointer rounded-md px-2 py-1.5 text-sm hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setDestination(id)}>{demoDrBoardIdentity(id, state.drBoardViews).name}</button>
          ))}
        </>}
      </PopoverContent>
    </Popover.Root>
  );
}

export function DemoDrNewTask({ pipeline, status, owner, offerId, onCreated, embedded = false }: NewTaskProps & { embedded?: boolean }) {
  const { state } = useDemo();
  const [values, setValues] = useState<Values>({});
  const offers = useDemoDrOffers();
  const [adding, setAdding] = useState(false);
  const [taskType, setTaskType] = useState<(typeof selectableType.options)[number]>("operational");
  const [brief, setBrief] = useState(emptyBrief);
  const isBatch = taskType === "creative_batch";
  const sources = isBatch && brief.sourceId !== null ? creativeSources(state) : [];
  const [title, setTitle] = useState("");
  const [person, setPerson] = useState(demoDrOwners.includes(owner) ? owner : "");
  const [selectedOffer, setSelectedOffer] = useState(offerId);
  const [newOfferName, setNewOfferName] = useState("");
  const [error, setError] = useState("");
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const offerNameRef = useRef<HTMLInputElement>(null);
  const focusAfterSelection = useRef<"title" | "offer-name" | null>(null);
  const { offer: requiresOffer, owner: requiresOwner } = taskNamingRequirements(demoNamingRules(state), taskType);
  const offerOptions = [
    ...offers.map(offer => ({ value: offer.id, label: offer.name })),
    ...(isBatch ? [{ value: newOfferOption, label: "Nova oferta" }] : []),
  ];

  const close = useCallback(() => {
    setTitle("");
    setBrief(emptyBrief);
    setValues({});
    setTaskType("operational");
    setPerson(demoDrOwners.includes(owner) ? owner : "");
    setSelectedOffer(offerId);
    setNewOfferName("");
    setError("");
    focusAfterSelection.current = null;
    setAdding(false);
  }, [offerId, owner, setError, setBrief]);

  useEffect(() => {
    if (!adding) return;
    const column = formRef.current?.closest("[data-task-column]");
    function handleOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node) || column?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-task-creation-popup]")?.getAttribute("data-task-creation-popup") === formId) return;
      close();
    }
    document.addEventListener("pointerdown", handleOutside, true);
    return () => document.removeEventListener("pointerdown", handleOutside, true);
  }, [adding, close, formId]);

  function restoreFieldFocus(open: boolean) {
    if (open || !focusAfterSelection.current) return;
    const target = focusAfterSelection.current;
    focusAfterSelection.current = null;
    if (formRef.current?.querySelector('[aria-expanded="true"]')) return;
    if (target === "offer-name") offerNameRef.current?.focus();
    else titleRef.current?.focus();
  }

  const input = {
    title, pipeline, status, taskType, namingValues: values,
    creativeBrief: isBatch ? { hooks: Number(brief.hooks), bodies: Number(brief.bodies), sourceId: brief.sourceId } : undefined,
    owner: requiresOwner ? person : owner,
    offerId: requiresOffer ? (selectedOffer === newOfferOption ? null : selectedOffer) : offerId,
    newOfferName: isBatch && selectedOffer === newOfferOption ? newOfferName : undefined,
  };
  const preview = previewTaskNames(state, input);
  const { name, taskRule, offerRule, creativeRule } = preview;
  const total = Number(brief.bodies) * Number(brief.hooks);
  const validCounts = [brief.bodies, brief.hooks].every(value => Number.isSafeInteger(Number(value)) && Number(value) > 0);

  const isVsl = taskType === "vsl";
  const showNaming = !requiresOffer || !!preview.existing || preview.creatingOffer;
  const liveError = !showNaming || isVsl ? "" : preview.error;

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!showNaming) { setError("Selecione uma oferta."); return; }
    if (preview.error) { setError(preview.error); return; }
    if (!name) { setError("Informe o título da tarefa."); titleRef.current?.focus(); return; }
    if (requiresOwner && !person) { setError("Selecione uma pessoa responsável."); return; }
    if (isBatch && selectedOffer === newOfferOption && !preview.offerName) {
      setError("Informe o nome da nova oferta.");
      offerNameRef.current?.focus();
      return;
    }
    if (isBatch && brief.sourceId === "") { setError("Selecione o criativo de referência."); return; }
    if (isBatch && !creativeBriefSchema.safeParse(input.creativeBrief).success) {
      setError("Informe números inteiros maiores que zero para hooks e bodies.");
      return;
    }
    try {
      let resolvedOfferId: string | null = null;
      updateDemo(current => {
        const result = createDemoDrTask(current, input);
        resolvedOfferId = result.offerId;
        let next = withDemoDrMove(result.state, result.taskId, null, status, "Criou a tarefa.");
        if (result.offerTaskId) next = withDemoDrActivity(next, result.offerTaskId, "Criou a oferta.", { from: null, to: "A fazer" });
        return next;
      });
      setTitle("");
      setBrief(emptyBrief);
      setError("");
      if (selectedOffer === newOfferOption) { setSelectedOffer(resolvedOfferId); setNewOfferName(""); }
      setValues({});
      onCreated(name);
      titleRef.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a tarefa.");
    }
  }

  if (!adding && !embedded) {
    return (
      <button type="button" onClick={() => setAdding(true)}
        className="mt-2 flex h-8 w-full shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-sm text-muted-foreground outline-none hover:bg-background/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <Plus aria-hidden="true" className="size-4" />Nova tarefa
      </button>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={create} onKeyDown={(event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !event.currentTarget.contains(target)) return;
      if (!embedded && event.key === "Escape" && target.getAttribute("aria-expanded") !== "true") {
        event.preventDefault(); event.stopPropagation(); close();
      }
      if (event.key === "Enter" && !event.nativeEvent.isComposing && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement)) {
        event.preventDefault(); event.currentTarget.requestSubmit();
      }
    }}
      aria-label="Criar tarefa" className={cn("shrink-0 space-y-2", !embedded && "mt-2 rounded-lg bg-background p-3")}>
      {(!taskRule || [taskRule, creativeRule].some(rule => requiredFields(rule).includes("custom"))) && <textarea ref={titleRef} autoFocus required rows={2} maxLength={160} aria-label="Título da nova tarefa" placeholder={taskRule ? "Nome personalizado" : "Título da tarefa"}
        value={title} onChange={event => { setTitle(event.target.value.replace(/\n/g, " ")); setError(""); }}
        className="block w-full resize-none bg-transparent p-0 text-ui-title leading-snug font-semibold outline-none [field-sizing:content] placeholder:font-normal placeholder:text-muted-foreground" />}
      <Select value={taskType} items={taskTypes} onOpenChangeComplete={restoreFieldFocus} onValueChange={value => {
        const parsed = selectableType.safeParse(value);
        if (!parsed.success) return;
        setValues({});
        setBrief(emptyBrief);
        setTaskType(parsed.data);
        if (parsed.data !== "creative_batch" && selectedOffer === newOfferOption) setSelectedOffer(null);
        focusAfterSelection.current = "title";
        setError("");
      }}>
        <SelectTrigger aria-label="Tipo de tarefa" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent data-task-creation-popup={formId}>{taskTypes.map(type => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}</SelectContent>
      </Select>
      {requiresOwner && (
        <Select value={person || null} items={ownerOptions} onOpenChangeComplete={restoreFieldFocus} onValueChange={value => { if (typeof value === "string") setPerson(value); focusAfterSelection.current = "title"; setError(""); }}>
          <SelectTrigger aria-label="Pessoa responsável" className="w-full gap-2">
            {person ? <DemoDrAvatar name={person} className="size-5" /> : <UserRound aria-hidden="true" className="size-4 shrink-0" />}
            <SelectValue placeholder="Selecionar pessoa" className="flex-1" /></SelectTrigger>
          <SelectContent data-task-creation-popup={formId}>{ownerOptions.map(option => <SelectItem key={option.value} value={option.value}><span className="flex items-center gap-2"><DemoDrAvatar name={option.label} />{option.label}</span></SelectItem>)}</SelectContent>
        </Select>
      )}
      {requiresOffer && <>
        <Select value={selectedOffer} items={offerOptions} onOpenChangeComplete={restoreFieldFocus} onValueChange={value => { if (typeof value === "string") setSelectedOffer(value); setValues({}); focusAfterSelection.current = value === newOfferOption ? "offer-name" : "title"; setError(""); }}>
          <SelectTrigger aria-label="Oferta da tarefa" className="w-full"><SelectValue placeholder="Selecionar oferta" /></SelectTrigger>
          <SelectContent data-task-creation-popup={formId}>
            {offers.map(offer => <SelectItem key={offer.id} value={offer.id}><span className="flex items-center gap-2"><DemoDrOfferIcon offer={offer} />{offer.name}</span></SelectItem>)}
            {isBatch && <SelectItem value={newOfferOption}><Plus aria-hidden="true" />Nova oferta</SelectItem>}
          </SelectContent>
        </Select>
        {isBatch && selectedOffer === newOfferOption && (!offerRule || requiredFields(offerRule).includes("custom")) && <Input ref={offerNameRef} required value={newOfferName} maxLength={60} aria-label="Nome da nova oferta" placeholder="Nome da nova oferta" onChange={event => { setNewOfferName(event.target.value); setError(""); }} />}
      </>}
      {isBatch && <>
        <div className="grid grid-cols-2 gap-2">
          {(["hooks", "bodies"] as const).map(field => (
            <label key={field} className="min-w-0 space-y-1 text-sm font-medium">
              <span>{field === "hooks" ? "Hooks" : "Bodies"}</span>
              <Input type="number" min={1} step={1} required placeholder="Qtd." value={brief[field]}
                onChange={event => { setBrief({ ...brief, [field]: event.target.value }); setError(""); }} />
            </label>
          ))}
        </div>
        {validCounts && <p aria-live="polite" className="text-sm font-medium tabular-nums">
          {total > maxBatchCreatives ? `Limite de ${maxBatchCreatives} criativos por leva.` :
            `${Number(brief.bodies)} × ${Number(brief.hooks)} = ${total} ${total === 1 ? "criativo" : "criativos"}`}
        </p>}
        <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={brief.sourceId !== null}
            onChange={event => { setBrief({ ...brief, sourceId: event.target.checked ? "" : null }); setError(""); }} />
          Modelagem
        </label>
        {brief.sourceId !== null && <Select value={brief.sourceId || null} items={sources} disabled={!sources.length}
          onValueChange={value => { if (value) setBrief({ ...brief, sourceId: value }); setError(""); }}>
          <SelectTrigger aria-label="Criativo de referência" className="h-auto min-h-8 w-full py-1.5">
            <SelectValue className="whitespace-normal break-words" placeholder={sources.length ? "Criativo de referência" : "Nenhum criativo disponível"} />
          </SelectTrigger>
          <SelectContent data-task-creation-popup={formId} className="max-w-[min(22rem,90vw)]">
            {sources.map(item => <SelectItem key={item.value} value={item.value} className="whitespace-normal break-words">{item.label}</SelectItem>)}
          </SelectContent>
        </Select>}
      </>}
      {showNaming && <NamingInputs rules={[offerRule, taskRule, creativeRule]}
        linked={preview.linked} generated={["parent", "ad", "hook"]} values={preview.batch === undefined ? values : { ...values, batch: preview.batch }} onChange={next => { setValues(next); setError(""); }} />}
      {offerRule && !preview.error && <p className="text-sm">Oferta · {preview.offerName}</p>}
      {showNaming && (taskRule || offerRule) && <>
        {(liveError || (taskRule && !preview.error)) && (
          <p aria-live="polite" className="break-words text-sm font-medium">{liveError || name}</p>
        )}
      </>}
      {showNaming && (embedded || isBatch || taskRule || offerRule) && <button type="submit" className={buttonVariants()}>Criar tarefa</button>}
      {error && error !== liveError && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {!isVsl && <p className="text-xs text-muted-foreground">{!taskRule && "Enter cria. "}Esc ou clique fora cancela.</p>}
    </form>
  );
}
