# Agentes

A página /agentes exige sessão e canManageOrganization. AgentSettings lista os gestores e usa o parâmetro agente para abrir o catálogo versionado por empresa via CompanyAgentSettings e /api/operations/agents. Ler as chaves anteriores da conta apenas para importação explícita. Não substituir o servidor por dados locais em caso de falha.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

A página exige sessão definitiva de dono. A seleção de uma rotina ativa serve para preencher um contato individual. Só o envio explícito do formulário agenda.

CompanyAgentSettings passa o escopo autenticado aos contatos. Ao perder acesso ao catálogo ou detectar session_changed, descarte a leitura e a prévia de importação. Não confunda uma revisão antiga com uma mudança de identidade.

O painel de Projetos mostra a empresa e a instalação Slack do snapshot da sessão. ProjectPreparation reutiliza PipelineEditor com o escopo do catálogo. Exiba a equipe apenas com painel e leitura ativos e papel cliente vigente.

ProjectReadinessPanel aparece com painel e leitura liberados. O dono abre a consulta por demanda e pode verificar uma pessoa vinculada no Slack apenas quando a integração está liberada.

A preparação do Gestor oferece prévia e salva a preferência de informes do dono em `agents/preferences`. Não anuncie envio ou crie agenda ao salvar.

`CompanyAgentSettings` inclui `ProjectDelegation` na preparação de Projetos. A escolha vale para as decisões operacionais do dono autenticado, no fuso da empresa.

O dono acessa `ProjectGuidance` na preparação. Líderes usam o Hoje e continuam sem acesso ao catálogo e às configurações exclusivas do dono.
