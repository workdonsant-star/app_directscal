"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { pipelineWorkspaceSchema, type PipelineCommand } from "@/lib/contracts/work-pipelines";
import { PipelineEditor } from "./pipeline-editor";

const workspace = pipelineWorkspaceSchema.extend({
  rows: z.array(z.object({ pipelineId: z.uuid(), kind: z.string(), archived: z.boolean() })),
});
const route = "/api/operations/pipelines";
const areas = ["Copywriting", "Vídeo"];

export function ProjectPreparation({ companyName, slackConnected, context, deny }: {
  companyName: string; slackConnected: boolean; context: string; deny: (message: string) => void;
}) {
  const [data, setData] = useState<z.infer<typeof workspace>>();
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(route + "?include=items", {
        headers: { "X-Agent-Scope": context }, cache: "no-store", signal: controller.signal,
      });
      if ([401, 403, 409].includes(response.status)) return deny(agentSessionChanged.message);
      if (!response.ok) throw new Error();
      const result = workspace.parse(await response.json());
      if (!result.owner) return deny(agentSessionChanged.message);
      if (!controller.signal.aborted) setData(result);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError("Não foi possível conferir a equipe.");
    });
    return () => controller.abort();
  }, [context, deny, refresh]);

  function reload() {
    setEditing(undefined);
    setData(undefined);
    setError("");
    setRefresh(value => value + 1);
  }

  async function save(command: PipelineCommand) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(route, {
        method: command.action === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json", "X-Agent-Scope": context },
        body: JSON.stringify(command),
      });
      if (response.ok) return reload();
      const body = await response.json();
      if ([401, 403].includes(response.status) || body?.code === "session_changed")
        return deny(agentSessionChanged.message);
      setError(body.message || "Revise a configuração da esteira.");
    } catch {
      setError("Não foi possível confirmar a alteração. Feche e atualize antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }

  const team = data?.people.filter(person => !person.owner) ?? [];
  const checks = areas.map(name => {
    const board = data?.pipelines.find(p => p.title.localeCompare(name, "pt-BR", { sensitivity: "base" }) === 0);
    const roles = team.map(person => board?.participants[person.id]);
    const pending = !board ? "Crie a esteira." : !team.length ? "Faltam contas do app nesta empresa."
      : !roles.includes("leader") ? "Escolha uma liderança."
      : !roles.includes("member") ? "Adicione um membro à equipe."
      : !data?.rows.some(row => !row.archived && row.pipelineId === board.id && row.kind === "task")
        ? "Abra a esteira e crie a primeira tarefa." : null;
    return { name, board, pending };
  });
  const next = checks.find(check => check.pending);
  return <section aria-label="Preparação da equipe" className="space-y-4 rounded-lg bg-card p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Equipe de {companyName}</h2>
      <Button size="sm" variant="ghost" onClick={reload} disabled={busy}>Atualizar</Button>
    </div>
    {!data ? <p role="status">{error || "Conferindo a equipe…"}</p> : <>
      <p role="status" className="tabular-nums">
        {checks.filter(check => !check.pending).length} de 2 esteiras prontas para o ensaio.{" "}
        {next ? <>Próxima etapa em {next.name}. {next.pending}</> : "Você já pode conferir as tarefas no painel."}
      </p>
      <p className="text-muted-foreground">
        Escolha pessoas com conta no app e defina o papel de cada uma por esteira.
        O cadastro de liderança no Slack não cria conta nem concede acesso ao painel.
        {!team.length && " Solicite o acesso ao app à DirectScal antes de incluir a equipe."}
      </p>
      {checks.map(({ name, board, pending }) => <div key={name} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">{name}</h3>
          <p className="text-muted-foreground">{pending ?? "Equipe definida e com tarefas."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {board && <Link className="rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
            href={"/operacoes/esteiras?esteira=" + board.id}>Abrir {name}</Link>}
          <Button variant="outline" size="sm" onClick={() => setEditing(name)}>
            {board ? "Configurar " : "Criar "}{name}
          </Button>
        </div>
      </div>)}
      <p className="text-muted-foreground">{slackConnected
        ? "Slack conectado. O contato ainda depende do vínculo individual e das permissões de envio."
        : "Slack desconectado. Você pode ensaiar no painel sem enviar mensagens."}</p>
      <Link className="inline-block rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
        href="/configuracoes?secao=slack">Gerenciar conexão com o Slack</Link>
      {editing && <PipelineEditor pipelines={data.pipelines} people={data.people} initialTitle={editing}
        board={checks.find(check => check.name === editing)?.board} save={save}
        busy={busy} close={() => { setEditing(undefined); setError(""); }} error={error} />}
    </>}
  </section>;
}
