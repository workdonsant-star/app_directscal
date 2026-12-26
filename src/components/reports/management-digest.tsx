"use client";

import { useEffect, useState } from "react";
import { AppPageHeader } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Input } from "@/components/ui/input";
import { Choice } from "@/components/operations/controls";
import { digestLabels as labels, digestInsights, digestSchema, type Digest } from "@/lib/contracts/management-digest";

const when = (date: string) => new Date(date).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
async function request(day: string, settings?: object) {
  const response = await fetch("/api/operations/digest" + (day ? "?day=" + day : ""), {
    method: settings ? "PUT" : "GET", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings),
  });
  if (!response.ok) throw new Error("Confira o acesso, a data e a versão do relatório.");
  return digestSchema.parse(await response.json());
}

export function ManagementDigest({ embedded = false }: { embedded?: boolean }) {
  const [data,setData] = useState<Digest>();
  const [error,setError] = useState("");
  const [day,setDay] = useState("");
  const [busy,setBusy] = useState(false);
  const [frequency,setFrequency] = useState("");
  useEffect(() => {
    let active = true;
    request("").then(result => { if (active) setData(result); }).catch(() => { if (active) setError("Relatório indisponível."); });
    return () => { active = false; };
  }, []);
  async function refresh(settings?: object) {
    setBusy(true); setError("");
    try { setData(await request(day,settings)); setFrequency(""); }
    catch { setData(undefined); setError("Relatório indisponível. Confira a data e o acesso antes de atualizar."); }
    finally { setBusy(false); }
  }
  const controls = (
      <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        <label>Consultar até<Input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>
        <Button variant="outline" disabled={busy} onClick={() => refresh()}>Atualizar</Button>
        {data && <form key={data.revision} className="flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault();
          void refresh({ cadence: frequency || data.cadence, cutoff: new FormData(event.currentTarget).get("cutoff"), revision: data.revision });
        }}>
          <Choice label="Frequência" value={frequency || data.cadence} change={setFrequency}
            items={[{ id: "diario", title: "Diário" }, { id: "semanal", title: "Semanal · segunda" }]} />
          <label>Horário de corte<Input name="cutoff" type="time" required defaultValue={data.cutoff} /></label>
          <Button disabled={busy} type="submit">Salvar frequência</Button>
        </form>}
      </div>
  );
  return <>
    {embedded ? <div>Período no horário de Brasília{controls}</div> : (
    <AppPageHeader variant="cover" leading={<SidebarTrigger className="mb-4" />} title="Relatório gerencial"
      description="Uso individual do dono da empresa. O período encerra no horário de Brasília.">
      {controls}
    </AppPageHeader>)}
    {error && <p role="alert">{error}</p>}
    {data && <Period key={data.end + data.revision} data={data} />}
  </>;
}

function Period({ data }: { data: Digest }) {
  const { completed, blocks, repeated, empty } = digestInsights(data);
  return <article className="max-w-4xl space-y-6 text-sm tabular-nums">
    <h2 className="text-xl font-semibold">{when(data.start)} a {when(data.end)}</h2>
    {empty && <p>Sem novidades nas fontes disponíveis neste período.</p>}
    <section className="space-y-2"><h3 className="font-semibold">Fatos de produção</h3>
      <p>{data.production.length} entradas em etapas · {completed} tarefas distintas em etapa de conclusão</p>
      {!!data.production.length && <details><summary className="cursor-pointer">Como os totais foram calculados?</summary>
        <p>Inclui a entrada inicial e cada mudança de etapa. Uma tarefa conta uma vez entre as conclusões do período, mesmo se reaberta.</p>
        {data.production.map(e => <p key={e.item + e.version}>{when(e.at)} · {e.title} · {e.stage} {e.completed && "· conclusão"} · v{e.version} · {e.item}</p>)}
      </details>}
    </section>
    <section className="space-y-2"><h3 className="font-semibold">Declarações confirmadas</h3>
      <p>{data.routinesAvailable ? data.routines.length + " relatos de rotinas manuais" : "Rotinas manuais indisponíveis no período"} · {data.projects.length} relatos de tarefas · {blocks.length} bloqueios</p>
      {[...data.routines,...data.projects].map(row => <details key={row.id} className="border-b pb-2">
        <summary className="cursor-pointer">{row.title} · {labels[row.status] ?? row.status} · {when(row.at)}</summary>
        <p className="break-words">Registro {row.id} · Item {row.item}</p>
        {blocks.some(block => block.id === row.id) && <details className="mt-2">
          <summary className="cursor-pointer">O que sustenta esse bloqueio?</summary>
          <p className="break-words">{"reason" in row && typeof row.reason === "string" ? row.reason : "A rotina tem um relato de bloqueio confirmado. O texto da conversa é privado."}</p>
          <p>{blocks.filter(block => block.item === row.item).length} relatos de bloqueio neste item no período.</p>
        </details>}
      </details>)}
    </section>
    <section><h3 className="font-semibold">Hipóteses e recomendações</h3>
      <p>{repeated.length ? "O bloqueio pode ser recorrente. Revise as dependências de " + repeated.map(row => row.title).join(", ") + "."
        : blocks.length ? "Confira a dependência com o responsável antes de replanejar a entrega." : "Sem evidência de bloqueios recorrentes neste período."}</p>
    </section>
  </article>;
}
