"use client";

import { BookOpen, LockKeyhole } from "lucide-react";
import type { AgentPanel } from "@/components/agent-settings";
import { Button } from "@/components/ui/button";
import type { DemoTemplateId } from "@/lib/contracts/local-agents";
import { AgentGallery, DelegateTask, DeliveryResult } from "./agent-gallery";
import { agents, templates } from "./agent-models";
import { useToday } from "./today-context";

const levelNames = ["Observa", "Propõe", "Executa"];
const limits = ["Publicar documento", "Excluir qualquer registro", "Aumentar gasto em anúncios"];

function Waiting() {
  const { pending, setOpen } = useToday();
  if (!pending.length) return null;
  return (
    <section aria-labelledby="agent-waiting" className="rounded-lg bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="agent-waiting" className="font-semibold">Espera você</h3>
        <Button size="sm" onClick={() => setOpen(true)}>Decidir em Sua vez</Button>
      </div>
      <ul className="mt-2 space-y-1.5">
        {pending.map(item => <li key={item.row}>{item.title}</li>)}
      </ul>
    </section>
  );
}

export function AgentAutonomy({ agent, templateId }: { agent: string; templateId?: DemoTemplateId }) {
  const { levels, setLevels } = useToday();
  const actions = templateId ? templates[templateId].actions : agents[agent]?.actions;
  if (!actions) return null;
  return (
    <section aria-labelledby="agent-autonomy" className="text-sm">
      <h3 id="agent-autonomy" className="font-semibold">O que pode fazer sozinho</h3>
      <p className="mt-1 text-[13px] text-muted-foreground">Observa só informa. Propõe pede sua aprovação. Executa age e registra. A demo não aplica a escolha.</p>
      <div className="mt-2 divide-y">
        {actions.map(([label, initial]) => {
          const key = agent + "/" + label;
          return (
            <fieldset key={key} className="min-w-0 py-2.5">
              <legend className="sr-only">{label}</legend>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span aria-hidden="true">{label}</span>
                <span className="inline-flex rounded-lg bg-muted p-0.5">
                  {levelNames.map(level => (
                    <label className="cursor-pointer" key={level}>
                      <input type="radio" className="peer sr-only" name={key} checked={(levels[key] ?? initial) === level}
                        onChange={() => setLevels(prev => ({ ...prev, [key]: level }))} />
                      <span className="block rounded-md px-2.5 py-1 text-[13px] text-muted-foreground peer-checked:bg-background peer-checked:font-medium peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">{level}</span>
                    </label>
                  ))}
                </span>
              </div>
            </fieldset>
          );
        })}
      </div>
      <h3 className="mt-6 font-semibold">Sempre com uma pessoa</h3>
      <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5 text-muted-foreground">
        {limits.map(limit => <li key={limit} className="flex items-center gap-2"><LockKeyhole aria-hidden="true" className="size-3.5" />{limit}</li>)}
      </ul>
    </section>
  );
}

export function AgentActivity({ agent }: { agent: string }) {
  const activity = agents[agent]?.activity;
  if (!activity) return null;
  return (
    <section aria-labelledby="agent-activity" className="text-sm">
      <h3 id="agent-activity" className="font-semibold">Hoje</h3>
      <ul className="mt-3 space-y-2.5">
        {activity.map(([time, event]) => <li key={time} className="flex gap-3"><span className="w-12 shrink-0 tabular-nums text-muted-foreground">{time}</span>{event}</li>)}
      </ul>
    </section>
  );
}

export function useAgentPanel(): AgentPanel {
  const { pending, deliveries, setDeliveries } = useToday();
  return {
    profiles: [{ id: "consulta", name: "Agente de consulta", icon: BookOpen, description: "Responde com base nos documentos publicados e cita a fonte." }],
    gallery: props => <AgentGallery {...props} />,
    templateIcon: id => templates[id].icon,
    delegate: (agent, name, templateId) => {
      const task = templateId ? templates[templateId] : agents[agent];
      return task && <DelegateTask name={name} task={task}
        onDelegate={delivery => setDeliveries(prev => ({ ...prev, [agent]: delivery }))} />;
    },
    status: Object.fromEntries(Object.entries(agents).map(([id, item]) => [id, item.status])),
    // As duas decisões do cenário partem do acompanhamento de projetos.
    waiting: { projetos: pending.length },
    before: (agent, templateId) => <>
      {deliveries[agent] && <DeliveryResult delivery={deliveries[agent]} />}
      {agent === "projetos" && <Waiting />}
      <AgentAutonomy agent={agent} templateId={templateId} />
    </>,
    after: agent => <AgentActivity agent={agent} />,
  };
}
