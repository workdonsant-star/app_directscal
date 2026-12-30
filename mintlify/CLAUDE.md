# Portal de documentação

Esta pasta é o diretório oficial de documentação do projeto no Mintlify. Todas as novas mudanças estruturais, funcionalidades e alterações de fluxo são registradas aqui na mesma entrega. O Notion está descontinuado para documentação. Consulte [a proposta de migração](../docs/migracao-mintlify.md) para o inventário e o procedimento de publicação.

- Após implementar e validar a funcionalidade, atualize as referências de Produto e Engenharia/API como etapa obrigatória de encerramento da entrega, seguindo o fluxo de `../AGENTS.md`. O conteúdo deve refletir a implementação final validada. Informe no fechamento quais páginas foram atualizadas e se houve impacto em operações HTTP.
- Escreva em português do Brasil. Registre uma regra funcional em uma página de referência e aponte para ela a partir dos guias de uso.
- A aba Produto reúne uso, regras e critérios de aceite. A aba Engenharia registra rotas, dados, integrações e como verificar a implementação. Vincule a página funcional à referência técnica correspondente.
- Preserve a ação nativa de abrir e copiar Markdown nas duas abas. Agentes com acesso ao portal podem usar a versão `.md` publicada de cada página.
- Indique o estado de cada capacidade: implementada no código, demonstração, em especificação ou histórica. Informe o ambiente e a evidência quando houver validação operacional.
- Relacione mudanças de comportamento à especificação, à implementação e aos critérios de aceite no mesmo pull request.
- Adicione cada página aprovada à navegação de `docs.json`. Use links internos a partir da raiz do portal, sem extensão.
- Inclua somente material revisado para o público do portal. Use exemplos fictícios e mantenha notas de migração em `docs/`.
- Rode `mint validate` e `mint broken-links` a partir desta pasta antes de publicar.

O acervo importado do Notion está em `acervo-notion/` como referência histórica no checkout local, fora da navegação do portal. Consulte o índice e as convenções locais antes de incorporar registros históricos às referências vigentes. A publicação do material interno depende de um destino privado.

O panorama de Produto em `evolucao-symbach.mdx` e a preparação técnica em `producao-symbach.mdx` devem distinguir demo, armazenamento local autenticado, servidor e homologação. Ao mudar uma dessas fronteiras, atualize as duas leituras, a data e a evidência pertinente. Mantenha os detalhes HTTP nas referências vinculadas.

A página `conferencia-beta.mdx` cruza ações da demo, destinos, acesso, referências de código e testes por revisão. Ao atualizar a verificação de produção, separe a revisão observada no domínio da candidata compilada e da versão que executou cada teste. Uma rota compartilhada entre versões não garante a mesma capacidade.

Os cadastros planejados de Configurações estão em `configuracoes-custos.mdx` e `implementacao-configuracoes-custos.mdx`. Diferencie o CPA recebido por venda, o custo direto de produto e o rateio administrativo. Mantenha CPF e CNPJ de colaboradores fora do escopo.

Esteiras e API de operações documentam o checklist e as reações da conta autenticada no recurso comments.

Consulte implementacao-squads para a API e as regras de importação do quadro local.

Esteiras, API de operações, Arquitetura e Nomenclaturas registram o envio autenticado ao concluir e distinguem a passagem manual de peças avulsas.

Para as esteiras autenticadas, mantenha a primeira seção de esteiras, evolucao-symbach, producao-symbach, arquitetura e api-operacoes alinhadas. Separe as mudanças de formato do PostgREST das rotas HTTP do app e diferencie a leitura do OMDx dos ensaios de escrita em banco descartável.

O período de tarefas autenticadas está em esteiras, api-operacoes, arquitetura e producao-symbach. Preserve a distinção entre data final legada e horários locais do período.

Tarefas relacionadas têm seções próprias em esteiras e api-operacoes. Registre no guia de arquitetura qualquer alteração na visibilidade do destino ou dos eventos.

Mantenha os menus de cópia e exclusão em esteiras, api-operacoes, arquitetura e producao-symbach. Diferencie a exclusão definitiva da operação reversível de arquivar.

Mantenha os limites de recorte em acesso-e-permissoes e arquitetura. A persistência local dos documentos da demonstração está em relatorios e arquitetura. Diferencie o IndexedDB do Storage usado no painel autenticado.

O roteiro de reprodução do Gestor em `plano-beta-gestor-projetos.mdx` fixa o SHA da base testada. Registre validações posteriores com a revisão correspondente e mantenha os ensaios locais separados do aceite em homologação.

No piloto do Gestor, mantenha o escopo de painel, IA e Slack alinhado em `beta-gestor-projetos.mdx` e `plano-beta-gestor-projetos.mdx`. WhatsApp fica fora da homologação. Em `producao-symbach.mdx`, distinga os testes em cópia restaurada, o lote aplicado ao OMDx e a ativação por empresa. Não publique dados, chaves ou caminhos do backup privado.

Na DIR-65, registre a regra de primeiro login em `acesso-e-permissoes.mdx` e o retorno OAuth em `producao-symbach.mdx`. Identifique o build a cada nova evidência. Separe provedores simulados, chamadas reais de IA, entrega privada e aceite humano.

A exclusão confirmada com decisões no painel autenticado segue esteiras, decisoes-de-lideranca, api-operacoes, arquitetura e producao-symbach. A exclusão isolada do comentário continua bloqueada.
