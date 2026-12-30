"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useProjectScope } from "@/components/operations/project-conversation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { projectPreferenceChange, projectPreferences, type ProjectPreferences, type ProjectPreferenceChange } from "@/lib/contracts/project-preferences";
import { cn } from "@/lib/utils";

type Mode = ProjectPreferenceChange["action"];
const names = { workday: "Expediente", quiet: "Não perturbe", briefing: "Informes do Gestor" };
const cities = {
  "America/Sao_Paulo": "São Paulo", "America/Fortaleza": "Fortaleza",
  "America/Manaus": "Manaus", "America/Rio_Branco": "Rio Branco",
};
const endpoint = "/api/operations/agents/preferences";
const labels = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const formats = [{ value: "daily", label: "Resumo diário" }, { value: "short", label: "Atualizações curtas" }];

export function ProjectPreference({ mode }: { mode: Mode }) {
  const scope = useProjectScope();
  return scope ? <PreferenceLoader key={scope} mode={mode} scope={scope} /> : null;
}

async function access(scope: string, signal?: AbortSignal, change?: ProjectPreferenceChange) {
  const response = await fetch(endpoint, {
    method: change ? "PATCH" : "GET", signal, cache: "no-store",
    headers: { "X-Agent-Scope": scope, ...(change && { "Content-Type": "application/json" }) },
    body: change && JSON.stringify(change),
  });
  if ([401,403].includes(response.status)) throw new Error("denied");
  if (response.status === 409) throw new Error("conflict");
  if (!response.ok || response.headers.get("X-Agent-Scope") !== scope) throw new Error("failed");
  return projectPreferences.parse(await response.json());
}

function PreferenceLoader({ mode, scope }: { mode: Mode; scope: string }) {
  const [attempt, refresh] = useState(0);
  const [current, update] = useState<ProjectPreferences | "denied" | "failed">();
  useEffect(() => {
    const controller = new AbortController();
    access(scope, controller.signal).then(value => {
      if (!controller.signal.aborted) update(value);
    }).catch(error => {
      if (!controller.signal.aborted) update(error.message === "denied" ? "denied" : "failed");
    });
    return () => controller.abort();
  }, [scope, attempt]);
  function reload() {
    update(undefined);
    refresh(n => n + 1);
  }
  return (
    <section aria-label={names[mode]} className={cn("min-w-0 space-y-3 text-sm", mode === "quiet" ? "px-1 pt-3" : "rounded-xl bg-card p-5")}>
      <h2 className="font-semibold">{names[mode]}</h2>
      {!current ? <p role="status">Consultando preferências…</p>
        : current === "denied" || (current !== "failed" && mode !== "quiet" && !current.owner)
        ? <p role="alert">Você não tem acesso a esta preferência.</p>
        : current === "failed" ? <>
          <p role="alert">Não foi possível carregar esta preferência.</p>
          <Button type="button" size="sm" variant="secondary" onClick={reload}>Tentar novamente</Button>
        </> : <Editor mode={mode} scope={scope} data={current} reload={reload} update={update} />}
    </section>
  );
}

function Editor({ mode, scope, data, reload, update }: {
  mode: Mode; scope: string; data: ProjectPreferences; reload: () => void;
  update: (value: ProjectPreferences | "denied") => void;
}) {
  const { workday, quiet, briefing } = data.preferences;
  const personal = mode === "quiet";
  const range = personal ? quiet?.settings : workday?.settings;
  const [enabled, enable] = useState(Boolean(quiet?.settings));
  const [days, setDays] = useState(workday?.settings.days ?? [1,2,3,4,5]);
  const [start, setStart] = useState(range?.start ?? (personal ? "20:00" : "09:00"));
  const [end, setEnd] = useState(range?.end ?? (personal ? "09:00" : "18:00"));
  const [format, choose] = useState(briefing?.settings.format ?? "daily");
  const [at, setAt] = useState(briefing?.settings.format === "daily" ? briefing.settings.at : "17:00");
  const [status, setStatus] = useState("");
  const pending = status === "saving";
  const version = data.preferences[mode]?.version ?? 0;
  async function save() {
    if (pending) return;
    const settings = mode === "workday" ? { days, start, end }
      : personal ? enabled ? { start, end } : null
      : format === "daily" ? { format, at } : { format };
    const input = projectPreferenceChange.safeParse({ action: mode, version, settings });
    if (!input.success) return setStatus("invalid");
    setStatus("saving");
    try {
      update(await access(scope, undefined, input.data));
      setStatus("saved");
    } catch (error) {
      if (error instanceof Error && error.message === "denied") return update("denied");
      setStatus(error instanceof Error && error.message === "conflict" ? "conflict" : "failed");
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">Fuso da empresa · {cities[data.timeZone]}</p>
      {mode === "workday" && <>
        <p className="text-muted-foreground">{!workday && "Horário sugerido. "}O Gestor prepara um plano privado na abertura e confere pendências no fechamento. A política de contato da DirectScal continua valendo.</p>
        <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-1.5">
          {labels.map((day, i) => <Button key={day} disabled={pending} size="sm" type="button" aria-pressed={days.includes(i + 1)}
            variant={days.includes(i + 1) ? "secondary" : "ghost"}
            onClick={() => {
              setDays(days.includes(i + 1) ? days.filter(n => n !== i + 1) : [...days, i + 1].sort());
              setStatus("");
            }}><Check aria-hidden className={cn("size-3", !days.includes(i + 1) && "invisible")} />{day}</Button>)}
        </div>
      </>}
      {personal && <>
        <label className="flex items-center justify-between gap-2">Silenciar avisos do Gestor
          <Switch checked={enabled} disabled={pending} onCheckedChange={value => { enable(value); setStatus(""); }} />
        </label>
        <p className="text-xs text-muted-foreground">Você pode conversar com o Gestor mesmo durante o silêncio.</p>
      </>}
      {(mode === "workday" || (personal && enabled)) && (
        <div className="grid max-w-80 grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
          <label className="min-w-0 space-y-1">Início
            <Input type="time" disabled={pending} value={start} onChange={e => { setStart(e.target.value); setStatus(""); }} />
          </label>
          <label className="min-w-0 space-y-1">Fim
            <Input type="time" disabled={pending} value={end} onChange={e => { setEnd(e.target.value); setStatus(""); }} />
          </label>
        </div>
      )}
      {personal && enabled && start > end && <p className="text-xs text-muted-foreground">Termina no dia seguinte.</p>}
      {mode === "briefing" && <>
        <p className="text-muted-foreground">Os informes chegam por mensagem privada no Slack, conforme o expediente, o silêncio e os limites de contato.
          {format === "short" && " O Gestor atualiza você na metade do expediente e, em jornadas com mais de duas horas, uma hora antes do fim."}</p>
        <div className="flex flex-wrap items-end gap-3">
          <Select value={format} items={formats} disabled={pending} onValueChange={value => {
            if (value === "daily" || value === "short") { choose(value); setStatus(""); }
          }}>
            <SelectTrigger aria-label="Formato dos informes"><SelectValue /></SelectTrigger>
            <SelectContent>{formats.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
          </Select>
          {format === "daily" && <label className="space-y-1">Horário do resumo
            <Input disabled={pending} type="time" value={at} onChange={e => { setAt(e.target.value); setStatus(""); }} />
          </label>}
        </div>
        <div aria-live="polite" className="max-w-xl space-y-1 rounded-lg bg-muted/50 px-3 py-2">
          <p className="text-xs text-muted-foreground">Prévia com dados fictícios</p>
          <p>{format === "daily" ? `Hoje às ${at || "…"} · Aurora concluiu duas peças. A narração da próxima leva chega amanhã.`
            : "Aurora · A narração chegou. Restam três tarefas, com a edição em primeiro lugar."}</p>
        </div>
      </>}
      {status === "invalid" && <p role="alert">{mode === "workday" ? "Escolha pelo menos um dia e um fim posterior ao início."
        : personal ? "Informe horários diferentes para o início e o fim." : "Informe o horário do resumo."}</p>}
      {status === "saved" && <p role="status">Preferência salva.</p>}
      {status === "conflict" || status === "failed" ? <>
        <p role="alert">{status === "conflict" ? "A sessão ou a preferência mudou. Recarregue para conferir."
          : "Não foi possível confirmar a alteração. Recarregue antes de tentar novamente."}</p>
        <Button type="button" variant="secondary" size="sm" onClick={reload}>Recarregar preferência</Button>
      </> : <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={save}>
        {pending ? "Salvando…" : mode === "workday" ? "Salvar expediente" : personal ? "Salvar silêncio" : "Salvar preferência"}
      </Button>}
    </div>
  );
}
