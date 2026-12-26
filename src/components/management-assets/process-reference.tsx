"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Choice } from "@/components/operations/controls";
import { processCommand, reviewQuestions, type ProcessCommand, type ProcessWorkspaceData } from "@/lib/contracts/process-workspace";
import type { ProcessMap } from "@/lib/contracts/process-map";

export function ProcessReference({ data, map, save, local = false }: {
  local?: boolean;
  data: Pick<ProcessWorkspaceData, "revision" | "diagnoses" | "interventions">; map: ProcessMap; save: (command: ProcessCommand) => void;
}) {
  const [error, setError] = useState("");
  const [quality, setQuality] = useState("incompleto");
  const questions = reviewQuestions(map);
  const versions = data.diagnoses.filter(d => d.snapshot.id === map.id);
  return <section className="max-w-3xl space-y-4 text-sm">
    {questions.length > 0 && <div><h3 className="font-medium">Perguntas em aberto</h3>
      <ul className="list-disc pl-5 text-muted-foreground">{questions.map(q => <li key={q}>{q}</li>)}</ul></div>}
    {versions.map(({ version, evidence, recordedAt, snapshot, id }) => <details key={id} className="border-b pb-3">
      <summary className="cursor-pointer">{version === 1 ? "Referência inicial" : "Revisão " + version} · {evidence.indicator} · {evidence.value ?? "Pendente"} {evidence.unit}</summary>
      <p>{evidence.start} a {evidence.end} · {evidence.quality} · intervenção em {evidence.intervention || "data pendente"}</p>
      <p>Registro de {new Date(recordedAt).toLocaleString("pt-BR")}</p>
      <p>Maturidade · {evidence.maturity || "Sem fonte"}</p><p>Observação · {evidence.observation || "Sem fonte"}</p>
      <p>Registro · {evidence.record || "Sem fonte"}</p><p>Lacunas · {evidence.gaps || "Nenhuma indicada"}</p>
      {snapshot.stages.map(stage => <p className="break-words" key={stage.id}>{stage.name} · {stage.owner || "Em revisão"} · {stage.excerpt || "Etapa manual"}</p>)}
      {data.interventions.filter(i => i.diagnosisId === id).map(i =>
        <p key={i.proposal}>{local ? "Autorizado na demo" : "Compartilhado com a DirectScal"} · {i.proposal} · {i.reference}</p>)}
      <form className="mt-4 grid gap-2" onSubmit={event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        const parsed = processCommand.safeParse({ ...fields, action: "release", revision: data.revision, diagnosisId: id });
        if (!parsed.success) return setError("Revise a intervenção e a referência.");
        save(parsed.data);
      }}>
        <p>{local ? "Somente a proposta e a referência ficam disponíveis na visão de superadmin da demo. Use dados fictícios." : "Compartilhe apenas os dois campos abaixo com a equipe editorial. Omita falas e dados pessoais."}</p>
        <label>Intervenção autorizada<Input name="proposal" minLength={10} maxLength={500} required /></label>
        <label>Referência da evidência<Input name="reference" maxLength={500} required /></label>
        <Button type="submit" variant="outline">{local ? "Autorizar intervenção na demo" : "Compartilhar intervenção com a DirectScal"}</Button>
      </form>
    </details>)}
    <h3 className="font-medium">{versions.length ? "Registrar revisão" : "Registrar referência inicial"}</h3>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      const result = processCommand.safeParse({ action: "diagnose", revision: data.revision, processId: map.id,
        evidence: { ...values, quality, value: values.value === "" ? null : Number(values.value), intervention: values.intervention || null } });
      if (!result.success) return setError("Confira o período e registre ao menos uma fonte. Explique lacunas de dados incompletos ou reconstruídos.");
      setError("");
      save(result.data);
    }}>
      <label>Início do período<Input name="start" type="date" required /></label>
      <label>Fim do período<Input name="end" type="date" required /></label>
      <label>Data da intervenção<Input name="intervention" type="date" /></label>
      <div>Qualidade<Choice label="Qualidade" value={quality} change={setQuality}
        items={["medido", "reconstruído", "incompleto"].map(id => ({ id, title: id }))} /></div>
      <label>Indicador<Input name="indicator" required maxLength={500} /></label>
      <label>Unidade<Input name="unit" required maxLength={50} /></label>
      <label>Valor<Input name="value" type="number" step="any" required={quality !== "incompleto"} /></label>
      {Object.entries({ maturity: "Fonte de Maturidade", observation: "Observação", record: "Registro autorizado", gaps: "Lacunas e método de reconstrução" })
        .map(([name, label]) => <label key={name}>{label}<Input name={name} maxLength={1000} required={name === "gaps" && quality !== "medido"} /></label>)}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" className="self-end">Salvar diagnóstico</Button>
    </form>
  </section>;
}
