import { Popover } from "@base-ui/react/popover";
import { Plus } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useId, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PopoverContent } from "@/components/ui/popover";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { fields, taskNamingRequirements, type Rules } from "@/lib/contracts/nomenclature";
import type { WorkItem } from "@/lib/contracts/mappers";
import { cn } from "@/lib/utils";
import { Choice, type Person, type Pipeline } from "./controls";
import { previewTask, sourceOptions, type TaskDraft } from "./task-creation";

type Props = {
  board: Pipeline; pipelines: Pipeline[]; rows: WorkItem[]; people: Person[]; actorId: string;
  rules: Rules; busy: boolean; stage?: Pipeline["stages"][number];
  expand: (stage: string, draft?: TaskDraft) => void;
  save: (command: object) => Promise<{ id?: string; offerId?: string | null }>;
};

const emptyBrief = { batch:null, firstAd:null, bodies:"", hooks:"" };
const types = [
  {id:"creative_batch",title:"Leva de criativos"},
  {id:"vsl",title:"Tarefa de VSL"},
  {id:"operational",title:"Operacional"},
] satisfies {id:TaskDraft["taskType"];title:string}[];

export function QuickTask(props: Props) {
  const [open,setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const form = open && <QuickForm {...props} close={(focus = false) => {
    setOpen(false);
    if (focus) requestAnimationFrame(() => trigger.current?.focus());
  }} />;
  if (props.stage) return form || <button type="button" ref={trigger} disabled={props.busy}
    aria-label={"Adicionar em "+props.stage.title} onClick={()=>setOpen(true)}
    className="flex h-8 w-full shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-sm text-muted-foreground outline-none hover:bg-background/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
    <Plus aria-hidden="true" className="size-4"/>Nova tarefa
  </button>;
  return <Popover.Root open={open} onOpenChange={next=>{if(!props.busy)setOpen(next);}}>
    <Popover.Trigger disabled={props.busy} className={buttonVariants({className:"ml-2 px-4"})}>Nova</Popover.Trigger>
    <PopoverContent side="bottom" align="end" className={cn(menuSurfaceClass,"max-h-[70vh] w-80 overflow-y-auto p-3",props.busy && "invisible")}>
      {form}
    </PopoverContent>
  </Popover.Root>;
}

function QuickForm({stage,board,pipelines,people,actorId,rules,rows,busy,save,expand,close}:Props & {close:(focus?:boolean)=>void}) {
  const popupId=useId();
  const form=useRef<HTMLFormElement>(null);
  const titleField=useRef<HTMLTextAreaElement>(null);
  const offerField=useRef<HTMLInputElement>(null);
  const focusAfterSelection=useRef<"offer"|"title"|null>(null);
  const writing=useRef(false);
  const focusAfterSave=useRef(false);
  const nextTitle=useRef("");
  const submitNext=useRef(false);
  const [composingNext,setComposingNext]=useState(false);
  const [error,setError]=useState("");
  const [draft,setDraft]=useState<TaskDraft>(()=>({
    title:"",taskType:"operational",assigneeId:board.preferences.assignee || actorId,
    offerId:board.preferences.offer || "",offerName:"",code:"",productId:"",inputs:{},sourceId:null,briefInput:emptyBrief,
  }));
  useLayoutEffect(()=>{
    if (!busy && focusAfterSave.current) {
      focusAfterSave.current=false;
      titleField.current?.focus();
      if (submitNext.current) {
        submitNext.current=false;
        form.current?.requestSubmit();
      }
    }
  },[busy,draft]);
  const {title,taskType,assigneeId,offerId,offerName,code,productId,inputs,sourceId,briefInput}=draft;
  const stageId=stage?.id ?? board.stages.find(s=>!s.completed && s.title.trim().toLowerCase()==="a fazer")?.id ?? board.stages.find(s=>!s.completed)?.id ?? board.stages[0].id;
  const generate=taskType==="creative_batch";
  const creatingOffer=generate && offerId==="new";
  const requires=taskNamingRequirements(rules,taskType);
  const {rule,required,needsName,preview,brief,total,taskPreview,generatedTitle,missing,namingValues,incomplete}=
    previewTask({...draft,operational:taskType==="operational",vsl:taskType==="vsl",generate,creatingOffer,rows,people,rules});
  const {sources}=sourceOptions(rows,pipelines,generate && sourceId!==null);
  const available=rows.filter(row=>row.kind==="offer"&&!row.archived);
  const products=rows.filter(row=>row.kind==="product"&&!row.archived);
  const canCreate=board.role==="owner"||pipelines.some(p=>p.title.localeCompare("Ofertas","pt-BR",{sensitivity:"base"})===0);
  const outside=useEffectEvent(()=>{if(!busy&&!writing.current)close();});
  useEffect(()=>{
    if(!stage)return;
    const column=form.current?.closest("section");
    function dismiss(event:PointerEvent) {
      const target=event.target;
      if(!(target instanceof Element)||column?.contains(target)||
        target.closest("[data-task-creation-popup]")?.getAttribute("data-task-creation-popup")===popupId)return;
      outside();
    }
    document.addEventListener("pointerdown",dismiss,true);
    return ()=>document.removeEventListener("pointerdown",dismiss,true);
  },[stage,popupId]);
  function edit(values:Partial<TaskDraft>) {
    setError("");
    setDraft(previous=>({...previous,...values}));
  }
  async function submit() {
    if(busy||writing.current)return;
    if(requires.owner&&!assigneeId)return setError("Selecione uma pessoa responsável.");
    if(requires.offer&&!offerId)return setError("Selecione uma oferta.");
    if(creatingOffer&&!preview?.title)return setError(preview?.error || "Informe o nome da nova oferta.");
    if(!title.trim()&&!generatedTitle&&!rule)return setError("Informe o título da tarefa.");
    if(incomplete)return setError(taskPreview && "error" in taskPreview ? taskPreview.error : "Preencha os campos da nomenclatura.");
    if(generate && (!total || total>500))return setError("Informe de 1 a 500 criativos por leva.");
    if(generate && sourceId==="")return setError("Selecione o criativo de referência.");
    writing.current=true;
    const consecutive = stage && !generate && (!rule || required.has("custom"));
    if (consecutive) {
      setComposingNext(true);
      edit({title:nextTitle.current,inputs:{}});
    }
    try {
      const result=await save({action:"create",kind:"task",stageId,taskType,title:title.trim()||generatedTitle,
        assigneeId:assigneeId||null,offerId:creatingOffer?null:offerId||null,priority:board.preferences.priority||null,
        ...(missing.length?{namingValues}:{}),
        ...(generate?{brief:{sourceId,batch:Number(brief.batch),firstAd:Number(brief.firstAd),bodies:Number(brief.bodies),hooks:Number(brief.hooks),
          ...(creatingOffer?{newOffer:{title:offerName.trim()||preview?.title,productId:productId||null,...(code.trim()?{code}:{})}}:{})}}:{})});
      if(!stage){close();return;}
      focusAfterSave.current=true;
      if (!result.id) submitNext.current=false;
      if (consecutive) nextTitle.current="";
      else edit({title:"",inputs:{},briefInput:emptyBrief,sourceId:null,offerName:"",code:"",productId:"",offerId:result.offerId??""});
    } catch(cause) {
      submitNext.current=false;
      if (consecutive) {
        setDraft(draft);
        focusAfterSave.current=true;
      }
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : "Falha na comunicação. Confira o quadro antes de tentar novamente.");
    } finally {writing.current=false;setComposingNext(false);}
  }
  const choice={popupId,className:"w-full",onOpenChangeComplete:(open:boolean)=>{
    if(open||!focusAfterSelection.current)return;
    const next=focusAfterSelection.current==="offer"?offerField.current:titleField.current;
    focusAfterSelection.current=null;
    if(form.current?.querySelector('[aria-expanded="true"]'))return;
    next?.focus();
  }};
  if (stage && busy && !composingNext) return null;
  return <form ref={form} aria-label="Criar tarefa" className={cn("min-w-0 text-sm",stage&&"shrink-0 max-h-[min(60vh,26rem)] overflow-y-auto rounded-lg bg-background p-3")}
    onSubmit={event=>{event.preventDefault();void submit();}}
    onKeyDown={event=>{
      const target=event.target;
      if(!(target instanceof HTMLElement)||!event.currentTarget.contains(target)||event.nativeEvent.isComposing)return;
      if(stage&&event.key==="Escape"&&target.getAttribute("aria-expanded")!=="true"&&!busy){
        event.preventDefault();event.stopPropagation();close(true);
      }
      if(event.key==="Enter"&&(target instanceof HTMLTextAreaElement||target instanceof HTMLInputElement)){
        event.preventDefault();
        if (composingNext) {
          if (title.trim() && !event.repeat) submitNext.current=true;
          return;
        }
        event.currentTarget.requestSubmit();
      }
    }}>
    {(!rule||required.has("custom"))&&<textarea disabled={busy && !composingNext} autoFocus ref={titleField} rows={2} maxLength={160}
        aria-label="Título da nova tarefa" placeholder={rule?"Nome personalizado":"Título da tarefa"}
        className="block w-full resize-none bg-transparent p-0 text-ui-title leading-snug font-semibold outline-none [field-sizing:content] placeholder:font-normal placeholder:text-muted-foreground"
        value={title} onChange={event=>{
          const value=event.target.value.replace(/\n/g," ");
          if (composingNext) {
            nextTitle.current=value;
            submitNext.current=false;
          }
          edit({title:value});
        }}/>}
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <Choice {...choice} label="Tipo de tarefa" items={types} value={taskType} change={next=>{
        const type=types.find(entry=>entry.id===next);
        focusAfterSelection.current="title";
        if(type)edit({taskType:type.id,inputs:{},briefInput:emptyBrief,sourceId:null,offerId:creatingOffer?"":offerId});
      }}/>
      {requires.owner&&<Choice {...choice} label="Pessoa responsável" value={assigneeId}
        items={people.filter(p=>p.owner||board.participants[p.id]).map(p=>({id:p.id,title:p.name}))}
        change={assigneeId=>{focusAfterSelection.current="title";edit({assigneeId});}}/>}
      {requires.offer&&<Choice {...choice} label="Oferta da tarefa" placeholder="Selecionar oferta" value={offerId}
        items={[...available,...(generate&&canCreate?[{id:"new",title:"Nova oferta"}]:[])]}
        change={offerId=>{focusAfterSelection.current=offerId==="new"?"offer":"title";edit({offerId,inputs:{}});}}/>}
      {creatingOffer&&<>
        {needsName&&<Input ref={offerField} aria-label="Nome da nova oferta" maxLength={60} placeholder="Nome da nova oferta"
          value={offerName} onChange={event=>edit({offerName:event.target.value})}/>}
        <Input aria-label="Sigla da oferta" maxLength={30} placeholder="Sigla da oferta" value={code} onChange={event=>edit({code:event.target.value})}/>
        {products.length>0&&<Choice {...choice} label="Produto" value={productId}
          items={[{id:"",title:"Sem produto"},...products]} change={productId=>edit({productId,inputs:{}})}/>}
        {preview?.title&&<p>{preview.existing?"Usar oferta existente":"Nova oferta"} · {preview.title}</p>}
      </>}
      {generate&&<>
        <div className="grid grid-cols-2 gap-2">{(["bodies","hooks"] as const).map(key=>
          <label className="grid gap-1" key={key}>{key==="bodies"?"Bodies":"Hooks"}
            <Input type="number" step={1} min={1} placeholder="Qtd." value={briefInput[key]}
              onChange={event=>edit({briefInput:{...briefInput,[key]:event.target.value}})}/>
          </label>)}</div>
        {total>0&&<p aria-live="polite" className="tabular-nums">{total>500?"Limite de 500 criativos por leva.":total+(total===1?" criativo":" criativos")}</p>}
        <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-primary"
          checked={sourceId!==null} onChange={event=>edit({sourceId:event.target.checked?"":null})}/>Modelagem</label>
        {sourceId!==null&&<Choice {...choice} label="Criativo de referência" value={sourceId} disabled={!sources.length}
          items={sources} change={sourceId=>edit({sourceId})}/>}
        {sourceId!==null&&!sources.length&&<p>Nenhum criativo disponível</p>}
      </>}
      {missing.map(key=><label className="grid gap-1" key={key}>{fields[key]}
        <Input maxLength={60} value={inputs[key]??""} onChange={event=>edit({inputs:{...inputs,[key]:event.target.value}})}/>
      </label>)}
      {generatedTitle&&<p aria-live="polite" className="break-words">{generatedTitle}</p>}
      {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-1">
        {(!stage||requires.offer||rule)&&<Button type="submit">Criar tarefa</Button>}
        <Button type="button" variant="ghost" size="sm" onClick={()=>{
          close();
          expand(stageId,taskType==="operational"&&!title&&!offerId&&assigneeId===actorId&&!board.preferences.assignee&&!rule?undefined:draft);
        }}>Mais opções</Button>
      </div>
      {taskType!=="vsl"&&<p className="text-xs text-muted-foreground">{!rule&&"Enter cria. "}Esc ou clique fora cancela.</p>}
    </fieldset>
  </form>;
}
