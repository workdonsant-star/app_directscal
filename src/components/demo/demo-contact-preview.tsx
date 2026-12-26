"use client";

import { useState } from "react";
import { useLocalAgentRoutines } from "@/components/agent-settings";
import { ProjectContacts } from "@/components/operations/project-contacts";
import type { ProjectCommand, ProjectSettings } from "@/lib/contracts/project-contacts";
import { Choice } from "@/components/operations/controls";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { blockerQuestion, type AgentRoutine } from "@/lib/contracts/local-agents";
import type { RoutineContactPolicyInput } from "@/lib/contracts/routine-contacts";
import { nextProjectContact } from "@/lib/data/routine-calendar";

const example = {
  enabled: true,
  timeZone: "America/Sao_Paulo",
  weekdays: [1, 2, 3, 4, 5],
  startHour: 9,
  endHour: 18,
  maxPersonPerDay: 2,
  maxCompanyPerDay: 5,
};
const format = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const previous = [
  { id: "closed", title: "Conversa encerrada" },
  { id: "waiting", title: "Sem resposta" },
  { id: "uncertain", title: "Entrega incerta" },
  { id: "holiday", title: "Feriado no próximo horário" },
  { id: "quota", title: "Cota diária esgotada" },
  { id: "revoked", title: "Acesso revogado" },
  { id: "changed", title: "Tarefa alterada" },
];

function compare(routine: AgentRoutine, start: Date, policy: typeof example, scenario: string) {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: policy.timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const counts = new Map<string, number>();
  const slots = [];
  let cursor = start;
  let attempted = false;
  let holiday: string | undefined;
  for (let i = 0; i < 3; i++) {
    const at = nextProjectContact(routine, cursor);
    if (!at) break;
    cursor = at;
    const parts = Object.fromEntries(local.formatToParts(at).map((part) => [part.type, part.value]));
    const day = parts.year + "-" + parts.month + "-" + parts.day;
    const weekday = new Date(day + "T00:00:00Z").getUTCDay() || 7;
    const used = counts.get(day) ?? 0;
    const inWindow =
      policy.weekdays.includes(weekday) &&
      Number(parts.hour) >= policy.startHour &&
      Number(parts.hour) < policy.endHour;
    if (attempted && scenario === "holiday") holiday ??= day;
    let blocked = "";
    if (!policy.enabled) blocked = "Política desativada";
    else if (!inWindow) blocked = "Fora da janela";
    else if (attempted && scenario === "revoked") blocked = "Acesso revogado";
    else if (attempted && scenario === "changed") blocked = "Reavaliar tarefa";
    else if (day === holiday) blocked = "Feriado";
    else if (
      used >= Math.min(policy.maxPersonPerDay, policy.maxCompanyPerDay) ||
      (used > 0 && scenario === "quota")
    )
      blocked = "Cota esgotada";
    const single = attempted ? "Limite da versão" : blocked || "Previsto";

    const every = blocked || "Previsto";
    if (!blocked) {
      attempted = true;
      counts.set(day, used + 1);
    }
    slots.push({ at, single, every });
  }
  return slots;
}

export function DemoContactPreview({
  title,
  owner,
  unavailable,
  policy,
}: {
  title: string;
  owner: string;
  unavailable: boolean;
  policy?: RoutineContactPolicyInput;
}) {
  const rows = useLocalAgentRoutines("symbach:agents:demo:projetos", "projetos");
  const [selected, setSelected] = useState("");
  const [start, setStart] = useState<Date>();
  const [scenario, setScenario] = useState("closed");
  const routine = rows?.find((row) => row.id === selected) ?? rows?.[0];
  const contactPolicy = policy ?? example;
  const slots =
    start && routine && routine.active && !unavailable
      ? compare(routine, start, contactPolicy, scenario)
      : [];
  const question = routine?.question + (routine?.blockers ? " " + blockerQuestion : "");
  const [history, setHistory] = useState<ProjectSettings["contacts"]>([]);
  const [authorized, setAuthorized] = useState<AgentRoutine>();
  if (authorized && !rows?.some((row) => JSON.stringify(row) === JSON.stringify(authorized))) {
    setAuthorized(undefined);
    setHistory(history.map((c) => (c.active ? { ...c, active: false, state: "suspenso" } : c)));
  }
  function simulate(command?: ProjectCommand): ProjectSettings {
    const item = {
      id: "00000000-0000-4000-8000-000000000001",
      title,
      board: "Projetos",
      stage: "Revisão",
      version: 1,
      boardVersion: 1,
      deadline: null,
      next: null,
    };
    let contacts = history;
    if (command?.action === "stop" || command?.action === "cancel") {
      contacts = history.map((c) =>
        c.id === command.id ? { ...c, state: c.scheduleId ? "suspenso" : "cancelado", active: false } : c,
      );
    } else if (command) {
      const id = crypto.randomUUID();
      let scheduledAt: string;
      let name: string | undefined;
      if (command.action === "repeat") {
        const selectedRoutine = rows?.find((row) => row.id === command.routineId && row.active);
        if (!selectedRoutine) throw new Error();
        name = selectedRoutine.name;
        setAuthorized(selectedRoutine);
        const slot = nextProjectContact(selectedRoutine, new Date(), command.exceptions);
        if (!slot) throw new Error();
        scheduledAt = slot.toISOString();
      } else scheduledAt = command.scheduledAt;
      contacts = [
        {
          id,
          title,
          scheduledAt,
          state: "agendado",
          scheduleId: name ? id : null,
          active: !!name,
          routine: name,
        },
        ...history,
      ];
    }
    setHistory(contacts);
    return { tasks: contacts.some((c) => c.active || !c.scheduleId) ? [] : [item], contacts };
  }
  return (
    <section aria-label="Prévia da agenda" className="mx-6 mb-8 space-y-4 text-sm lg:mx-10">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Prévia da agenda</h2>
        <Button
          variant="outline"
          aria-expanded={!!start}
          onClick={() => setStart(start ? undefined : new Date())}
        >
          {start ? "Fechar prévia" : "Comparar horários"}
        </Button>
      </div>
      {start && (
        <>
          <p>
            {title} · {owner}
          </p>
          <p className="text-muted-foreground">
            O contato avulso ocorre uma vez por versão. A rotina considera todos os horários mesmo sem
            resposta. A simulação é local e não envia mensagens.
          </p>
          {unavailable ? (
            <p role="status">Tarefa indisponível para acompanhamento.</p>
          ) : !routine || !rows ? (
            <p role="status">Nenhuma rotina disponível.</p>
          ) : (
            <>
              <ProjectContacts
                key={JSON.stringify(rows)}
                catalogRevision={0}
                simulate={simulate}
                routines={rows.filter((row) => row.active)}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Choice
                  label="Rotina da prévia"
                  value={routine.id}
                  change={setSelected}
                  items={rows.map((r) => ({ id: r.id, title: r.name }))}
                />
                <Choice
                  label="Após o primeiro contato"
                  value={scenario}
                  change={setScenario}
                  items={previous}
                />
              </div>
              <p>{question}</p>
              {scenario === "uncertain" && (
                <p>
                  Confira a entrega anterior. O agente não repete o envio incerto. O próximo horário é
                  independente.
                </p>
              )}
              {!routine.active ? (
                <p role="status">Rotina desativada. Os próximos horários estão suspensos.</p>
              ) : question.length > 280 ? (
                <p role="alert">
                  Reduza a pergunta para até 280 caracteres, incluindo a pergunta sobre impedimentos.
                </p>
              ) : (
                <>
                  <p className="text-muted-foreground">
                    {policy ? "Política da demo" : "Exemplo de política"} · {contactPolicy.startHour}h às{" "}
                    {contactPolicy.endHour}h · {contactPolicy.timeZone} · Até {contactPolicy.maxPersonPerDay}{" "}
                    por pessoa e {contactPolicy.maxCompanyPerDay} por empresa ao dia.
                  </p>
                  <Table variant="operational" density="compact" aria-label="Comparação de horários">
                    <TableHeader>
                      <TableRow>
                        {["Brasília", "Um por versão", "Todos os horários"].map((text) => (
                          <TableHead key={text}>{text}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {slots.map((slot) => (
                        <TableRow key={slot.at.toISOString()}>
                          <TableCell className="tabular-nums">{format.format(slot.at)}</TableCell>
                          <TableCell>{slot.single}</TableCell>

                          <TableCell>{slot.every}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
