"use client";

import { useEffect, useState } from "react";
import { AgentSettings, parseCatalog, parseRoutines, RoutineSaveError } from "@/components/agent-settings";
import { AppPage } from "@/components/app-page";
import { ProjectGuidance } from "@/components/operations/project-guidance";
import { ProjectPreparation } from "@/components/operations/project-preparation";
import { ProjectDelegation } from "@/components/operations/project-delegation";
import { ProjectPreference } from "@/components/operations/project-preferences";
import { ProjectReadinessPanel } from "@/components/operations/project-readiness";
import { AppPageHeader } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  agentSnapshot,
  agentSessionConflict,
  agentSessionChanged,
  builtIns,
  type AgentSnapshot,
  type AgentChange,
  type AgentImport,
} from "@/lib/contracts/local-agents";

function readLegacy(scope: string) {
  const key = "symbach:agents:" + scope + ":";
  const profiles = parseCatalog(localStorage.getItem(key + "catalog") ?? "[]");
  if (!profiles) throw new Error();
  const sources: AgentImport[] = [];
  for (const profile of profiles) {
    const routines = parseRoutines(localStorage.getItem(key + profile.id), profile.id);
    if (!routines) throw new Error();
    sources.push({ type: "custom", profile, routines });
  }
  for (const { id } of builtIns) {
    const raw = localStorage.getItem(key + id);
    if (raw === null) continue;
    const routines = parseRoutines(raw, id);
    if (!routines) throw new Error();
    if (routines.length) sources.push({ type: "native", id, routines });
  }
  return sources;
}

class AgentAccessError extends RoutineSaveError {}

async function request(
  context: string,
  body?: { revision: number; change: AgentChange },
  signal?: AbortSignal,
) {
  try {
    const response = await fetch("/api/operations/agents", {
      method: body ? "POST" : "GET",
      cache: "no-store",
      signal,
      headers: { "X-Agent-Scope": context, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (response.status === 401 || response.status === 403 ||
        (response.status === 409 && agentSessionConflict.safeParse(data).success))
      throw new AgentAccessError(data?.message || agentSessionChanged.message);
    if (!response.ok) throw new RoutineSaveError(data?.message || "Não foi possível acessar os agentes.");
    if (response.headers.get("X-Agent-Scope") !== context)
      throw new AgentAccessError(agentSessionChanged.message);
    return agentSnapshot.parse(data);
  } catch (error) {
    if (error instanceof RoutineSaveError) throw error;
    throw new RoutineSaveError("Não foi possível acessar os agentes da empresa. Recarregue para conferir.");
  }
}

export function CompanyAgentSettings({
  context,
  companyName,
  slackConnected,
  scope,
}: {
  context: string;
  companyName: string;
  slackConnected: boolean;
  scope: string;
}) {
  const [snapshot, setSnapshot] = useState<AgentSnapshot>();
  const [sources, setSources] = useState<AgentImport[] | null>([]);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request(context, undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setSnapshot(data);
        try {
          setSources(readLegacy(scope));
        } catch {
          setSources(null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setFailure(error.message);
      });
    return () => controller.abort();
  }, [context, scope]);

  if (!snapshot || failure)
    return (
      <AppPage>
        <AppPageHeader
          variant="cover"
          title="Agentes"
        />
        {failure ? <p role="alert">{failure}</p> : <p role="status">Carregando agentes…</p>}
      </AppPage>
    );

  function deny(message: string) {
    setSnapshot(undefined);
    setSources([]);
    setFailure(message);
  }
  const save = async (change: AgentChange) => {
    try {
      const next = await request(context, { revision: snapshot.revision, change });
      setSnapshot((current) => (!current || current.revision > next.revision ? current : next));
    } catch (error) {
      if (error instanceof AgentAccessError) deny(error.message);
      throw error;
    }
  };
  const remaining = sources?.filter(
    (source) => !snapshot.catalog.imports.includes(source.type === "custom" ? source.profile.id : source.id),
  );
  const importer = !remaining ? (
    <p role="alert">Não foi possível ler os perfis locais. Os dados foram preservados.</p>
  ) : remaining.length > 0 ? (
    <Dialog onOpenChange={() => setNotice("")}>
      <DialogTrigger render={<Button variant="outline" />}>Importar deste navegador</DialogTrigger>
      <DialogContent>
        <DialogTitle>Importar para a empresa</DialogTitle>
        <DialogDescription>
          Os donos da empresa poderão ver a cópia. Perfis personalizados e rotinas importados começam
          desativados. Os originais permanecem neste navegador.
        </DialogDescription>
        <div className="max-h-[50vh] space-y-4 overflow-y-auto">
          {remaining.map((source) => {
            const profile =
              source.type === "custom" ? source.profile : builtIns.find((p) => p.id === source.id)!;
            return (
              <div key={profile.id} className="flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium">{profile.name}</p>
                  <p className="text-muted-foreground">{profile.description}</p>
                  {source.routines.map((row) => (
                    <p key={row.id}>
                      {row.name} · {row.question}
                    </p>
                  ))}
                </div>
                <Button
                  aria-label={"Importar " + profile.name}
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={async () => {
                    setPending(true);
                    setNotice("");
                    try {
                      await save({ action: "import", confirmed: true, source });
                    } catch (error) {
                      setNotice((error as Error).message);
                    } finally {
                      setPending(false);
                    }
                  }}
                >
                  Importar
                </Button>
              </div>
            );
          })}
        </div>
        {notice && <p role="alert">{notice}</p>}
      </DialogContent>
    </Dialog>
  ) : null;
  const preparation = <>
    <ProjectPreparation context={context} companyName={companyName} slackConnected={slackConnected} deny={deny} />
    <ProjectGuidance scope={context} />
    <ProjectPreference mode="briefing" />
    <ProjectDelegation />
    <ProjectReadinessPanel context={context} deny={deny} />
  </>;
  return <AgentSettings scope={scope} company={{ snapshot, save, importer, context, deny, preparation }} />;
}
