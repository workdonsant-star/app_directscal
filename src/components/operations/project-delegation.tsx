"use client";

import { useEffect, useRef, useState } from "react";
import { useProjectScope } from "@/components/operations/project-conversation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { delegationChange, projectDelegation, type Delegation, type DelegationChange } from "@/lib/contracts/project-delegation";

const endpoint = "/api/operations/agents/delegation";
const labels = { active: "Em vigor", scheduled: "Agendada", revoked: "Revogada", ended: "Encerrada", invalid: "Vínculo indisponível" };
const cities = {
  "America/Sao_Paulo": "São Paulo", "America/Fortaleza": "Fortaleza",
  "America/Manaus": "Manaus", "America/Rio_Branco": "Rio Branco",
};

async function access(scope: string, change?: DelegationChange, signal?: AbortSignal) {
  const response = await fetch(endpoint, {
    method: change ? "POST" : "GET", signal, cache: "no-store",
    headers: { "X-Agent-Scope": scope, ...(change && { "Content-Type": "application/json" }) },
    body: change && JSON.stringify(change),
  });
  if (response.status === 401 || response.status === 403) throw new Error("denied");
  if (response.status === 409) throw new Error("conflict");
  if (response.status === 400) throw new Error("dates");
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error();
  return projectDelegation.parse(await response.json());
}

export function ProjectDelegation() {
  const scope = useProjectScope();
  return scope ? <DelegationEditor key={scope} scope={scope} /> : null;
}

function DelegationEditor({ scope }: { scope: string }) {
  const reading = useRef<AbortController | null>(null);
  const [data, update] = useState<Delegation>();
  const [attempt, reload] = useState(0);
  const [director, select] = useState<string | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, warn] = useState("");
  const [pending, wait] = useState(false);
  const latest = data?.latest;
  const ongoing = latest && ["active", "scheduled", "invalid"].includes(latest.state);
  const clock = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: data?.timeZone });

  function fail(cause: unknown) {
    const key = cause instanceof Error ? cause.message : "";
    if (key === "denied") update(undefined);
    warn(key === "denied" ? "Somente o dono pode configurar a delegação."
      : key === "conflict" ? "Os dados mudaram. Atualize a delegação antes de continuar."
      : key === "dates" ? "Escolha um período futuro e termine depois do início."
      : "Não foi possível confirmar a delegação. Consulte a situação antes de tentar de novo.");
  }

  useEffect(() => {
    const controller = new AbortController();
    reading.current = controller;
    access(scope, undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) update(result);
    }).catch(cause => { if (!controller.signal.aborted) fail(cause); });
    return () => controller.abort();
  }, [scope, attempt]);

  useEffect(() => {
    if (!ongoing || pending || error) return;
    const interval = setInterval(() => { if (!document.hidden) reload(n => n + 1); }, 30000);
    return () => clearInterval(interval);
  }, [ongoing, pending, error]);

  async function save() {
    if (!data || pending) return;
    const input = delegationChange.safeParse(ongoing && latest ?
      { action: "revoke", id: latest.id, version: data.version } :
      { action: "grant", director, startsAt: start || null, endsAt: end, version: data.version });
    if (!input.success) return warn("Escolha o diretor e confira o início e o fim do período.");
    reading.current?.abort();
    wait(true);
    warn("");
    try {
      const result = await access(scope, input.data);
      update(result);
      select(null);
      setStart("");
      setEnd("");
      window.dispatchEvent(new Event("symbach:project-changed"));
    } catch (cause) {
      fail(cause);
    } finally {
      wait(false);
    }
  }

  const people = data?.candidates.map(person => ({ value: person.id, label: person.name })) ?? [];
  return <section aria-label="Delegação temporária" className="min-w-0 space-y-3 rounded-xl bg-card p-5 text-sm tabular-nums">
    <h2 className="font-semibold">Delegação temporária</h2>
    <p className="text-muted-foreground">O diretor responde por todas as suas decisões operacionais, inclusive impasses entre lideranças.
      Os acessos administrativos continuam iguais.</p>
    {data ? <>
      <p>Horário de {cities[data.timeZone]}</p>
      {latest && <div role="status" className="space-y-1 wrap-anywhere">
        <p className="font-medium">{labels[latest.state]} · {latest.director}</p>
        <p>De {clock.format(new Date(latest.startsAt))} até {clock.format(new Date(latest.endsAt))}</p>
        {latest.revokedAt && <p>Revogada em {clock.format(new Date(latest.revokedAt))}</p>}
      </div>}
      {ongoing ? <>
        <p className="text-muted-foreground">Ao revogar, só as decisões pendentes voltam para você.</p>
        <Button size="sm" variant="secondary" disabled={pending} onClick={save}>Revogar delegação</Button>
      </> : !data.canGrant ? <p>Novas delegações estão pausadas.</p> : !people.length ?
        <p>Não há outro integrante disponível para receber as decisões.</p> :
        <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
          <div className="grid gap-3 xl:grid-cols-3">
            <div className="min-w-0 space-y-1">
              <span>Diretor</span>
              <Select items={people} value={director} onValueChange={select} disabled={pending}>
                <SelectTrigger aria-label="Diretor" className="w-full"><SelectValue placeholder="Selecionar diretor" /></SelectTrigger>
                <SelectContent>{people.map(person => <SelectItem key={person.value} value={person.value}>{person.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <label className="min-w-0 space-y-1"><span>Início</span>
              <Input type="datetime-local" value={start} onChange={event => setStart(event.target.value)} disabled={pending} />
            </label>
            <label className="min-w-0 space-y-1"><span>Fim</span>
              <Input type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} required disabled={pending} />
            </label>
          </div>
          <p className="text-muted-foreground">Deixe o início em branco para delegar agora.</p>
          <Button size="sm" variant="secondary" disabled={pending || !director || !end} type="submit">
            {pending ? "Salvando…" : "Delegar decisões"}
          </Button>
        </form>}
    </> : !error && <p role="status">Consultando delegação…</p>}
    {error && <div className="space-y-2">
      <p role="alert">{error}</p>
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => { update(undefined); warn(""); reload(n => n + 1); }}>
        Atualizar delegação
      </Button>
    </div>}
  </section>;
}
