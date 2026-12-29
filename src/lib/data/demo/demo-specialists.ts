import type { DemoSpecialist } from "@/lib/contracts/local-agents";
import type { DemoDrTask } from "./demo-dr-operations";

export const specialistNames = {
  projetos: "Gestor de Projetos",
  operacoes: "Gestor de Operações",
  processos: "Especialista de Processos",
} satisfies Record<DemoSpecialist, string>;

export type DemoTaskAgentWork = {
  agent: DemoSpecialist;
  action: string;
  subject: string;
};

// A presença pertence à etapa do exemplo. O histórico da conversa sobrevive à mudança de etapa.
const workByTask: Record<string, DemoTaskAgentWork & Pick<DemoDrTask, "status">> = {
  t5: { agent: "projetos", status: "Em produção", action: "Coordenando", subject: "a revisão dos hooks antes da edição das 14h" },
  t1: { agent: "projetos", status: "Em revisão", action: "Acompanhando", subject: "a entrega da abertura para o primeiro corte" },
  t13: { agent: "projetos", status: "Ajuste", action: "Acompanhando", subject: "os ajustes para a gravação das 15h" },
};

export function demoTaskAgentWork(task: DemoDrTask, archived = false): DemoTaskAgentWork | undefined {
  const work = workByTask[task.id];
  if (!archived && work?.status === task.status) return work;
}
