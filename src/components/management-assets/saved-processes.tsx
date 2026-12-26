"use client";

import { useEffect, useState } from "react";
import { AppPage } from "@/components/app-page";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ProcessReference } from "./process-reference";
import { processText, processWorkspace, type ProcessCommand, type ProcessWorkspaceData } from "@/lib/contracts/process-workspace";
import { ProcessMapper } from "./process-map";

async function request(scope: string, command?: ProcessCommand, source?: string) {
  const response = await fetch("/api/operations/processes" + (source ? "?source=" + encodeURIComponent(source) : ""), {
    method: command ? "POST" : "GET", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Process-Scope": scope }, body: command ? JSON.stringify(command) : undefined,
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new AccessError(result.message);
    throw new Error(result.message);
  }
  return result;
}
class AccessError extends Error {}

export function SavedProcesses({ scope }: { scope: string }) {
  const [data, setData] = useState<ProcessWorkspaceData>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ProcessCommand>();
  useEffect(() => {
    let active = true;
    request(scope).then(raw => { if (active) setData(processWorkspace.parse(raw)); })
      .catch(() => { if (active) setError("Não foi possível carregar os processos."); });
    return () => { active = false; };
  }, [scope]);
  function fail(error: unknown) {
    if (error instanceof AccessError) { setData(undefined); setPending(undefined); }
    setError(error instanceof Error ? error.message : "Falha de comunicação.");
  }
  async function save(command: ProcessCommand) {
    setBusy(true);
    setError("");
    setPending(command);
    try {
      const result = processWorkspace.parse(await request(scope, command));
      setData(result);
      setPending(undefined);
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }
  return <>
    {error && <div role="alert" className="flex items-center gap-2 px-6 py-3 text-sm">{error}
      {pending && <Button variant="outline" disabled={busy} onClick={() => save(pending)}>Tentar de novo</Button>}
      <Button variant="ghost" onClick={() => window.location.reload()}>Recarregar do servidor</Button>
    </div>}
    {data ? <div inert={busy} aria-busy={busy}>
      <ProcessMapper maps={pending?.action === "save" ? pending.maps : data.maps}
        leading={<SidebarTrigger className="mb-3" />} persistent
        onSave={maps => void save({ action: "save", revision: data.revision, maps })}
        memory={{
          meetings: data.meetings,
          read: async source => {
            try { return processText.parse(await request(scope, undefined, source)).content; }
            catch (error) { if (error instanceof AccessError) fail(error); throw error; }
          },
          analysis: map => <ProcessReference key={data.revision} data={data} map={map} save={save} />,
        }} />
    </div> : !error && <AppPage>Carregando processos…</AppPage>}
  </>;
}
