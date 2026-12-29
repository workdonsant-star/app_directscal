import {
  CalendarClock, ChartNoAxesCombined, ClipboardList, FileText,
  SpellCheck, Split, type LucideIcon,
} from "lucide-react";
import type { DemoTemplateId } from "@/lib/contracts/local-agents";

export type Example = { row: string; result: string; next: string };
export type AgentTask = { request: string; examples: [Example, ...Example[]] };
export type DemoDelivery = { source: string; note: string; result: string; next: string };
type Template = AgentTask & {
  id: DemoTemplateId;
  area: string;
  icon: LucideIcon;
  name: string;
  description: string;
  actions: [string, "Observa" | "Propõe" | "Executa"][];
};

export const templates: Record<DemoTemplateId, Template> = {
  briefing: {
    id: "briefing", area: "Produção", icon: ClipboardList,
    name: "Redator de briefings",
    description: "Transforma a pesquisa da oferta em um briefing para a próxima leva de criativos.",
    request: "Prepare um briefing para a equipe de copy.",
    actions: [["Reunir referências da oferta", "Executa"], ["Preparar o briefing", "Propõe"]],
    examples: [
      { row: "rota", result: "Prepare quatro roteiros curtos, um para cada ângulo da pesquisa. Explore peso extra, a metade do percurso, levar só o essencial e caminhar sem pressa. Mantenha a mesma chamada nos quatro.", next: "Rafael revisa os ângulos antes de começar os roteiros." },
      { row: "m30", result: "Escreva cinco aberturas para o anúncio. Três devem partir de um gasto esquecido e duas da dificuldade de fechar o mês. Mostre a mesma solução em todas as versões.", next: "Camila escolhe as aberturas que seguem para vídeo." },
    ],
  },
  copy: {
    id: "copy", area: "Produção", icon: SpellCheck,
    name: "Revisor de copy",
    description: "Confere as promessas do roteiro, aponta o que falta comprovar e sugere ajustes.",
    request: "Revise as promessas e indique as fontes que faltam.",
    actions: [["Conferir as fontes do roteiro", "Executa"], ["Sugerir uma nova redação", "Propõe"]],
    examples: [
      { row: "vsl", result: "Associe “três gastos esquecidos por família” à pesquisa com clientes de novembro, página 4. Para “menos de dez minutos por semana”, use o teste de uso de 12 de dezembro.", next: "A revisão final das fontes cabe à equipe de copy." },
      { row: "m0", result: "Duas peças voltaram sem comprovação. Até a equipe anexar a evidência, substitua a promessa de resultado por uma demonstração da rotina antes de dormir.", next: "A equipe de revisão decide se a nova versão pode seguir." },
    ],
  },
  criativos: {
    id: "criativos", area: "Performance", icon: ChartNoAxesCombined,
    name: "Analista de criativos",
    description: "Compara os resultados dos anúncios e sugere o que testar na próxima leva.",
    request: "Analise a última leva e proponha um teste.",
    actions: [["Consolidar resultados da leva", "Executa"], ["Propor o próximo teste", "Propõe"]],
    examples: [
      { row: "m21", result: "A leva validou 2 de 6 peças (33%). Compare as aberturas das duas e teste uma variação de cada, mantendo o restante do vídeo igual.", next: "Tráfego define a verba e autoriza o teste." },
      { row: "m20", result: "A leva validou 1 de 6 peças (17%). Use a peça validada como referência e varie apenas a primeira frase para isolar o efeito da abertura.", next: "A equipe escolhe as variações e aprova o investimento." },
    ],
  },
  conversao: {
    id: "conversao", area: "Performance", icon: Split,
    name: "Analista de conversão",
    description: "Interpreta testes de páginas e sinaliza quando ainda faltam dados para decidir.",
    request: "Confira se já podemos escolher uma versão da página.",
    actions: [["Acompanhar o volume do teste", "Observa"], ["Recomendar uma versão", "Propõe"]],
    examples: [
      { row: "pagina", result: "A página com a prova no início passou de 2,1% para 2,8% de conversão. A diferença é de 0,7 ponto percentual. Teste essa posição em uma segunda oferta antes de generalizar.", next: "A liderança decide se repete o experimento." },
      { row: "m4", result: "O teste atingiu 62% do volume combinado. Ainda faltam 38%. Mantenha as duas versões até completar a amostra.", next: "A equipe confere a amostra antes de escolher uma versão." },
    ],
  },
  prazos: {
    id: "prazos", area: "Operação", icon: CalendarClock,
    name: "Planejador de entregas",
    description: "Identifica dependências e sugere como reorganizar prazos quando uma etapa atrasa.",
    request: "Reorganize o cronograma a partir do atraso.",
    actions: [["Identificar etapas em risco", "Observa"], ["Propor um novo cronograma", "Propõe"]],
    examples: [
      { row: "leva3", result: "Reserve a edição dos três vídeos para a manhã de amanhã. Depois da entrega às 15h, priorize a revisão das legendas. O teste começa um dia depois do previsto.", next: "A liderança confirma a nova data do teste." },
      { row: "m1", result: "Com a gravação no dia 18, reserve o dia 19 para editar e revisar o corte. A publicação no dia 20 depende de uma aprovação no mesmo dia da edição.", next: "O responsável pela revisão confirma a disponibilidade." },
    ],
  },
  resumo: {
    id: "resumo", area: "Operação", icon: FileText,
    name: "Relator de resultados",
    description: "Resume o que a equipe entregou, o que mudou e o que ainda precisa de acompanhamento.",
    request: "Prepare um resumo para a reunião de resultados.",
    actions: [["Reunir entregas concluídas", "Executa"], ["Preparar o resumo da oferta", "Propõe"]],
    examples: [
      { row: "leva4", result: "Os oito criativos entraram no ar no prazo. Duas peças precisaram de correção e voltaram da revisão na mesma manhã. O resultado do teste fica disponível em 20 de dezembro.", next: "O gestor revisa o resumo antes de compartilhá-lo." },
      { row: "pagina", result: "A nova página recebe todo o tráfego. A conversão subiu de 2,1% para 2,8% no teste. A equipe registrou o aprendizado na Memória.", next: "O gestor decide com quais equipes compartilhar o resultado." },
    ],
  },
};

// Cenário fictício de 17 de dezembro, o mesmo de today-data.ts.
export const agents: Record<string, AgentTask & { status: string; actions: string[][]; activity: string[][] }> = {
  projetos: {
    status: "Aguarda Diego sobre os anúncios de teste",
    request: "Prepare uma mensagem para acompanhar a próxima entrega.",
    examples: [
      { row: "leva3", result: "Diego, os três áudios chegaram. Você consegue concluir a edição até amanhã às 15h? Avise se precisar de ajuda com a sincronização.", next: "O gestor confere a mensagem e decide se deve enviá-la." },
      { row: "m1", result: "A gravação passou para sexta. A equipe de edição consegue reservar o sábado para manter a publicação do dia 20?", next: "A liderança confirma a disponibilidade antes de mudar o prazo." },
    ],
    actions: [["Perguntar o andamento no Slack", "Executa"], ["Comentar na tarefa", "Executa"],
      ["Mover a tarefa de etapa", "Executa"], ["Alterar prazo ou responsável", "Propõe"]],
    activity: [["13h52", "Perguntou a Diego sobre o roteiro dos anúncios de teste."],
      ["11h40", "Moveu a VSL de Atlas Essencial para Ajuste."], ["9h15", "Registrou o relato de Camila na tarefa."]],
  },
  rotinas: {
    status: "Acompanha 21 rotinas de 4 lideranças",
    request: "Prepare a pauta da próxima reunião de acompanhamento.",
    examples: [
      { row: "m0", result: "Abra a reunião pelas duas peças devolvidas. Confirme quem reúne as evidências e combine um horário para a nova revisão.", next: "A liderança registra os responsáveis e o horário acordado." },
      { row: "leva4", result: "Confira o desempenho dos oito criativos em 20 de dezembro. Retome as duas correções e defina como evitar o mesmo retrabalho.", next: "A equipe escolhe o ajuste na rotina de revisão." },
    ],
    actions: [["Perguntar sobre a rotina no Slack", "Executa"], ["Registrar o relato da liderança", "Propõe"],
      ["Alterar a frequência de contato", "Propõe"]],
    activity: [["13h00", "Retomou o contato com Rafael sobre as entregas atrasadas."],
      ["9h00", "Registrou o relato de Marina sobre a reunião semanal."]],
  },
  consulta: {
    status: "6 perguntas hoje, uma sem fonte publicada",
    request: "Consulte a Biblioteca e indique a regra aplicável.",
    examples: [
      { row: "m0", result: "O SOP de revisão de copy orienta a anexar a evidência da promessa ou reformular o trecho antes de reenviar a peça.", next: "O responsável confere as referências e aprova a redação." },
      { row: "rota", result: "Nenhum documento publicado define um teto para o primeiro teste. O histórico de outras ofertas não autoriza um gasto.", next: "O dono decide o limite de investimento." },
    ],
    actions: [["Responder com fonte publicada", "Executa"], ["Sinalizar pergunta sem fonte", "Executa"],
      ["Preparar um rascunho", "Propõe"]],
    activity: [["13h50", "Sinalizou uma pergunta sem fonte sobre o limite do teste."],
      ["10h30", "Respondeu a Camila com o SOP de revisão de copy."]],
  },
};
