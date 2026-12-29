import { describe, expect, it } from "vitest";
import { demoDrDeadlineChange, demoDrTaskComments, demoDrTaskDetailsSchema, demoDrTaskSeeds, demoDrTasks } from "@/lib/data/demo/demo-dr-operations";
import { buildDemoDrOfferSummary } from "@/lib/data/demo/demo-dr-offer-summary";
import { demoTaskAgentWork, specialistNames } from "@/lib/data/demo/demo-specialists";
import { createDemoState, restoreDemoState } from "@/lib/data/demo/demo-state";
import { applyDemoTaskFollowupTest } from "@/lib/data/demo/demo-task-followup-test";

describe("Agentes nas tarefas da demo", () => {
  it("mostra o agente apenas na tarefa ativa e na etapa do exemplo", () => {
    for (const id of ["t5", "t1", "t13"]) {
      const task = demoDrTasks.find(task => task.id === id)!;
      const work = demoTaskAgentWork(task)!;
      const message = demoDrTaskComments(undefined, id).find(comment => comment.agent);
      expect(work.agent).toBe("projetos");
      expect(message?.agent?.id).toBe(work.agent);
      expect(message?.author).toBe(specialistNames[work.agent]);
      expect(message?.decision).toBeUndefined();
      expect(demoTaskAgentWork(task, true)).toBeUndefined();
      expect(demoTaskAgentWork({ ...task, status: "Concluída" })).toBeUndefined();
      expect(demoTaskAgentWork({ ...task, status: "Backlog" })).toBeUndefined();
      expect(demoTaskAgentWork({ ...task, id: id + "~ad-01" })).toBeUndefined();
    }
  });

  it("preserva a conversa após recarregar e leva só a decisão da líder para a oferta", () => {
    const comments = demoDrTaskComments(undefined, "t5");
    const saved = restoreDemoState(JSON.stringify({ ...createDemoState(), drTaskDetails: { t5: { comments } } }));
    expect(saved.drTaskDetails?.t5.comments).toEqual(comments);
    const [leader, member, editor, agent] = comments;
    expect(member.author).toBe("Camila Rocha");
    expect(member.parentId).toBeUndefined();
    expect(editor).toMatchObject({ author: "Rafael Nunes", parentId: member.id });
    expect(agent).toMatchObject({ parentId: member.id, agent: { id: "projetos" } });
    expect(agent.text).toContain("Mudei a entrega");
    expect(demoDrDeadlineChange("t5", comments)).toMatchObject({
      id: agent.id, author: agent.author, from: "17/12 às 18:00", to: "18/12 às 10:00",
    });
    expect(demoDrTaskSeeds.t5).toMatchObject({ dueOn: "2026-12-18", dueTime: "10:00" });
    const summary = buildDemoDrOfferSummary(saved, "atlas", Date.parse("2026-12-18T18:00:00Z"));
    expect(summary.decisions.filter(item => item.taskId === "t5")).toMatchObject([{ id: leader.id, replies: [] }]);
    expect(demoDrTaskComments({ comments: [leader] }, "t5")).toEqual([leader]);
  });

  it("separa o prazo da abertura do roteiro e mantém os ajustes antes da gravação", () => {
    const vsl = demoDrTaskComments(undefined, "t1");
    expect(vsl[1].text).toContain("hoje até as 17h");
    expect(demoDrTaskSeeds.t1).toMatchObject({ dueOn: "2026-12-18", dueTime: "18:00" });
    const adjustments = demoDrTaskComments(undefined, "t13");
    expect(adjustments[0].text).toContain("até as 13h para gravar às 15h");
    expect(demoDrTaskSeeds.t13).toMatchObject({ dueOn: "2026-12-17", dueTime: "13:00" });
    expect(demoDrDeadlineChange("t13", adjustments)).toBeUndefined();
  });

  it("atualiza os antigos exemplos de processos e operações uma única vez na conversa", () => {
    for (const [id, agentId] of [["t1", "processos"], ["t13", "operacoes"]] as const) {
      const seeds = demoDrTaskComments(undefined, id);
      const old = seeds.find(comment => comment.agent)!;
      const comments = [{ ...old, author: specialistNames[agentId], agent: { id: agentId }, text: "Exemplo anterior" }];
      const restored = demoDrTaskComments({ comments }, id);
      expect(restored).toEqual(seeds);
      expect(demoDrTaskComments({ comments: restored }, id)).toEqual(seeds);
    }
  });

  it("corrige o exemplo salvo sem perder reações, edições ou respostas", () => {
    const [leader, member, editor, agent] = demoDrTaskComments(undefined, "t5");
    const edited = { ...member, parentId: leader.id, text: "Ainda não recebi o vídeo.", editedAt: member.createdAt };
    const reactions = { "1f44d": ["Camila Rocha"] };
    const old = { ...agent, agent: { ...agent.agent, kind: "decision" }, text: "Separei a revisão em duas partes.", reactions };
    const reply = { ...member, id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a35", parentId: leader.id, text: "O vídeo chegou." };
    const comments = [leader, edited, old, reply];
    const saved = restoreDemoState(JSON.stringify({ ...createDemoState(), drTaskDetails: { t5: { comments } } }));
    expect(demoDrTaskComments(saved.drTaskDetails?.t5, "t5")).toEqual([leader, { ...edited, parentId: undefined }, editor, { ...agent, reactions }, reply]);
  });

  it("recusa agentes desconhecidos e decisões em comentários de agentes ou respostas", () => {
    const [leader, , editor, agent] = demoDrTaskComments(undefined, "t5");
    for (const comment of [
      { ...agent, agent: { id: "outro" } },
      { ...agent, parentId: undefined, decision: leader.decision },
      { ...editor, decision: leader.decision },
    ]) {
      expect(demoDrTaskDetailsSchema.safeParse({ t5: { comments: [comment] } }).success).toBe(false);
    }
  });

  it("identifica um relato confirmado da VSL sem simular trabalho ainda em curso", () => {
    const receipt = {
      id: "4cf76379-98b7-4b23-b9a3-1394b63b1f36",
      taskId: "t6", status: "Em revisão",
      askedAt: "2026-12-17T13:10:00.000Z", repliedAt: "2026-12-17T13:14:00.000Z",
    } as const;
    const saved = restoreDemoState(JSON.stringify(applyDemoTaskFollowupTest(createDemoState(), receipt)));
    const task = demoDrTasks.find(item => item.id === receipt.taskId)!;
    const comments = demoDrTaskComments(saved.drTaskDetails?.t6, task.id);
    expect(comments).toHaveLength(1);
    expect(comments[0].agent).toEqual({ id: "projetos" });
    expect(demoTaskAgentWork({ ...task, status: receipt.status })).toBeUndefined();
  });
});
