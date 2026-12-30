"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agentSessionConflict, agentSessionChanged, blockerQuestion, type AgentRoutine } from "@/lib/contracts/local-agents";
import { nextProjectContact } from "@/lib/data/routine-calendar";
import { projectCommand, projectSettings, type ProjectCommand, type ProjectSettings } from "@/lib/contracts/project-contacts";
import { Choice } from "./controls";

function contactTime(at: Date, recurring: boolean) {
  const value = at.toLocaleString("pt-BR", {
    timeZone: recurring ? "America/Sao_Paulo" : undefined, dateStyle: "short", timeStyle: "short",
  });
  return value + (recurring ? " (Brasília)" : " (hora local)");
}

function FirstSlot({ routine, exceptions }: { routine: AgentRoutine; exceptions: string[] }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const slot = nextProjectContact(routine, now, exceptions);
  return slot && <p role="status" className="tabular-nums">Primeiro horário previsto · {contactTime(slot, true)}</p>;
}

type ContactSource =
  | { simulate: (command?: ProjectCommand) => ProjectSettings; context?: never; deny?: never }
  | { simulate?: never; context: string; deny: (message: string) => void };

export function ProjectContacts({ routines, catalogRevision, simulate, context, deny, access }: ContactSource & {
  routines: AgentRoutine[]; catalogRevision: number; access?: { write: boolean; schedule: boolean };
}) {
  const [data, setData] = useState<ProjectSettings>();
  const [selected, select] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(catalogRevision);
  const attempt = useRef<{ body: string; id: string } | null>(null);
  const task = data?.tasks.find(row => row.id === selected);
  async function load(command?: ProjectCommand) {
    setBusy(true); setError("");
    try {
      if (simulate) {
        setData(simulate(command)); setRevision(catalogRevision); select(""); return;
      }
      const payload = JSON.stringify(command);
      if (command && attempt.current?.body !== payload) attempt.current = { body: payload, id: crypto.randomUUID() };
      const response = await fetch("/api/operations/project-contacts", {
        method: command ? "POST" : "GET", cache: "no-store", body: payload,
        headers: { "Content-Type": "application/json", "X-Agent-Scope": context,
          ...(command && attempt.current ? { "X-Request-Id": attempt.current.id } : {}) },
      });
      const body = await response.json().catch(() => null);
      if (response.status === 401 || (response.status === 403 && !command) ||
          (response.status === 409 && agentSessionConflict.safeParse(body).success) ||
          (response.ok && response.headers.get("X-Agent-Scope") !== context)) {
        deny(agentSessionChanged.message);
        return;
      }
      if (!response.ok) {
        if ([401,403].includes(response.status)) setData(undefined);
        setError(response.status === 403 ? "Confira o acesso de dono, o vínculo Slack do responsável e os setores da política de contato." : body?.message ?? "Não foi possível consultar os acompanhamentos.");
        return;
      }
      setData(projectSettings.parse(body)); setRevision(catalogRevision); select("");
      if (command) attempt.current = null;
    } catch { setError("Não foi possível consultar os acompanhamentos."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-lg font-semibold">Acompanhamento pelo Slack</h2>
      <Button variant="outline" disabled={busy} onClick={() => load()}>Consultar tarefas</Button>
    </div>
    <p>Escolha um contato avulso ou uma rotina por versão da tarefa. A política da empresa limita os setores, os horários e a quantidade de mensagens.</p>
    {error && <p role="alert">{error}</p>}
    {data && <>
      {access && !access.schedule ? <p>O agendamento está desativado nesta empresa.</p> : data.tasks.length ? <Choice label="Tarefa para acompanhar" value={selected} change={select} disabled={busy}
        items={[{ id: "", title: "Selecionar tarefa" }, ...data.tasks.map(t => ({ id: t.id, title: t.board + " · " + t.title + " · " + t.stage }))]} />
        : <p>Nenhuma tarefa com responsável disponível para agendamento.</p>}
      {task && access?.schedule !== false && <ScheduleForm simulated={Boolean(simulate)} key={task.id+":"+catalogRevision} catalogRevision={catalogRevision} task={task} routines={routines} busy={busy} submit={load} />}
      {revision!==catalogRevision && !!data.contacts.length && <p role="status">Rotinas alteradas. Consulte as tarefas novamente para atualizar os acompanhamentos.</p>}
      {data.contacts.map((c,index) => <div className="flex flex-wrap items-center gap-2 border-b pb-2" key={c.id}>
        <span>{c.title} · {contactTime(new Date(c.scheduledAt), !!c.scheduleId)} · {c.state}{c.routine && " · "+c.routine}</span>
        {access?.write !== false && c.scheduleId && c.active && revision===catalogRevision && data.contacts.findIndex(row=>row.scheduleId===c.scheduleId)===index &&
          <Button variant="ghost" disabled={busy} onClick={()=>load({action:"stop",id:c.scheduleId!})}>Suspender recorrência</Button>}
        {access?.write !== false && !c.scheduleId && ["agendado","fila","esclarecer","confirmar","aguardando resposta","sem resposta","supervisão por silêncio","falhou","incerto"].includes(c.state) &&
          <Button variant="ghost" disabled={busy} onClick={() => load({ action: "cancel", id: c.id })}>Cancelar acompanhamento</Button>}
      </div>)}
    </>}
  </section>;
}

function ScheduleForm({ catalogRevision, task, routines, busy, submit, simulated }: {
  simulated: boolean;
  catalogRevision:number;
  task: ProjectSettings["tasks"][number];
  routines: AgentRoutine[];
  busy: boolean;
  submit: (command: ProjectCommand) => void;
}) {
  const [template, setTemplate] = useState("");
  const [time, setTime] = useState("");
  const [slot, setSlot] = useState<Date | null>(null);
  const [question, setQuestion] = useState("Como está a entrega? Há algum impedimento?");
  const [error, setError] = useState("");
  const routine = routines.find(row => row.id === template);
  const [repeat, setRepeat] = useState(false);
  const [exceptions,setExceptions] = useState<string[]>([]);
  const recurring = repeat && routine;
  const prompt = recurring ? recurring.question+(recurring.blockers ? " "+blockerQuestion : "") : question;
  function applyRoutine() {
    if (!routine) return;
    const next = nextProjectContact(routine, new Date());
    if (!next) return;
    setSlot(next);
    setTime(new Date(next.getTime() - next.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    setQuestion(routine.blockers ? routine.question + " " + blockerQuestion : routine.question);
    setError("");
  }

  return <form className="grid max-w-xl gap-3" onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const at = slot ?? new Date(time);
    if (!recurring && !(at.getTime() > Date.now())) return setError("Escolha um horário futuro.");
    const command = projectCommand.safeParse({
      itemId: task.id, version: task.version, boardVersion: task.boardVersion,
      target: form.has("move") ? task.next?.id ?? null : null, escalate: form.has("escalate"),
      ...(recurring ? {action:"repeat", routineId:recurring.id, catalogRevision, exceptions} :
        {action:"schedule", scheduledAt: at.toISOString(), question}),
    });
    if (!command.success) return setError("Confira a tarefa, a pergunta e o horário.");
    setError("");
    submit(command.data);
  }}>
    <p>Prazo · {task.deadline || "Indefinido"}</p>
    {!!routines.length && <div className="flex flex-wrap items-end gap-2">
      <Choice label="Rotina de projetos" value={routine?.id ?? ""} change={value=>{setTemplate(value);setRepeat(false);setExceptions([]);setError("");}} disabled={busy}
        items={[{ id: "", title: "Selecionar rotina" }, ...routines.map(row => ({ id: row.id, title: row.name }))]} />
      <Button type="button" variant="outline" disabled={!routine || !!recurring || busy} onClick={applyRoutine}>Usar rotina</Button>
    </div>}
    {routine && <label><input type="checkbox" checked={repeat} disabled={busy}
      onChange={event=>{setRepeat(event.target.checked);setError("");}} /> Repetir nos horários da rotina</label>}
    {recurring ? <>
      <p className="tabular-nums">{recurring.days.map(day=>["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][day]).join(", ")} · {[...recurring.times].sort().join(", ")} · Brasília</p>
      <p>{prompt}</p>
      <p className="text-muted-foreground">{simulated ? "O agente pergunta em cada horário, mesmo sem resposta anterior." :
        "Se um relato no Slack já responder à pergunta, o agente pula aquele horário e mantém os próximos."} Editar ou desativar a rotina suspende a recorrência até nova autorização.</p>
      {exceptions.map((day,index)=><div className="flex items-end gap-2" key={index}>
        <label>Data sem contato<Input required type="date" disabled={busy} value={day}
          onChange={event=>setExceptions(exceptions.map((date,i)=>i===index?event.target.value:date))} /></label>
        <Button type="button" variant="ghost" disabled={busy} onClick={()=>setExceptions(exceptions.filter((_,i)=>i!==index))}>Remover data</Button>
      </div>)}
      <Button className="justify-self-start" type="button" variant="outline" disabled={busy || exceptions.length>=60}
        onClick={()=>setExceptions([...exceptions,""])}>Excluir feriado ou outra data</Button>
      {!exceptions.includes("") && new Set(exceptions).size === exceptions.length &&
        <FirstSlot routine={recurring} exceptions={exceptions} />}
    </> : <>
    <label>Enviar a partir de (hora local)<Input name="time" required type="datetime-local" disabled={busy}
      value={time} onChange={event => { setTime(event.target.value); setSlot(null); setError(""); }} /></label>
    {slot && <p role="status">Próximo horário de Brasília · {slot.toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
    })}</p>}
    <label>Pergunta<Input name="question" required disabled={busy} value={question}
      onChange={event => setQuestion(event.target.value)} /></label>
    <p className="text-muted-foreground">Revise a pergunta e o horário deste contato único. O responsável precisa confirmar o relato.</p>
    </>}
    {prompt.length > 280 && <p role="alert">Reduza a pergunta para 280 caracteres. O texto tem {prompt.length}.</p>}
    {task.next && <label><input disabled={busy} name="move" type="checkbox" /> Permitir avanço para {task.next.title} com link e confirmação</label>}
    <label><input disabled={busy} name="escalate" type="checkbox" /> Sinalizar bloqueios e silêncio após 24 horas nesta página</label>
    {recurring && new Set(exceptions).size!==exceptions.length && <p role="alert">Use datas diferentes.</p>}
    {error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={busy || !prompt.trim() || prompt.length > 280 || (!!recurring && new Set(exceptions).size!==exceptions.length)}>{recurring ? "Autorizar contatos recorrentes" : "Agendar contato no Slack"}</Button>
  </form>;
}
