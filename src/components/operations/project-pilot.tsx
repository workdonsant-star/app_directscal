"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { pilotCapabilities, projectPilot, type ProjectPilot } from "@/lib/contracts/agent-operations";
import { agentSessionChanged } from "@/lib/contracts/local-agents";

const labels = {
  panel: "Painel do Gestor", read: "Leitura de tarefas", write: "Registrar alterações",
  contact: "Contatar a equipe", integration: "Usar a integração com o Slack",
};
type Props = { companyId: string; context?: never; deny?: never; children?: never } | {
  companyId?: never; context: string; deny: (message: string) => void;
  children: (access: { write: boolean; schedule: boolean }) => ReactNode;
};

export function ProjectPilotSettings({ companyId, context, deny, children }: Props) {
  const [policy, setPolicy] = useState<ProjectPilot>();
  const [draft, setDraft] = useState<ProjectPilot["granted"]>([]);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const url = companyId ? "/api/admin/companies/" + encodeURIComponent(companyId) + "/agent-operations"
    : "/api/operations/project-contacts";
  const key = companyId ? "granted" : "blocked";
  useEffect(() => {
    const controller = new AbortController();
    const headers = new Headers();
    if (context) headers.set("X-Agent-Scope", context);
    void fetch(context ? url + "?pilot=1" : url, { headers, cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok || (context && response.headers.get("X-Agent-Scope") !== context)) throw new Error();
        const result = projectPilot.parse(await response.json());
        if (controller.signal.aborted) return;
        setPolicy(result);
        setDraft(result[key]);
        setNotice("");
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Não foi possível consultar as permissões.");
      });
    return () => controller.abort();
  }, [context, url, key, refresh]);

  async function save(flags: ProjectPilot["granted"]) {
    if (!policy || pending) return;
    setPending(true);
    setNotice("");
    try {
      const headers = new Headers({ "Content-Type": "application/json" });
      if (context) headers.set("X-Agent-Scope", context);
      const response = await fetch(url, { method: "PATCH", headers,
        body: JSON.stringify({ revision: policy.revision, flags }) });
      const body = await response.json();
      if (context && (body?.code === "session_changed" || response.status === 401 ||
          (response.ok && response.headers.get("X-Agent-Scope") !== context))) {
        deny(agentSessionChanged.message);
        return;
      }
      if (!response.ok) throw new Error();
      const result = projectPilot.parse(body);
      setPolicy(result);
      setDraft(result[key]);
      setNotice("Permissões salvas.");
      if (context) window.dispatchEvent(new Event("symbach:project-pilot"));
    } catch {
      setPolicy(undefined);
      setNotice("Não foi possível confirmar a alteração. Consulte as permissões novamente.");
    } finally { setPending(false); }
  }

  if (!policy) return <div className="space-y-2 text-sm">
    <p role="status">{notice || "Consultando permissões do Gestor…"}</p>
    {notice && <Button variant="outline" onClick={() => setRefresh(refresh + 1)}>Consultar novamente</Button>}
  </div>;
  const enabled = (flag: ProjectPilot["granted"][number]) => policy.granted.includes(flag) && !policy.blocked.includes(flag);
  const canRead = enabled("panel") && enabled("read");
  const active = enabled("read") && enabled("write") && enabled("contact") && enabled("integration");
  const dirty = pilotCapabilities.some(flag => draft.includes(flag) !== policy[key].includes(flag));
  return <>
    <section className="space-y-3 rounded-lg bg-card p-5 text-sm" aria-label="Permissões do Gestor de projetos">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Gestor de projetos · {active ? "Contatos permitidos" :
          !policy.granted.length ? "Piloto desativado" : "Contatos desativados"}</h2>
        {context && policy.granted.length > 0 && !policy.blocked.includes("read") &&
          <Button variant="outline" size="sm" disabled={pending}
            onClick={() => save([...new Set([...policy.blocked, "read" as const])])}>Pausar Gestor</Button>}
      </div>
      <p className="text-muted-foreground">{companyId
        ? "Defina os limites desta empresa. As restrições do dono continuam em vigor."
        : !policy.granted.length ? "A DirectScal ainda não liberou o Gestor para esta empresa."
        : "Para retomar após uma pausa, habilite a leitura de tarefas e salve. Os envios continuam sujeitos à política de contato."}</p>
      {pilotCapabilities.map(flag => (companyId || policy.granted.includes(flag)) &&
        <label key={flag} className="flex items-center gap-3">
          <Switch size="sm" checked={companyId ? draft.includes(flag) : !draft.includes(flag)} disabled={pending}
            onCheckedChange={checked => {
              const include = companyId ? checked : !checked;
              setDraft(include ? [...draft, flag] : draft.filter(value => value !== flag));
              setNotice("");
            }} />
          {labels[flag]}{companyId && policy.blocked.includes(flag) && " · Restrito pelo dono"}
        </label>)}
      {dirty && <Button variant="outline" size="sm" disabled={pending} onClick={() => save(draft)}>Salvar permissões</Button>}
      {notice && <p role="status">{notice}</p>}
    </section>
    {canRead && children?.({ write: enabled("write"), schedule: active })}
  </>;
}
