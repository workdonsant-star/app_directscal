import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { orderReportTarget } from "@/lib/contracts/project-order";

export const activityAgents = { projetos: "Gestor de projetos", rotinas: "Gestor de rotinas" };
export const activityKinds = {
  batch: "Criação de leva", assignment: "Distribuição", priority: "Prioridade", copy: "Revisão de copy",
  deadline: "Prazo", substitute: "Substituição", mediation: "Conflito de agenda", handoff: "Envio para Vídeo",
  editing: "Edição", progress: "Andamento", contact: "Contato", routine: "Abertura de ciclo",
};
export const activityResults = {
  created: "Leva criada", assigned: "Responsável definido", selected: "Pessoa indicada",
  needs_leader: "Sem indicação automática", requested: "Enviado para decisão", approve: "Aprovado",
  decline: "Recusado", adjust: "Ajuste solicitado", apply: "Prazo atualizado", hold: "Prazo mantido",
  sent: "Edição aberta", returned: "Devolvida à origem", completed: "Edição concluída", recorded: "Registro vinculado à tarefa",
  scheduled: "Contato agendado", stopped: "Recorrência interrompida", canceled: "Contato cancelado", opened: "Ciclo iniciado",
};
export const activityBasis = {
  priority: "A prioridade requer confirmação.", queue: "A ordem da fila requer confirmação.",
  occupied: "A tarefa já tinha responsável.", no_history: "Faltou histórico comparável.",
  unavailable: "A fila não oferecia disponibilidade.", guidance: "A orientação vigente indicava preferência.",
  indication: "A indicação explícita orientou a escolha.", experience: "A escolha considerou entregas comparáveis.",
};
export const pendingActions = {
  deadline: "Definir prazo", leader: "Confirmar responsável", decision: "Aguardar decisão",
  adjust: "Revisar pedido", dependency: "Resolver dependência", editing: "Concluir edição",
};
const agent = z.enum(["projetos", "rotinas"]);
export const activityQuery = z.strictObject({
  page: z.coerce.number().int().positive().max(100000).default(1),
  agent: agent.optional(), date: z.iso.date().optional(), pipelineId: id.optional(), itemId: id.optional(),
  q: z.string().trim().min(1).max(200).optional(),
});
export function readActivityQuery(params: URLSearchParams) {
  if (new Set(params.keys()).size !== params.size) return null;
  return activityQuery.safeParse(Object.fromEntries(params)).data ?? null;
}
export const activityEvent = orderReportTarget.extend({
  at: z.iso.datetime({ offset: true }), title: z.string(), agent,
  pipelineId: id.nullable(), pipeline: z.string().nullable(), diagnostic: id.nullable(),
  category: z.enum(["suggestion", "execution", "human"]), channel: z.enum(["panel", "slack", "system"]),
  basis: z.enum(keys(activityBasis)).nullable(), details: z.boolean(),
  kind: z.enum(keys(activityKinds)), outcome: z.enum(keys(activityResults)), pending: z.enum(keys(pendingActions)).nullable(),
}).refine(event => event.agent === "projetos" ? !!event.pipelineId && !!event.pipeline && !event.diagnostic
  : !event.pipelineId && !event.pipeline && !!event.diagnostic);
function keys<T extends object>(source: T) {
  return Object.keys(source) as [keyof T & string, ...(keyof T & string)[]];
}
export const activityPage = z.strictObject({
  page: z.int().positive(), total: z.int().nonnegative(), hasEvents: z.boolean(),
  pipelines: z.array(z.strictObject({ id, title: z.string() })), entries: activityEvent.array().max(20),
});
export type ActivityQuery = z.infer<typeof activityQuery>;
export type ActivityPage = z.infer<typeof activityPage>;
export type ActivityEvent = z.infer<typeof activityEvent>;
