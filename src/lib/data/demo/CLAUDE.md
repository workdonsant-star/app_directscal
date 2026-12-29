# Ambiente de demonstração

`demo-home.ts` fornece a triagem do Início e `demoHomeOverview()`: resumo de `demoProjectsSummary()` e execução relatada calculada por `averageAdherence(flattenActionPoints(buildActionPointsAdherenceExample()))`, a mesma fonte de Rotinas. Não converter relato em execução verificada. `nextStep` é texto de encaminhamento para o painel de detalhe, sem comando de mutação, envio ou alteração de prazo. A distribuição da triagem e os KPIs dos módulos têm universos diferentes e não devem ser somados.

`demo-admin-data.ts` define a empresa e a especialista fictícias do superadmin. `demo-request.ts` atende apenas as ações administrativas listadas; qualquer outra operação continua recusada. Estado de especialistas e exclusão fictícia da empresa ficam em `demo-state.ts` e são reiniciados com a apresentação.

Fonte pura e determinística exclusiva de `/demo`. Usa empresa e pessoas fictícias, sem sessão, Supabase, modelos de IA, e-mail ou Slack. Reutiliza contratos e cálculos do produto. Datas do cenário são fixas, não vencem conforme o dia da apresentação.

As quatro lideranças usam os retratos locais de `public/demo/avatars/`, compartilhados entre Action Points, setores e diretório fictício. O perfil principal usa `perfil.png`, conforme a foto enviada para esse destino; ao reiniciar a demo, ela volta como avatar padrão. Fotos editadas durante a apresentação continuam apenas no estado local.

`demo-data.ts` mantém o cenário único: pesquisas, relatório editorial, ativos, responsáveis e roteiro do agente. `demo-state.ts` valida o estado local versionado e concentra as transições. Alterações só persistem no navegador e podem ser reiniciadas. Perguntas sem conteúdo correspondente recebem recusa; consulta não comprova rotina.

`uploadedDocuments` guarda apenas os metadados dos arquivos enviados na apresentação. Os bytes ficam no IndexedDB por ID, acessados exclusivamente pelo runtime da demo. `demoFolders` combina categorias, ativos editoriais e arquivos enviados para alimentar a sidebar do cliente.

O pacote online é montado por `scripts/demo/prepare.mjs`: inclui somente rotas `/demo`, componentes e suas dependências transitivas, sem APIs operacionais, autenticação, `.env`, credenciais ou conexões. Não usar esta experiência como evidência de homologação do produto real.

demo-workspaces.ts produz os DTOs dos componentes reais, validados pelos mesmos schemas. demo-routes.ts traduz URLs sem mudar a navegação original, incluindo a sidebar fictícia de superadmin sob `/demo/admin` e as abas da Vertex Logistics no mesmo contexto administrativo. demo-request.ts é uma lista fechada de transições locais de pesquisas, categorias, ativos, perfil e setores; não usa fetch. Formulário valida conjunto completo e único de 30 respostas e evita duplicação por token. IDs desconhecidos e endereços externos são recusados.

Na criação/edição de pesquisas, a demo associa automaticamente lideranças ativas do estado local. Sem setores, gera um link fictício geral de Time, sem consultar Slack ou produção.

## Edição e operação administrativas

demo-admin-assets.ts adapta os documentos fictícios para os contratos administrativos, com IDs UUID estáveis próprios e revisão de conflito. A publicação mantém conteúdo anterior até publicar; arquivar retira a leitura, restaurar conserva a identidade original. Metadados em lote preservam versões; exclusão recusa vínculos com rotinas. demo-admin-routines.ts monta acordos, diretório e eventos locais, conservando revisões e versões históricas. demo-state.ts guarda somente estado validado opcional para compatibilidade com apresentações anteriores. Reiniciar remove as alterações.

O adapter de requisições atende apenas a empresa fictícia; IDs externos são recusados. As entregas e revisões administrativas são locais. Revisão de ciclos, envios por evento e reindexação externa sem simulação recebem erro explícito. A preparação do pacote continua recusando imports de serviços; domínio puro da entrega fica em admin-delivery-domain.ts.

As entregas administrativas sem edição local começam em análise, com relatório editorial vazio e gráficos da coleta disponíveis no editor. O relatório fictício publicado na visão do cliente permanece um cenário separado da redação administrativa.

`adminActionPoints` aceita prazo/encerramento ISO date ou null e frequência diária, semanal, quinzenal ou mensal, ou null para pontuais. Dias de envio, horário de Brasília e início da recorrência espelham o formulário do produto; campos ausentes recebem valores neutros para restaurar registros antigos sem reiniciar o restante da demo. São somente dados locais de apresentação: não há agenda, envio ou integração.

`adminProfile` é a identidade fictícia editável do superadmin da apresentação; nome e avatar são separados do perfil do cliente e reiniciados com o restante do cenário.

`adminCampaigns` e `adminLeads` começam nos seeds fictícios de aquisição e recebem alterações apenas no estado local. `demoAdminSnapshotForState` alimenta as telas compartilhadas. `registerDemoLead` valida o link ativo, os campos obrigatórios e duplicidade por campanha; registra um lead sem usuário nem organização. Senhas e intenções OAuth não entram no estado.
A consulta de CNPJ do formulário progressivo é atendida exclusivamente por `demo-request.ts`, com razão social fictícia fixa para 14 dígitos; não sai para cadastro externo.

`adminTestedActionPoints` guarda somente os IDs dos testes de envio simulados na aba administrativa; não representa mensagem no Slack nem ocorrência do cron.

`adminFollowUpPlans` conserva planos de acompanhamento por Action Point e versão. `demo-action-point-follow-up.ts` monta uma proposta fictícia com diagnóstico e texto da versão publicada do ativo, simula ciclos determinísticos e soma contagens. A proposta é editável antes da aprovação; um plano ativo mantém os ciclos da sua versão. Nenhuma classificação da demo deve ser apresentada como avaliação real de uma resposta ou prova de execução.

`adminAiEngines` e `adminAiAssignments` guardam o catálogo e a escolha de modelo por etapa apenas na demo. `demo-ai-engines.ts` define os três provedores exibidos e limpa atribuições quando um modelo é pausado ou removido. Identificadores de modelo são texto ilustrativo, sem credenciais ou transporte externo. O app operacional mantém sua configuração de provedores por ambiente; esta tela não a altera.

`demo-dr-operations.ts` define rotas, esteiras, status e tarefas fictícias de Operações DR. As mesmas tarefas alimentam Conversa, Esteiras e Acompanhamento. Tarefas gerais aparecem em Todas as ofertas e saem das listas filtradas por oferta. A seleção da oferta segue na URL. `drTaskStatuses` guarda apenas mudanças de status por ID da tarefa no estado local opcional da demo, mantendo compatibilidade com snapshots anteriores e voltando aos status originais no reset.

Subtarefas abertas como tarefa usam a chave composta `tarefa~subtarefa` em `drTaskStatuses` e `drTaskDetails`, sem novo campo no estado. `drTaskDetails` guarda alterações de campos, comentários, atividade, checklist, subtarefas e vínculos por tarefa. O mapa e as coleções são opcionais para restaurar snapshots antigos. Checklist e subtarefas começam com exemplos locais em tarefas selecionadas. Os anúncios da leva são itens separados. A conclusão pode transferir criativos para edição ou Ads prontos. O reset da demo remove as alterações do navegador.

`demoDrTaskSeeds` dá prioridade, datas, etiquetas e tarefas relacionadas iniciais a cada tarefa; `drTaskDetails` sobrepõe esses valores (`null` significa removido). Os campos novos (`startOn`, `startTime`, `dueTime`, `offerId`, `tags`, `relatedTaskIds`, `attachments`) são opcionais para restaurar snapshots antigos. As propriedades personalizadas têm `type` Tags, Categoria ou Pessoa (salvas antes dos tipos viram Tags) e cor por opção, com a cor da propriedade como padrão. `demoDrDefaultTagProperties` define Canal, Formato e Mercado como Tags, Modelo, Nicho e Natureza como Categoria e Revisão como Pessoa (inspiradas no ClickUp dos clientes), e `drPipelineSettings[esteira].drTagProperties` guarda no estado local a lista editada, com propriedades e opções criadas na apresentação (até 18 propriedades e 50 opções cada). A tarefa guarda os IDs das opções de Tags e Categoria em `tags` e os nomes das propriedades Pessoa em `people` (por ID da propriedade); IDs sem opção correspondente são ignorados na leitura, e os IDs antigos continuam válidos. A oferta é vínculo estruturado e não é etiqueta. Os tipos URL e Arquivo guardam valores em `urls` e `files` da tarefa (por ID da propriedade; arquivos só com nome e tamanho). `drLinkFileProps` marca a conversão única em `restoreDemoState` que acrescenta as propriedades Links e Arquivos às listas salvas e move para elas os antigos `links` e `attachments` de cada tarefa. `drStatusEdits` guarda, por status fixo, nome, cor, coluna oculta e exclusão na própria esteira (opcional; sem ele, os status originais e as cores de `demoDrStatusDefaultColors`). `drCustomStatuses` guarda os status criados (ID `st-…`, nome, cor, oculto; até 12) e `drStatusOrder` a ordem das colunas; IDs fora da lista voltam à posição padrão. `drTaskStatuses` aceita os status fixos e os IDs `st-…`, então os snapshots anteriores continuam válidos. `drBoardViews[quadro].colorColumns` liga a coloração das colunas. `drCreatedTasks` guarda as tarefas criadas no quadro (ID `nt-…`, esteira, oferta, responsável, título e tipo opcional; até 300 criações manuais); o status fica em `drTaskStatuses` e as edições em `drTaskDetails`. Use `demoDrAllTasks(state.drCreatedTasks)` sempre que precisar da lista completa. `drBoardViews[quadro].cover` guarda a cor da capa do cabeçalho e `coverImage` a imagem reduzida em data URL JPEG (até 1,2 MB; tem prioridade sobre a cor). Ambos opcionais; ausentes, sem capa. `drBoardViews[quadro].description` guarda a descrição da esteira (até 280 caracteres, opcional). `drTagColorsGray` marca a conversão única para cinza das tags salvas antes do padrão cinza (feita em `restoreDemoState`); estados novos já nascem marcados, e cores escolhidas depois são preservadas. `drOfferEdits` guarda por oferta o nome, o ícone Lucide (nome canônico), a cor e a descrição editados (`description`, até 400 caracteres; vazio apaga o texto inicial de `demoDrOffers`); `resolveDemoDrOffers` aplica sobre as duas ofertas iniciais e `drCreatedOffers` (até 150 novos IDs locais `of-…`), com ícone `target` e cor cinza como padrão. `offerId` editado vale também para o filtro de oferta do quadro. `drBoardViews` guarda a visão de cada esteira e da consolidada (`all`). Copywriting recupera `drBoardView` de estados anteriores como fallback. Cada visão mantém: propriedades do sistema visíveis, `customVisible` com os IDs das personalizadas visíveis (ausente, segue o antigo interruptor `tags`: todas ou nenhuma) e filtros de oferta e responsável. Horários são `HH:MM` locais ou `null` (dia inteiro). Anexos guardam apenas metadados. `demoDrTaskCode` gera o código exibido (`CPY-001`). Os responsáveis das esteiras são Camila Rocha, Diego Martins e Rafael Nunes, as pessoas da demo com retrato em `public/demo/avatars/` (`demoDrOwnerAvatars`). Os nomes anteriores (Marina Costa, Lívia Rocha, Rafael Lima) são convertidos na leitura do estado salvo, porque um nome inválido faria `restoreDemoState` descartar a demo inteira.

`drPipelineSettings[esteira]` guarda propriedades e opções, edições de status, status criados e ordem das colunas. Configurações globais de snapshots antigos servem de valor inicial para cada esteira até sua primeira edição. Ao excluir um status, só as tarefas e subtarefas da esteira voltam para A fazer.

Em drBoardViews[quadro], preferredTab aceita todas ou UUID de aba. Valores antigos kanban/lista indicam o formato de Todas. boardPreferences valida os campos de Todas na raiz, tabs[].preferences nas abas criadas e archivedPreferences em Arquivadas. Campos opcionais preservam snapshots anteriores. A capa, descrição, nome e ícone pertencem exclusivamente à raiz. IDs e nomes das abas são únicos por quadro.

`drBoardViews[quadro]` guarda nome (até 60 caracteres), ícone Lucide e cor como campos opcionais. `demoDrBoardIdentity` aplica os padrões do quadro aos campos ausentes. Copywriting usa `copywritingIcon`, compartilhado com o painel. As preferências são locais, reiniciáveis e identificadas pelo ID estável da esteira, inclusive `all`.

Esteiras criadas usam IDs locais estáveis `est-…`, registrados nas chaves de `drBoardViews`. O schema aceita esses IDs na visão, nas tarefas e nas configurações de cada esteira. Quadros novos começam sem tarefas, com o ícone padrão e as configurações padrão. A visão consolidada inclui tarefas, status personalizados e propriedades das esteiras criadas.

O quadro de Copywriting inclui exemplos de roteiro, hooks, anúncios e advertorial nos seis status padrão. Os exemplos usam as duas ofertas fictícias e alternam os três responsáveis com foto, com etiquetas e prazos cadastrados em demoDrTaskSeeds. Os títulos das VSLs de exemplo seguem `VSL - Nome da oferta`, com o complemento opcional da peça ou etapa (ex.: Microlead).

`drArchivedTaskIds` inclui tarefas e IDs compostos de subtarefas. `changeDemoDrSubtaskLifecycle` valida a seleção inteira contra a lista da mãe e preserva uma lista vazia após excluir a última subtarefa. `drDeletedTaskIds` permanece exclusivo das tarefas principais. Os períodos de arquivamento de mãe e subtarefa suspendem a alocação de horas de forma independente. Arquivar/Restaurar conserva status e detalhes; tarefas arquivadas não entram nas contagens ativas de Operações. Excluir retira tarefas criadas do estado, marca IDs das fixtures imutáveis e limpa detalhes, status de descendentes e referências relacionadas. `changeDemoDrTaskLifecycle` centraliza essas transições; `demoDrAllTasks` recebe IDs excluídos para não reintroduzir fixtures. Reset recupera o cenário original. Nenhuma mudança em produção.

O campo legado drTaskOrder fornece a ordem inicial de Todas. Arrastes gravam taskOrder por aba. Tarefas sem posição salva aparecem depois das ordenadas, na ordem original. O reposicionamento conserva os IDs fora do filtro, e a exclusão remove o ID da ordem.

`duplicateDemoDrPipeline` gera IDs independentes para tarefas e remapeia vínculos internos; `copyDemoDrTask` compartilha os campos de cópia com Duplicar tarefa. Comentários e atividade ficam vazios nas tarefas da esteira duplicada. A ordem relativa, os status e o arquivamento são preservados. `deleteDemoDrPipeline` elimina as tarefas usando o ciclo de vida existente, limpa configurações e registra `drDeletedPipelineIds` para impedir que as esteiras iniciais reapareçam. Reset restaura o cenário.

A página fixa Ofertas conserva o ID `kickoff` e a configuração inicial própria, com as etapas Não iniciada, Em produção, Backlog, Em teste, Escalada e Pausada e dois cartões de oferta. Os movimentos alteram o estado local do quadro; o catálogo comercial permanece a referência dos dados de oferta.

`demo-dr-offer-summary.ts` é puro e calcula a leitura da oferta em Ofertas. Considera as tarefas principais ativas (não arquivadas nem excluídas) com a oferta efetiva, fora da própria esteira `kickoff`; subtarefas não entram na contagem. Pessoas são os responsáveis e os nomes das propriedades Pessoa. Lead time usa `demoDrLeadTimeWindow` (a mesma regra da propriedade Lead time) e soma as janelas; tarefas sem início ficam fora da soma e são contadas à parte. O rateio mensal é independente do lead time. Decisões são comentários com `decision.offerId` igual à oferta, em qualquer tarefa ou subtarefa, mesmo que a tarefa tenha mudado de oferta depois. Comentários apagados ficam fora.

A leitura também traz `pipelines` (tempo por esteira e por fase), `initiatives`, `creatives` e `persons`. O histórico de fases é `demoDrStatusHistory`: `demoDrStatusHistorySeeds` (fictício, horário de Brasília, termina no status inicial da semente) mais as linhas de Atividade com `move` (`{ from, to }`, gravado ao mover pelo quadro, pela modal e ao criar tarefa). Cada fase acumula até a entrada seguinte ou até agora; `demoDrIsTerminalStatus` (Concluída, e Ajuste no Tráfego) encerra a contagem. Iniciativas: feitas = tarefas, tomadas = fora de A fazer/Backlog, executadas = em status final. Criativos são os cartões do Tráfego (t24 a t33); `demoDrPipelineSettings` dá ao Tráfego, sem configuração salva, as fases Aguardando teste, Em teste, Em análise, Validado (Concluída) e Rejeitado (Ajuste, vermelho). Vídeo ganhou t21 a t23. `demoDrDoneAt` consulta `move` e o histórico da semente antes do texto da Atividade.

`buildDemoDrLeadTimeSeries(tasks, now)` dá o lead time médio por dia (fim de cada dia desde o primeiro início, e agora): média da idade das tarefas já iniciadas, até o ponto ou até a conclusão; por responsável, nulo antes da primeira tarefa da pessoa. Cada ponto traz também `active` e `activeByPerson`: tarefas em andamento em algum momento do dia (início até o fim do dia e fim depois do começo dele). Usa `leadWindow` de cada tarefa do resumo.

`buildDemoDrStatusFlow(state, taskIds, now)` conta, no fim de cada dia e agora, quantas tarefas estavam em cada status pelo `demoDrStatusHistory`. A tarefa entra a partir do primeiro registro; sem histórico, fica fora para não presumir o status. Alimenta Comportamento nas esteiras.

`demoDrTaskSeeds` ganhou datas de início nas tarefas em produção, revisão, ajuste e concluídas da Copywriting (t9 a t14, t17 e t18), para o lead time da oferta ter base. O campo opcional `decision` do comentário mantém compatíveis os snapshots anteriores.


`demo-dr-offer-routines.ts` guarda rotinas fictícias por oferta (`demoDrOfferRoutines`, formato `AdherenceActionPoint` com `offerId` e `owner`). `buildDemoDrOfferRoutineSummary(offerId)` devolve as rotinas, a execução relatada pelo mesmo `averageAdherence` de Rotinas (relatadas ÷ elegíveis), a execução validada (validadas ÷ elegíveis) e quantas estão em Atenção ou Em risco, além de `byOwner` (por responsável: quantidade, execução relatada e situação consolidada por `rollupHealth`). Sem base, os percentuais são nulos. São dados de apresentação, sem conversa real do Slack.

`demoDrCommentSeeds` traz decisões fictícias da liderança (Marina Alves, perfil da demo) com respostas em thread nas tarefas t24, t25, t12, t5 (Atlas Essencial) e t30 (Horizonte Pro). `demoDrTaskComments(details, taskId)` devolve os comentários salvos no estado local ou, sem eles, as sementes; a modal, as ações de comentário e `buildDemoDrOfferSummary` leem por ele, então o primeiro comentário novo numa dessas tarefas parte das sementes. Em `DemoDrOfferDecision`, `replies` passou a ser a lista das respostas (autor, texto e data, em ordem de envio), não mais a contagem.

`buildDemoDrStatusChange(state, taskIds, from, to)` devolve a diferença de contagem por status entre dois momentos, pelo `demoDrStatusHistory` (tarefa sem registro no início conta só no fim; status sem mudança ficam fora). Alimenta o Desde a decisão do painel Decisões. Compara antes e depois; não prova efeito da decisão.

`listGroup` da aba (opcional) guarda o agrupamento da Lista: `status`, `offer` ou `prop:<id>` de uma propriedade Tags/Categoria. Ausente, a Lista não agrupa; snapshots anteriores continuam válidos.

O logo da empresa é um campo opcional de `profile.companyDetails.logoUrl`; PATCH /api/profile atualiza a fixture local e a página Empresa lê o valor salvo, inclusive após recarga.

`createDemoDrTask` valida o tipo, responsável e oferta; numa tarefa mãe existente, reúne tags efetivas e válidas da oferta na mesma esteira em tarefas ativas. Prioriza tarefas mãe nas propriedades de escolha única. Para criação de oferta, grava catálogo, tarefa e registro em Ofertas na mesma atualização local. Leva de criativos tem tags vazias e Operacional mantém os filtros vigentes. `taskType` opcional em tarefas anteriores conserva a compatibilidade. Duplicar tarefa preserva o tipo; subtarefas não herdam o tipo da tarefa principal.

`demo-specialists.ts` centraliza os nomes e a atividade fictícia por ID e etapa. O Gestor de Projetos coordena o ajuste para a gravação (t13), remarca os hooks (t5) e esclarece o prazo da abertura da VSL (t1). `hooksReschedule` define o prazo negociado da t5 e `demoDrDeadlineChange` projeta o acordo na conversa e em Atividade sem escrita adicional. Preserve o histórico de `demoDrCommentSeeds` ao mudar de etapa ou arquivar.

O contrato valida `agent.id` com `demoSpecialist`, ignora o antigo `agent.kind` e rejeita `decision.offerId` em mensagens de agentes ou respostas. O agente decide sobre o cronograma dentro da sua autonomia. Somente a liderança decide sobre a oferta. Para cópias salvas com a mensagem de agente do exemplo, `demoDrTaskComments` reconcilia os tópicos e os autores fictícios pelos IDs. Preserve decisões, textos editados, exclusões, reações e mensagens do usuário.

`demo-task-followup-test.ts` aplica um recibo explícito do teste pontual de revisão da tarefa t6. Conserva os comentários anteriores, registra autoria e horários do acompanhamento no comentário e movimento em Atividade, evita repetição e respeita tarefas arquivadas ou excluídas. O comentário recebe o ícone de Projetos sem ativar o indicador de trabalho. O estado permanece local.

## Versões do estado

`agentThreads` é opcional no estado v2. Preserve a leitura de demos anteriores sem essa chave. As últimas 50 trocas de cada agente ficam separadas das mensagens do Assistente e dos exemplos de abertura. Reiniciar remove as trocas locais. A prévia de colaborador não grava conversas.

Mantenha DEMO_STORAGE_KEY estável. DEMO_STATE_VERSION identifica o conteúdo. loadDemoState valida a origem e o destino com Zod. Ao alterar padrões persistidos, incremente a versão, preserve o contrato anterior e encadeie uma transição pura por versão. Teste personalizações, reabertura e versões desconhecidas. A passagem 1 → 2 substitui o exemplo exato VSL - Nome da oferta pela regra ativa e mantém os marcadores anteriores de cores e arquivos.

## Nomenclaturas

namingRules é opcional. Criar ou restaurar a demo sem regra de VSL ativa o padrão de sigla da oferta, produto e nome personalizado. Após a migração, regras salvas, inclusive desativadas, prevalecem. A prévia também cobre estados em memória sem regra. useDefaultVsl aplica o padrão só na operação atual. suggestedVslTitle evita duplicar o prefixo ao corrigir um cartão. previewTaskNames resolve a oferta e depois a tarefa. createDemoDrTask repete a avaliação antes de gravar. Ofertas novas aceitam siglas e produto. Levas podem guardar o número para subtarefas.

A composição da esteira fica em drPipelineSettings[pipeline].membership, mapa opcional por ID estável da pessoa. O schema restringe os papéis e IDs ao diretório fictício. Estado anterior sem composição mantém o perfil principal como Líder e os responsáveis como Membros. Mapa vazio significa nenhum participante. Salvar preserva as demais configurações; excluir e duplicar mantêm o ciclo de vida existente.

## Squads

squadBoard opcional valida alocações por demoDrPipelinePeople. A ausência do campo exibe o exemplo inicial sem modificar a composição das esteiras.

## Mapa de processos

processMaps opcional preserva os mapas de produção e as respostas. Lista vazia representa exclusão de todos os mapas.

## Ordenação nas esteiras

sort da aba é opcional e valida field e direction. sortDemoDrTasks mantém empates estáveis e vazios no fim. Criação e cópia gravam createdAt ISO. Para snapshots anteriores e exemplos, preserve a sequência original de inclusão antes das tarefas datadas.

A preferência opcional columnOrder da aba valida IDs únicos de colunas da Lista, inclusive ações e propriedades. Tarefa fica fora do contrato de ordenação. Sem preferência, preserve a sequência inicial e a compatibilidade dos snapshots. Não alterar drTaskOrder ou sort ao mover colunas.

demoDrTaskMetrics calcula a janela do lead time. buildDemoDrAllocation recorta as fases ativas por mês local, arquivamentos e histórico de responsável. demo-dr-costs.ts divide a simultaneidade por responsável e aloca centavos do total coletivo até o limite mensal. O saldo é não atribuído. Subtarefas da mesma oferta entram na mãe uma vez. O vínculo atual define o destino. drCosts opcional persiste totais e capacidade por mês, sem salários. Dezembro de 2026 tem exemplo local. A leitura das preferências antigas remove cost de visible e columnOrder e limpa sort quando ordenava por custo. Preserve o rateio agregado em Ofertas.

creativeBriefSchema valida hooks, bodies e sourceId da leva, separados de batch da nomenclatura. createDemoDrTask exige o objeto para novas levas e valida a referência contra creativeSources. Aceita criativos das fixtures, tarefas operacionais de Tráfego e subtarefas marcadas como creative, entre ofertas, sem arquivadas ou excluídas. Snapshots antigos sem o objeto permanecem válidos.

createDemoDrTask gera até 500 subtarefas por leva, com combination.ad por body e combination.hook a partir de 1 para cada anúncio. drLastAdByOffer opcional mantém a sequência das levas geradas no navegador. A regra creative ativa ou o exemplo padrão compõe os títulos. Sem regra ativa e sem sigla, use o título descritivo. Não grave parcialmente se houver nomes repetidos ou inválidos.

A visualização de Ads prontos aceita `adUrl` em `columnOrder` e `hideAdUrl` opcional em suas preferências. Ausência exibe a URL. O endereço fictício é derivado na interface, sem persistir links em tarefas.

Ads prontos mantém drReadyAdsView opcional com preferências parciais de Todas, tabs, preferredTab e archivedPreferences compatíveis com os registros antigos de sort e columnOrder e readyAdStatus opcional nos detalhes de Vídeo. A cópia não herda o teste. Não altere drTaskStatuses de Vídeo ao atualizar o teste. Tráfego usa o status real da tarefa. A chegada projetada usa conclusão de Vídeo ou entrada em Tráfego, com criação como alternativa. Não sobrescreva createdAt da origem.

editingSourceId opcional identifica o cartão automático de Vídeo pelo ID da mãe de Copywriting no envio agrupado ou pelo ID composto no individual. O contrato drPipelineSettings.copywriting.editingMode aceita batch (padrão inclusive sem preferência) e individual. resolveVideoProducts recebe os IDs de destino, inclusive os das subtarefas agrupadas. manualTaskCount exclui esses cartões da cota de 300 e creativeSources omite essa segunda representação da peça. Duplicações manuais não herdam o vínculo. A passagem ocorre em withDemoDrMove, inclusive se a leva for criada em Concluída.

## Preferências pessoais das esteiras

Em todas as esteiras, a favorita pertence ao usuário na empresa e na esteira. Filtros, ordenação e exibição pertencem ao mesmo usuário em cada visualização. Nunca propague essas escolhas à equipe, mesmo quando feitas pela liderança. Capa, cabeçalho e dados operacionais permanecem compartilhados. A demo tem uma identidade fictícia por armazenamento local. Para contas autenticadas, siga a separação documentada em mintlify/arquitetura.mdx e os critérios de mintlify/esteiras.mdx.

O seletor exclui mother, preservado no contrato dos registros anteriores. creative_batch aceita nova oferta e usa o ID resolvido para registrar as subtarefas e a sequência no mesmo envio.

Use demoDrTaskProperties na leitura do catálogo e na herança da oferta. demoDrTaskDefaults define Canal, Editor, Produto, Link Copy, Link Vídeo e País. Preserve os IDs de campos anteriores equivalentes e marque taskDefaultsApplied ao editar o catálogo. O limite de 18 acomoda os 12 anteriores e seis padrões. A migração de Links e Arquivos usa somente os IDs originais. orderTaskProperties segue a ordem fixa dos tipos e mantém a sequência do catálogo dentro de cada tipo. Zod descarta propertyOrder de sessões anteriores. columnOrder continua exclusiva da Lista.

Para VSL, editingSourceId guarda o ID simples da tarefa. demo-dr-vsl.ts concilia nome e tipo, remapeia opções e valores por campo e preserva homônimos incompatíveis. importedFromVsl distingue campos e opções automáticos para as cotas manuais.

demoNamingRules fornece padrões ativos para VSL e leva ausentes sem alterar o estado salvo. previewTaskNames sugere batch pelo maior número registrado na oferta mais um quando a leva ou o criativo pede esse campo. A gravação usa o mesmo número para ambos.

demo-dr-property-sharing.ts mantém drPropertyShares opcional, validado por demoDrPropertySharesSchema. Autorizar disponibiliza o campo e vincular sincroniza os catálogos por ID dentro do grupo. updatePropertyCatalog preserva os valores das tarefas e impede colisões de nome. Revogação e exclusão da origem preservam cópias locais. Remover no destino mantém a autorização. Sem API.

creativeFields resolve a herança de responsável, Canal, Editor, País, Produto, KPI, Categoria e Link Copy apenas para itens creative de creative_batch. creativeOverrides mantém exceções por campo e clearedBatchFields registra opções removidas. Link Vídeo é individual. A entrega para Vídeo preserva os materiais comuns.

resolveVideoProducts em demo-dr-vsl.ts traduz opções selecionadas de Produto pelo rótulo normalizado para o catálogo de Vídeo. O marcador legado importedFromVsl identifica importações automáticas. videoProductResolved é opcional e protege a escolha posterior da edição.

readyAdMovedAt é a data ISO opcional que registra a transferência de Vídeo para Ads prontos. Preserve o ID e os detalhes da peça ao excluir o restante da leva ou a esteira. A devolução limpa a marca. Duplicações não a herdam. Estados anteriores usam a conclusão como alternativa.

demo-meta.ts resolve destinos autorizados e deduplica por peça, conta e modelo. metaAds opcional preserva estados antigos. Valores simulados em centavos persistem por UUID após a primeira ativação.

testCapacity é opcional e indexado por costMonthSchema. testCapacitySchema aceita offers e creatives como inteiros positivos opcionais. Preserve o objeto vazio salvo para desativar os exemplos de dezembro de 2026. O reset restaura os padrões sem alterar a versão do estado.

demoAdPerformance agrega publicações iniciadas por ID de peça e converte centavos para reais. Ordenação e posição dos indicadores usam drReadyAdsView e não reutilizam cost administrativo.

evolution opcional integra o estado local de Evolução empresarial ao reinício da demo sem invalidar versões anteriores. Fixtures e comparações não alteram o diagnóstico.

## Custos por competência

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

Categorias usam os contratos Zod de asset-navigation. Conte os registros administrativos sem duplicar publicados e some os arquivos de ativo. Mova categoryKey, mantendo IDs, bytes no IndexedDB e relatórios. Limpe a chave da ordem e dos ícones. Suprima padrões removidos.

O nome do adminProfile local aceita até 160 caracteres, como o perfil pessoal autenticado. Preserve avatares locais anteriores ao restaurar o estado.

Em Campanhas, a demo recusa edição de versão antiga com 409, preserva criação e visitas e normaliza a ordem dos campos. A versão local avança a cada gravação. Não há sincronização entre dispositivos.

adminAssignmentUpdatedAt é opcional para compatibilidade com cenários anteriores. A versão inicial é DEMO_DATE. Atribuir e retirar usam companySpecialistInputSchema com comparação de versão. A operação da empresa, a fila e o relatório consultam a mesma revisão. Sem revisão, sugerir somente o principal ativo, respeitando a retirada explícita. Uma revisão salva conserva o especialista, inclusive null.

demoActionPointSchema aceita updatedAt e lastTest opcionais. Simulações antigas usam DEMO_DATE e adminTestedActionPoints até o próximo teste.

O catálogo da apresentação compartilha engineSchema, assignmentsSchema e replaceEngines com o painel. A persistência permanece no navegador e aceita identificadores locais antigos.

demo-admin-routines reconhece o UUID de tentativa e o conteúdo da política. Repetição idêntica retorna a revisão de origem. Tentativa divergente, versão antiga ou ativação com Slack desconectado retorna 409. O limite local é de 100 revisões.

O Assistente usa answerDemoQuestion com os documentos publicados de state.assets ou a biblioteca inicial. Extrair o bloco correspondente e sua seção, sem substituir uma lista vazia pelos exemplos. A mensagem de resposta guarda audit opcional com versão e seção sem URL. Recriar o link com a rota vigente. Conservar 100 mensagens em pares e paginar o histórico por pessoa em 25 respostas. Não inventar fontes para estados antigos. A avaliação pertence à pessoa da resposta.

A citação e a reabertura pelo histórico passam pelo mesmo getManagementAssetCitationHref do painel, seguido de demoHref para permanecer em /demo.

demoCampaigns inclui beta-teste sem substituir campanhas salvas. registerDemoLead restringe esse exemplo a demoBetaIdentity e betaQualification. Não persista senha ou campos livres. restartDemoBeta remove só o par campanha e e-mail de teste. A consulta local rejeita CNPJ incompleto ou com um único dígito repetido.

O campo opcional adminMethods recebe methodCatalog. changeDemoMethods valida cada comando, exige a revisão atual e insere a versão publicada no início sem alterar as anteriores. O ator é fictício. Não copie modelos para assets nem encaminhe chamadas da demo à API de metodologia.

demo-processes fornece as entrevistas fictícias comuns a Memória e Processos. Nunca inclua gravações reais na lista de importação. processDiagnoses é opcional para estados antigos. Valide a revisão global antes de adicionar um snapshot e numere as versões por mapa.

demo-editorial usa processCommand e editorialCommand. Guarde apenas a intervenção autorizada com seus IDs e referência, o original e metadados de geração em demoInterventions. Derive conteúdo atual, situação e responsável de adminAssets. Preserve o ID em repetições da mesma versão.

Na fila da demo, editorialRevision soma ao updatedAt do ativo 1 ms por alteração de esforço. reviewRevision ausente conta como zero. Confira a versão dentro de updateDemoPublication antes de registrar ou rejeitar, inclusive ao repetir os mesmos valores. Não altere o documento ao registrar horas e correções.

A primeira leitura de dezembro de 2026 pelo dono em demo-monthly-costs cria a versão 1 apenas se não houver histórico. Os 17 custos somam 12.000.000 centavos para 360 horas de capacidade, como na estimativa inicial das ofertas. Vincule a folha aos IDs de costLinks. Preserve meses salvos, inclusive quando o dono removeu todos os lançamentos.

O catálogo de horas inclui arquivadas, ao contrário da contagem de tarefas ativas da oferta. Compare planilha e fontes normalizadas antes de recusar revisão antiga. Repetir conteúdo idêntico conserva a versão, o motivo e o instante originais. demo-monthly-costs cria costLinks para IDs estáveis e costMonths para as versões. Use apenas pessoas, produtos, tarefas e ofertas locais. Não copie conteúdo editorial. O instante generatedAt da primeira geração determina a competência da revisão. Não invente uma data para gerações legadas.

publicationResults verifica a conexão de leitura do perfil, BM e conta original. Agrupe por criativo e oferta, deduplique conta e publicação, preserve vendas fictícias e suprima mídia incompleta. Registros sem offerId ficam separados e não alimentam a lista.

`demoStateSchema` v2 aceita `simulatedConnections` opcional com booleanos opcionais `notion`, `clickup`, `meet` e `drive`. Ausência equivale a desconectado. Nenhuma credencial, conta real ou conteúdo externo é armazenado. Slack conserva `slackConnected` e a simulação da Meta usa `metaAds`. Reiniciar descarta essas alterações.
