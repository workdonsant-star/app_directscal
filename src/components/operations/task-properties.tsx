import { TaskOfferPicker } from "@/components/task-offer-picker";
import { subtaskStyles, TaskChipSelect, taskChipClass as chip } from "@/components/task-fields";
import { CalendarDays, CircleDashed, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { DemoDrLeadTime, useDemoDrNow } from "@/components/demo/demo-dr-lead-time";
import { DemoDrPriorityIcon } from "@/components/demo/demo-dr-priority";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { WorkItem } from "@/lib/contracts/mappers";
import { demoDrLeadTimeWindow } from "@/lib/data/demo/demo-dr-offer-summary";
import { cn } from "@/lib/utils";
import { waitingForCopy, nameOf, priorities, type Person, type Pipeline } from "./controls";
import { itemDates, WorkDates } from "./dates";
import { StageMarker } from "./stage-marker";
import { statusId, trafficStages } from "./stages";

type Option = { id: string; title: string; completed?: boolean };
const arrival = new Intl.DateTimeFormat("pt-BR", { dateStyle:"short", timeStyle:"short", timeZone:"America/Sao_Paulo" });

type ChipProps = {
  label: string;
  value: string;
  items: Option[];
  change: (id: string) => void;
  disabled?: boolean;
  icon?: (option: Option) => ReactNode;
  fallback?: string;
  className?: string;
  iconOnly?: boolean;
};

export function TaskChip({ label, value, items, change, disabled, icon, fallback, className, iconOnly }: ChipProps) {
  const current = items.find(item => item.id === value) ?? { id:value, title:fallback ?? label };
  const render = (option: Option, hideLabel = false) => <>{icon?.(option)}<span className={hideLabel ? "sr-only" : "truncate"}>{option.title}</span></>;
  if (disabled) return <span className={cn(chip,"cursor-default", className)} title={iconOnly ? current.title : label}>{render(current, iconOnly)}</span>;
  return <TaskChipSelect label={label} accessibleName={label} title={iconOnly ? current.title : label}
    value={value} options={items.map(item=>({value:item.id,label:item.title}))}
    onChange={change} display={render(current, iconOnly)} className={cn(chip, className)}
    renderOption={(id,title) => <span className="flex min-w-0 items-center gap-2">
      {render(items.find(option => option.id === id) ?? {id,title})}
    </span>} />;
}

type TaskFieldProps = Pick<ChipProps, "label" | "value" | "disabled" | "change"> & { cell?: boolean };

export function TaskOwner({ cell, ...props }: TaskFieldProps & Pick<ChipProps, "items" | "fallback">) {
  return <TaskChip {...props} className={cell ? cn(subtaskStyles.control, "max-w-48") : undefined}
    icon={({id, title}) => id ? (
      <Avatar size="sm" className={cn("after:border-0", cell && "data-[size=sm]:size-5")} aria-hidden="true">
        <AvatarFallback className="font-medium text-foreground">
          {title.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}
        </AvatarFallback>
      </Avatar>
    ) : <UserRound className="size-4 text-muted-foreground" />} />;
}

export function TaskPriority({ cell, optional, ...props }: TaskFieldProps & { optional?: boolean }) {
  return <TaskChip {...props} className={cell ? cn(subtaskStyles.control, "min-w-max gap-2") : undefined}
    items={[...(optional ? [{ id: "", title: "Sem prioridade" }] : []), ...priorities.map(title => ({ id: title, title }))]}
    icon={({id}) => id ? <DemoDrPriorityIcon priority={id as NonNullable<WorkItem["priority"]>} />
      : <CircleDashed className="size-3.5 text-muted-foreground" />} />;
}

function LeadTime({ dates, done, doneAt }: { dates: ReturnType<typeof itemDates>; done: boolean; doneAt: string | null }) {
  const now = useDemoDrNow();
  return <DemoDrLeadTime done={done} window={now === null ? undefined : demoDrLeadTimeWindow({...dates,done,doneAt},now)} />;
}

export function TaskProperties({ item, board, people, ads, offers, stage, person, priority, dates, offer,
  setStage, setPerson, setPriority, setDates, setOffer, setAdStatus, pending }: {
  item: WorkItem; board: Pipeline; people: Person[]; ads: boolean; offers: Option[];
  stage: string; person: string; priority: string; dates: ReturnType<typeof itemDates>; offer: string;
  setStage: (id:string)=>void; setPerson: (id:string)=>void; setPriority: (id:string)=>void;
  setDates: (dates:ReturnType<typeof itemDates>)=>void; setOffer: (id:string)=>void;
  setAdStatus: (status:string)=>void; pending: boolean;
}) {
  const video = ads && (item.transfer?.side === "video" || board.title.localeCompare("Vídeo","pt-BR",{sensitivity:"base"})===0);
  const traffic = video || board.title.localeCompare("Tráfego","pt-BR",{sensitivity:"base"})===0;
  const arrived = video ? item.completedAt : item.createdAt;
  return <section aria-label="Propriedades" className="col-span-2 -mx-2 grid grid-cols-1 items-start justify-items-start gap-x-6 gap-y-0.5 sm:grid-cols-2">
    <TaskChip label={ads ? "Status" : "Etapa"} disabled={item.archived || waitingForCopy(item) || (video && pending)}
      value={video ? item.adStatus ?? trafficStages[0] : stage}
      items={video ? trafficStages.map(title=>({id:title,title})) : board.stages}
      change={video ? setAdStatus : setStage}
      icon={option=><StageMarker color={board.preferences.stageColors?.[option.id]} phase={statusId(option.title,!!option.completed,traffic)} />} />
    <TaskOwner label="Responsável" value={person} disabled={item.archived || ads} change={setPerson} fallback={nameOf(people,person)}
      items={[{id:"",title:"Sem responsável"}, ...people.filter(p=>p.owner || board.participants[p.id]).map(p=>({id:p.id,title:p.name}))]} />
    <TaskPriority optional label="Prioridade" value={priority} change={setPriority} disabled={item.archived} />
    {ads ? <span className={chip}><CalendarDays className="size-4 text-muted-foreground" />
      Chegada {arrived ? arrival.format(new Date(arrived)) : "indisponível"}</span>
      : <WorkDates value={dates} onSave={setDates} disabled={item.archived} />}
    <TaskOfferPicker className={chip} value={offer || null} onChange={id=>setOffer(id ?? "")}
      offers={offers.filter(row=>row.id).map(row=>({id:row.id,name:row.title,icon:"target",color:"gray" as const}))}
      required={item.taskType === "mother" || item.taskType === "vsl"}
      disabled={item.archived || ads || !!item.parentId || !!item.transfer || !!item.batch} />
    <LeadTime dates={dates} done={!!board.stages.find(s=>s.id===stage)?.completed} doneAt={item.completedAt ?? item.events.findLast(event => event.completed && event.previousStage !== event.currentStage)?.recordedAt ?? null} />
  </section>;
}
