/**
 * Fixtures fictícias do Início CloudScal na demo (Vertex Logistics).
 * O Início é uma triagem: cada item pertence a uma faixa (Crítico, Atenção,
 * Funcionando) e a uma área da sidebar. Nada aqui vem de dado real.
 */
import { demoProjectsSummary } from "./demo-projects";
import { averageAdherence, buildActionPointsAdherenceExample, flattenActionPoints } from "@/lib/data/action-points-adherence-example";

export type DemoHomeBand = "critico" | "atencao" | "funcionando";

export type DemoHomeArea = "Projetos" | "Rotinas" | "Equipe" | "Processos e regras" | "Pesquisas";

export type DemoHomeItem = {
  id: string;
  band: DemoHomeBand;
  area: DemoHomeArea;
  title: string;
  /** Uma linha de contexto mostrada na tabela. */
  summary: string;
  /** Por que o item está nesta faixa (painel de detalhe). */
  reason: string;
  /** Crítico: o que o agente já fez. Atenção: quando vira crítico. Funcionando: comparação com antes. */
  context?: string;
  owner?: { name: string; initials: string } | null;
  since: string;
  trend?: "melhorando" | "estavel" | "piorando";
  /** Encaminhamento proposto; abrir o painel não executa nem registra a decisão. */
  nextStep?: { label: string; guidance: string };
  /** Registro do que o agente fez sobre o item, do mais recente ao mais antigo. */
  history?: { when: string; text: string }[];
  actions?: { label: string; href: string }[];
};

export const demoHomeBands: { id: DemoHomeBand; title: string; hint: string }[] = [
  { id: "critico", title: "Crítico", hint: "Pede decisão hoje" },
  { id: "atencao", title: "Atenção", hint: "Acompanhar antes que vire crítico" },
  { id: "funcionando", title: "Funcionando", hint: "Em ordem e melhorando" },
];

export const demoHomeItems: DemoHomeItem[] = [
  {
    id: "wms-campinas",
    band: "critico",
    area: "Projetos",
    title: "WMS Campinas: integração parada há 4 dias",
    nextStep: { label: "Revisar decisão", guidance: "Revisar com TI o que impede a liberação da integração, definir quem aprova e combinar a previsão de retorno antes de revisar o prazo de implantação." },
    summary: "Aguarda aprovação de TI · agente cobrou 2 vezes",
    reason: "A integração com o ERP aguarda aprovação de TI e a etapa de testes não começou. O prazo de go-live depende dessa liberação.",
    context: "O agente cobrou o responsável 2 vezes e escalou hoje às 8h10.",
    owner: { name: "Rafael Costa", initials: "RC" },
    since: "há 4 dias",
    trend: "piorando",
    history: [
      { when: "Hoje, 8h10", text: "Escalado para a direção: sem previsão de liberação de TI." },
      { when: "Ontem, 17h30", text: "Segunda cobrança. Rafael respondeu que aguarda retorno de TI." },
      { when: "Seg, 9h00", text: "Primeira cobrança após o vencimento da etapa de integração." },
    ],
    actions: [{ label: "Definir novo prazo", href: "/demo/projetos" }, { label: "Abrir projeto", href: "/demo/projetos" }],
  },
  {
    id: "conferencia-noite",
    band: "critico",
    area: "Rotinas",
    title: "Conferência noturna sem registro",
    nextStep: { label: "Verificar rotina", guidance: "Confirmar com Juliana se a conferência aconteceu e solicitar o registro. Ausência de resposta não comprova que a rotina deixou de ocorrer." },
    summary: "2 das últimas 3 noites · rotina crítica do setup",
    reason: "A conferência noturna é uma rotina crítica definida no setup. Sem o registro, divergências de carga só aparecem no recebimento do cliente.",
    context: "Sem resposta aos check-ins desde terça-feira.",
    owner: { name: "Juliana Prado", initials: "JP" },
    since: "há 3 dias",
    trend: "piorando",
    history: [
      { when: "Hoje, 6h05", text: "Check-in do turno sem resposta. Marcado como não respondido." },
      { when: "Ontem, 6h05", text: "Check-in do turno sem resposta." },
      { when: "Ter, 6h05", text: "Juliana registrou a conferência com 2 divergências." },
    ],
    actions: [{ label: "Abrir rotina", href: "/demo/action-points" }],
  },
  {
    id: "rotas-sul",
    band: "atencao",
    area: "Projetos",
    title: "Rotas Sul: 3 tarefas sem prazo",
    nextStep: { label: "Definir prazos", guidance: "Revisar com Bruno as três tarefas sem prazo e combinar datas compatíveis com a revisão do contrato da transportadora." },
    summary: "Vira crítico se seguir sem prazo até sexta",
    reason: "Tarefas sem prazo não entram no acompanhamento do agente e travam a revisão do contrato com a transportadora.",
    context: "Vira crítico se continuarem sem prazo até sexta-feira.",
    owner: { name: "Bruno Lima", initials: "BL" },
    since: "há 6 dias",
    trend: "piorando",
    actions: [{ label: "Abrir projeto", href: "/demo/projetos" }],
  },
  {
    id: "carga-expedicao",
    band: "atencao",
    area: "Equipe",
    title: "Expedição: 9 tarefas em 2 pessoas",
    nextStep: { label: "Revisar carga", guidance: "Definir quem conduzirá a revisão de capacidade da expedição e avaliar esforço e prioridades antes de redistribuir tarefas. A área Equipe ainda está em construção na demo." },
    summary: "Carga acima da média há 2 semanas",
    reason: "A carga da expedição está acima da média da equipe há duas semanas, com risco de atraso em entregas de clientes.",
    context: "Vira crítico se houver atraso em entrega com cliente.",
    owner: null,
    since: "há 2 semanas",
    trend: "estavel",
    actions: [{ label: "Abrir equipe", href: "/demo/equipe" }],
  },
  {
    id: "pergunta-devolucao",
    band: "atencao",
    area: "Processos e regras",
    title: "Devoluções sem alçada definida",
    nextStep: { label: "Definir alçada", guidance: "Definir o responsável por aprovar devoluções acima de R$ 5 mil e registrar a alçada no processo aplicável para publicação." },
    summary: "Alçada de devolução acima de R$ 5 mil",
    reason: "“Quem aprova devolução acima de R$ 5 mil?” foi perguntado 6 vezes ao Pergunte à operação e não existe regra publicada.",
    context: "Sugestão: definir a alçada e publicar a regra.",
    owner: null,
    since: "há 9 dias",
    actions: [{ label: "Abrir processos", href: "/demo/ativos" }],
  },
  {
    id: "pesquisa-comunicacao",
    band: "atencao",
    area: "Pesquisas",
    title: "Queda de percepção em Comunicação",
    nextStep: { label: "Ver resultados", guidance: "Comparar as afirmações sobre repasse de prioridades nas duas últimas pesquisas e validar as causas com as lideranças antes de definir uma intervenção." },
    summary: "Entre as duas últimas pesquisas · repasse de prioridades",
    reason: "A queda aparece principalmente nas perguntas sobre repasse de prioridades entre liderança e operação.",
    owner: null,
    since: "outubro",
    trend: "piorando",
    actions: [{ label: "Ver resultados", href: "/demo/pesquisas/resultados?dimensao=comunicacao" }],
  },
  {
    id: "inventario-outubro",
    band: "funcionando",
    area: "Projetos",
    title: "Inventário rotativo de outubro: 12 de 13 etapas no prazo",
    summary: "No ciclo anterior foram 8 de 13",
    reason: "Etapas com responsável e prazo desde o início, acompanhadas pelo agente semanalmente.",
    owner: { name: "Rafael Costa", initials: "RC" },
    since: "outubro",
    trend: "melhorando",
  },
  {
    id: "reuniao-indicadores",
    band: "funcionando",
    area: "Rotinas",
    title: "Reunião diária de indicadores aconteceu 18 dias seguidos",
    summary: "Antes do setup: cerca de 2 vezes por semana",
    reason: "Rotina definida no setup, com check-in diário do agente e registro dos indicadores discutidos.",
    owner: { name: "Marina Alves", initials: "MA" },
    since: "18 dias",
    trend: "melhorando",
  },
  {
    id: "duvidas-resolvidas",
    band: "funcionando",
    area: "Equipe",
    title: "89% das dúvidas resolvidas sem acionar um gestor",
    summary: "71 perguntas respondidas nesta semana",
    reason: "As respostas vêm dos processos publicados, com fonte citada, pelo Pergunte à operação.",
    owner: null,
    since: "esta semana",
    trend: "estavel",
  },
  {
    id: "sop-recebimento",
    band: "funcionando",
    area: "Processos e regras",
    title: "Processo de recebimento em uso pelos 4 turnos",
    summary: "Revisado há 12 dias, sem dúvidas em aberto",
    reason: "O processo foi revisado após o setup e todos os turnos o consultam no recebimento de mercadorias.",
    owner: null,
    since: "há 12 dias",
    trend: "estavel",
  },
  {
    id: "onboarding-atlas",
    band: "funcionando",
    area: "Projetos",
    title: "Onboarding do cliente Atlas concluído na data combinada",
    summary: "7 etapas com responsável e prazo do início ao fim",
    reason: "Projeto acompanhado pelo agente, sem etapas vencidas.",
    owner: { name: "Bruno Lima", initials: "BL" },
    since: "novembro",
    trend: "melhorando",
  },
  {
    id: "passagem-turno",
    band: "funcionando",
    area: "Rotinas",
    title: "Passagem de turno registrada em 96% dos turnos do mês",
    summary: "Em setembro foram 81%",
    reason: "Rotina com check-in a cada troca de turno; os registros ficam disponíveis para a liderança.",
    owner: { name: "Juliana Prado", initials: "JP" },
    since: "novembro",
    trend: "melhorando",
  },
];

export function demoHomeCounts() {
  return {
    critico: demoHomeItems.filter((item) => item.band === "critico").length,
    atencao: demoHomeItems.filter((item) => item.band === "atencao").length,
    funcionando: demoHomeItems.filter((item) => item.band === "funcionando").length,
  };
}

export function demoHomeOverview() {
  const routines = flattenActionPoints(buildActionPointsAdherenceExample());
  return {
    projects: demoProjectsSummary(),
    reportedExecution: averageAdherence(routines),
    routineCount: routines.length,
  };
}

/** Contagens usadas nos marcadores da sidebar CloudScal. */
export function demoCloudscalNavigationCounts() {
  return {
    inicioCritical: demoHomeItems.filter((item) => item.band === "critico").length,
    projetosAttention: demoProjectsSummary().needsAction,
  };
}

export const demoComingSoon: Record<"equipe" | "agentes" | "evolucao", { title: string; description: string }> = {
  equipe: { title: "Equipe", description: "Carga, responsabilidades e resposta aos check-ins de cada pessoa da operação." },
  agentes: { title: "Agentes", description: "Regras de cobrança e de escalonamento dos agentes: quando cobrar, quando escalar e para quem." },
  evolucao: { title: "Evolução", description: "Comparação entre a linha de base do setup e o momento atual da operação." },
};
