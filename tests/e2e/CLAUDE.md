# Testes de navegador

Playwright usa o app local em :3000. Login demo exige AUTH_ENABLE_DEV_PASSWORD_LOGIN=true fora de produção. Não gravar credenciais de produção nem alterar contas reais nos testes.

Analytics, revisão de 26/10/2026: a suíte C1 espera régua da média e respostas por nível no primeiro bloco, sem exigir instrumento visível. Os parágrafos metodológicos não pertencem mais a esse resumo.

C1: password-recovery verifica também fragmento removido com formulário utilizável, link malformado, resposta de link vencido e falha de solicitação preservando campos. As requisições desses cenários são interceptadas no navegador; não comprovam entrega externa ou alteração real de senha.

profile-identity.spec.ts coloca nome e foto divergentes no localStorage antes da primeira leitura do perfil. Confere que formulário e sidebar mantêm a identidade autenticada em light/dark, sem importar os dados antigos. Não grava perfil nem usa cadastros reais.


A18: expectativas atuais usam Pesquisas/Analytics/Action Points, sem exigir bibliotecas/títulos seed na sidebar. Casos demo (incluindo identidade) exigem DIRECTSCAL_E2E_DEMO=true em ambiente isolado. password-recovery cobre renderização pública light/dark em 1440/375, sem enviar e-mail. pilot-read-boundaries usa storage states de login normal fornecidos por ambiente e IDs de fixtures; não injeta cookie privilegiado. Falta de configuração é não execução, nunca aprovação. Sessões não entram no Git. Execução visual desta entrega bloqueada pela conexão Chrome indisponível.

A navegação do superadmin passa a usar `/admin/empresas` como destino inicial; os testes de limite de papel devem validar esse destino e o link Empresas cadastradas.

C2: cycle-two.spec.ts usa a rota temporária descrita em fixtures/CLAUDE.md e intercepta todas as APIs. Verifica atribuição com erro, fila de revisão, RACI preservada, leitor/guia e recuperação Slack em dois temas. Não comprova banco, autenticação, modelo ou envio real.

C3: cycle-three.spec.ts cobre a operação de rotinas com fixtures (ver fixtures/CLAUDE.md). APIs interceptadas; nenhuma mutação de banco ou envio Slack. Conflitos e erros devem preservar campos, sem liberar responsáveis fora do diretório ou nova mutação após gravação sem releitura.

`company-deletion.spec.ts` usa a fixture temporária descrita em fixtures/CLAUDE.md. APIs inteiramente interceptadas; cobre seleção parcial/todas, cancelamento, confirmação, erro preservado e sucesso em claro/escuro. Não exclui empresas reais. Use --output=/tmp/directscal-company-e2e para preservar capturas versionadas de outras suítes.

`demo-files.spec.ts` percorre o fluxo fictício do superadmin à área Configurações / Ativos de gestão e aos relatórios do cliente: cria pasta, envia PDF, baixa o ativo e confirma o relatório. Usa somente o estado local e IndexedDB da demo, sem banco ou APIs operacionais.

`theme-system.spec.ts` valida na demo que o padrão Sistema reage a mudanças de claro/escuro do dispositivo e que uma escolha manual pode voltar a Sistema pelo menu do usuário.

`demo-files.spec.ts` também verifica a ausência do botão de busca, o atalho Ctrl + K, o acesso a Configurações no rodapé por link e teclado sem erro `nativeButton` nos temas claro e escuro, o atalho Voltar, Coletas e Relatórios dentro de Configurações com estado ativo durante a navegação e o envio, salvamento, recarga e remoção do logo na demo.

`demo-files.spec.ts` também verifica as abas e lista única da Biblioteca, o CRUD de categorias e o fluxo de criação de tarefa mãe, leva de criativos e oferta nova. Os cenários de migração verificam a gravação automática da versão 2 após abrir a demo, a preservação do cartão na recarga e a proteção de uma versão futura durante edições. O cenário de VSL verifica o formulário antes de selecionar a oferta, a validação por Enter, a prévia e o cartão criado.

A verificação da Biblioteca também navega para Playbooks e Nomenclaturas, confere o estado ativo individual e os conteúdos disponíveis.

`project-routines.spec.ts` verifica na demo, para ambos os gestores, a leitura da agenda anterior, validação, criação, edição e persistência independente por agente no navegador.
O teste também verifica a abertura pelo espaço interno da célula de horário, a chave Ativa sem abrir o editor, a persistência após recarga e a reativação por teclado.

O teste confere a primeira pergunta da prévia antes de salvar e o contexto de registro do relato no Gestor de rotinas.

O cenário de múltiplos horários cobre a leitura da lista legada, adição consecutiva de campos, contagem de quatro horários, horários vazios e duplicados, ordenação na prévia e na tabela, recarga, preservação da chave e remoção.

`organizational-memory.spec.ts` cobre o link e o título Memória na demo, a leitura de reuniões em processamento e concluídas, a busca sem acentos por trecho e participante e a lista vazia.

`demo-task-selection.spec.ts` verifica seleção parcial e total, edição de mercado, prioridade e status, arquivamento, restauração, cancelamento e exclusão persistida em sessões locais isoladas nos dois temas.

A seleção em lote também verifica foco por Tab, criação pelo botão Nova, hover restrito à área externa do seletor e alinhamento estável da tabela e do título e posição da barra ao marcar uma tarefa acima da primeira, distância do cabeçalho e transição com e sem movimento reduzido.

demo-task-selection.spec.ts também verifica o arraste de Oferta, o teclado em Mercado, o alinhamento dos valores, a posição fixa de Tarefa e a independência da ordem em Arquivadas e a persistência após recarga.

demo-files.spec.ts verifica a foto selecionada, as quantidades da leva e a referência obrigatória ao marcar Modelagem no Kanban.

A suíte demo-task-selection.spec.ts compara os nomes das ofertas nos dois sentidos, alterna o campo pelo teclado e verifica que o arraste não ativa a ordenação.

O cenário de criação de demo-files.spec.ts confere a quantidade de criativos calculada antes de salvar a leva.

demo-files.spec.ts valida o cartão único padrão e o cancelamento nos ajustes. demo-editing-mode.ts ativa o envio individual pelo menu nos testes que dependem dele. Nesse modo, demo-files.spec.ts conclui uma subtarefa e depois a mãe em Copywriting e verifica os cartões em Vídeo após cada navegação, sem repetir a primeira peça.

demo-task-selection.spec.ts cria uma aba, recusa nome reservado, alterna o formato, filtra, ordena, favorita, renomeia e exclui. Confere nos dois temas a capa e a descrição compartilhadas e a independência das preferências após recarga.

demo-files.spec.ts valida os três tipos do seletor de criação e a opção Nova oferta em Leva de criativos.

demo-task-selection.spec.ts verifica a grade automática de Personalizadas em claro e escuro, a persistência de Canal e a inclusão de Revisor. Confira as coordenadas com seis, sete, nove e dez campos, sem controles de ordenação e com preferências antigas ignoradas.

Na edição em lote, demo-task-selection.spec.ts verifica as instruções de seleção múltipla em Mercado, a borda e a instrução de seleção única em País e a aplicação dos valores nas linhas marcadas.

demo-task-selection.spec.ts cobre colunas padrão vazias, seleção geral e parcial, edição individual e coletiva, persistência, passagem das peças marcadas para Vídeo, divisórias e máscara de gradiente da coluna Nome com rolagem nos dois temas.

demo-files.spec.ts verifica a entrega de VSL criando uma propriedade URL em Copywriting e conferindo o link no cartão de Vídeo em A fazer, nos temas claro e escuro.

demo-files.spec.ts cobre a prévia de Nova nos dois temas, a persistência do título da leva e o ajuste do número na criação por coluna com nova oferta.

demo-task-selection.spec.ts testa o compartilhamento de campos nos dois temas. Verifica busca local, autorização de Vídeo sem liberar DevOps, reutilização das opções sem copiar valores, renomeação e revogação com preservação dos dados.

demo-task-selection.spec.ts compara a posição do nome com o contêiner da Lista e de Ofertas, confere a máscara de 40 px nos dois temas e verifica sua remoção ao voltar à origem.

O cenário Criativos refletem a leva em demo-task-selection.spec.ts verifica Canal, Editor, Link Copy e Link Vídeo na tabela e no detalhe após recarregar.

O cenário Criativos refletem a leva cria a opção Produto em Copywriting, conclui um criativo e verifica o valor em Personalizadas no cartão de Vídeo nos dois temas.

demo-task-selection.spec.ts verifica arquivamento parcial de subtarefas, restauração, cancelamento e exclusão confirmada com recarga da demo.

O teste do gravador em organizational-memory.spec.ts usa áudio sintético e intercepta o POST, incluindo uma falha 429 seguida de nova tentativa. Depende de GROQ_API_KEY configurada no servidor de desenvolvimento.

O teste online rejeita uma aba sem áudio e mede tons de 440 e 880 Hz no arquivo decodificado para confirmar a mistura das fontes.

Em `project-routines.spec.ts`, os cenários “Painel dos agentes” cobrem a abertura pelo nome, a alternância com Sua vez, os filtros, os rascunhos por função, a recarga e os links de origem. Verifique o painel compacto a 375 px e a ausência dos agentes na prévia de colaborador.

`project-routines.spec.ts` abre Configurações → Agentes na demo. Confira um único campo, inserção de exemplos, gravação explícita, recarga, descarte, restauração, reinício, bloqueio da prévia, falhas de leitura e gravação e preservação do rascunho entre abas. Verifique o celular a 375 px, os dois temas e a ausência de chamadas de escrita à API.

Os casos anteriores de `project-routines.spec.ts` e as simulações de perfis e projetos de `work-pipelines.spec.ts` usam o estudo em `/demo/estudos/agentes`. Novo cobre cancelamento, validação, cadastro, recarga, rotina própria e reinício da demo. Em Galeria de agentes, confira filtros, prévia sem gravação, nome reservado, personalização, delegação, recarga, desativação, reativação e reinício sem chamadas de API. Preserve o vínculo das decisões com Sua vez e a última simulação de cada especialista. Confira a volta pelo histórico em 375 px e o bloqueio por link direto na prévia de colaborador.

demo-task-selection.spec.ts verifica nos dois temas que ocultar Canal em Ads prontos remove cabeçalho e células, persiste após recarregar e permite restaurar a ordem e os valores.

demo-task-selection.spec.ts intercepta a rota local da Meta e verifica a lista única, troca de conta, autorização adicional disponível e formulário de criação pausada nos dois temas.

demo-evolution.spec.ts cobre as cinco abas de Evolução empresarial, revisão histórica, ausência de fonte, restrições simuladas, fuso, reentrega, retomada e autorização única. Gera capturas em claro e escuro pelo testInfo.

work-pipelines.spec.ts grava em ambiente descartável. Exige DIRECTSCAL_E2E_DISPOSABLE=true, DIRECTSCAL_E2E_OWNER_STATE e DIRECTSCAL_E2E_MEMBER_STATE de duas contas de teste da mesma empresa e DIRECTSCAL_E2E_MEMBER_NAME com o nome do membro. Use banco isolado e sem dados reais. A suíte percorre /operacoes/esteiras, duas sessões, temas claro e escuro, movimentação, conflito, arquivamento, restauração, vínculos, preferências e comentários. No ensaio local de 23/12, Next e Auth.js usaram sessões sintéticas e transporte local para PostgreSQL embarcado. Falta verificar login externo e Supabase real.

O cenário work-pipelines envia um TXT em uma sessão e compara o download em outra. Revoga acesso com o painel ainda aberto e exige 403 no próximo download. Verifica também a prioridade de duas linhas após atualização em lote.

work-pipelines valida Canal em duas sessões, a substituição em lote e a visibilidade privada após recarga.

O segundo cenário de work-pipelines cria duas esteiras pela API, testa devolução entre sessões e verifica isolamento da revisão, restauração e comentário em Ads prontos.

O terceiro cenário de work-pipelines publica regras no editor e verifica a ordem de dez peças após recarga em ambiente descartável.

acquisition-beta.spec.ts exige laboratório descartável, consulta de CNPJ isolada e campanha beta-teste. Exercita recuperação de erro, sessão e duplicidade em 375 e 1440 px. Em cada largura, teste a entrada automática e interrompa uma única chamada de credenciais após a criação da conta para testar a entrada manual. Espere a aba Tráfego antes de abrir as rotinas. O transporte local reconhece as empresas recém-criadas pela inscrição e simula ausência de ativos e de vínculos Slack. Ver mintlify/api-beta.mdx.

method-catalog usa estados descartáveis de superadmin e cliente. Confere bloqueio, publicação e histórico de SOP e matriz de comunicação.

## Processos autenticados

Em process-workspace.spec.ts, aguarde o foco inicial do diálogo de entrevista. Retenha a resposta da Memória, cancele pelo botão ou por Escape e confira que o novo formulário permite digitar antes da resposta. Libere a leitura antiga com sucesso e com falha. A revisão deve selecionar a etapa pelo título, pois uma transcrição pode ter várias falas. O runner nativo define DIRECTSCAL_E2E_NATIVE_PROCESS para consultar o Assistente sem provedor em cada estado editorial.

SavedProcesses usa GET/POST /api/operations/processes e process-workspace com a RPC process_workspace (20261223200000). Restrito ao dono por empresa e usuário. Preserve a origem da fala, a confirmação humana, a revisão otimista e o histórico individual. Testes process-workspace usam dados fictícios. Ver mintlify/implementacao-mapa-de-processos.mdx.

## Intervenções editoriais

Processos compartilha somente a proposta e a referência autorizadas com os IDs de empresa e diagnóstico. GET/POST /api/admin/methods/drafts exigem superadmin. A RPC editorial_generation gera um ativo por intervenção com modelo publicado, registra esforço e arquiva rejeições. Preserve a publicação individual no editor. Ver mintlify/api-metodologia.mdx.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

## Relatório gerencial

/operacoes/relatorio usa GET e PUT /api/operations/digest. management_digest restringe o corte individual ao dono. Separar fatos, relatos confirmados e hipóteses sem expor conversas. Ver mintlify/relatorios.mdx e testes project-contacts.

## Custos por competência

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

## Execução conjunta do Symbach

Use `npm run test:sprint` na raiz com Node.js 24 e Chromium do Playwright. O runner sprint.mjs cria uma cópia temporária do aplicativo, credenciais sintéticas, servidor Next.js e adaptador PostgREST restrito em loopback. O banco PGlite usa as migrações com as dependências dos testes unitários. Não copie arquivos de ambiente. A consulta de CNPJ é redirecionada somente nessa cópia. O runner exige uma inscrição por cenário de aquisição em organizações diferentes.

Os cinco arquivos de teste executam em série. A pasta de evidências aparece no terminal e fica separada da cópia descartada. Confira também a publicação pelo editor após rejeitar um dos dois rascunhos. O runner não autoriza operações em serviços externos.

Em project-contacts.spec.ts, o cenário de custos avança de novembro para dezembro de 2026 e retém a consulta até verificar o bloqueio de navegação, capacidade e salvamento. Libere a consulta em finally. cost-steps.ts compartilha o exemplo de rateio, produtividade e salvamento com demo-costs.spec.ts. Na demo, cubra também o mês vazio, correção de remuneração, bônus pendente, descarte, restauração do rascunho ao voltar do histórico e a largura de 375 px.

work-pipelines.spec.ts verifica a recuperação de erro, os atalhos por perfil, a abertura e o recolhimento da sidebar, a criação pelo modelo e pelo +, a persistência e Ads prontos em claro e escuro. O cenário de transferência de Copy para Vídeo verifica a abertura da edição concluída na fila consolidada.

npm run test:sprint -- --pipelines executa só work-pipelines.spec.ts. A suíte completa conserva a checagem adicional dos leads. Os cenários cobrem capa, visualização favorita, anúncio avulso, entrada em teste, gráfico e capacidade após recarga.

work-pipelines cobre cinco abas de Evolução, retomada, decisão e edição no portfólio, criação pela coluna em uma esteira vazia e tarefa vinculada. Use sempre banco descartável.

Em modo --pipelines, --grep=expressão filtra cenários. Valide a URL ilustrativa no anúncio e no detalhe, a edição direta da célula e a reordenação de colunas pelo teclado.

A fixture meet_transcripts exige os filtros de dono e organização. A busca abre o texto no painel e verifica o estado vazio. Biblioteca, Playbooks e Nomenclaturas têm capturas nos dois temas.

O cenário de duas sessões em work-pipelines.spec.ts valida checklist e reações compartilhados após atualizar a conversa. O seletor usa data-epr-unified da biblioteca.

Squads cria uma tribo e confere a persistência após recarregar sem depender de uma instalação Slack.

O cenário Copywriting envia uma leva agrupada consulta as etapas da esteira Vídeo do banco descartável, mantém as VSLs de teste e filtra pela oferta do cenário. Teste com e sem as regras de nomenclatura ativas.

O sprint aplica também 20261224003856_symbach_ad_status_offer_decisions_shared_fields.sql. O adaptador verifica o cabeçalho de versão nas leituras. Ao final, o banco verifica a compatibilidade sem o cabeçalho. work-pipelines cobre ordenação por coluna e teclado, recolhimento e cor, status de teste independente, atalho da origem, decisões protegidas e adoção de campo entre duas esteiras. Se a compilação acumulada consumir a memória disponível, rode os cenários sequencialmente com --pipelines --grep='expressão' em bases descartáveis novas.

O sprint aplica work_schedule e confere a leitura sem cabeçalhos e com apenas x-symbach-work 2. O cenário período da tarefa verifica calendário, histórico, validações, limpeza e ordenação entre sessões. Os cenários de edição conferem a cópia e a independência do período de Vídeo.

O sprint aplica work_task_links e testa a ausência de campos de vínculo em leitores anteriores. O cenário tarefas relacionadas usa duas sessões, recusa o descarte no beforeunload durante a recompilação e verifica título salvo, atividade, conflito de versão, revogação e desvinculação de destino arquivado. O cenário de gravação automática cobre título longo, Esc, Enter, propriedades, prazo legado, período, gravação ao fechar e preservação do texto em conflito entre duas sessões. Reabre a tarefa após carregar a segunda sessão para verificar persistência.

O cenário menus duplicam usa banco descartável e duas sessões para testar permissões, anexos, checklist, ciclos de vida e proteção de decisões e anúncios. O sprint instala work_lifecycle após project_contacts e verifica as permissões de exclusão. Não execute o cenário contra banco de cliente.

O cenário de retorno à esteira bloqueia a resposta após visitar a Biblioteca, confere a lista ainda interativa, libera uma atualização externa e simula revogação no segundo retorno. O cenário de nomenclaturas verifica a próxima sequência de leva e anúncio e a correção única do título da VSL após recarregar. Ao criar peças posteriores no mesmo banco de teste, forneça oferta com sigla, anúncio e hook compatíveis com a regra ativa.

O cenário menus duplicam testa busca, cor, cópia, restauração, nome salvo ao sair do campo, recusa de catálogo inválido, permissão do participante e conflito de ícone. O sprint carrega pipeline_icons após work_lifecycle.

O sprint aplica work_creative_briefs e valida compatibilidade dos leitores. O cenário de dez criativos inclui nova oferta, reuso, rollback, referência original e arquivada, leitura entre duas sessões, recusa de origem privada e exclusão da origem.

O sprint aplica work_portfolio_creation. O cenário de nomenclaturas verifica a criação conjunta com Ofertas, o acesso e a atribuição no destino. O cenário VSL automática verifica os dois formatos, troca de oferta, peça avulsa, persistência e criação no Kanban sem exigir sigla ou produto.

Em work-pipelines, confira descrição literal, limite, links válidos e inválidos, negrito, listas, remoção, criação e leitura das arquivadas. O cenário Copywriting verifica o status do teste sem mover a peça concluída em Vídeo. Ofertas compara a média com a duração da única tarefa com início, mantendo outra sem início.

O sprint aplica work_field_groups e exige x-symbach-groups no cliente administrativo. Confere a leitura anterior sem UUID de agrupamento. work-pipelines cobre criação e adoção pelo painel, edição por membro, recusas 403 e 409, Esc no seletor, cópia de agrupamento e lote por ID em grupos recolhíveis.

O cenário de Ofertas confere a medição do Kanban, o lado de inserção no arraste de coluna, o cancelamento por Esc e a reordenação por teclado após recarregar.

O sprint instala work_card_order e testa o formato anterior sem taskOrders. O cenário de ordem manual cobre arraste antes e depois, duas sessões, isolamento por aba, teclado, ordenação por campo, remoção da aba, versão antiga, referência inválida e revogação de acesso.

Em work-pipelines, Nova abre a criação rápida nas esteiras de produção. Mais opções abre o editor completo. O cenário de criação rápida valida cancelamento, foco, fechamento imediato sem indicador de gravação, reabertura manual, recuperação do rascunho após recusa, levas, VSL, nome operacional, filtro e erros separados de escrita e atualização. Usa apenas banco descartável.

O cenário de colunas confere duas contas, aparência por aba, bloqueios, redistribuição com versões, histórico e restauração. O sprint confere que o leitor anterior omite as novas chaves e aceita itens sem eventos.

Os casos de lote em work-pipelines.spec.ts usam títulos manuais com regras desativadas no banco descartável. Aplique work_bulk_actions após work_stage_controls. Verifique seleção parcial, edição em sequência com novas versões, recusa sem acesso, proteção de decisões, reversão por versão, ordem de recibos de mãe e filha, confirmação e cancelamento. Em Ads prontos combine Vídeo e Tráfego e confira a etapa de produção e os horários após a atualização.

Aplique work_field_options após work_bulk_actions. Cubra edição de opção pelo dono, recusa ao membro, versões antigas, renomeação de valores ativos e arquivados, histórico, cores entre sessões, nomes conflitantes, rejeição acima de 32.000 bytes e compatibilidade da configuração e leitura sem colors.

Aplique work_file_fields depois de work_field_options. Confira X-Symbach-Files, ausência de metadados no leitor antigo, arquivos por campo e cópias no banco descartável. Valide o foco após envio, ordem por tipo e compartilhamento pelo painel. Garanta que um lote obsoleto, a troca de autor ou perda de acesso não alterem os arquivos.

work-pipelines.spec.ts verifica abas de Ads prontos, isolamento entre contas, conflitos, status entre origens, seleção e ordenação de indicadores. A opção --meta-local em test:sprint -- --pipelines --meta-local habilita credenciais fictícias no servidor descartável. O cenário de métricas intercepta leitura, destinos e criação de teste pausado. Nunca use credenciais reais nessa execução.

O cenário de controles rápidos verifica prioridade, inversão, limpeza, agrupamento, recarga, troca de formato, visibilidade e isolamento do arquivo e da segunda conta. openAdvancedView abre o painel com Aplicar. O sprint confere também a projeção de compatibilidade para o servidor anterior.

O sprint cobre o cabeçalho com duas contas, versão desatualizada, cópia independente e revogação do JPEG. O cenário de gravação automática intercepta o destino fictício dos links do Kanban para testar clique e Enter sem tráfego externo.

O cenário painel Status em work-pipelines verifica ordem via teclado e ponteiro, cores, recolhimento, isolamento entre abas e participantes e restauração pelo dono. Em demo-task-selection, Painel Status verifica persistência nos dois temas sem serviços de produção.

Ofertas em work-pipelines verifica edição da capa, abertura por decisão na tarefa e na oferta, atividades em espera, em andamento e encerradas, pessoas adicionais e seleção do gráfico nos dois temas. demo-files verifica persistência da descrição e abertura da tarefa de origem na demo.

Em work-pipelines.spec.ts, os cenários de Evolução validam acesso de dono, retomada por URL, histórico, custo e autorização por etapa, com capturas em claro e escuro.

sprint.mjs permite digest_release no transporte descartável. work-pipelines verifica a simulação de Resumos com sessão de dono, troca de fuso, nova tentativa, recarga, bloqueio em Resultados e capturas em claro e escuro.

O cenário de comparação em work-pipelines verifica guia simulado após recarregar e preservação da leitura de maturidade e volume. O cenário de Resumos verifica a ocultação do resumo mensal após revogar.

O runner completo separa --core e --pipelines em processos sequenciais para liberar o servidor Next e o PostgreSQL entre grupos. O primeiro mantém a verificação de leads e confirma a consulta ao atualizar intervenções. Aguarde o fechamento do listbox antes de uma nova escolha em Esteiras. Para testar Memória com captura e transcrição simuladas, use npm run test:sprint -- --pipelines --memory-local --grep="Memória pesquisa". Não usar credenciais reais.

Em Analytics, confira a capacidade ao reabrir o diálogo e o percentual após recarregar.

Em --pipelines o banco temporário publica dois SOPs de teste. Os cenários de Biblioteca usam as funções SQL de publicação, atualização do dono e alteração de tipo em lote. Conferem a margem dos seletores, rejeição e repetição do lote, cancelamento, conflito de versões após atualização ao recuperar o foco, Markdown vigente e leitura sem escrita pelo admin da empresa. A primeira falha do lote é simulada no navegador. demo-asset-selection.spec.ts cobre a Biblioteca e o editor da entrega nos dois temas.

Em `work-pipelines.spec.ts`, aguarde a confirmação de salvamento e o retorno do botão Editar ativo antes de atualizar a aba concorrente. O H1 contém o campo de título durante a edição e pode refletir texto ainda local. Verifique também que o leitor sem permissão de escrita conserva o download e não recebe controles de bloco.

`demo-asset-document.spec.ts` exercita a página da Biblioteca em 1440px e 375px, temas claro e escuro, sumário, teclado no menu de `/`, inserção pelo +, manipulação de blocos, formatação, tabela e descarte. O teste confere a versão local após recarregar e o Markdown baixado sem escrita em APIs. O arraste é exercitado em Chromium e o comando equivalente em WebKit.

Categorias transferem arquivos privados usa metadados de PDF e DOCX no PostgreSQL descartável, simula falha de consulta e verifica o destino em duas sessões. demo-files confere os bytes do download local depois de transferir para uma pasta nova.

project-routines cobre conflito entre abas e armazenamento ilegível. project-contacts usa hora fixa e banco descartável para validar modelos ativos, revisão, POST explícito e cancelamento sem Slack externo.

Em work-pipelines.spec.ts, o cenário de duas sessões testa respostas na mensagem, Esc, atualização com rascunho, menção ao responder a outra resposta, edição e exclusão com preservação da conversa. O cenário Copy, Vídeo e Ads prontos confere no servidor que a resposta fica na origem. Abra a peça na sessão de membro antes de revogar a Copy pelo dono, confira a recusa ao atualizar e reabra para confirmar a separação. Ofertas verifica a ausência do menu de edição em decisões.

O teste de uma edição por peça verifica motivo obrigatório, cancelamento, confirmação, bloqueio da etapa no painel, autoria e atualização entre sessões com rascunho preservado. No cenário agrupado, devolva uma peça, corrija a descrição e confira o mesmo ID, prazo e quantidade em Vídeo antes de concluir a leva.

work-pipelines.spec.ts testa a criação consecutiva de subtarefas com nomenclatura, conflito, datas, responsável, etapa e restauração. No Playbook, aguarde a URL de leitura antes de verificar a edição para separar a compilação inicial do tempo de interação.

Em --pipelines sem filtro, sprint.mjs executa @biblioteca (Biblioteca, Memória e Squads) e depois o restante com --grep-invert. Cada grupo usa banco e servidor Next próprios para liberar as rotas compiladas. Um filtro explícito executa apenas a seleção solicitada. Uma falha em qualquer grupo falha o comando completo. Os cenários da sidebar e de duas sessões verificam os seis campos iniciais, a remoção e a complementação sem substituir opções personalizadas.

O sprint aplica work_creative_inheritance após as migrações de edição e arquivos. Copywriting envia uma leva agrupada verifica a alteração de País por peça, propagação pela mãe, ausência de Link Vídeo herdado, cópia das exceções e independência do destino.

O sprint aplica work_mother_offers após work_card_order. O cenário de tarefa mãe cobre criação atômica, acesso, falha de etapa, reuso por nome, sugestões por oferta e limpeza manual. Na criação rápida, a animação de saída prolongada verifica se o seletor seguinte continua aberto até a escolha.

O cenário acesso por esteira usa DIRECTSCAL_E2E_OTHER_ORG_STATE, uma sessão sintética de dono de outra empresa. Verifique o acesso antes e depois da remoção e a preservação das versões pelo dono. Os arquivos de sessão no runner usam UUID individual porque há mais de um dono. Não substitua por cookies de clientes.

Squads usa DIRECTSCAL_E2E_COOWNER_STATE para o segundo dono de A e DIRECTSCAL_E2E_OTHER_ORG_STATE para B. O adaptador Slack da cópia temporária só consulta loopback. Em --pipelines, A recebe diretório fictício e B fica sem instalação. Confira revisão antiga e escopo trocado antes de comparar as contas e esteiras. Aguarde o fechamento do diálogo antes da captura clara. Na conversa, aguarde a resposta voltar ao modo editável após atualizar antes de testar Esc.

Em colunas no Kanban, atribua a mãe ao participante e crie a oferta uma vez. Filha e arquivada reutilizam o ID. Verifique responsável, oferta, versões e histórico após redistribuição. Em demo-task-selection, preserve a tolerância inferior a 2 px. O cenário com toque marca e desmarca sem hover e acompanha a rolagem.

O cenário decisão de liderança usa o mesmo admin como líder na origem e membro no catálogo. Mantém a oferta visível ao retirar a participação na origem, confere decisões em ordem decrescente e preserva a leitura do dono. Execute junto com Ofertas abre o portfólio.

Em --pipelines, Biblioteca revalida a URL privada com DIRECTSCAL_E2E_GUIDE_ID. O transporte em loopback só serve o arquivo sintético previsto. Biblioteca altera o lote exercita publicação e conflito. Ao final das execuções com sucesso, o runner verifica a busca textual da migração editorial com os termos roteiro e proposta. Preserve pelo menos um resultado ativo da empresa A e nenhum de B.

Iniciativas preserva a cópia local usa navegadores isolados, cadastro fictício, uma chave de outra sessão e simulação de JSON danificado, ID duplicado e campo desconhecido. Confira o aviso em ambos os temas, a preservação literal da chave e a restauração da lista válida. Não use armazenamento de clientes.

O filtro Iniciativas em --pipelines cobre isolamento, recuperação e comparação com /demo/projetos no Chromium a 1440 × 900. A cópia temporária inclui public/demo/avatars. Compare posições, tamanhos, tipografia e cores nos dois temas, mantendo os dados isolados.

O cenário uma edição por peça usa três criativos, devolve o segundo, arquiva e restaura o terceiro, conclui a edição novamente e compara os IDs. Também verifica a ausência de POST do navegador para publicação na Meta nas duas sessões.

Iniciativas mantém o rascunho em conflito usa duas abas da mesma sessão. O cenário atribui o ID novo-website apenas ao cadastro sintético para testar resolução, aprovação, atividade única e reinício da prévia. A cópia de public/initiatives/avatars atende essa prévia.

Leva de dez peças usa as rotas autenticadas com duas sessões no banco descartável. Exige duas transferências avulsas, falha atômica por destino inacessível, oito transferências adicionais e repetição sem novos recibos. Após devolver, confira a recusa da versão anterior, o mesmo par, o responsável, a oferta, o calendário e os três eventos nas duas pontas.

Meta na demo executa somente no ambiente sem --meta-local. Intercepte e recuse tráfego de integração. O cenário usa teclado para selecionar dois criativos e alterna o perfil da conta compartilhada ao repetir o lote. Preserve o histórico após desconectar e exigir nova autorização.

Meta na demo também verifica a conta compartilhada única pelo teclado e a remoção de permissão em uma segunda aba de Configurações. Ao restaurar a permissão, a seleção anterior não deve reaparecer.

Use npm run test:sprint -- --pipelines --grep="Iniciativas|Projetos compartilhados" para testar cadastro local, importação, tarefas próprias e vínculos com duas sessões. Inclua a migração de projetos depois das esteiras e mantenha a RPC na lista permitida do simulador.

Ao criar o projeto compartilhado, descarte a primeira resposta depois da gravação. Confira o rascunho, o mesmo requestId na repetição e o mesmo projeto nas duas respostas. Segure a navegação para verificar o fechamento do formulário e a presença de uma única linha nos dois temas.

No teste Meta na demo, simule falha da primeira combinação, revise a única restante e simule resposta incerta. Confira quatro identificadores distintos e uma única falha de criação.

Meta na demo enfileira duas confirmações sob o mesmo Web Lock em abas separadas. Verifique uma ativação no histórico, conciliação da pausa incerta e da mudança externa simulada e preservação das métricas.

Use npm run test:sprint -- --journey para o ensaio isolado de duas empresas. company-journey.spec.ts recebe por empresa um dono, três líderes de esteira e cinco membros, com sessão reemitida do primeiro membro. O transporte local valida a organização filtrada na leitura dos ativos publicados. Confira relatórios de rotina sintéticos, bibliotecas distintas, papéis, anexo, comentário, envio, devolução, reenvio e recusa por ID após remoção ou troca de empresa. Duas larguras Chromium na mesma máquina não comprovam dois dispositivos reais.

Em --core, acquisition-beta.spec.ts percorre a campanha fictícia com parâmetros UTM e verifica o cadastro no Admin. O transporte serve campanhas, campos, leads, organizações e usuários do banco descartável. O acesso direto verifica a rota antes do clique para separar a compilação inicial do Next da navegação cliente. Valide uma linha por inscrição, origem configurada, preferência persistida, recarga e redirecionamento do cliente.

Execute npm run test:sprint -- --account para verificar acesso, recuperação com POST interceptado, teclado, temas, links expirados, submissão anônima e entrega editorial. O adaptador de teste converte general_score numérico do PGlite ao formato JSON do PostgREST. Use duas organizações distintas, nova revisão após publicação e tentativas de leitura por URL. Nunca enviar e-mail real.

Em Memória, sprint.mjs repete a origem no banco temporário com o mesmo conflito composto usado pelo importador. work-pipelines.spec.ts compara a busca do titular, de outro dono e de outra empresa, inclusive no HTML. No modo --memory-local, simula recusa de microfone, captura vazia, descarte com revogação da URL do áudio e retry após 429. O POST é interceptado. A recarga deve remover o resultado temporário.

Em --pipelines, o cenário Diálogo da VSL percorre ambiguidade, recusa, silêncio, revogação, comentário isolado e avanço autorizado. Após recarregar a demo, confira dois relatos e uma única mudança de etapa. Mantenha o teste sem transporte externo.

Agente personalizado compara abas da mesma sessão e contextos independentes, com a mesma conta. O catálogo autenticado é compartilhado por empresa. Exercitar importação repetida e isolamento da demo. Desativar em outra aba deve invalidar uma edição anterior. A demo tem chaves próprias, o membro volta ao início e salvar preferências não agenda contato.

Resultados da Evolução usa Simular publicação do guia e Simulação registrada em ambas as superfícies. Testar recarga, ausência de Publicado no controle, bloqueio de repetição e preservação de volume e Maturidade.

Analytics acompanha duas passagens pelo teste, o alerta de análise e o próximo mês no relógio do navegador. Confira uma peça no mês original, zero no seguinte e capacidade independente. O filtro do alerta atual abre a esteira de Tráfego.

O cenário Checkout fictício em work-pipelines.spec.ts exige zero POST. Verifique dois pedidos, referência perdida e de outra empresa, cancelamento, estorno, repetição da sincronização, conta revogada e gasto zero. O exemplo fica separado dos valores da lista de Ads prontos.

Em --account, Especialistas testa o corpo HTTP sem seguir o redirecionamento e a navegação de visitante e cliente, além da entrada do superadmin. Use npm run test:sprint -- --demo-evolution para as sete verificações em demo-evolution.spec.ts, incluindo retomada, restrição, reinício e temas.

Em demo-evolution.spec.ts, conferir o método alternativo após recarga, o bloqueio por empresa e decisão, a revogação e a ausência de identificadores privados na prévia editorial.

Verificar entrega incerta em Resumos após trocar fuso, recarregar, revogar e restaurar acesso. Manter a versão original.

Em Aprovações, simular perda de confirmação na última etapa, pausar, recarregar e confirmar sem repetir custo ou tentativa. Verificar bloqueio por revogação e cancelamento.

Em work-pipelines.spec.ts, Perfil personalizado na demo verifica cadastro anterior, edição simultânea em Chromium, revisão, desativação, retorno das rotinas, teclado e bloqueio da prévia por link. Comparar com Agente personalizado no painel e Diálogo da VSL.

Com --pipelines --memory-local, incluir organizational-memory.spec.ts e work-pipelines.spec.ts. Use --grep="Memória pesquisa|Memória local grava|Memória abre reuniões" para os três cenários. Os testes interceptam o envio e verificam nova autorização depois de 429.

Em --core, project-contacts.spec.ts autoriza dois horários e suspende após recarga. Em --pipelines, Agenda da VSL compara horários e usa o formulário da demo sem transporte.

Visão geral acompanha a filtragem por etapa, remoção por teclado, capacidade após falha de custos e mudança de mês. Alerta da operação verifica a navegação equivalente na demo.

O cenário “acesso por esteira” verifica na mesma sessão Admin o download do Playbook publicado antes e depois da remoção, nega a edição e confere a separação entre empresas. O documento de exemplo começa como SOP quando o cenário roda sozinho. O dono pode convertê-lo para Playbook na base descartável.

Em --account, valide a escrita de perfil e cadastro com sessões independentes. Retarde a atualização do servidor para observar o nome e a foto após o PUT. Compare os controles e o botão de salvar com a demo. A publicação do relatório usa o endpoint administrativo. O teste confere seis campos no editor e na demo, grava uma revisão pelo formulário e reabre as duas sessões para distinguir rascunho e publicação.

Perfil preserva e Perfil global persiste retêm a leitura RSC após o PUT. Confirme que a leitura está retida, verifique nome e foto no botão do menu e libere a resposta em finally. O seletor da foto usa o main acessível para evitar o formulário oculto durante a montagem. Em falha 500 ou confirmação inválida com status 200, preserve o rascunho e o nome anterior no menu.

A entrada compara título, Google, campos, ação principal e link de recuperação em 375 e 1440, nos dois temas. Verifique a exibição de senha pelo teclado sem enviar credenciais e sem iniciar OAuth.

Iniciativas mede entregas da semana usa relógio fixo no navegador e dados reais do banco descartável. Cobre segunda, sexta, virada de ano, tarefas sem prazo, fim de semana, filtro, aprovação, vínculo repetido, revogação e indisponibilidade da consulta.

Os cenários de Especialistas em --account diferenciam 503 e 403 simulados na leitura e 401 do PATCH real após remover os cookies da sessão sintética. Compare a geometria dos campos nos dois temas e verifique cadastro, arquivamento e restauração na demo sem tráfego para a API.

Com --demo-evolution, duas abas com Web Locks devem consumir uma só tentativa. O cenário de proposta antiga retarda o evento storage em uma aba. A validade vence também quando a autorização ou a execução aguarda a gravação. Confira o saldo e a revogação da autorização sem perda de acesso.

O cenário de Evolução que troca a sessão entre donos usa cookies de teste e outra empresa. Confira 403 sem escrita, recarga, autoria e duas execuções concorrentes com um único débito.

O cenário evolução persiste compara posição, tamanho, tipografia e cores de nove elementos de Aprovações no painel e na demo em Chromium a 1440 × 900 nos dois temas. Confere ainda personalização do limite, troca de oferta após execução e histórico expansível.

Em demo-evolution, abra o mesmo volume em duas abas. Verifique que o rascunho em conflito permanece no formulário. Outra prova troca o nome em /demo/perfil e remove a autoria somente de uma revisão fictícia para simular um armazenamento anterior.

O cenário evolução confere autoria testa a mesma referência com dois donos, 409 sem perda de rascunho e uma terceira revisão indisponível. Compare formulário, título, confiabilidade, quatro campos, botão e histórico com a demo nos dois temas. Aguarde a entrada completa do Sheet antes das capturas.

Em demo-evolution.spec.ts, intervenções recusam aprovação antiga bloqueia a atualização por storage em uma aba. Teste rejeição, avanço repetido e revogação antes de gerar rascunho. A mudança de outra vulnerabilidade não deve bloquear uma decisão independente. Confira que autor e identificadores de evidência não chegam à proposta.

Use --demo-evolution --grep="intervenções" para conferir as quatro situações da demo e a troca de método antes do aceite. Simule separadamente revisão divergente, evidência alterada e registro antigo ausente no armazenamento da apresentação. A decisão permanece no histórico, a prévia fecha e uma nova aprovação permite preparar outra proposta.

Em demo-evolution, delayedReports atrasa a notificação storage em uma segunda aba. Verifique a revalidação em pergunta, leitura mensal, troca de aba, período e tentativa de restaurar uma revogação mais recente. Use 01/12 para indisponibilidade, 15/11 para período vazio e 09/11 para relatos sem volume confirmado.

Em demo-evolution.spec.ts, confira as células de Resultados após remover a referência de retrabalho e alternar processo. Outro instrumento suspende a pesquisa e mantém o cálculo por hora.

Em project-contacts.spec.ts, a competência de teste combina remuneração, encargos e atividades simultâneas com e sem oferta. Verifique o saldo separado do CPA, as horas liberadas e o caixa. Reuse o lançamento fictício com o Admin e com o dono da segunda empresa para conferir as recusas sem registrar a folha nos logs.

Em acquisition-beta.spec.ts, abra o detalhe administrativo em outra aba do contexto do cliente recém-cadastrado. A confirmação pode recarregar durante a compilação local. Preserve os cookies e a verificação de bloqueio em 375 e 1440 px.

O transporte de `--acquisition` em sprint.mjs fornece configuração inicial concluída. Para o primeiro acesso de uma empresa sem preparação, execute `node supabase/tests/regression.mjs --native --account` na candidata compilada sem .env. Só esse laboratório ativa DIRECTSCAL_E2E_FIRST_ACCESS. Confira a chegada a /onboarding pelas entradas automática e manual e a recusa de concluir sem Slack. O preload sprint-fetch.cjs redireciona Resend para /test-mail no servidor temporário.

Em password-recovery.spec.ts, abra um link na mesma aba, inclusive com a resposta anterior pendente. Verifique descarte dos campos, limpeza do endereço e erro de código inválido. Compare solicitação e nova senha nos dois temas e larguras. O teste nativo complementa os formulários simulados com os endpoints e a fila de recuperação reais em banco local.

Para comparar o guia e os cinco geradores, rode `npm run test:sprint -- --account --grep="Guia e geradores"`. O cenário controla a ordem de leitura de dois arquivos fictícios, confere o Markdown baixado e a troca de formulário. O controle de acesso usa visitante, Admin e donos de duas empresas.

Em --account, os cenários Perfil global verificam recorte, reabertura e isolamento da apresentação. Espere o botão de salvar antes de preencher. Teste ausência de sessão e troca de conta em PUT e PATCH preservando o rascunho e os dados da segunda empresa. No transporte local a posição exige empresa e status ativo.

--core executa --acquisition e --core-operations em processos separados para liberar o servidor entre grupos. --acquisition exige quatro leads, quatro usuários e quatro organizações distintas e usa um segundo superadmin para testar conflito, preservação do rascunho, retomada e geometria da campanha compartilhada. Preserve os microssegundos de updated_at na simulação PostgREST. Em --account, a fila consulta get_organization_operations e a atribuição persistida de uma das duas empresas. O filtro --grep="Fila de entregas" verifica seleção e destino da demo e do painel.

Em --account, execute Fila de entregas e Atribuição por empresa antes da publicação dos relatórios. A atribuição usa a RPC real no banco descartável, um diretório fictício e uma lista vazia simulada para leitura de entregas Slack. Verifique conflito em duas abas da demo, restauração, controle de acesso e medidas em 1440 × 1000.

--account com --grep="PDF administrativo" gera um PDF no Chromium e usa PostgreSQL descartável para os metadados e memória do processo para os objetos do bucket de teste. O cenário verifica erro, troca do arquivo, tamanho do diálogo, bytes do download, empresa indevida, cancelamento, retirada, link anterior e recarga nas duas visões. Não envie um arquivo real.

Use npm run test:sprint -- --account "--grep=Rotina manual" para criação, edição de título, revisão antiga e simulação. O transporte local limita o PATCH à edição de título e revisão. Nenhuma mensagem sai do laboratório.

npm run test:sprint -- --account "--grep=Motores de IA" compara posições e dimensões da demo e do painel em 1440 × 1000. O laboratório troca metadados e respostas OpenAI por endpoints locais e usa uma chave fictícia.

npm run test:sprint -- --account "--grep=Limites de acompanhamento" exercita as RPCs de política existentes, com quatro setores de teste, lista de acordos simulada e duas empresas. Injeta 503 e leitura antiga depois da gravação, confere ausência de novo POST e compara os controles do painel com a demo.

Na jornada de duas empresas, --journey usa a migração user_access_snapshot em PostgreSQL descartável com versão de sessão fictícia. Acrescentar --access-fallback simula PGRST202 e exige leituras separadas de módulos nas duas empresas. O teste usa sessões sintéticas e armazenamento local.

O modo independente npm run test:sprint -- --release chama release-database.mjs no banco descartável antes das fixtures de resumo. Usa as tabelas de rotinas das migrações, um catálogo cron.job vazio e os dez arquivos do Beta em ordem. A consulta exige onze assinaturas anteriores no esquema parcial. Compare o corpo e os privilégios de project_reply antes da atualização, durante a transação, após a reversão e ao fim do lote. Verifica rollback antes do commit, leitura após cada commit e privilégios, sem iniciar Next.js, Chromium ou serviços externos. Ao mudar a lista, revisar a consulta de metadados e as contagens de pré-requisitos.

npm run test:sprint -- --rollback exige o objeto Git 12da1881a308bbfaecb64b6294c522ece748ef72 disponível localmente. rollback-database.mjs cria a cópia temporária com git archive e grava a campanha, o provedor fictício e uma reserva incerta após --release. rollback.spec.ts consulta a página anterior e as APIs por sessão e empresa, com ausência simulada da RPC de sessão. Exigir SQLSTATE 25006 na escrita antiga. Parar o Next.js e o adaptador antes de voltar ao modo de escrita e conferir a revisão e o bloqueio da entrega. Nunca usar um banco externo ou copiar arquivos de ambiente.

O mesmo rollback.spec.ts é usado por `node supabase/tests/regression.mjs --native --rollback`. Localize a campanha pelo ID test e compare a lista inteira após a tentativa recusada. O histórico completo inclui outras duas campanhas. Os modos de leitura, o checkout e as verificações de erro da réplica estão em supabase/tests/CLAUDE.md.

Use npm run test:sprint -- --account "--grep=Assistente preserva" para comparar geometria em claro e escuro, reabrir a fonte local e simular falha e retorno da avaliação no painel. A demo deve concluir sem tráfego para /api/assistant.

npm run test:sprint -- --assistant executa assistant-api.spec.ts com configuração local de conta. assistant-database.mjs aplica trechos das migrações de auditoria e avaliação no banco descartável. O adaptador REST cobre a primeira página. O teste usa modo extrativo, duas empresas, sessões fictícias e submissões concorrentes. Uma restrição exclusiva do ensaio força erro para verificar a preservação do voto. Não usar credencial real.

Use --core-operations com --grep="compartilha intervenções" para autenticar dono e operação, testar rejeição, publicações, data, teclado e arquivamento. O adaptador simula o transporte para abrir versão e arquivar no PostgreSQL local. Em --pipelines, Guia da demo confirma destino local e preservação da simulação.

Em work-pipelines, confira 40 peças em 100 horas e 50 em 150 também no resumo mensal. Após revogar o gestor, teste a ausência da leitura e a permanência de fatos, declarações, hipóteses e frequência do dono em Resumos.

O cenário esteiras compartilhadas em duas sessões valida com workConversation o conteúdo persistido, os horários e o histórico em ambos os perfis. Para conferir a posição inicial da menção, digite sem End. O caso Resposta na demo percorre Ofertas e responde na conversa do criativo sem escrita HTTP.

Em --pipelines, somente o banco descartável instala um gatilho após inserir falha-apos-inserir.txt. Os cenários Anexos privados e campo Arquivo verificam remoção de bytes parciais, preservação do lote anterior, download e revogação. route.fetch seguido de abort simula a confirmação perdida depois do 201. Confira uma única cópia após reabrir.

Em `work-pipelines.spec.ts`, “Troca de oferta recalcula” mantém duas abas por sessão e valida indicadores após recarregar, produto, esteira privada e isolamento entre empresas. “Resposta na demo” verifica o cursor antes e após inserir a menção e a ausência de escrita na API. “esteiras compartilhadas em duas sessões” usa o menu por papel `menuitem` e limita Salvar e Apagar ao comentário correspondente.

Em “acesso por esteira”, compare a ordem das etapas e a versão compartilhada após salvar preferências pessoais. Na revogação, teste o lote misto nas duas ordens, compare as leituras completas e execute o comando autorizado isolado para demonstrar que a permissão restante funciona.

S01.05 usa taskTitle para entrar no título da tarefa salva. O formulário de criação ainda usa o campo diretamente. “Painel da tarefa mantém” abre as duas páginas antes de abrir a tarefa, compara tipografia, cores, altura e posições relativas em 1440 × 900 nos dois temas, e verifica os três vínculos após recarregar. A posição vertical da descrição depende dos campos personalizados. “esteiras compartilhadas em duas sessões” compara o histórico de v1 a v4 e garante que a tentativa com versão desatualizada recebe 409.

Use `npm run test:sprint -- --pipelines --grep="Inscrição fictícia no Beta"` para conferir a demo em 375 e 1440 px, inclusive recuperação, duplicidade entre provedores e reinício. O cenário de /a/beta-teste com autenticação descartável continua separado.

method-catalog.spec.ts percorre o painel e a apresentação. Na demo confira duas abas, reinício, bloqueio da URL após voltar ao cliente e ausência de requisições administrativas. No painel verifique a recusa da página e das operações GET e POST para a conta cliente.

Em process-workspace.spec.ts, compare as transcrições da Memória e de Processos na demo. Aguarde o foco inicial do diálogo, confira nome e setor após selecionar a origem e exija que a entrevista feche ao enviar. Verifique divergência, ausência de tempo, autoria declarada, revisão, reordenação, recarga, referência incompleta e ausência de chamadas HTTP à API.

O cenário editorial da demo em process-workspace.spec.ts abre a central antes de Modelos internos. Preserve o lote em outra aba, a consulta negativa, a leitura após recarga e a abertura direta do ID rejeitado.

Em duas abas da demo, registre 8 minutos e uma correção, tente gravar 3 e zero e rejeitar pela aba antiga. Confira o conflito e os campos antes e depois de Atualizar intervenções. Preserve o link do rascunho até a rejeição pela aba atual.

Em demo-evolution.spec.ts, mantenha a verificação da agenda de Resumos em meses de durações distintas. O instante fixo cai em dias diferentes em Brasília e UTC. Confira a resposta de recorrência com duas, uma e nenhuma fonte.

Em demo-evolution, confira setembro e outubro em Copy e Vídeo, a referência legada sem month, o histórico após recarga e os avisos de ordem inválida e período sem amostra.

Em demo-costs.spec.ts, dezembro de 2026 tem 17 lançamentos iniciais. Confira o total, a edição após recarga e o histórico. Use novembro de 2026 para o rateio e janeiro de 2027 para o primeiro lançamento em mês vazio.

demo-costs.spec.ts usa /demo/configuracoes sem sessão, lançamento em duas abas, histórico congelado e prévia de colaborador. Repete o salvamento, arquiva a VSL em Copywriting e confere o rateio em duas capacidades sem alterar o histórico. Exige zero requisições a /api/. O cenário autenticado permanece em project-contacts.spec.ts.

Em demo-evolution, cubra revogação seguida de novo objetivo e leitura da ata com evento storage atrasado. Confira o custo e a validade no histórico após revogar uma autorização e recarregar. A restauração não concede autorização de etapa.

Em “esteiras compartilhadas em duas sessões”, cancele a primeira confirmação de recarga após 409, confira texto e alerta e aceite a segunda para verificar a etapa salva pela outra sessão.

S02.02 testa rascunhos simultâneos na conversa e na resposta. Cancele o fechamento com ambos pendentes e depois com apenas a menção. Aceite o descarte antes de sair, inclusive depois da devolução de Vídeo.

Em Iniciativas, altere a versão pelo contexto do dono antes de trocar os cookies. Confira a preservação do rascunho, a recusa da sessão seguinte e a ausência de nova versão. Na lista, valide que a chave local volta somente ao restaurar a conta original.

Agentes isolam o catálogo e os contatos troca a sessão com a tela aberta. Verifique a recusa de leitura, suspensão e cadastro e os dois catálogos intactos. Em project-contacts.spec.ts confira o escopo nas duas leituras e nas duas gravações da recorrência.

Em demo-evolution.spec.ts, confira RT-21 e CP-22 separadamente em 09/11, recuse qualificadores externos e conte os dois bloqueios em novembro. Ao abrir a leitura, o aviso da tentativa anterior deve desaparecer.

Em work-pipelines, o cenário de tarefas relacionadas consulta comentários e anexos antes de abrir a primeira página para evitar recarga do Next dev na sincronização da segunda sessão. O cenário de projeto compartilhado cobre Enter no título, edição na origem, retorno pelo histórico, link indisponível e preservação da evidência em conflito.

Em project-contacts, simule Manaus, compare o avulso local com a recorrência de Brasília e sincronize o relógio do navegador com o teste antes de autorizar no PostgreSQL. Confira a mesma previsão após suspender. Em work-pipelines, a prévia da demo exclui o dia sem realizar POST externo.

Checkout fictício em work-pipelines verifica os dois saldos após troca de aba, cancelamento sem atribuição, estorno das duas publicações e confirmações repetidas após reversão. Confira que não houve POST.

No cenário de Meta na demo, desconecte o perfil da publicação após simular resultados. Performance conserva vendas e receita, oculta mídia incompleta e restaura os valores com leitura após reconectar.

Com `--pipelines --memory-local`, simule a perda do áudio da aba antes de autorizar o microfone em work-pipelines.spec.ts e o fim do compartilhamento durante a gravação em organizational-memory.spec.ts. Verifique liberação das faixas, prévia apenas se houver áudio e autorização separada para envio. Use fontes sintéticas e intercepte a transcrição.

O ensaio de liberação exige correspondência entre a lista e todos os arquivos posteriores a 20261224210209. Preserve a transcrição e a conexão fictícias no rollback, na reentrada e nas recusas do Meet. Na cópia antiga 12da188, espere o manipulador de clique do botão de e-mail antes de acioná-lo uma única vez.

Use `--built` após compilar em checkout limpo sem .env, sem credenciais reais e sem alterações de aplicação entre a compilação e o teste. sprint-fetch.cjs é exclusivo do Next temporário e limita o fetch do servidor aos serviços de teste. Mantenha simulações específicas de desenvolvimento e o retorno a 12da188 separados. Execute os grupos de operações em servidores independentes.

Na simulação de cadastro, separe a listagem administrativa por criação da leitura de um perfil por usuário ou empresa, status e limite. Preserve duas empresas distintas no mesmo banco. Verifique duplicidade também com maiúsculas e espaços. Em Processos obtenha X-Process-Scope da leitura inicial e confira a recusa de gravações sem esse valor ou com outro escopo.

No formulário de perfil, aguarde o botão montado no cabeçalho antes de selecionar o arquivo. No cadastro de especialista aguarde a remoção de data-starting-style e o fim da animação antes de medir os quatro campos. Nas rotas compiladas confira as células visíveis e o painel da pasta ativa, pois a navegação pode reter conteúdo oculto. Na troca de conta em Iniciativas confira a resposta da requisição iniciada após a troca. Mantenha as verificações de 409, alerta, conteúdo oculto e restauração da conta original.

Para validar uma distribuição limpa já compilada defina SYMBACH_DEMO_DIR e execute `npx playwright test --config=tests/e2e/demo-distribution.config.ts`. O pacote usa /demo-static e o tema alterna no mesmo item de menu. Confira o histórico fictício nos dois temas sem consultar meta-local. Execute separadamente as combinações de conta e anúncio com --pipelines --meta-local e transporte simulado.

## Revisão com três sessões

`npm run test:sprint -- --aurora` reutiliza o isolamento de `--review`. O módulo `aurora.mjs` cria duas ofertas homônimas pelas rotas autenticadas em empresas diferentes. A chave de preparação é o título único dentro da esteira descartável. Confira IDs, versões, vínculos, histórico, peças, alteração do prazo e acesso cruzado com `--headless`. O runner exige que contatos e fila Slack permaneçam vazios. Use `--built` apenas com a compilação limpa correspondente. O roteiro para as janelas está em `mintlify/beta-gestor-projetos.mdx`.

`npm run test:sprint -- --review` abre três contextos do Chromium com a base descartável de --journey. O adaptador usa portas aleatórias em 127.0.0.1. Não publique um endpoint para criar as sessões. Somente o runner lê os arquivos temporários de Auth.js. O navegador bloqueia pedidos fora da origem do app. Não copie arquivos de ambiente ou credenciais de clientes.

`--review --headless` verifica acesso à VSL 1 no Kanban para a dona e o membro, 403 na outra empresa e quadro separado, depois encerra. Em modo interativo, feche as três páginas iniciais para descartar as mudanças. Aceita --access-fallback e --built com os pré-requisitos normais de cada modo. O adaptador cobre as operações do ensaio, sem simular o conjunto completo de serviços do painel.

Na regressão nativa `--agents`, `sprint-fetch.cjs` encaminha as chamadas de token, conta, agenda e conferências para o provedor fictício do teste. Em `work-pipelines.spec.ts`, aguarde o foco inicial do diálogo antes de editar. Confira a navegação com Tab e o estado da chave depois de Espaço e após recarregar.

Em --account, valide o formato do recorte conforme a capacidade do canvas e compare o avatar reaberto com o gravado. Recorte grande em PNG força a ausência do codificador WebP na aba da demo e exige redução, transparência e persistência. O PDF de teste usa Chromium somente para gerar a amostra quando o navegador do ensaio for outro. Verifique os bytes no download e a retirada em ambos os painéis. Em Especialistas, dê foco ao campo antes de simular consultas simultâneas. Confira o bloqueio após 403 antes e depois de liberar a leitura antiga.

## Levas e Ads prontos na distribuição

`demo-creative-review.spec.ts` usa uma demo limpa por cenário. Ative o modo individual pela interface antes de concluir duas peças e repetir o lote. Confira os pares por `editingSourceId`, a sequência na mesma oferta após recarregar e o reinício em outra oferta. No segundo cenário, mantenha o bloqueio das integrações Meta. Compare o estado das origens e das edições vizinhas após devolver a segunda para Vídeo. A seleção da terceira usa a área externa do checkbox. Verifique histórico, link fictício, comentário e status depois de concluir e restaurar. Para testar o painel separadamente, siga a seção Levas e revisão de criativos em `mintlify/producao-symbach.mdx`.

## Cabeçalhos do Symbach

`page-headers.spec.ts` usa a demo local. Compara o cabeçalho das telas de cliente e administração ao de Analytics, verifica o retorno de Ofertas, as ações de Configurações, a troca de capa, a navegação móvel e o acesso público. As verificações usam 1440 e 375 px nos temas claro e escuro. Os arquivos de imagem ficam na saída do Playwright.

## Decisões na demonstração

Em `demo-costs.spec.ts` e `settings-integrations.spec.ts`, verifique nos temas claro e escuro os estilos calculados dos três indicadores e dos seis aplicativos. Cada card deve ter borda de largura zero e nenhuma sombra.

`demo-founder-today.spec.ts` abre `/demo` diretamente em 1440 e 375 px nos dois temas. Confere os tamanhos de fonte do título, data, resumo, seções, tabela e placar, além do peso regular do resumo e do negrito nos três títulos de seção. Verifica a autoria e a saudação do Symbach, a mudança da mensagem por oferta e aprovação, as três ofertas recolhidas, a expansão exclusiva e o detalhe por teclado. Confere a posição da coluna Entrega, a largura em 1200 px, filtros, totais, prazos, origem da decisão, simulação reversível, retorno de Analytics, perfis e compatibilidade de `/demo/hoje`. A fila permanece global ao filtrar uma oferta. O cenário dispensa autenticação e exige zero requisições a `/api/`.

`turn-decisions.spec.ts` abre a fila de duas decisões em Analytics no desktop claro e escuro e no celular escuro. Verifica uma superfície por mensagem, o balão cinza sobre fundo preto e a ausência de título de grupo e aviso de simulação. Cobre fonte, resposta, teto, pedido de revisão, desfazer, teclado, plano simulado e acesso à iniciativa. Também verifica a abertura de uma tarefa pelo cartão de Ofertas. Ao consultar artigos do detalhe de um agente em `project-routines.spec.ts`, limite a busca a main para distinguir o detalhe dos cartões do painel lateral.

`settings-integrations.spec.ts` percorre a navegação a partir de Custos, busca e filtros, cancelamento e confirmação, persistência, desconexão, prévia restrita e layout móvel. Bloqueie chamadas a provedores reais. `page-headers.spec.ts` inclui o catálogo na geometria das capas.


A sprint habilita o Gestor só na empresa A fictícia. O teste de piloto em project-contacts.spec.ts verifica bloqueio na outra empresa, pausa, revisão obsoleta e retomada. Em --release confira também a décima primeira migração e o estado desligado por padrão.

O ensaio Aurora começa sem conclusão de onboarding. A empresa B recebe somente painel e leitura, sem Slack. Verifique o assistente de preparação, a negação de conta sem vínculo, a equipe incompleta, a retomada, o corte de leitura e escrita em outra sessão e a reinclusão. Repita com --access-fallback. Preserve a contagem de contas e o onboarding pendente.

Aurora confere as condições de contato por empresa, inclusive busca local, ausência de integração na segunda empresa e isolamento entre listas. A simulação não aciona uma conta real. release-database inclui project_readiness depois de project_pilot.

release-database aplica project_review_link após project_readiness e confere corpo, privilégios e reversão da função. O percurso de contatos autenticados usa project-contacts.spec.ts. A simulação project-routines.spec.ts permanece independente.

Aurora recupera o mesmo recibo de simulação como participante e exige recusa após revogação. Mantenha project_execution no servidor local de RPC e na sequência de migrações.

Aurora em modo headless abre o link da leva, confere a visibilidade da narração, cria um projeto com nome igual antes de vinculá-lo e força uma oferta homônima no final. Não altere o cenário interativo com esses casos.

Aurora verifica que uma empresa sem classificador registra a falha uma única vez. Em account-parity, confira o alinhamento à direita do grupo de ações de Motores de IA e o espaço adicional do controle exclusivo Demo.

No ensaio Aurora headless, a API de orientações verifica perfis e histórico. A chamada interna de atribuição no banco descartável precisa recusar o plano antigo e a pessoa excluída, sem publicar uma nova API de edição.

Aurora usa classificador fictício em loopback apenas para a pergunta inicial. Desative a atribuição antes da continuidade e valide a edição em outra sessão, a ambiguidade e a remoção da fonte.

No ensaio Aurora sem janela, verifique distribuição depois das orientações. Para as duas especialidades, altere disponibilidade e preferência antes de atribuir, repita o pedido e confira a tarefa. Em Copywriting, confira a remoção da pessoa do recibo após revogar o vínculo.

Aurora sem janela exercita o painel do Gestor em dois contextos e no celular, inclusive perda da resposta após commit via interceptação do navegador. Compare os dois corpos enviados e confira o detalhe da tarefa. `project-contacts.spec.ts` confere a retirada do atalho e da conversa ao pausar.

Em Aurora, `fixture.fail_piece` só existe na base descartável. A restrição de teste interrompe a última peça do anúncio 52. Confira a ausência da segunda leva, a reserva contra criação manual, retomada e pedidos simultâneos pelo HTTP autenticado.

Aurora sem janela reconhece uma ordem direta de levas no classificador fictício. Exercita simulação, falta de dados, Lista, Kanban, histórico e retomada. A única mensagem permitida é o job `order-fixture` na DM do transporte local, com recibo pendente antes de confirmar e enviado após a confirmação.

Em Aurora, reabrir o plano mantém as versões das tarefas e o histórico vazio. A ordem parte da conversa e uma segunda sessão abre as duas levas e as quatro peças pelos links. O ensaio confere a explicação pelo teclado e a ausência de reporte fictício.

Aurora restaura a leva arquivada na prova de orientações antes de testar Hoje com vinte ofertas, combinado privado, origem e duas sessões. A aba oculta não deve enviar a visita. O teste de capacidade em `work-pipelines.spec.ts` entra explicitamente em Operação.

Aurora testa a prévia dos informes, resposta 503, nova consulta, validação, teclado e toque. Em 375 px, verifique horários, sino, nome da oferta em Hoje e recibos. O ensaio não envia informes.

`checkTeam` usa a conta de execução, comando por teclado, retorno a uma lista rolada e toque. A perda de resposta ocorre após a gravação. Confira o comentário único e o vínculo arquivado. Use o main acessível para excluir a página oculta do roteador.

Após Aurora em modo headless confira os agrupamentos por pessoa, pedido e canal sem consumir os avisos. Preserve a verificação de nenhuma mensagem extra no transporte simulado.

`checkBell` no Aurora verifica teclado na navegação recolhida, celular, leitura em outra aba e outra sessão, rascunho com foco, comentário de origem, lentidão, erro, troca de escopo e revogação restaurada ao final.

`checkReports` usa o Aurora com duas empresas. Só o preparo local retrodata os eventos das tarefas fictícias. A apuração roda sob service_role, duas vezes. Confira perfil, seletor, link cruzado, erro e origens no teclado e no toque.

`checkDecisions` usa a oferta da leva 12 por id no Aurora. Verifique Sua vez em dois dispositivos com filtro de Hoje ativo, proposta, acesso negado, recusa, ajuste, aprovação, comentário e histórico.

A Aurora ordena os UUIDs dos dois donos fictícios para obter um desempate determinístico sem head. `checkDelegation` cobre indisponibilidade, revogação no celular, direção sem acesso à esteira, outro tenant e duas respostas obsoletas.

WhatsApp fica fora de Aurora. O roteiro não define o segredo do consumidor de alertas, não expõe a RPC dele no simulador e não chama a rota de alertas. Preserve a migração de estrutura exigida pelas versões seguintes.

A opção `--aurora --headless` inclui um webhook assinado localmente, bot e assinatura inválida, canal sem acesso, leva arquivada e consulta na thread autorizada da leva 23. Também recupera a falha da segunda posição em DM e consulta o recibo pelo painel. O simulador recusa a saída fora dos destinos esperados.

Em `--aurora --headless`, o webhook assinado de progresso usa duas tarefas abertas. Confirme que o comentário tem o autor e a frase original, inclusive depois da resposta de terceiro e da escolha correta, sem duplicar a notificação. `project-contacts.spec.ts` confere a instrução de dispensa em 375 e 1440 px.

No ensaio Aurora, `checkCopyReview` arrasta uma VSL da coluna Ajuste para Concluída, testa a atualização em lote da leva e a passagem direta, pede ajuste por toque, reenvia e aprova pelo teclado. A outra empresa não lê o arquivo.

DIR-51 · `--account --grep="Rotinas preserva uma única"` cobre a referência com retorno tardio em 375 e 1440 px. `--release` preserva contatos anteriores com `progress_comment` nulo.

DIR-52 · O percurso `--aurora --headless` envia duas previsões pela conta do executor e recusa a segunda como liderança no celular. Confira os dois prazos após a recusa.

DIR-53 · `--aurora --headless` assina eventos de mensagem mista, repetição, pergunta separada e retirada da publicação. A versão liberada é exclusiva da empresa A. Confira também `--assistant` e `--release`.

DIR-54 · `--aurora --headless` entrega a mesma ausência assinada por grupo e DM. Confere a fila sem motivo e abre Sua vez do líder de Vídeo em desktop e celular. Recuse o prazo e confira o nome e a fila antes de aprovar a troca.

DIR-55 · `--aurora --headless` simula dois pedidos assinados para uma ilha de edição, reentrega, terceiro sem voto, impasse, uma decisão e resultado no mesmo tópico. A operação de transporte do grupo usa lista própria.

DIR-56 · Aurora encerra a fila de Marina, acompanha uma única sugestão, verifica atribuição exclusiva e declaração assinada repetida em grupo e DM. A leitura do líder mantém a fila e os demais perfis não recebem o resumo.

DIR-57 · Aurora abre a versão 2 no desktop, devolve a peça, envia a versão 3 e conclui no celular com o mesmo vínculo. Confira acesso ao arquivo, Lista, Kanban, Hoje, conversa e ausência de teste de mídia.

Aurora compara os identificadores no recibo e na tarefa. `checkActivity` confere paginação, análise por esteira, teclado, toque, retorno, falha de rede e revogação em outra sessão.

`checkCompanyGuidance` em Aurora verifica a mesma regra em duas sessões, a separação entre duas empresas e a recusa das alterações técnicas. Só no fim do cenário concede escrita à empresa B no banco descartável.

Aurora perde a confirmação após o POST, repete com o mesmo UUID, registra outro caso e consulta os dois no celular. Repete DM assinada e consulta sem envio externo nem interpretação do relato.

Aurora verifica o atendimento com sessão de superadmin, erro de rede, filtros, empresa divergente e encerramento em outro dispositivo. O cliente recebe apenas a devolutiva.

Aurora transfere vínculos por DM e pela atividade da tarefa. Repete uma versão recusada e uma confirmação perdida. O suporte vê a correção com o caso aberto.

Aurora simula duas horas de falha da interpretação, verifica a pendência pessoal, entrega, revisão, correção e retirada do aviso após sucesso. Repete a retomada sem duplicar peças.

Na suíte --account, Monitoramento da empresa testa falha, carregamento, estado vazio, versão obsoleta, bloqueio do dono e interrupção pelo superadmin em 1.440 px com teclado e 375 px com toque.

`aurora-experience.mjs` verifica reconexão sem trocar de assunto, foco, estado expandido e nomes na árvore de acessibilidade. As amostras em acessibilidade.jsonl medem textos sobre fundos sólidos. Mantenha a conferência de fala e aparelho físico separada do Chromium.

Para reproduzir DIR-67, use `npm run test:sprint -- --built --aurora --headless --native` em cópia limpa compilada. `pg` 8.23.1 é dependência exclusiva de desenvolvimento. A jornada precisa manter uma sessão PostgreSQL entre chamadas e executar transações das fixtures com parâmetros. `aurora-database.mjs` importa o cliente apenas no modo nativo, abre o cluster descartável sem TCP e serializa consultas e mudanças de papel. A concorrência de transações independentes é verificada em `supabase/tests/regression.mjs --native`. O modo padrão continua com PGlite.

Em `aurora-cycle.mjs`, siga os IDs dos recibos originais do painel e da DM assinada até a conclusão. Não use títulos como identidade. A revisão é feita com a conta de teste do revisor. Compare a fila do dia seguinte com e sem a edição, confira o prazo manual após a pausa e grave os eventos por papel e canal em `percurso.jsonl`. Use o relógio do banco para datar as mensagens após a autorização do canal. Não altere o relógio de autenticação.

DIR-69 · No modo nativo, `aurora-receipts.mjs` compara os dois pedidos da conversa com o percurso, o transporte local e o PostgreSQL descartável. Filtre por empresa e por pedido e mantenha o controle negativo na segunda empresa. Cada pedido tem duas levas, um ajuste antes da primeira aprovação e quatro conclusões de edição. A DM do pedido precisa corresponder ao único envio do simulador para aquele identificador. Os controles de erro alteram só cópias em memória. Grave `recibos.json` com acesso 0600 e referências derivadas dos IDs somente depois das verificações. Não publique o percurso bruto. Na Central de Qualidade, confirme o botão de nova tentativa após o 503 antes de aguardar o GET de recuperação pelo teclado.

Na qualificação DIR-68, `account-parity.spec.ts` mede caixa e botão a partir do centro e da base do conteúdo, e histórico a partir do topo e da direita. O painel e a demo têm molduras diferentes. Preserve dimensões, alinhamento, negativa de envio externo e a conferência da fonte. Para Relatórios, aguarde o DOM e a presença ou ausência do PDF. Prefetch de navegação não comprova se o documento está disponível. Mantenha as comparações de bytes, a retirada e os testes de acesso entre empresas.

DIR-65 · A lista de Especialistas é renderizada no servidor. Antes de disparar o primeiro foco sintético em `account-parity.spec.ts`, alterne Arquivados e Voltar para ativos. Isso comprova que a tela está interativa. Preserve a falha 503, a negativa 403 durante a edição e a resposta antiga 200 que não pode reabrir o perfil nem repor os nomes.

Em work-pipelines.spec.ts, retenha o POST de criação e o PATCH da leva para conferir a prévia antes da resposta. Aguarde o botão da tarefa ficar habilitado antes de recarregar ou consultar a persistência. Confira conflito de nomenclatura antes de ativar VSL. Em aurora.mjs, verifique a recusa de lote e arraste após entregar explicitamente um material em Hoje.

Em work-pipelines.spec.ts, compare as medidas de CustomerNavigation e TodayNavigation, os temas, o teclado, o painel Sua vez, a Biblioteca e a navegação em 375 px. Confira Hoje com o placar carregado, Analytics em /inicio?painel=analytics e a autorização de um membro. Use empresas descartáveis.

Em demo-files.spec.ts, simule a mudança de offsetTop e height do visualViewport com a barra aberta e recolhida. Verifique o espaço superior, a ausência de rolagem do documento e o acesso ao rodapé. Em work-pipelines.spec.ts, confira avatar e sino na sessão autenticada.

No cenário `ações imediatas` de work-pipelines.spec.ts, segure o PATCH até conferir a retirada da mãe e da filha e a visibilidade da outra linha. Compare o mesmo elemento da tabela após conflito e sucesso, conte as consultas completas e verifique recibo inválido e 403. Os arquivos tempo-*.txt registram milissegundos do clique até a remoção no DOM, sem incluir a resposta do servidor. Para verificar persistência em outros testes, aguarde a reativação dos controles antes de consultar a API ou recarregar.

## Desempenho autenticado

Use `npm run test:sprint -- --performance` e em seguida `npm run test:sprint -- --performance --built` na cópia limpa já compilada sem .env. Use `--grep=loopback` para medir somente o percurso. Acesse apenas a sessão descartável criada pelo runner. O Chromium roda com um worker em 1440 × 960. O teste substitui exclusivamente os dois scripts de telemetria da Vercel indisponíveis em loopback.

Compare o primeiro ciclo separado dos 30 seguintes. O quadro cresce de uma a 32 tarefas. O JSON do Playwright informa p50 e p95 em ms, erros, chamadas à API e bytes de recursos finalizados até a pintura observada. A contagem de recursos não mede requisições ainda pendentes. O runner imprime separadamente os tempos do adaptador de acesso e das demais operações. Use apenas o percurso isolado para comparar essas contagens. Em desenvolvimento, confira também os tempos de compilação e aplicação no Next. Anexos retidos, erros e revogação são verificados em um cenário próprio.

No ensaio de desempenho, use `--grep-invert=loopback` para os casos funcionais em separado. Confira a criação com POST gravado e resposta abortada. Segure os PATCH de etapa e responsável para conferir a projeção. As 30 amostras de ordem usam Alt e seta para cima. Na comparação de navegação, considere a área visível do layout, pois o Next pode manter uma cópia oculta durante a transição.

O campo `deviations` compara o p95 com os alvos visuais e de confirmação. Um teste funcional verde não significa que o orçamento foi atendido. Preserve as execuções com desvios e repita a candidata nas mesmas condições. A verificação de retorno usa altura de 650 px para garantir rolagem real. O script de telemetria substituído em localhost não é necessário na hospedagem real.

Em work-pipelines, o cenário de Personalizadas cria o campo diretamente pelo botão do tipo e cadastra a primeira opção de Tags na tarefa.

Em work-pipelines, use taskAction para as ações secundárias da tarefa e stageHistory para expandir o histórico em Atividade. Volte a Comentários para conferir respostas. Teste o primeiro anexo pelo seletor de arquivos do menu e confira a ausência de Anexos (0) e do botão Arquivar no corpo.

sprint.mjs e release-database.mjs incluem 20261230211209_work_manual_review_stage depois da revisão opcional na instalação local completa. A mudança da etapa não exige Entregar. Preserve as verificações de conclusão de versão formal.

O cenário menus duplicam verifica 409 sem confirmação de decisões e 200 no lote com confirmDecisions por tarefa. Use somente banco descartável.

No cenário de propriedades da tarefa em work-pipelines.spec.ts, selecione Renomear no menu do nome. Confira a visibilidade no cartão e o submenu Disponibilizar em esteiras. A seleção do destino já grava a autorização. No teste de cores, retenha o PATCH até conferir a prévia e simule uma resposta 409 para conferir a restauração. Em subtarefas, confira o foco direto no nome e a gravação de um criativo sem anúncio nem hook com e sem regra publicada.

Em work-pipelines, valide autor, time e descrição no mesmo item de Registros da tarefa. Em aurora, expanda Ações dos agentes antes de consultar ou reportar ações dentro da tarefa.

Em work-pipelines.spec.ts, mantenha o PATCH pendente até conferir que a outra linha aceita cliques e que fechar a tarefa libera a lista. Aguarde a gravação antes de conferir o banco.
