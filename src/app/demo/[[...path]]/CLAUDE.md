# Rotas da demo

A raiz `/demo` exibe o título de navegador Symbach — Vertex Logistics. As rotas de cliente e superadmin usam o shell Symbach compartilhado. O menu navega para as rotas da demo existentes.

`/demo/pesquisas/resultados` mostra somente resultados da pesquisa: dimensões gerenciais, percepção por camada e afirmações coletadas. Usa `AnalyticsOverview` com `showProcessUsage={false}` e `processUsage={null}`; consultas aos ativos e acompanhamento de execução ficam em Analytics (`/demo?painel=analytics`).

As rotas legadas `/demo/insights/[dimensao]` redirecionam para a aba da dimensão em `/demo`; o Analytics da apresentação usa as mesmas 30 afirmações do instrumento e não mantém páginas individuais de dimensão.

O catch-all monta páginas públicas da apresentação com componentes do produto e fixtures locais. Rotas desconhecidas retornam 404. Avatares das lideranças vêm de `demoBoard` e `demoSectors`; o agente usa a foto padrão do perfil principal. A navegação e os downloads permanecem em `/demo`.

`/demo/relatorios` lista apenas PDFs enviados pelo superadmin fictício na aba Relatório da empresa. A antiga prévia HTML específica foi retirada.

O Assistente e a listagem de Diagnósticos usam AppPageHeader com título e descrição breve.

As páginas do cliente e do superadmin usam o mesmo AppPageHeader. O menu Demo vem do AppRuntime e fica junto às ações. As raízes abrem sem breadcrumb. Em detalhes, a trilha fica acima do título.

`/demo/operacoes` abre a Conversa do perfil Direct Response. Subáreas aceitas: `comercial` (Ofertas), `esteiras`, `ativos`, `acompanhamento` e `setup`. Cada esteira também abre em `/demo/operacoes/esteiras/[id]`, com IDs `kickoff`, `copywriting`, `video`, `devops`, `contingencia` e `trafego`, além dos IDs locais `est-…` criados na sidebar. Os parâmetros `oferta` e `pergunta` preservam o contexto entre essas rotas. Parâmetros desconhecidos ou repetidos recaem no contexto geral ou sem pergunta. Subáreas e formatos de ID desconhecidos retornam 404. Um ID local válido sem registro neste navegador exibe Esteira indisponível. O protótipo anterior continua em `/demo/projetos`.

`/demo/agentes` monta DemoAgentPersonalization, configuração local do dono. Os caminhos antigos de projetos e rotinas redirecionam para essa página. Parâmetros de perfil ou galeria ficam sem efeito. O estudo anterior continua em `/demo/estudos/agentes` com DemoAgents e AgentSettings, fora do menu.

A rota exata `/demo/memoria-organizacional` abre DemoOrganizationalMemory no shell do cliente, sem breadcrumb. Passe somente o booleano recordingEnabled em desenvolvimento com GROQ_API_KEY configurada. A distribuição pública continua fictícia.

/demo/operacoes/esteiras/ads-prontos resolve DemoDrReadyAds antes do parser de IDs. É uma lista virtual sem destino de criação.

Em desenvolvimento com Meta configurada, passe somente a origem local pública para Ads prontos e Configurações da Meta. A lista única e a autorização adicional dependem de sessão real de dono nos handlers externos ao pacote de apresentação.

/demo/evolucao monta DemoEvolution em AppPage sem topbar. secao seleciona resultados, referencias, intervencoes, resumos ou aprovacoes.

No estudo `/demo/estudos/agentes?agente=projetos`, o perfil de projetos inclui DemoProjectDialogue em Testar o acompanhamento. A simulação local da VSL funciona com o pacote distribuído e não usa a rota de teste de Slack.

DemoAgents restringe a página ao perfil principal da apresentação antes de montar AgentSettings e a conversa simulada.

Centralize a configuração de desenvolvimento em local-services.ts no servidor. Só a origem de loopback validada e a indicação de gravação chegam aos componentes. O empacotador fornece uma implementação com ambos os recursos desativados.

Cada gerador usa o tipo como chave de GeneratorBriefingWorkspace, como no painel. Trocar de formulário inicia um briefing vazio. A análise do CSV fica no componente compartilhado.

A rota exata /demo/admin/metodologia usa DemoMethodLibrary em AppPage, sem topbar. Entre pela central administrativa na mesma aba. DemoShell verifica o perfil simulado antes de montar a biblioteca.

A leitura de ativos por categoria aceita IDs das fixtures e UUIDs criados no editor local. DemoAssets resolve somente documentos publicados no navegador. Preserve a mensagem de ausência para UUIDs sem publicação.

Em /demo/evolucao valide processo, base e ate por evolutionSelection. A seleção inicial é Copy de outubro a novembro de 2026. Mantenha os parâmetros na troca de aba.

A rota /demo/configuracoes/custos monta DemoCosts dentro de AppPage. O acesso é simulado pelo shell da apresentação sem consulta a serviços externos.

As rotas `/demo` e `/demo/hoje` montam DemoOverview em AppPage. Reserve a margem inferior no celular para o botão Sua vez. Para o dono, FounderToday lê `oferta` e `iniciativa` pela URL. Referências a iniciativas do portfólio fora dos cinco combinados abrem Today. A prévia de pessoa mantém Today e a fila individual.
