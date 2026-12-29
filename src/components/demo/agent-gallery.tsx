"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, ListFilter, Search } from "lucide-react";
import { selectAgent, type AgentGalleryProps } from "@/components/agent-settings";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { normalizeDemoText } from "@/lib/data/demo/demo-data";
import { templates, type AgentTask, type DemoDelivery, type Example } from "./agent-models";
import { useToday } from "./today-context";

const models = Object.values(templates);
const areas = Array.from(new Set(models.map(model => model.area)));

function TaskExample({ task, onDelegate }: { task: AgentTask; onDelegate?: (delivery: DemoDelivery) => void }) {
  const { examples, request } = task;
  const { rows } = useToday();
  const [selected, setSelected] = useState(examples[0].row);
  const example = examples.find(item => item.row === selected)!;
  const initiative = rows.find(row => row.id === selected);
  if (!initiative) return <p className="text-sm text-muted-foreground">Iniciativa indisponível nesta prévia.</p>;
  return (
    <div className="grid min-w-0 gap-4 text-sm leading-relaxed">
      <p className="rounded-lg bg-muted px-4 py-3">{request}</p>
      <div className="grid min-w-0 gap-1.5">
        <span className="font-medium">Iniciativa de Hoje</span>
        <Select value={selected} onValueChange={value => { if (value) setSelected(value); }}>
          <SelectTrigger aria-label="Iniciativa de Hoje" className="w-full">
            <SelectValue>{initiative.offer} · {initiative.title}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {examples.map(item => {
              const row = rows.find(row => row.id === item.row);
              return row && <SelectItem key={row.id} value={row.id}>{row.offer} · {row.title}</SelectItem>;
            })}
          </SelectContent>
        </Select>
      </div>
      <div aria-live="polite" className="grid gap-3">
        <p className="text-muted-foreground">{initiative.note}</p>
        {!onDelegate && <DeliveryResult delivery={example} />}
      </div>
      {onDelegate && (
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancelar</DialogClose>
          <Button onClick={() => onDelegate({
            source: `${initiative.offer} · ${initiative.title}`, note: initiative.note,
            result: example.result, next: example.next,
          })}>Simular entrega</Button>
        </DialogFooter>
      )}
    </div>
  );
}

export function DeliveryResult({ delivery }: { delivery: DemoDelivery | Example }) {
  return (
    <div role="status" className="rounded-lg border p-4 text-sm leading-relaxed">
      <h3 className="font-semibold">Entrega simulada</h3>
      {"source" in delivery && <p className="mt-1 text-muted-foreground">{delivery.source} · {delivery.note}</p>}
      <p className="mt-2">{delivery.result}</p>
      <p className="mt-3"><span className="font-semibold">Com a equipe</span> · {delivery.next}</p>
    </div>
  );
}

export function DelegateTask({ name, task, onDelegate }: {
  name: string; task: AgentTask; onDelegate: (delivery: DemoDelivery) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Delegar tarefa</DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle className="wrap-anywhere">{name}</DialogTitle>
        <DialogDescription>Escolha uma iniciativa para simular o pedido. Nenhuma tarefa será alterada ou mensagem enviada.</DialogDescription>
        <TaskExample task={task} onDelegate={delivery => { onDelegate(delivery); setOpen(false); }} />
      </DialogContent>
    </Dialog>
  );
}

export function AgentGallery({ profiles, renderAdd }: AgentGalleryProps) {
  const [area, setArea] = useState("");
  const [query, setQuery] = useState("");
  const search = normalizeDemoText(query.trim());
  const visible = models.filter(model => (!area || area === model.area) &&
    normalizeDemoText([model.name, model.description, model.area, model.request, ...model.actions.map(([label]) => label)].join(" ")).includes(search));
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full @lg:max-w-xs">
          <Search className="pointer-events-none absolute top-2 left-3 size-4 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Buscar agente ou tarefa" placeholder="Buscar agente ou tarefa"
            className="pl-9 focus-visible:ring-2 focus-visible:ring-ring" value={query} onChange={event => setQuery(event.target.value)} />
        </div>
        <Select value={area} onValueChange={value => setArea(value ?? "")}>
          <SelectTrigger aria-label="Filtrar por área">
            <ListFilter aria-hidden="true" className="size-4" />
            <SelectValue>{area || "Todas as áreas"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Todas as áreas</SelectItem>
            {areas.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {visible.length === 0 ? (
        <div role="status" className="flex flex-wrap items-center gap-3 py-6">
          Nenhum agente encontrado.
          <Button variant="outline" onClick={() => { setArea(""); setQuery(""); }}>Limpar filtros</Button>
        </div>
      ) : (
        <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          {visible.map(model => {
            const member = profiles.find(profile => profile.templateId === model.id);
            const style = "flex h-full w-full cursor-pointer flex-col items-start gap-3 rounded-lg border bg-background p-5 text-left transition-colors outline-none hover:border-foreground/25 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60";
            const card = <>
              <span className="flex w-full items-center justify-between text-xs text-muted-foreground">
                <span className="grid size-9 place-items-center rounded-lg border text-foreground"><model.icon className="size-4" aria-hidden="true" /></span>
                {model.area}
              </span>
              <span className="grid gap-1">
                <span className="text-base font-semibold">{model.name}</span>
                <span className="text-sm leading-relaxed text-muted-foreground">{model.description}</span>
              </span>
              <span className="mt-auto flex items-center gap-1.5 pt-2 font-medium">
                {member && <Check className="size-4" aria-hidden="true" />}
                {member ? (member.active ? "Na equipe" : "Perfil desativado") : "Ver exemplo"}
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </span>
            </>;
            return (
              <li key={model.id}>
                {member ? (
                  <Link href={`?agente=${member.id}`} prefetch={false} className={style}
                    onClick={event => {
                      selectAgent(event);
                      if (event.defaultPrevented) event.currentTarget.closest("main")?.scrollTo(0, 0);
                    }}>{card}</Link>
                ) : renderAdd({
                  ...model,
                  trigger: <button type="button" className={style}>{card}</button>,
                  preview: <TaskExample task={model} />,
                })}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
