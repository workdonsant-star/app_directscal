"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { GitBranch, Link2, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
import { menuSurfaceClass } from "@/components/ui/menu-surface";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const subtaskStyles = {
  control: "-mx-1.5 inline-flex h-7 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
  head: "h-8 px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground",
  cell: "h-10 px-2 align-middle whitespace-nowrap",
  table: "border-separate border-spacing-0 text-sm [&_td]:border-b [&_th]:border-b",
  input: "h-7 min-w-40 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground",
};

export const taskChipClass = "inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TaskChipSelect({ label, value, options, onChange, display, renderOption, className = taskChipClass, accessibleName, title }: {
  className?: string;
  accessibleName?: string;
  title?: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  display: ReactNode;
  renderOption?: (value: string, label: string) => ReactNode;
}) {
  const current = options.find((option) => option.value === value)?.label ?? value;
  return (
    <Select value={value} items={options} onValueChange={(next) => { if (next !== null && next !== value) onChange(next); }}>
      <SelectPrimitive.Trigger aria-label={accessibleName ?? `${label}: ${current}`} title={title ?? label} className={className}>
        {display}
      </SelectPrimitive.Trigger>
      <SelectContent className={cn(menuSurfaceClass, "min-w-48")}>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {renderOption ? renderOption(option.value, option.label) : option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TaskTitleButton({title, edit}: {title: string; edit: () => void}) {
  return (
    <button type="button" onClick={edit}
      className="cursor-text rounded-md text-left hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`${title}. Editar título`}>
      {title}
    </button>
  );
}

export function TaskTitleInput({value, change, commit, cancel, limit}: {
  value: string; change: (value:string)=>void; commit: ()=>void; cancel: ()=>void; limit:number;
}) {
  return (
    <textarea autoFocus aria-label="Título" value={value} rows={1} required maxLength={limit}
      onChange={event => change(event.target.value.replace(/\n/g, " "))}
      onBlur={commit}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancel(); }
      }}
      onFocus={event => event.currentTarget.select()}
      className="block w-full min-w-0 resize-none overflow-hidden bg-transparent p-0 font-heading text-2xl leading-tight font-bold break-words text-foreground outline-none [field-sizing:content]" />
  );
}

const sectionActions = {
  subtasks: {label:"Adicionar subtarefa", icon:GitBranch},
  checklist: {label:"Criar checklist", icon:ListChecks},
  related: {label:"Vincular tarefa", icon:Link2},
};

export function TaskSectionAction({section, disabled, onClick}: {
  section:keyof typeof sectionActions; disabled?:boolean; onClick:()=>void;
}) {
  const {label, icon:Icon} = sectionActions[section];
  return (
    <Button type="button" variant="ghost" size="sm" className="text-muted-foreground"
      disabled={disabled} onClick={onClick}>
      <Icon aria-hidden="true" />{label}
    </Button>
  );
}
