import "server-only";
import { distributionResult, type DistributionInput, type ProjectSelection } from "@/lib/contracts/project-distribution";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const reasons = {
  priority: "A liderança precisa decidir a mudança de prioridade.",
  queue: "Mover uma pessoa de outra fila exige decisão da liderança.",
  occupied: "A tarefa já tem responsável. A liderança precisa avaliar a substituição.",
  no_history: "Falta histórico na oferta e no formato. Indique uma pessoa ou registre uma preferência.",
  unavailable: "Não há participante disponível neste escopo. A liderança precisa rever a distribuição.",
  indication: "A liderança indicou essa pessoa.",
  guidance: "A preferência vigente da equipe favorece essa pessoa.",
  experience: "A seleção considera entregas na mesma oferta e formato, compromissos até o prazo e carga aberta.",
};

export function explainDistribution(snapshot: ProjectSelection) {
  if (snapshot.state === "needs_leader") return reasons[snapshot.reason];
  const chosen = snapshot.candidates.find(c => c.personId === snapshot.selectedId);
  if (!chosen) return "A pessoa selecionada não está mais disponível nesta esteira.";
  const person = chosen.name ?? "A pessoa selecionada";
  const completed = chosen.matching === 1 ? "1 entrega comparável" : chosen.matching + " entregas comparáveis";
  const open = chosen.open === 1 ? "1 tarefa aberta" : chosen.open + " tarefas abertas";
  const due = snapshot.deadline ? ` Até o prazo solicitado, havia ${chosen.dueFirst} com vencimento previsto.` : "";
  return `${reasons[snapshot.reason]} ${person} tinha ${completed} e ${open}.${due}`;
}

export async function distributeProjectWork(
  context: Awaited<ReturnType<typeof getWorkContext>>,
  input: DistributionInput | { action: "read"; requestId: string },
) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_distribution", { ...context, p_input: input });
  checkWorkError(error);
  const result = distributionResult.parse(data);
  return result.state === "availability" ? result : { ...result, explanation: explainDistribution(result) };
}
