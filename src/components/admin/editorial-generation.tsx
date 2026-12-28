"use client";

import { useAppRuntime } from "@/components/app-runtime";
import Link from "next/link";
import { useState } from "react";
import { RichTextView } from "@/components/management-assets/rich-text-view";
import { Choice } from "@/components/operations/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { editorialRows, type EditorialCommand, type EditorialRow } from "@/lib/contracts/editorial-generation";
import type { MethodCatalog } from "@/lib/contracts/method-catalog";

export function EditorialGeneration({ items, interactive, demo = false }: Pick<MethodCatalog, "items"> & { interactive: boolean; demo?: boolean }) {
  const runtime = useAppRuntime();
  const [rows, setRows] = useState<EditorialRow[]>([]);
  const [company, setCompany] = useState("");
  const [selected, select] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const companies = new Map(rows.map(row => [row.organizationId, row.company]));
  const models = items.flatMap(item => item.versions.map(v => ({
    id: item.id + "/" + v.version, title: v.document.title + " · v" + v.version,
    frameworkId: item.id, version: v.version,
  })));
  const visible = rows.filter(row => row.organizationId === company);
  const commands: EditorialCommand[] = visible.flatMap(row => {
    const model = models.find(m => m.id === selected[row.id]);
    return model && !row.asset ? [{ action: "generate" as const, id: row.id, organizationId: company,
      frameworkId: model.frameworkId, version: model.version }] : [];
  });

  async function run(batch: (EditorialCommand | undefined)[]) {
    setBusy(true);
    setMessage("");
    const errors: string[] = [];
    try {
      for (const command of batch) {
        try {
          const response = await runtime.request("/api/admin/methods/drafts", { cache: "no-store", method: command ? "POST" : "GET",
            headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
          if ([401,403].includes(response.status)) {
            setRows([]); setMessage("Acesso indisponível."); return;
          }
          const body = await response.json();
          if (!response.ok) { errors.push(body.message); continue; }
          const next = editorialRows.parse(body);
          if (command) setRows(previous => previous.map(r => next.find(n => n.id === r.id) ?? r));
          else {
            setRows(next);
            setCompany(next.some(row => row.organizationId === company) ? company : next[0]?.organizationId ?? "");
            if (!next.length) setMessage("Nenhuma intervenção compartilhada.");
          }
        } catch { errors.push("Verifique a conexão e atualize as intervenções antes de repetir."); }
      }
      if (errors.length) setMessage(errors.length + " operação(ões) pendente(s). " + errors[0]);
      else if (batch[0]) setMessage(batch[0].action === "generate" ? "Rascunhos disponíveis no editor." : "Revisão registrada.");
    } finally { setBusy(false); }
  }

  return <section className="mt-8 space-y-4 text-sm">
    <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">Intervenções autorizadas</h2>
      <Button disabled={!interactive || busy} variant="outline" onClick={() => run([undefined])}>Atualizar intervenções</Button>
      {!!rows.length && <Choice label="Empresa das intervenções" value={company} change={setCompany} disabled={busy}
        items={Array.from(companies, ([id,title]) => ({ id, title }))} />}
      {!!commands.length && <Button variant="outline" disabled={busy} onClick={() => run(commands)}>Gerar rascunhos ({commands.length})</Button>}
    </div>
    {message && <p role="status">{message}</p>}
    {visible.map(({ id, proposal, reference, diagnosisId, asset }) => <article key={id} className="space-y-2 border-b pb-5">
      <h3 className="font-medium">{proposal}</h3>
      <p className="break-words text-muted-foreground">{reference} · Diagnóstico {diagnosisId}</p>
      {!asset ? <Choice label={"Modelo para " + proposal} disabled={busy} value={selected[id] ?? ""}
        items={[{ id: "", title: "Escolher modelo" }, ...models]} change={value => select({ ...selected, [id]: value })} /> : <>
        <p>{models.find(m => m.frameworkId === asset.frameworkId && m.version === asset.version)?.title} · {asset.status} · {asset.owner || "Responsável pendente"}</p>
        <p className="tabular-nums">Geração em {asset.ms} ms · Revisão {asset.minutes === null ? "pendente" : asset.minutes + " min"} · Correções {asset.corrections ?? "pendentes"}</p>
        <details><summary className="cursor-pointer">Comparar conteúdo original e atual</summary>
          <div className="mt-3 grid gap-5 lg:grid-cols-2">
            <div><h4 className="font-medium">Gerado</h4><RichTextView content={asset.initial} /></div>
            <div><h4 className="font-medium">Atual</h4>{asset.current && <RichTextView content={asset.current} />}</div>
          </div>
        </details>
        {asset.status !== "arquivado" && <>
          <Link className="inline-block underline" href={runtime.href("/admin/empresas/" + (demo ? "demo-vertex" : "company_" + company) + "/criacao-dos-ativos/" + asset.id)}>Abrir no editor</Link>
          <form key={demo ? asset.updatedAt : undefined} className="flex flex-wrap items-end gap-3" onSubmit={event => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const reject = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "reject";
            if (reject && !window.confirm("Rejeitar e arquivar este rascunho?")) return;
            void run([{ action: reject ? "reject" : "review", organizationId: company, id, assetId: asset.id,
              updatedAt: asset.updatedAt, minutes: Number(values.get("minutes")), corrections: Number(values.get("corrections")) }]);
          }}>
            <label>Revisão (min)<Input required disabled={demo && busy} name="minutes" type="number" min={0} defaultValue={asset.minutes ?? ""} /></label>
            <label>Correções<Input required disabled={demo && busy} name="corrections" type="number" min={0} defaultValue={asset.corrections ?? ""} /></label>
            <Button disabled={busy} variant="outline" type="submit">Registrar revisão</Button>
            {asset.status === "rascunho" && <Button disabled={busy} variant="ghost" type="submit" value="reject">Rejeitar rascunho</Button>}
          </form>
        </>}
      </>}
    </article>)}
  </section>;
}
