/**
 * Fixtures fictícias da página Projetos do CloudScal na demo (Vertex Logistics).
 * Datas fixas, ancoradas em DEMO_TODAY, para a apresentação não "vencer".
 * O acompanhamento de projetos via ClickUp ainda é roadmap: nada aqui vem de integração.
 */
import type { DemoHomeBand } from "./demo-home";

export const DEMO_TODAY = "2026-11-13";

export type DemoProjectStep = { name: string; status: "feito" | "atual" | "bloqueado" | "pendente" };

export type DemoProject = {
  id: string;
  name: string;
  area: string;
  status: "rodando" | "concluido";
  band: DemoHomeBand;
  owner: { name: string; initials: string };
  objective: string;
  start: string;
  due: string;
  /** Dias de atraso projetados em relação ao prazo combinado; 0 = no prazo. */
  delayDays: number;
  nextStep: string;
  steps: DemoProjectStep[];
  blocker?: { reason: string; dependsOn: string; sinceDays: number };
  milestones: { date: string; label: string }[];
  history?: { when: string; text: string }[];
};

const steps = (names: string[], done: number, current: DemoProjectStep["status"] = "atual"): DemoProjectStep[] =>
  names.map((name, index) => ({ name, status: index < done ? "feito" : index === done ? current : "pendente" }));

export const demoProjects: DemoProject[] = [
  {
    id: "wms-campinas",
    name: "WMS do CD Campinas",
    area: "Tecnologia",
    status: "rodando",
    band: "critico",
    owner: { name: "Rafael Costa", initials: "RC" },
    objective: "Substituir o controle de estoque em planilha por WMS no CD Campinas, reduzindo divergências de inventário.",
    start: "2026-09-15",
    due: "2026-11-20",
    delayDays: 4,
    nextStep: "Integração com o ERP",
    steps: steps(["Levantamento", "Configuração", "Cadastro de endereços", "Treinamento", "Migração de saldos", "Integração com o ERP", "Testes", "Go-live"], 5, "bloqueado"),
    blocker: { reason: "Aguardando aprovação de TI para liberar a integração com o ERP.", dependsOn: "TI", sinceDays: 4 },
    milestones: [{ date: "2026-11-16", label: "Testes de integração" }, { date: "2026-11-20", label: "Go-live" }],
    history: [
      { when: "Hoje, 8h10", text: "Escalado para a direção: sem previsão de liberação de TI." },
      { when: "Ontem, 17h30", text: "Segunda cobrança. Rafael respondeu que aguarda retorno de TI." },
      { when: "Seg, 9h00", text: "Primeira cobrança após o vencimento da etapa de integração." },
    ],
  },
  {
    id: "rotas-sul",
    name: "Revisão de rotas da região Sul",
    area: "Transporte",
    status: "rodando",
    band: "atencao",
    owner: { name: "Bruno Lima", initials: "BL" },
    objective: "Rever rotas e janelas de entrega da região Sul antes da renovação do contrato com a transportadora.",
    start: "2026-10-27",
    due: "2026-12-05",
    delayDays: 0,
    nextStep: "Definir prazos das 3 tarefas abertas",
    steps: steps(["Levantamento de rotas", "Análise de custo", "Proposta de malha", "Validação com clientes", "Negociação", "Implantação"], 2),
    milestones: [{ date: "2026-11-18", label: "Proposta de malha" }],
    history: [{ when: "Qua, 10h00", text: "3 tarefas seguem sem prazo. Bruno foi lembrado de defini-los." }],
  },
  {
    id: "expedicao-turno",
    name: "Novo turno de expedição",
    area: "Operação",
    status: "rodando",
    band: "atencao",
    owner: { name: "Juliana Prado", initials: "JP" },
    objective: "Abrir um turno extra de expedição para absorver o pico de dezembro sem atrasar entregas.",
    start: "2026-11-03",
    due: "2026-11-28",
    delayDays: 1,
    nextStep: "Contratação temporária",
    steps: steps(["Dimensionamento", "Contratação temporária", "Treinamento", "Início do turno"], 1),
    milestones: [{ date: "2026-11-17", label: "Contratações fechadas" }, { date: "2026-11-24", label: "Treinamento" }],
    history: [{ when: "Ontem, 14h20", text: "Juliana informou que 2 de 5 vagas ainda estão em aberto." }],
  },
  {
    id: "inventario-novembro",
    name: "Inventário rotativo de novembro",
    area: "Operação",
    status: "rodando",
    band: "funcionando",
    owner: { name: "Rafael Costa", initials: "RC" },
    objective: "Contar 25% dos endereços do CD 2 no mês, mantendo a acuracidade acima de 98%.",
    start: "2026-11-01",
    due: "2026-11-28",
    delayDays: 0,
    nextStep: "Contagem do CD 2",
    steps: steps(["Planejamento", "Contagem CD 1", "Contagem CD 2", "Conciliação"], 2),
    milestones: [{ date: "2026-11-21", label: "Contagem do CD 2" }],
  },
  {
    id: "onboarding-atlas",
    name: "Onboarding do cliente Atlas",
    area: "Comercial",
    status: "rodando",
    band: "funcionando",
    owner: { name: "Bruno Lima", initials: "BL" },
    objective: "Colocar o cliente Atlas em operação com SLA de 24h nas entregas da Grande São Paulo.",
    start: "2026-10-13",
    due: "2026-11-18",
    delayDays: 0,
    nextStep: "Go-live",
    steps: steps(["Kickoff", "Cadastro", "Integração de pedidos", "Piloto", "Ajustes", "Treinamento", "Go-live"], 6),
    milestones: [{ date: "2026-11-18", label: "Go-live" }],
  },
  {
    id: "indicadores-diarios",
    name: "Painel de indicadores diários",
    area: "Gestão",
    status: "rodando",
    band: "funcionando",
    owner: { name: "Marina Alves", initials: "MA" },
    objective: "Dar à reunião diária um painel único com os indicadores combinados no setup.",
    start: "2026-10-20",
    due: "2026-11-27",
    delayDays: 0,
    nextStep: "Validar indicadores com as lideranças",
    steps: steps(["Definição dos indicadores", "Fontes de dados", "Validação", "Publicação"], 2),
    milestones: [{ date: "2026-11-19", label: "Validação com lideranças" }],
  },
  {
    id: "embalagens",
    name: "Padronização de embalagens",
    area: "Operação",
    status: "rodando",
    band: "funcionando",
    owner: { name: "Juliana Prado", initials: "JP" },
    objective: "Reduzir avarias padronizando embalagens por tipo de produto.",
    start: "2026-11-04",
    due: "2026-12-12",
    delayDays: 0,
    nextStep: "Testes com 3 fornecedores",
    steps: steps(["Diagnóstico de avarias", "Especificação", "Testes com fornecedores", "Compra", "Implantação"], 2),
    milestones: [{ date: "2026-11-25", label: "Fim dos testes" }],
  },
  {
    id: "frota-telemetria",
    name: "Telemetria da frota própria",
    area: "Transporte",
    status: "rodando",
    band: "funcionando",
    owner: { name: "Bruno Lima", initials: "BL" },
    objective: "Instalar telemetria nos 14 veículos próprios para medir consumo e tempo parado.",
    start: "2026-10-06",
    due: "2026-12-19",
    delayDays: 0,
    nextStep: "Instalação nos últimos 6 veículos",
    steps: steps(["Cotação", "Contrato", "Instalação", "Treinamento", "Relatórios"], 2),
    milestones: [{ date: "2026-11-26", label: "Instalação concluída" }],
  },
  { id: "recebimento-sop", name: "Novo processo de recebimento", area: "Operação", status: "concluido", band: "funcionando", owner: { name: "Juliana Prado", initials: "JP" }, objective: "Padronizar o recebimento nos 4 turnos.", start: "2026-08-18", due: "2026-10-10", delayDays: 0, nextStep: "Concluído", steps: steps(["Mapeamento", "Desenho", "Treinamento", "Implantação"], 4), milestones: [] },
  { id: "inventario-outubro", name: "Inventário rotativo de outubro", area: "Operação", status: "concluido", band: "funcionando", owner: { name: "Rafael Costa", initials: "RC" }, objective: "Contagem mensal do CD 1.", start: "2026-10-01", due: "2026-10-31", delayDays: 0, nextStep: "Concluído", steps: steps(["Planejamento", "Contagem", "Conciliação"], 3), milestones: [] },
  { id: "passagem-turno", name: "Registro de passagem de turno", area: "Operação", status: "concluido", band: "funcionando", owner: { name: "Juliana Prado", initials: "JP" }, objective: "Registrar a passagem de turno no Slack.", start: "2026-09-08", due: "2026-10-03", delayDays: 0, nextStep: "Concluído", steps: steps(["Modelo", "Piloto", "Implantação"], 3), milestones: [] },
  { id: "contrato-transportadora", name: "Renegociação da transportadora Norte", area: "Transporte", status: "concluido", band: "funcionando", owner: { name: "Bruno Lima", initials: "BL" }, objective: "Renovar contrato com novas janelas.", start: "2026-08-25", due: "2026-10-17", delayDays: 0, nextStep: "Concluído", steps: steps(["Análise", "Proposta", "Assinatura"], 3), milestones: [] },
  { id: "setup-dsc", name: "Setup de estruturação DirectScal", area: "Gestão", status: "concluido", band: "funcionando", owner: { name: "Marina Alves", initials: "MA" }, objective: "Diagnóstico, processos, rotinas e indicadores iniciais.", start: "2026-07-01", due: "2026-08-15", delayDays: 0, nextStep: "Concluído", steps: steps(["Diagnóstico", "Estruturação", "Implantação"], 3), milestones: [] },
];

/** Entregas previstas para a semana corrente (etapas com prazo até sexta). */
export const demoWeekDeliveries = { done: 9, planned: 12 };
/** Percentual de projetos no prazo medido no fim do setup, para comparação. */
export const demoOnTimeBaseline = 61;

export function demoProjectsSummary() {
  const running = demoProjects.filter((project) => project.status === "rodando");
  const late = running.filter((project) => project.delayDays > 0);
  const blocked = running.filter((project) => project.blocker);
  return {
    running: running.length,
    done: demoProjects.length - running.length,
    needsAction: running.filter((project) => project.band !== "funcionando").length,
    onTimePct: Math.round(((running.length - late.length) / running.length) * 100),
    onTime: running.length - late.length,
    blocked: blocked.length,
    oldestBlockDays: blocked.reduce((max, project) => Math.max(max, project.blocker?.sinceDays ?? 0), 0),
    averageDelay: late.length ? Math.round((late.reduce((sum, project) => sum + project.delayDays, 0) / late.length) * 10) / 10 : 0,
  };
}
