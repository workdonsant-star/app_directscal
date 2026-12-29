import { z } from "zod";
import { demoDrTaskComments, demoDrTasks } from "./demo-dr-operations";
import { demoDrPipelineSettings, type DemoState } from "./demo-state";

export const demoTaskFollowupTestReceiptSchema = z.object({
  id: z.uuid(),
  taskId: z.literal("t6"),
  askedAt: z.iso.datetime(),
  repliedAt: z.iso.datetime(),
  status: z.literal("Em revisão"),
});

export function applyDemoTaskFollowupTest(state: DemoState, receipt: z.infer<typeof demoTaskFollowupTestReceiptSchema>): DemoState {
  const task = demoDrTasks.find(({ id }) => id === receipt.taskId);
  if (!task || state.drDeletedTaskIds?.includes(task.id) || state.drArchivedTaskIds?.includes(task.id)) return state;
  const details = state.drTaskDetails?.[task.id];
  const comments = demoDrTaskComments(details, task.id);
  if (comments.some(({ id }) => id === receipt.id)) return state;
  if (demoDrPipelineSettings(state, task.pipeline).drStatusEdits?.[receipt.status]?.deleted) return state;
  const previous = state.drTaskStatuses?.[task.id] ?? task.status;
  const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const entry = {
    id: receipt.id,
    author: "Agente DirectScal",
    agent: { id: "projetos" } as const,
    createdAt: receipt.repliedAt,
    text: `Em ${date.format(new Date(receipt.askedAt))}, solicitei a Don pelo Slack uma atualização do andamento desta tarefa. Em ${date.format(new Date(receipt.repliedAt))}, Don confirmou que a VSL está em revisão. Status atualizado para Em revisão com base no relato recebido.`,
  };
  return {
    ...state,
    drTaskStatuses: { ...state.drTaskStatuses, [task.id]: receipt.status },
    drTaskDetails: {
      ...state.drTaskDetails,
      [task.id]: {
        ...details,
        comments: [...comments, entry],
        activity: [...(details?.activity ?? []), { ...entry, text: `Atualizou o status de ${previous} para ${receipt.status} após confirmação pelo Slack.`, move: { from: previous, to: receipt.status } }],
      },
    },
  };
}
