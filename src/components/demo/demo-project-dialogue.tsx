"use client";

import { useState } from "react";
import Link from "next/link";
import { useAgentPanel } from "./agent-overview";
import { DemoContactPreview } from "./demo-contact-preview";
import { AgentSettings } from "@/components/agent-settings";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { demoDrTaskComments, demoDrTasks } from "@/lib/data/demo/demo-dr-operations";
import {
  applyDemoTaskFollowupTest,
  demoTaskFollowupTestReceiptSchema,
} from "@/lib/data/demo/demo-task-followup-test";
import { type DemoState } from "@/lib/data/demo/demo-state";
import { demoDrIsLeader, updateDemo, useDemo } from "./demo-store";

const task = demoDrTasks.find((item) => item.id === "t6")!;
const agent = "Agente DirectScal";

const outcomes = {
  refused: "Proposta recusada. A tarefa permanece igual.",
  revoked: "Acesso revogado durante a conversa. Nenhum comentário ou mudança de etapa.",
  timeout: "Sem resposta há 24 horas. Pendência sinalizada à liderança nesta simulação.",
  changed: "A tarefa ou o acesso mudou. Consulte a esteira antes de tentar novamente.",
  comment: "Comentário registrado. A etapa foi preservada.",
  moved: "Comentário registrado e etapa alterada para Em revisão.",
};

function version(state: DemoState) {
  return JSON.stringify([state.drTaskDetails?.t6, state.drTaskStatuses?.t6, state.previewPersonId]);
}

function unavailable(state: DemoState) {
  return !!(
    state.previewPersonId ||
    !demoDrIsLeader(state, task.pipeline) ||
    state.drArchivedTaskIds?.includes(task.id) ||
    state.drDeletedTaskIds?.includes(task.id) ||
    state.drTaskStatuses?.t6 === "Concluída"
  );
}

export function DemoAgents() {
  const { state } = useDemo();
  const panel = useAgentPanel();
  if (state.previewPersonId) {
    return (
      <AppPage>
        <AppPageHeader variant="cover" title="Agentes" />
        <p>Área restrita ao dono da empresa. Saia da prévia para continuar.</p>
      </AppPage>
    );
  }
  return (
    <AgentSettings scope="demo" panel={{
      ...panel,
      after: agent => <>
        {panel.after(agent)}
        {agent === "projetos" && (
          <details className="border-t pt-4 text-sm">
            <summary className="w-fit cursor-pointer rounded-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring">Testar o acompanhamento</summary>
            <div className="mt-5 space-y-8">
              <DemoContactPreview
                title={state.drTaskDetails?.t6?.title ?? task.title}
                owner={state.drTaskDetails?.t6?.owner ?? task.owner}
                unavailable={unavailable(state)}
                policy={state.adminContactPolicies?.at(-1)}
              />
              <DemoProjectDialogue />
            </div>
          </details>
        )}
      </>,
    }} />
  );
}

function DemoProjectDialogue() {
  const { state } = useDemo();
  const [move, setMove] = useState(false);
  const [conversation, setConversation] = useState<{
    id: string;
    askedAt: string;
    version: string;
    owner: string;
    title: string;
    ambiguous: boolean;
    proposed: boolean;
  }>();
  const [result, setResult] = useState<keyof typeof outcomes>();
  const details = state.drTaskDetails?.t6;
  const title = details?.title ?? task.title;
  const owner = details?.owner ?? task.owner;
  const status = state.drTaskStatuses?.t6 ?? task.status;
  const canMove = move && status !== "Em revisão";
  const history = demoDrTaskComments(details, task.id).filter(
    (item) => item.author === agent && item.text.startsWith("Simulação"),
  );
  const active = conversation && !result;
  function begin() {
    setResult(undefined);
    setConversation({
      id: crypto.randomUUID(),
      askedAt: new Date().toISOString(),
      version: version(state),
      owner,
      title,
      ambiguous: false,
      proposed: false,
    });
  }
  function confirm() {
    if (!conversation?.proposed || result) return;
    const receipt = demoTaskFollowupTestReceiptSchema.parse({
      id: conversation.id,
      taskId: "t6",
      askedAt: conversation.askedAt,
      repliedAt: new Date().toISOString(),
      status: "Em revisão",
    });
    let saved = false;
    updateDemo((current) => {
      if (unavailable(current) || version(current) !== conversation.version) return current;
      const old = current.drTaskDetails?.t6;
      const comments = demoDrTaskComments(old, task.id);
      if (comments.some((c) => c.id === receipt.id)) return current;
      const next = canMove ? applyDemoTaskFollowupTest(current, receipt) : current;
      if (canMove && next === current) return current;
      const entry = {
        id: receipt.id,
        author: agent,
        agent: { id: "projetos" } as const,
        createdAt: receipt.repliedAt,
        text:
          "Simulação do Slack · " + owner + " confirmou o envio para revisão. https://exemplo.invalid/vsl",
      };
      const activity = canMove
        ? next.drTaskDetails?.t6?.activity
        : [
            ...(old?.activity ?? []),
            { ...entry, text: "Registrou o relato confirmado sem alterar a etapa." },
          ];
      saved = true;
      return {
        ...next,
        drTaskDetails: { ...next.drTaskDetails, t6: { ...old, comments: [...comments, entry], activity } },
      };
    });
    setResult(saved ? (canMove ? "moved" : "comment") : "changed");
  }
  return (
    <section aria-labelledby="dialogue-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="dialogue-heading" className="font-semibold">
            Acompanhamento pelo Slack
          </h2>
          <p className="text-sm text-muted-foreground">
            Simulação de atraso · Apenas a tarefa da demo pode mudar.
          </p>
        </div>
        {!active && (
          <Button variant="outline" disabled={unavailable(state)} onClick={begin}>
            {conversation ? "Nova simulação" : "Simular acompanhamento"}
          </Button>
        )}
      </div>
      <div className="grid gap-5 text-sm md:grid-cols-2">
        <div className="space-y-3 rounded-lg border p-4">
          <Link href="/demo/operacoes/esteiras/copywriting" className="font-medium hover:underline">
            {title}
          </Link>
          <p>
            {owner} · <span>{status}</span>
          </p>
          <label className="flex items-center gap-2">
            <Switch
              checked={move}
              onCheckedChange={setMove}
              disabled={!!active || unavailable(state) || status === "Em revisão"}
            />
            Permitir avanço para Em revisão
          </label>
          {unavailable(state) && (
            <p role="status">Use o perfil principal com liderança em Copywriting e uma VSL disponível.</p>
          )}
          <p className="text-xs text-muted-foreground">
            A confirmação registra um comentário. O avanço exige permissão adicional.
          </p>
          {history.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <h3 className="font-medium">Histórico da tarefa</h3>
              {history.slice(-3).map((item) => (
                <div key={item.id} className="break-words">
                  <p>{item.text}</p>
                  <p className="text-xs text-muted-foreground">
                    {details?.activity?.find((a) => a.id === item.id)?.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-3 rounded-lg bg-muted/40 p-4" aria-live="polite">
          <p className="font-medium">{agent} · Gestor de projetos</p>
          {!conversation ? (
            <p className="text-muted-foreground">
              Escolha a permissão e inicie a conversa com o responsável fictício.
            </p>
          ) : (
            <>
              <p>O prazo de “{conversation.title}” passou. Como está o roteiro? Há algum impedimento?</p>
              {conversation.ambiguous && (
                <>
                  <p className="font-medium">{conversation.owner} · Está quase.</p>
                  <p>O roteiro já está disponível para revisão? Envie o link ou indique o bloqueio.</p>
                </>
              )}
              {conversation.proposed && (
                <>
                  <p className="break-words font-medium">
                    {conversation.owner} · REVISÃO https://exemplo.invalid/vsl
                  </p>
                  <p>
                    {canMove
                      ? "Posso registrar o relato e mover a VSL para Em revisão?"
                      : "Posso registrar o relato como comentário e manter a etapa?"}
                  </p>
                </>
              )}
              {result ? (
                <p role="status" className="font-medium">
                  {outcomes[result]}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {conversation.proposed ? (
                    <>
                      <Button size="sm" onClick={confirm}>
                        Confirmar relato
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setResult("refused")}>
                        Recusar
                      </Button>
                    </>
                  ) : (
                    <>
                      {!conversation.ambiguous && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setConversation({ ...conversation, ambiguous: true })}
                        >
                          Responder “Está quase”
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConversation({ ...conversation, proposed: true })}
                      >
                        Enviar link fictício
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setResult("timeout")}>
                        Simular 24 h sem resposta
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setResult("revoked")}>
                    Revogar acesso
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
