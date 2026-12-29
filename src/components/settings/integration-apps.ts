export const integrationApps = [
  { id: "meta", name: "Meta Ads", logo: "/symbach/meta.svg", category: "Mídia paga",
    description: "Consulte as contas de anúncios e acompanhe o desempenho das campanhas.", keywords: "facebook instagram publicidade tráfego" },
  { id: "slack", name: "Slack", logo: "/symbach/slack.svg", category: "Comunicação",
    description: "Encontre pessoas da equipe e acompanhe as rotinas pelo Slack.", keywords: "mensagens canais colaboradores lideranças" },
  { id: "meet", name: "Google Meet", logo: "/symbach/google-meet.svg", category: "Reuniões",
    description: "Leve as transcrições das suas reuniões para a Memória do Symbach.", keywords: "agenda calendário" },
  { id: "notion", name: "Notion", logo: "/symbach/notion.svg", category: "Conhecimento",
    description: "Traga páginas e documentos da equipe para a Biblioteca.", keywords: "wiki bases de dados" },
  { id: "clickup", name: "ClickUp", logo: "/symbach/clickup.svg", category: "Gestão de projetos",
    description: "Importe tarefas, responsáveis e prazos para as esteiras da operação.", keywords: "listas espaços click up" },
  { id: "drive", name: "Google Drive", logo: "/symbach/google-drive.svg", category: "Arquivos",
    description: "Organize arquivos de ofertas e tarefas nas pastas da empresa.", keywords: "documentos armazenamento" },
] as const;

export type IntegrationId = typeof integrationApps[number]["id"];
