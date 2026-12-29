import { expect, it } from "vitest";
import { eventsForExchange, initialEvents, recordExchange, suggestedQuestions } from "@/components/demo/agent-conversation-data";
import { initiatives } from "@/components/demo/today-data";
import { demoAgentThreads, demoSpecialist } from "@/lib/contracts/local-agents";
import { demoAssets, demoBoard } from "@/lib/data/demo/demo-data";
import { createDemoState, loadDemoState } from "@/lib/data/demo/demo-state";

it("separa os históricos, preserva as mensagens após recarregar e vincula as referências locais", () => {
  let state = createDemoState();
  expect(state.agentThreads).toBeUndefined();
  for (const agent of demoSpecialist.options) state = recordExchange(state, agent, suggestedQuestions[agent], initiatives);
  const restored = loadDemoState(JSON.stringify(state)).state;
  expect(restored.agentThreads).toEqual(state.agentThreads);
  for (const agent of demoSpecialist.options) {
    const history = restored.agentThreads![agent]!;
    expect(history).toHaveLength(1);
    const events = eventsForExchange(history[0], "Dono", initiatives, demoAssets);
    expect(events[0].text).toBe(suggestedQuestions[agent]);
    expect(events.at(-1)?.action?.href).toMatch(/^\/demo[/?]/);
  }
  expect(restored.messages).toEqual([]);
  expect(restored.agentThreads!.projetos?.[0].initiative).toBe("leva3");
  expect(restored.agentThreads!.processos?.[0].section).toBe("Registro e acompanhamento");
  expect(restored.agentThreads!.operacoes?.[0].reply).toContain(demoBoard.categories[0].actionPoints[0].checkIns[1].message);
});

it("preserva o último contexto de projeto e limita o histórico sem alterar o cenário", () => {
  let state = recordExchange(createDemoState(), "projetos", "Como está a VSL da Atlas Essencial?", initiatives);
  for (let i = 0; i < 50; i++) state = recordExchange(state, "projetos", "E o prazo?", initiatives);
  expect(state.agentThreads!.projetos).toHaveLength(50);
  expect(state.agentThreads!.projetos?.at(-1)?.initiative).toBe("vsl");
  expect(demoAgentThreads.safeParse({ ...state.agentThreads, extra: [] }).success).toBe(false);
  const { agentThreads, ...rest } = state;
  expect(agentThreads).toBeDefined();
  expect(rest).toEqual(createDemoState());
});

it("não simula confirmações de execução, não expõe documento ausente e bloqueia a prévia", () => {
  const state = { ...createDemoState(), assets: [] };
  const preview = { ...state, previewPersonId: "demo-camila" };
  for (const agent of demoSpecialist.options) {
    expect(recordExchange(preview, agent, "Pergunta", initiatives)).toBe(preview);
    const exchange = recordExchange(state, agent, "Envie um aviso", initiatives).agentThreads![agent]![0];
    expect(eventsForExchange(exchange, "Dono", initiatives, [])).toHaveLength(2);
    expect(exchange.reply).toContain("Nenhuma alteração");
  }
  expect(initialEvents("processos", initiatives, [])).toEqual([]);
  const missing = recordExchange(state, "processos", suggestedQuestions.processos, initiatives);
  expect(missing.agentThreads?.processos?.at(-1)?.reply).toContain("Não encontrei");
});
