# `src/lib/data` — Fonte de dados e regras

O Analytics conserva todas as afirmações consolidadas por dimensão e calcula o status de cada linha pela nota agregada. A UI seleciona uma das seis dimensões; não há corte global de cinco menores notas.

Esta pasta é a fronteira entre UI e dados. O core de Maturidade lê Supabase no servidor; superadmin e aquisição também usam Supabase via Route Handlers server-side. Perfil e Configurações compartilham a leitura server-side de identidade, organização e aquisição; as edições de nome e avatar do Perfil persistem em account_profiles.

`manual-action-point-followups.ts` inicia um teste por ação manual, valida ativo, pessoa e motor de IA, persiste o envio antes de chamar o Slack e não repete envio incerto. Respostas na thread da pergunta são vinculadas pela empresa, canal, pessoa e timestamp. Uma mensagem fora da thread orienta a pessoa a responder na thread correspondente. A IA propõe classificação, resumo e referência citada; a mensagem literal da pessoa aparece ao cliente quando registrada, enquanto o líder pode confirmar ou corrigir resumos que exigem confirmação. A trilha do cliente recompõe as mensagens vinculadas ao acompanhamento.
Antes de preparar o envio manual, o mesmo fluxo lê até cinco perguntas já enviadas da própria empresa e ação e pede ao motor selecionado uma nova redação dirigida à pessoa pelo primeiro nome. Não grava nem envia uma pergunta se a geração falhar. A pergunta persistida continua sendo o texto exato entregue no Slack; o vínculo das respostas depende do ID do acompanhamento e do timestamp da thread, sem referência técnica no texto visível.

Quando a extração classifica a mensagem como dúvida, o evento é registrado com `status = duvida` e o bot envia ao motor selecionado a ação, o motivo e o papel do ativo registrados no Action Point da mesma empresa, até 12 trechos da versão publicada vinculada e o contexto da thread. A resposta é conversacional e cita as fontes usadas; a dúvida não gera proposta de confirmação. Se a ação combinada ou a versão do ativo mudou desde o envio, a resposta orienta consultar a operação. O escopo de empresa, ativo e versão é validado antes de consultar o motor.

`customer-company-action-points.ts` recompõe a trilha de cada acompanhamento enviado: pergunta inicial, mensagens recebidas na thread ou vinculadas a relatos e confirmações, e respostas do agente com entrega confirmada. Filtra empresa, workspace, pessoa e canal antes de atribuir mensagens. Exibe o texto literal; se o original estiver indisponível, informa a ausência sem inventar texto. Pergunta entregue sem nenhuma interação fica `Aguardando resposta` por 24 horas e depois `Não respondido`. Ciclos sem envio confirmado não geram mensagem do agente. Mensagens sem vínculo inequívoco com a thread ou com o relato não são atribuídas a uma ação.

As mensagens são ordenadas por timestamp de envio/recebimento e apresentadas em ordem inversa: a interação mais recente fica no topo. A pergunta inicial aparece integralmente, inclusive as instruções e a referência enviadas no Slack. O timestamp mais novo alimenta “Último relato” na tabela.

`manual-action-point-followups.ts` reconhece respostas de Action Points antes do fluxo de rotinas. Exige organização, workspace, pessoa, DM e thread exata da pergunta enviada; mensagem solta na DM orienta a abrir a thread e nunca é vinculada automaticamente. O contexto da IA contém a ação e a pergunta gravadas no ciclo mais as falas anteriores da pessoa atribuída e do bot naquela thread. “Fiz tudo”, “já fiz tudo” e conclusões equivalentes identificadas pela IA são gravadas e confirmadas na mesma mensagem como `executado_relato`, sem evidência presumida nem validação de execução; o mesmo job não duplica o registro. Falha na leitura da thread ou no modelo devolve uma mensagem que informa não haver registro, sem deixar a pessoa sem resposta. Relato inconclusivo recebe uma pergunta específica e não gera proposta. “Confirmar” sem ID usa a proposta mais recente da thread; proposta inconclusiva não pode ser confirmada. Demais resumos só aparecem para o cliente após confirmação da pessoa.

`customer-documents-data-source.ts` guarda arquivos prontos enviados pelo superadmin em bucket privado e metadados por organização. Somente o superadmin cria pastas e publica/remove arquivos; leitura e download do cliente exigem membership da empresa. A pasta usa o registro de categorias da biblioteca existente. O envio publica imediatamente, sem rascunho.

`agent-provider-data-source.ts` mantém as conexões globais Anthropic, OpenAI e Google Gemini em `app_private.agent_provider_connections`. Cifra chaves antes de persistir, devolve ao painel só presença/origem/modelo e seleciona um motor para as respostas do agente; variáveis de ambiente continuam como fallback. Salvar consulta metadados do modelo; Testar também gera uma resposta estruturada com fonte fictícia, sem documentos de cliente.

`diagnostic-generator-csv.ts` valida o CSV bruto de respostas usado pelo gerador administrativo e calcula médias por resposta, grupo, dimensão e pergunta, além de lacunas de base. Não envia respostas individuais a um provedor nem as grava no navegador ou no banco.

`diagnostic-generator-report.ts` monta um rascunho editorial a partir dos agregados e do briefing. Identifica o que veio da pesquisa e o que foi informado pelo especialista; não transforma correlação ou diferença de percepção em causa confirmada. As seções permanecem editáveis antes da exportação.

## Regras

`admin-snapshot.ts` concentra somente o tipo de snapshot e o evento de atualização da UI administrativa, compartilhados entre produto e demo. A montagem persistida continua em `admin-data-source.ts`; a demo monta apenas fixtures locais.

- `demo/` concentra cenário fictício, relatório, ativos, agente determinístico e estado local validado de `/demo`. Não modifica as fontes operacionais nem usa serviços externos. A distribuição online exclui APIs e módulos operacionais.

- Páginas e componentes devem importar dados daqui, não de `mock-data.ts`.
- C1/M04: o Overview operacional escolhe a coleta individual mais recente por closedAt/createdAt, inclusive quando recebe o filtro legado todos. `collection-comparison.ts` restringe referências à mesma organização/template e ao mesmo conjunto de perguntas por dimensão/texto; IDs de perguntas podem variar entre coletas. Alterações do público/período são explicitadas na interface; a comparação não prova impacto. O histórico bruto permanece preservado.
- Leituras Maturidade que falam com Supabase são assíncronas e server-side.
- Leituras Maturidade nunca expandem `superadmin` para todas as organizações. Esse papel não possui escopo de cliente; dados administrativos são resolvidos pelas fontes e APIs de `admin`.
- O espelho de Analytics em `/admin/empresas/[id]` usa `getAdminDiagnosticReports()` com filtro de `organization_id` e `getAdminProcessUsageOverview()` após resolver a empresa e verificar o papel global. Os cálculos permanecem nos helpers puros compartilhados com o Analytics do cliente; não se concede acesso às rotas de cliente.
- Client Components devem importar apenas helpers puros de `omdx-domain.ts`, nunca a data-source Supabase.
- Regras como base mínima de Fundador para análise, trava local de resposta e validação de conjunto completo de respostas devem ficar em funções puras testáveis.
- Cálculos agregados e helpers de domínio ficam aqui ou em contratos/mappers, não nos componentes.
- Relatórios PDF devem consumir DTOs consolidados daqui, como `getDiagnosticReport()` e `getDiagnosticActionPlan()`, sem acessar mocks ou recalcular dados dentro do documento.
- `omdx-native-report-charts.ts` transforma um `DiagnosticReport` consolidado nos datasets dos seis gráficos da leitura nativa; componentes aplicam somente apresentação e tokens visuais.
- `action-plan-gantt.ts` converte a seleção publicada da entrega (`AdminDeliveryPublication` + catálogo `adminActionPointTemplates`) em tarefas (`GanttTask`) para a página `/action-points`. Texto, responsável, prazo, impacto e indicador vêm do catálogo; nota e gap vêm do `DiagnosticActionPlan`; o motivo prioriza a leitura do especialista (`dimensionReadings`). Janelas de datas iniciais ancoradas em `publishedAt` (o Superadmin da empresa pode sobrescrevê-las em `action_point_assignments`) (Alta na publicação, Média +7 dias, Baixa +14 dias, duração pelo prazo do catálogo). Ids fora do catálogo são ignorados. Determinístico, sem API de IA.
- `published-action-points.ts` (server-only) escolhe, entre os diagnósticos autorizados da sessão, a entrega publicada mais recente com ações selecionadas e monta a lista do cliente. Não há fallback para as ações geradas automaticamente do plano (que continuam alimentando o PDF de plano de ação).
- `omdx-data-source.ts` pode usar `cache()` do React apenas para memoização por request de sessão, autorização, modelo Maturidade e bundles derivados. Não use `unstable_cache`, `use cache`, CDN cache ou cache global/persistente para sessão, organizações, diagnósticos, respostas, tokens, cookies, JWT ou resultados obtidos com service role.
- Helpers memoizados que dependem de usuário devem receber `userId` explicitamente. Não dependa de variável global mutável para decidir escopo de organização ou acesso.
- `admin-data-source.ts` concentra helpers puros, seeds estáticos de módulos e derivação de empresas/módulos.
- `admin-delivery-workspace-data.ts` carrega, com `cache` do React, o contexto compartilhado do layout e das etapas de `/admin/entregas/[id]` (relatório real, publicação, análise, empresa e especialistas).
- `admin-operations-data-source.ts` conserva seeds legados e helpers de análise/action points. Especialistas em uso são lidos e escritos por person-profiles-data-source.ts no Supabase; os seeds não governam o cadastro compartilhado.
- `management-assets-data-source.ts` (server-only) lê bibliotecas e leitura individual no Supabase, filtrando pelas organizações da sessão de cliente, por `status = publicado`, `archived_at` nulo e pela versão vigente.
- A autoria publicada inclui `avatarUrl` do especialista associado. Don Santos usa a foto local já disponível nos relatórios; os demais preservam iniciais enquanto não tiverem imagem no cadastro estático. Nome e foto dos especialistas vêm de specialists e são compartilhados com os ativos publicados.
- `management-assets-admin-data-source.ts` (server-only, superadmin) cria ativos a partir de modelos, salva metadados e rascunho e publica diretamente via `app_private.publish_management_asset_version`. A criação compacta escolhe o modelo padrão pelo tipo e usa marcadores para título, resumo e responsável até a edição; publicar exige substituí-los. Uma versão publicada é imutável; editar abre uma nova versão em rascunho, e só existe um rascunho aberto por ativo.
- `management-asset-templates.ts` guarda os modelos de partida (estruturas vazias por tipo e SOPs de referência). Modelos viram rascunho; nada é publicado automaticamente.
- `management-asset-routes.ts` é puro e resolve os caminhos das bibliotecas e da leitura individual por tipo.
- `rich-text.ts` é puro: sumário com âncoras únicas, texto plano, divisão em seções H2/H3 e conversão do formato legado em blocos.
- `process-usage-analytics.ts` é puro e calcula os indicadores de uso dos processos: Adoção (pessoas distintas que perguntaram ÷ lideranças ativas + time aprovado, limitada a 100%), Cobertura (respondidas com fonte ÷ respondidas + sem evidência; falhas técnicas ficam fora), Utilidade (úteis ÷ avaliadas), 8 semanas móveis e top 6 processos citados. Compara os últimos 30 dias com os 30 anteriores em pontos percentuais. `process-usage-data-source.ts` (server-only) busca as perguntas da organização principal da sessão e delega o cálculo.
- `management-asset-indexer.ts` é puro e transforma o documento em trechos determinísticos por seção (`H2 › H3`), incluindo listas e tabelas. A publicação grava esses trechos com embeddings opcionais.
- `acquisition-data-source.ts` é server-side e fala com Supabase para campanhas, leads, empresas, intents OAuth e credenciais de senha.
- `getAdminAcquisitionSnapshot` inicia campanhas, organizações, acessos e leads em paralelo e só entrega o snapshot após validar todas as leituras. Os campos continuam dependentes dos IDs das campanhas; filtros e ordenação são preservados, e a leitura dos acessos é obrigatória. Não há cache global nem fallback seed em falha.
- `company-registry-data-source.ts` valida o CNPJ, consulta a API Minha Receita somente no servidor e normaliza razão social e dados cadastrais. A interface antecipa a consulta, mas a criação da conta repete a validação antes de persistir organização e lead.
- `profile-data-source.ts` resolve a organização vinculada e o lead `account_created` da empresa, mapeia identidade e posição para `/perfil` e os dados oficiais/onboarding para `/configuracoes`. O nome fantasia alimenta os dados empresariais, com fallback para o nome oficial; caixa alta integral é corrigida apenas na apresentação. Escritas empresariais exigem membership `cliente` e filtram pela organização; o `admin` convidado só atualiza sua própria posição em `organization_people`.
- A leitura do perfil inicia lead do usuário, organização principal e posição em paralelo. Após escolher a organização com a mesma precedência anterior, carrega organização e lead de fallback em paralelo. Não reutilizar estes resultados entre requests de usuários diferentes.
- O logo é lido do lead da organização ativa e persistido em `field_values.logo_empresa` pela escrita comercial autorizada. A página Empresa exibe os dados e o logo salvo.
- `operational-onboarding-data-source.ts` concentra o cadastro operacional: domínio autorizado, link público, lista de pessoas cadastradas, exclusão autenticada, critério mínimo de pessoa aprovada e bloqueio antes da ativação do diagnóstico.
- `organization-structure-data-source.ts` concentra setores, lideranças e convites. Criação e aceite usam funções transacionais no schema `app_private`; o token bruto existe apenas no link/cookie curto e o banco guarda somente SHA-256. O aceite exige o mesmo e-mail, copia nome/foto de `next_auth.users` e cria membership `cliente` ou `admin`, preservando papéis mais privilegiados já existentes. Falhas do provedor não apagam o cadastro: ficam registradas para reenvio.
- `omdx-data-source.ts` deriva a visibilidade por criador e atribuição setorial. `cliente` recebe todos os diagnósticos; `admin` recebe os próprios e os atribuídos. Links de Time são filtrados pelos setores atribuídos, enquanto o link de Fundador permanece exclusivo de `cliente`.
- A ativação de diagnóstico chama `app_private.activate_diagnostic_with_links`, que cria os links e muda o status na mesma transação. A seleção de lideranças de um rascunho usa `app_private.sync_diagnostic_leaders`.
- `diagnostic-leader-selection.ts` consulta as lideranças ativas da estrutura da empresa para associá-las automaticamente ao diagnóstico. Se não houver setores ativos, a associação fica vazia e a ativação cria link geral de Time.
- Em aquisição Google, o e-mail OAuth autenticado é a fonte canônica; valide que `userId` e e-mail pertencem à mesma linha em `next_auth.users` e não crie nova conta quando o e-mail já tem acesso ativo.

## Fluxo público de resposta

`getDiagnosticByResponseToken()` resolve token real de `diagnostic_share_links`, retorna diagnóstico, grupo, escala e perguntas agrupadas por dimensão para `/r/[token]`.

- A página pública não fala direto com Supabase; envio passa por `/api/omdx/responses`.
- A API valida token, coleta ativa, trava por navegador e se o payload contém exatamente as perguntas do template.
- A resposta pública é anônima: não coleta nome, e-mail ou cargo. A trava leve do navegador usa `getResponseStorageKey()` no client e `getResponseCookieName()` no route handler.

## Cálculos dos Insights por dimensão

`getDimensionQuestionResults()` expõe os resultados por pergunta para `/insights/[dimensao]`, usando respostas reais em `response_sessions` + `likert_answers`.

- O filtro `todos` agrega ocorrências por `dimensionId + text`, porque os ids das perguntas incluem o diagnóstico.
- O filtro por diagnóstico retorna apenas as perguntas daquele diagnóstico.
- `score` é a média dos scores das ocorrências consideradas.
- `layerScores` preserva, por pergunta, as médias de Fundador/Diretoria, Liderança e Operação/Time; camadas sem respostas permanecem `null`.
- `gap` é a diferença entre a maior e a menor dessas médias de camada com base disponível; quando apenas uma camada respondeu, o gap fica `null`.
- `responses` é a soma das respostas das ocorrências consideradas.
- `priorityIndex` é `round((((5 - score) + (gap ?? 0)) / 5) * 100)`, limitado entre `0` e `100`.
- A classificação textual de score vem de `classifyScore()`: `<= 2.0` Crítico, `<= 3.0` Inconsistente, `<= 4.0` Atenção, acima de `4.0` Consistente.

## Exportação CSV de relatório

`buildDiagnosticReportCsv()` transforma um `DiagnosticReport` já consolidado em CSV para `/omdx/[id]/relatorio?formato=csv`.

`buildDiagnosticResponseCsv()` serializa as respostas individuais concluídas de uma coleta em CSV para `/omdx/[id]/respostas`, com proteção contra fórmulas de planilha. O endpoint pagina a leitura no servidor e usa a autorização de `getDiagnosticById`.

- O helper é puro, não consulta Supabase e não altera a regra de disponibilidade do relatório.
- O CSV usa UTF-8 com BOM, separador `;` e uma estrutura longa com `secao = resumo | dimensao | pergunta`.
- As perguntas exportadas são agregados do relatório consolidado, não respostas individuais por respondente.

## Cálculos do Overview Maturidade

`omdx-overview-analytics.ts` consolida os cards executivos do Overview e os dados dos gráficos. Os cards usam índices normalizados em escala `0-100`; os valores Likert originais continuam como base de cálculo e entram no `technicalDetail` quando útil.

O mesmo arquivo produz `layerScores`, `layerSummary` e `dimensionSummary` para o dashboard principal em `/omdx`. As pontuações por camada são a média das seis dimensões em escala `1-5`, separadas entre Fundador, Liderança e Time; camadas sem respostas permanecem `null` e nunca recebem valor inventado. O resumo das dimensões compara os scores consolidados já presentes em `dimensions`, sem recalcular na UI.

`buildOmdxOverviewComparisonFromReports()` separa a leitura atual da referência histórica. Ordena por `closedAt` com fallback para `createdAt`; em `todos`, agrega todos os relatórios nos cards, barras e heatmaps, soma a base de respostas e mantém os charts sem referência histórica separada, mas inclui nos cards a variação do relatório mais recente contra o imediatamente anterior. Em um diagnóstico selecionado, usa apenas esse relatório como leitura principal e considera somente os relatórios anteriores a ele como referência. As duas leituras reutilizam `buildOmdxOverviewAnalyticsFromReports()` e preservam `null` para camadas sem base.

- `normalizeLikertToIndex(score)`: converte score Likert para índice com `round((score / 5) * 100)`, limitado entre `0` e `100`.
- `normalizeGapToIndex(gap)`: converte gap entre camadas para índice com `round((gap / 5) * 100)`, limitado entre `0` e `100`.
- `normalizeCriticality(rawCriticality)`: converte criticidade composta para índice com `round((rawCriticality / 16) * 100)`, limitado entre `0` e `100`.
- `Maturidade geral`: média das maturidades das dimensões, normalizada por `normalizeLikertToIndex()`. Maior é melhor.
- `Criticidade operacional`: média de `calculateDimensionCriticality()` por dimensão. A fórmula base é `5 - maturity + (gap ?? 0) + dispersion + criticalPercentage / 100`. Maior é pior; quando não há comparação entre camadas, o card executivo fica `Sem dados`.
- `Desalinhamento organizacional`: gap médio entre camadas com base, normalizado por `normalizeGapToIndex()`. Maior é pior; com apenas Fundador, fica `Sem dados`.
- `Consenso interno`: `round(100 - (averageDispersion / 5) * 100)`. Maior é melhor.

Faixas de classificação:

- Maturidade: `<= 40` Crítico, `<= 60` Inconsistente, `<= 80` Atenção, acima de `80` Consistente.
- Criticidade: `<= 25` Consistente, `<= 50` Atenção, `<= 75` Inconsistente, acima de `75` Crítico.
- Desalinhamento: `<= 10` Consistente, `<= 24` Atenção, `<= 50` Inconsistente, acima de `50` Crítico.
- Consenso: `>= 80` Consistente, `>= 60` Atenção, `>= 40` Inconsistente, abaixo de `40` Crítico.

- Produção de ativos na instância: `getAdminManagementAssetCompany()` resolve `company_<organizationId>`; listagens de ativos e auditorias recebem organizationId e filtram no banco antes de retornar resultados. Rotas editoriais conferem se o ativo pertence à empresa da URL.

## Pastas dos ativos de gestão

`management-asset-categories.ts` normaliza categorias, resolve pastas e conta ativos sem inferir área a partir do tipo. Conserva categorias adicionais e Sem categoria. `getPublishedManagementAssets()` lê todos os tipos publicados das organizações da sessão; a memoização React é somente por request e recebe userId explicitamente. O layout e a página compartilham essa leitura. Os links por tipo permanecem para leitura e compatibilidade.

Listagens e sidebar selecionam somente metadados da versão publicada. A leitura de um documento por ID inclui o conteúdo completo; o filtro por organização, status e versão vigente permanece igual.

## Exportação Markdown dos ativos

`management-asset-markdown.ts` converte o DTO publicado em Markdown UTF-8 com metadados, títulos, marcas, links, listas aninhadas, destaques e tabelas GFM. É puro, não consulta serviços nem altera dados. Usado pelo download autenticado dos quatro tipos.

## Ações administrativas em massa

`updateManagementAssetsInBulk` e `deleteManagementAssets` validam a seleção completa na empresa antes de escrever. Cada mutação filtra novamente organização e IDs e devolve apenas IDs efetivamente afetados. Edição recusa arquivados e altera apenas metadados enviados, sem tocar versões. Exclusão usa uma única instrução; FKs existentes removem versões, escopos e chunks em cascata. Referências históricas na auditoria do agente permanecem. Não há migração nova.

## Identidade compartilhada

person-profiles-data-source.ts lê account_profiles (prioritário) ou next_auth.users (inicial), persiste dados pessoais e resolve specialists. Fotos são raster base64 limitado a 1 milhão de caracteres ou referências HTTPS/caminhos locais. Não existe cache entre requests. Exclusão de especialista é lógica, conserva autorias e bloqueia novas atribuições; contagens usam admin_deliveries real.

## Execução dos action points

`admin-action-points-view.ts` transforma o workspace administrativo de rotinas em grupos por responsável para a aba real da empresa. A chave de Action Point inclui diagnóstico e ID da ação; preserva todas as rotinas vinculadas e escolhe a revisão vigente de cada uma pelo número de revisão. Não grava dados nem duplica os acordos.
`admin-company-action-points.ts` lê e salva o cadastro manual por empresa, separado das entregas. Ativo publicado e pessoa ativa no Slack são revalidados no servidor; edição exige `updatedAt` esperado. Os registros não geram contato nem alteram a publicação de uma entrega.
`manual-action-point-schedule.ts` identifica apenas a ocorrência do horário local de Brasília, com tolerância de dez minutos para o cron. `manual-action-point-cron-auth.ts` valida a chamada assinada pelo Supabase Cron. O envio automático usa a mesma revalidação do teste manual; `scheduled_slot` único impede duplicação por concorrência. Mensal considera somente a primeira semana do mês. Falha antes do registro pode ser tentada novamente na janela; envio incerto não é repetido automaticamente.
`customer-company-action-points.ts` lê os mesmos registros para o cliente, filtrando primeiro pelo membership atual de todas as organizações acessíveis. Resolve empresa, ativo e pessoa Slack no servidor; ausência de diretório não inventa nome. Ações manuais não carregam métricas da entrega.
`manual-action-points-board.ts` adapta os registros reais ao componente de pessoas usado pela demo; sinaliza o detalhe manual, sem criar resultados, conversas ou percentuais.

- `action-points-list.ts` (puro) junta a seleção publicada (`GanttTask[]`) às atribuições, marca atraso (prazo vencido e não concluído), define a cadência padrão por prioridade (Alta semanal; as demais quinzenal), traz o progresso e a última interação de cada ação (e a média e a mais recente por grupo) e agrupa por dimensão, responsável ou mês do prazo. Exporta também os rótulos de etapa e cadência e a formatação de datas sem deslocamento de fuso.
- `action-point-execution.ts` (puro): `planActionPointUpdate()` decide o que gravar e que registros de histórico gerar, sempre como frase de ação iniciada por verbo (atribuição, etapa, prazo, andamento, nota com detalhe); concluir fecha o progresso em 100% quando não há outro valor informado;, valida que o prazo não é anterior ao início e exige responsável antes de etapa, prazo ou cadência.
- `action-point-execution-data-source.ts` (server-only) lê e grava `action_point_assignments` e `action_point_events`, sempre filtrando pela empresa mesmo com service role.
- `published-action-points.ts` devolve a lista publicada e a empresa da entrega; é a fonte tanto da página quanto da validação do `PATCH`.

## Configuração inicial do cliente

`client-onboarding-data-source.ts` resolve a organização principal da sessão, lê conclusão privada e revalida Slack com escopos e todos os setores ativos (inclusive a contagem bruta para detectar setores sem liderança). `client-onboarding.ts` exige Slack válido, ao menos um setor e liderança Slack ativa em todos, sem exigir e-mail/cargo/convite. Setores antigos preservam o critério legado de convite enviado ou aceite. Conclusão é idempotente e durável por empresa; falhas não são tratadas como conclusão. O onboarding operacional público permanece independente.

## Lideranças do Slack

`slack-leadership-data-source.ts` consulta o diretório sem cache persistente, revalida `users.info` no token da empresa antes de gravar e hidrata nome/foto/cargo em cada leitura. Guarda apenas vínculo setor + team/user ID e eventual cargo ajustado em `app_private.organization_sector_slack_leaders`. Não insere `organization_people`, `next_auth.users`, membership ou convite. `getOrganizationStructure` junta referências novas e registros antigos. Diagnósticos preservam referências Slack em `diagnostic_slack_leader_assignments`; não concedem acesso ao painel. Falhas no Slack não liberam onboarding.

A decisão de entrada usa `requiresOnboarding`. A conclusão persistida ou a instalação Slack ativa da própria empresa dispensam essa etapa. Sem ambas, apenas o dono com concessão `panel` da DirectScal na empresa principal pode ensaiar o piloto. A pausa feita pelo dono preserva o acesso à configuração. Falha na consulta do piloto mantém o bloqueio. O ensaio não grava conclusão, transfere workspace ou libera contato. A conclusão explícita continua revalidando setores e lideranças.

`process-usage-example.ts` gera atividade fictícia determinística em oito semanas, com volumes e proporções de lacunas irregulares (picos, quedas e retomadas, sem crescimento progressivo), e calcula os mesmos indicadores reais. Uso exclusivo das visualizações explícitas `/omdx?exemplo=uso` e `/exemplos/analytics`; não grava auditorias, feedback ou documentos no banco. Links dos documentos fictícios são nulos.

`analytics-example.ts` produz dois relatórios fictícios validados por Zod, com seis dimensões, três camadas e 48 respostas no total. Reutiliza o cálculo real de Analytics e comparação histórica; o filtro escolhe um diagnóstico ou todos. Não lê nem grava dados reais.

`acme-report-example.ts` é fixture para os testes de geração e download de PDF. Não entra na listagem, na leitura nem no download operacional de relatórios.

`profile-data-source.ts` exige organização persistida para um usuário com ID definitivo antes de montar o perfil. Valores do mock são restritos a identidades locais de desenvolvimento; uma conta real sem organização falha explicitamente, sem receber identificação, número de funcionários ou datas fictícias.

- `last_edited_by_user_id` registra o ator autenticado ao criar/salvar rascunho de ativo. A leitura mostra `lastEditedBy` da versão publicada, resolvido pelo perfil da conta, em Editado por na barra de metadados. Histórico sem registro fica Não registrado; criador, especialista e publicador não são usados para inferir a última edição.

- `organization_asset_navigation` persiste ordem e ícones por empresa com RLS e grants somente service_role. `asset-navigation` define payload estrito e catálogo fechado; layout lê pela empresa da sessão, PUT /api/settings/asset-navigation exige dono cliente e ignora qualquer tentativa de escolher organização no payload. Sem localStorage nem modificação de documentos/categorias.


- management-asset-update-data-source.ts publica atualizações do dono via RPC privada update_customer_management_asset. Membership é revalidado no banco, com bloqueio de superadmin, arquivados, rascunho aberto e versão base desatualizada. A transação cria versão, registra editor, preserva histórico e substitui índice textual usando a publicação existente. Embeddings ficam opcionais e podem ser reindexados pela operação.

- updateCustomerAssetsInBulk valida seleção publicada de uma única empresa e resolve categoryKey pelas mesmas pastas da sidebar. RPC update_customer_assets_metadata bloqueia ativos em ordem estável, revalida dono de cada organização e estado publicado, recusa IDs ausentes/duplicados e aplica tipo/categoria em uma transação. Conteúdo, versões e índice não mudam. Não confia em empresa/ator enviados pelo cliente.

- Categorias vazias e nomes personalizados persistem em organization_asset_navigation.preferences.categories, por organização, com chave estável. getPublishedManagementAssetFolders combina registro, padrões e categorias publicadas; usado na sidebar, páginas, breadcrumb e edição em lote. save_management_asset_category revalida dono e duplicatas, bloqueia registro e renomeia ativos atomicamente. save_asset_navigation_preferences faz merge atômico de ordem/ícones preservando categories. Sem localStorage.

- DELETE de categoria consulta e transfere todos os estados de management_assets, não apenas a biblioteca publicada. RPC delete_management_asset_category revalida dono, categoria/título atual, destino distinto e contagem; cria destino novo, move documentos e remove registro/ordem/ícone na mesma transação. Padrões recebem deleted:true para não reaparecerem vazios. Nenhuma versão, conteúdo ou documento é excluído.

- A data limite da pesquisa é inclusiva até o fim do dia em America/Sao_Paulo. `hasDiagnosticDeadlinePassed` é compartilhado pela página pública e pela API: após o prazo, não renderiza o formulário e o envio retorna 410, inclusive para formulários abertos anteriormente. Não depende de expires_at dos links nem altera automaticamente o status persistido.

- Pesquisas não exibe coluna Prazo. Status, filtros, contadores e ações usam getEffectiveDiagnosticStatus: ativo com prazo vencido em São Paulo ou coleta encerrada manualmente aparece Encerrado; rascunhos permanecem configuráveis. Não altera status no banco ao ler. A tela reavalia a cada minuto e ao recuperar foco.

A fonte demonstrativa de aderência inclui perguntas explícitas do agente e respostas em checkIns para a timeline compartilhada; fromLeader distingue os autores. O componente não infere perguntas nem grava conversas reais.

Cada Action Point demonstrativo possui why com resumo do que a prática trata e de sua importância operacional na empresa. O texto alimenta a descrição do painel Figma 282:1322; não inventar resultados medidos ou contexto real do cliente.

adherenceLeaderPhotos centraliza as fotos demonstrativas por autor, compartilhadas pela listagem e pela timeline de Action Points. Não representa fotos persistidas de usuários reais.
As quatro entradas agora apontam para os retratos enviados em `public/demo/avatars/`; os dados operacionais de usuários continuam vindo das respectivas fontes reais.

O histórico demonstrativo da daily (ap-001) contém 14 mensagens: sete perguntas e sete respostas, em ciclos do mais recente ao mais antigo. As dez entradas adicionais são exemplos de prioridades, bloqueios, dependências e encaminhamentos; não representam conversas reais do Slack.

`omdx-analytics-overview.ts` (puro) monta a leitura do Analytics em seis níveis a partir de `OverviewAnalytics`, da comparação histórica e da aderência: veredito (maturidade média, variação em pontos, desalinhamento médio, dimensões com nota até 3,0, consenso, adoção), dimensões ordenadas, percepção por camada com gap ≥ `gapCutoff`, todas as afirmações agregadas por dimensão + texto e alavancas com a prioridade real. `QuestionResult` passou a expor `layerGap`; `maturityCutoff` e `gapCutoff` são exportados.

`omdx-impact-example.ts` é a fonte ilustrativa e determinística do impacto: as três dimensões mais críticas viram alavancas tratadas, com ativo e execução tirados da demonstração de Action Points (pesos por saúde), uso do ativo, nota estimada, confiança, quadrante de impacto, evolução em 30/60/90 dias e marcos. Não lê nem grava dados reais. Ver `docs/analytics-impacto.md`.


Fechamento A01/A02/A08 (19/10/2026): catálogo usa dimensionId estável; buildPublishedActionPlan recorta o PDF com a mesma seleção deduplicada do painel. getPublishedActionPointsWorkspace aceita coleta específica autorizada. published-action-points-board mantém a visão por responsável e não converte progresso em aderência nem inventa conversas. getAdminDeliveryDraft é exclusivo do workspace interno; clientes continuam lendo admin_deliveries, imutável durante save. saveAdminDeliveryPublication usa RPC transacional que publica snapshot e preserva histórico privado. report-findings descreve diferenças observadas sem inferir causas, inclusive em base uniforme.


A09 iniciada: buildAnalyticsOverview não calcula impacto ilustrativo no caminho operacional. Exemplos precisam optar explicitamente por illustrativeImpact; prioridades e notas reais permanecem. Sem evidência, progresso/estimativa/uso ficam sem base. População agora inclui liderança ativa do Slack e time aprovado, com paginação integral, deduplicação de referências Slack e de e-mail/conta internos. Conciliação entre canais só usa vínculo verificado; sem ele, adoção fica sem base em vez de somar pessoas possivelmente duplicadas. Auditorias sem identidade elegível também suprimem o percentual. Comparação usa a população atual nos dois períodos e explicita as janelas. Fonte persistida de prova app/Slack permanece pendente.


A13: `response-submission.ts` mantém UUID aleatório por link/tentativa, tolerando armazenamento bloqueado. Recibo transacional usa hashes, sem IP, e-mail ou identidade do respondente. Gravação atômica fica na RPC privada; helper não persiste respostas.


A11: admin-company-operations-data-source exige superadmin para contexto e lê histórico por organização na RPC get_organization_operations. saveCompanySpecialistAssignment deriva UUID do ID da empresa e valida concorrência no banco. Principal é sugestão somente quando não há publicação/rascunho; limpar especialista em revisão não faz fallback ao principal. Fila e detalhe usam os mesmos estados. getPublishedSpecialistContact expõe apenas contato cadastrado ativo da atribuição publicada, após autorização do relatório na página.

A12: salvamento administrativo usa `save_admin_management_asset`, que compara a versão esperada e valida estado/especialista antes de gravar metadados e conteúdo atomicamente. Modelo `estrutura-raci` inicia uma matriz editável; tipo/modelo incompatíveis são recusados antes de escrever. Não há prazo ou ciclo de revisão dos ativos. Conflitos permanentes das RPCs de cliente/categorias/lote usam PT409; 40001 não deve ser lançado como regra de negócio porque o PostgREST 14 repete a transação.

A03: `asset-adherence.ts` calcula execução relatada/validada sobre oportunidades com prazo alcançado, excluindo somente exceções aprovadas. Sem elegíveis retorna null; não mistura leitura/resultado ou médias de percentuais. `asset-adherence-data-source.ts` é server-only: revalida dono/DirectScal, filtra empresa e lê todas as páginas. Acordos/ciclos/fatos são adicionais e imutáveis; integrações futuras devem resolver ator/empresa pela sessão. Não há endpoint novo nem envio ao Slack. Ver `docs/modelo-de-aderencia.md`.

A04 (base inicial, ampliada abaixo): transitionAssetAdherenceRoutine persiste pausa/retomada somente pela operação DirectScal, com motivo obrigatório, versão esperada e tentativa idempotente. Pausa bloqueia oportunidades novas, conserva ciclos/fatos anteriores e não exclui denominadores retroativamente. Interface, recomendações adaptadas e transferência foram adicionadas na continuação descrita abaixo.

A04: admin-adherence-data-source resolve empresa/ator no servidor e revalida pessoa ativa via users.info antes de criar/adaptar acordo ou transferir a ação inteira. RPCs privadas gravam atribuição, histórico e revisões na mesma transação. customer-routine-agreements primeiro verifica acesso ao diagnóstico por RLS e só então lê acordos privados selecionados; não usa cookie administrativo nem expõe payload interno. Conflitos preservam formulário. Transferência inclui todas as rotinas da ação, inclusive pausadas, com snapshot esperado completo.

A15: slack-delivery-operations revalida papel global antes de listar metadados da empresa. Paginação por received_at + id, cursor validado, sem corpo de conversa no DTO. Recuperação exige versão atual e falha confirmada; Incerto não é reenviável. Rotas não aceitam organização/ator no payload.

A09: slack-identity-data-source deriva empresa pelo membership, exige conta definitiva, gera 256 bits aleatórios e persiste somente SHA-256. Confirmação consome desafio na transação do evento/lease e deriva workspace/pessoa da DM recebida, nunca de formulário. Vínculos só entram na população quando instalação e membership continuam válidos. Sem prova, adoção permanece sem base. A mesma pessoa que usa os dois canais conta uma vez; consulta permanece distinta de execução.

A05: routine-calendar gera oportunidade do período corrente, com fuso IANA, acordo/ativação como limite inferior, segunda a sexta na cadência diária e sem presumir eventos. routine-contact-data-source resolve empresa/ator, usa RPCs privadas e cursor durável por lote de 25; erro de uma rotina não impede marcar seu avanço e tentar as demais. Contador ensured inclui job novo ou já existente. mapAssetAdherenceRule é compartilhado com a base A03. Ver docs/agente-proativo-rotinas.md.


A06: routine-reply-parser distingue consulta de relato explícito sem autorizar escrita. customer-routine-records exige sessão definitiva, RLS do diagnóstico e RPC privada; pagina ciclos em lotes de cem sem base parcial. published-action-points-board usa fatos confirmados, oportunidades vencidas dos últimos trinta dias e soma de numeradores/denominadores, incluindo eventos explícitos. Conversa vem de ingresso real e resposta entregue, sem reconstrução. Ver docs/conversa-de-execucao-rotinas.md.


A07: routine-supervision calcula fila de evidência/exceção/bloqueio, silêncio após 24h e escalonamento interno após 48h, confirmação expirada e retorno em atraso. Não altera fatos ao classificar. routine-supervision-data-source pagina ciclos privados da empresa, revalida papel global e grava decisão pela RPC atômica. Prazo de retorno não modifica due_at/denominador. scheduleRoutineReminders conserva um lembrete por ciclo; consumidor continua separado do agendamento.


A14: completeAcquisitionAccount substitui criação sequencial e reutilização de organização por nome/domínio. RPC une usuário, empresa, membership, credencial, lead e recibo. Conta existente não recebe senha nem novo acesso pelo cadastro público. Reentrada Google exige identidade/e-mail verificados, payload idêntico e membership vigente; lead antigo não restaura acesso removido.


A17: agent-operations-data-source exige operação global definitiva; pagina revisões em lotes de 200. Auditorias consultadas em todas as páginas, por empresa; feedback com desempate por data/id. Lacuna resolvida sai de pendências, mas conserva histórico. assistant-history-data-source exige cliente/admin definitivo com membership atual, filtra próprio user_id+app e usa cursor de data/id em páginas de 25; não incorpora Slack.


A10: routine-results-data-source exige superadmin definitivo, captura snapshot por revisão de acordo e lê somente organização da rota. Baseline vem de coleta encerrada e preserva data real da captura; não estima nota por execução/uso. Estimativa/rubrica/percepção/calibração continuam dependentes de A16 e decisão metodológica, documentadas em docs/resultado-com-evidencia.md.


A12/A03: exclusão de ativo referenciado por histórico de rotina permanece impedida pela FK, atomicamente. deleteManagementAssets traduz 23503 para conflito 409 com orientação de arquivar, sem expor erro interno ou apagar relações para forçar exclusão.


A17: auditorias e avaliações administrativas avançam por cursor (created_at bruto + id), sem offset; novas consultas não deslocam a página e escondem lacunas antigas.


C1: buildPublishedActionPointsBoard conserva recommendedAction em description, além da leitura editorial em why. Não substituir a descrição publicada pela leitura da dimensão.

O DTO do painel conserva etapa, prazo e progresso da atribuição em implementation; valores ausentes permanecem nulos e separados da medição por oportunidades.

Action Points manuais: `customer-company-action-points.ts` calcula `followupCounts` por ação a partir de perguntas com envio confirmado nos últimos 30 dias. Um relato confirmado entra na base imediatamente; uma pergunta sem confirmação entra após 24 horas. Somente `manual_action_point_reports.confirmed_at` com `executado_relato` conta como execução; `parcial` confirmado tem contador próprio. `manual-action-points-board.ts` expõe esses números à visão do cliente sem converter proposta não confirmada em execução.

## Exclusão integral de empresas

`company-deletion-data-source.ts` chama delete_admin_companies em uma única transação e traduz autorização, proteção administrativa, empresa ausente e conflitos sem expor banco. Apaga dados empresariais e usuários exclusivos; preserva qualquer conta com referência de domínio fora do lote. A autorização é revalidada pela RPC; empresa de superadmin e processamento Slack ativo impedem todo o lote. Não usa remoções sequenciais via HTTP.


Exclusão de empresas com acesso global: a RPC conserva papéis superadmin já existentes na organização técnica global-admin.directscal.invalid antes de remover empresas e contas exclusivas. `getAdminAcquisitionSnapshot` exclui esse domínio reservado e inclui na lista de empresas somente organizações com membership `cliente`, preservando domínio nulo. Leads sem organização continuam no snapshot de aquisição, mas não aparecem em Empresas cadastradas. Apenas o registro técnico é protegido; empresas de clientes com superadmin podem ser excluídas. Revogação de sessão permanece ativa.

## Primeira renderização administrativa

`admin-page-data.ts` autoriza sessão definitiva de superadmin e memoiza somente por request o snapshot compartilhado. Todas as páginas de aquisição passam o snapshot real obrigatório aos componentes. `buildAdminDataSnapshot` não preenche organizações omitidas com seeds; `getAdminDataServerSnapshot` foi removido. Catálogo e campos padrão permanecem referências estáticas para criação, nunca registros temporários da listagem. O contexto da entrega carrega rascunho e especialistas em paralelo e expõe o diretório completo não excluído ao provider.

O snapshot administrativo associa cada organização às contas com membership `cliente`, consultando `next_auth.users` para o e-mail e `account_profiles` para o nome atualizado (fallback para o nome da conta). Essa leitura é server-side e autorizada ao superadmin; organizações sem conta cliente não entram na lista.

admin-delivery-domain.ts concentra o catálogo de action points e a conversão/análise pura de um DiagnosticReport em entrega. admin-operations-data-source.ts reexporta esses contratos/helpers para compatibilidade e mantém os seeds legados separados. A demo pode importar o domínio sem carregar especialistas e empresas operacionais.

## Rodadas de consulta no Maturidade

Cada ida ao Supabase custa ~300 ms; o que importa é quantas rodadas ficam em série. `loadAuthorizedDiagnosticRows` busca empresas e diagnósticos juntos (ambos dependem só dos vínculos). `loadDiagnosticAccessMetadata` lê numa rodada vínculo do leitor, escopos, pessoas, setores, contas, vínculos e perfis dos criadores (`account_profiles` em lote, mesma precedência de `getAccountProfile`), e numa segunda as atribuições por escopo (painel e Slack juntas). `getVisibleDiagnosticIds` expõe os IDs autorizados antes da contagem de respostas e dos relatórios: `/omdx/diagnosticos` usa para buscar links em paralelo, e `published-action-points.ts` para buscar entregas junto com os relatórios, recortando depois pelos diagnósticos com relatório. As regras de visibilidade não mudaram; `omdx-diagnostic-visibility.test.ts` cobre cliente, admin atribuído e admin sem vínculo.

`loadAdminDeliveryContext(id, includeOpen)` inclui pesquisas abertas somente quando a aba Relatório da empresa pede esse modo. O fluxo de entregas encerradas conserva o filtro padrão.

Dúvidas explícitas no acompanhamento manual vão diretamente para a conversa contextual, sem depender da extração de relatos; dúvidas reconhecidas pela extração seguem o mesmo caminho. O servidor valida empresa, Action Point, ativo e versão publicada; a LLM recebe os campos do acordo, trechos do ativo e histórico da thread, e a resposta cita as fontes. A conclusão declarada e os esclarecimentos de execução mantêm as regras existentes.

`admin-company-action-points.ts` valida ativo publicado e pessoa Slack ativa ao salvar. `manual-action-point-schedule.ts` identifica o slot local de Brasília com tolerância de dez minutos; `manual-action-point-cron-auth.ts` valida a chamada assinada pelo Supabase Cron; `manual-action-point-followups.ts` revalida o envio e grava `scheduled_slot` único antes de contatar o Slack. Envios incertos não recebem retry automático.

## Nomenclaturas

getPublishedManagementAssetLibraryData devolve também organizationId da organização primária já autorizada para delimitar a configuração local do dono.

work-pipelines.ts resolve empresa pelo snapshot da sessão Auth.js definitiva, rejeita superadmin e chama RPCs privadas com ator do servidor. Sem fallback local. PT403 indica acesso negado e PT409 exige recarga.

work-items.ts lista uma esteira e carrega eventos só no detalhe. Cada lote vira uma única chamada write_editing_items com o contexto de work-pipelines.

getConversation em work-items.ts delega a leitura ou escrita à RPC work_collaboration, que inclui work_conversation, checklist e reações. O retorno passa pelo schema workConversation antes de chegar ao cliente.

work-attachments.ts limita os bytes durante a leitura, compara extensão e tipo com os marcadores do formato e encaminha base64 apenas entre servidor e RPC. Não registra dados do arquivo em logs.

writeWorkItems resolve a versão de naming e os vínculos acessíveis na criação. saveNaming grava o conjunto pelo serviço com a versão esperada.

isBetaCampaign compara a slug da campanha à configuração do servidor. A camada de aquisição valida a qualificação e atribui a origem e o estado de atendimento antes da transação de cadastro.

loadMethods usa method_catalog com o ator da sessão e valida o catálogo. Publicação de método não indexa documentos de clientes.

## Processos autenticados

SavedProcesses usa GET/POST /api/operations/processes e process-workspace com a RPC process_workspace (20261223200000). Restrito ao dono por empresa e usuário. Preserve a origem da fala, a confirmação humana, a revisão otimista e o histórico individual. Testes process-workspace usam dados fictícios. Ver mintlify/implementacao-mapa-de-processos.mdx.

## Intervenções editoriais

Processos compartilha somente a proposta e a referência autorizadas com os IDs de empresa e diagnóstico. GET/POST /api/admin/methods/drafts exigem superadmin. A RPC editorial_generation gera um ativo por intervenção com modelo publicado, registra esforço e arquiva rejeições. Preserve a publicação individual no editor. Ver mintlify/api-metodologia.mdx.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

## Custos por competência

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

squadScope identifica o par empresa e ator para detectar mudança de sessão. A autorização continua a depender da sessão e da RPC.

read_editing_workspace recebe p_items. configure_work_pipeline registra o modo de edição do dono. Mensagens conhecidas de PT422 são traduzidas no serviço de itens sem expor o banco.

readFieldFiles em work-attachments.ts limita o fluxo multipart, valida batch e cada parte files pelos mesmos critérios de readAttachmentBody. Limite as cópias a 40 MiB no total. Só envie bytes ao work_files depois de validar todas as partes. Nunca registre o conteúdo. A RPC confere autoria, acesso, versão do conjunto por IDs e disponibilidade do campo.

work-pipelines.ts verifica base64 canônico e limites do JPEG na escrita e leitura. readWorkCover usa o contexto autenticado e a versão da aparência. Não carregar a imagem compartilhada na lista.

evolution-months usa meses de Brasília, amostras por indicador e decisões da empresa. evolutionCollections em collection-comparison agrupa a última coleta encerrada por mês e substitui a assinatura das perguntas por índice local.

Em evolution-months, base zero e dados ausentes afetam apenas a projeção da tela. Prazo e retrabalho exigem volume positivo em ambos os meses para mostrar variação.

A exclusão de pasta transfere PDFs e DOCX de ativos junto com os documentos editoriais. Se o registro do upload retornar PT409 após a escrita no Storage, tente limpar apenas o novo objeto e devolva conflito ao administrador.

nextProjectContact em routine-calendar.ts calcula a próxima opção em Brasília para uma rotina local ativa, com segunda = 0 e resolução de minutos. Não grava agendamentos.

writeWorkItems consulta o conjunto autorizado ao compor nomes ou procurar oferta inédita. Sem regra ativa nem rascunho de oferta, a sugestão de etiquetas da mãe exige leitura apenas das esteiras solicitadas quando properties foi omitido.

profile-scope.ts calcula o identificador do formulário pelo usuário e papel. A gravação comercial inclui a organização resolvida no servidor. A leitura e a escrita da posição filtram por auth_user_id, organization_id e status ativo. A sessão e os vínculos continuam determinando as permissões.

Campanhas administrativas usam save_acquisition_campaign para gravar configuração e campos ordenados numa transação. Valide o módulo com hasCampaignModule. Preserve a precisão de updatedAt na leitura e na escrita. O contador de visitas fica sob controle do servidor.

startManualActionPointFollowup compara o estado mostrado no painel antes de gerar a pergunta e chama reserve_manual_followup antes de abrir a conversa. Na agenda, passe a ocorrência como string e autor nulo. Ordene os ciclos por created_at e id decrescentes.

adminAiCatalog gerencia o catálogo global. getProjectClassifier usa a atribuição ativa de Classificação e a credencial técnica correspondente para Projetos. changeAgentConnection confere a revisão de cada conexão antes de consultar o provedor e na gravação. A visão pública inclui revision, sem devolver credenciais.

routine-contact-data-source valida a revisão retornada pela RPC antes de confirmar a gravação e trata PT404 como recurso indisponível. A leitura usa routineContactPolicySchema.

O snapshot de aquisição exige uma lista válida de organization_module_access. Ausência da tabela ou erro de permissão interrompe a consulta administrativa. Na gravação, apenas 42P01 e PGRST205 identificam tabela ausente.

management-asset-routes.ts centraliza o endereço da citação. getManagementAssetCitationHref usa o último nível da seção e slugifyHeading. assistant-history-data-source.ts reconstrói o link sem reutilizar a URL recebida da auditoria.

Após abrir a DM de uma rotina manual, releia a instalação por empresa. Se a leitura falhar ou mudar equipe ou credencial, marque falhou com instalacao_indisponivel antes do POST ao Slack. A ocorrência reservada não é repetida. Recibo incompatível após o POST é incerto e bloqueia os próximos testes e horários da rotina.

Falhas de indexação, leitura de conversa e análise de relato registram apenas a operação. O nome da exceção também pode conter dados externos.

nextProjectContact aceita exclusões de datas ISO em Brasília. Ignore o dia inteiro, compare horários estritamente futuros e estenda a busca em uma semana por data distinta, como next_project_slot.


manageProjectPilot em agent-operations-data-source.ts separa o superadmin da rota administrativa do contexto de empresa do dono obtido em getWorkContext. A RPC verifica os dois papéis e a revisão.

project-readiness.ts separa a consulta do dono da verificação individual por users.info. Nunca devolva a instalação ou o ID Slack ao navegador. A marca de execução de worker é auxiliar e uma falha nela não pode repetir uma entrega.

executeProjectRequest envia o ator da sessão e o UUID do pedido a project_execution, valida o recibo e conserva a lista de contatos para os comandos de gestão.

readProjectWork usa project_work. resolveProjectWork filtra a leva, mantém a passagem, conta a peça uma vez e estima pela mediana com ao menos três conclusões comparáveis, sem alterar prazos.

executeProjectIntent reserva antes de chamar o modelo, restringe ferramentas com Zod, resolve a oferta via readProjectWork e revalida a autoridade na gravação. Nem a sessão nem o classificador recebem a chave do provedor como dado de negócio.

manageGuidance devolve o histórico a donos e líderes da esteira. assignmentGuidance prioriza exclusões. projectLanguage devolve só a forma de linguagem vigente ao participante da oferta.

project-conversation retoma por empresa, ator e assunto. Na continuidade, consulte a oferta e a leva atuais sem reexecutar ordens. changedSources retorna só campos alterados ou novos em itens ainda autorizados.

`project-distribution.ts` explica a seleção com os dados que a RPC ainda permite consultar. Não faça nova classificação no cliente e preserve o motivo original quando o participante sair.

`writeProjectBatches` reserva o pedido e chama `writeWorkItems` por posição ainda aberta. Com reserva, `composeWork` usa a faixa do servidor e a escrita chama `project_batches`. Após interrupção, consulte as posições antes de apresentar o que falta.

O POST de intenções só interpreta. Em `continueConversation`, a ordem preparada passa por `executeOrder`. Preserve o UUID ao retomar a criação e reconstrua `readOrderReceipt` com fatos da distribuição e fontes atualmente visíveis. O estado interno `prepared` identifica a intenção no histórico. A conclusão vem das posições gravadas.

`readProjectPortfolio` obtém a visão completa em uma chamada de `project_work` e resolve cada oferta pelo identificador com as mesmas regras de fontes e previsão da consulta individual. O recibo referencia a versão gravada na posição da ordem.

`readProjectToday` filtra por liderança e limita visitas, diferenças e providências ao recorte autorizado. `acknowledgeToday` é uma operação independente da consulta.

`project-today.ts` chama `project_team` para o trabalho do time em contexto autenticado e valida leitura e recibo separadamente. Não use o recorte de ofertas para inferir a fila da pessoa.

`slack-delivery-operations` classifica o job privado `aviso` como projeto e preserva apenas os metadados da conversa.

`project-reports.ts` separa o agendador de apurações do leitor pessoal. Não aceite um usuário em parâmetro HTTP. Valide o id selecionado e a resposta antes de devolver as fontes.

`readDecisions` e `recordDecision` compartilham a RPC `project_decisions`. O painel fixa sua origem. O consumidor Slack precisa fornecer o id do job como requestId e o lease da DM verificada. O tópico precisa corresponder ao aviso confirmado para o destinatário.

O `slackOrderSender` lê a mensagem da fila, a interseção com o canal e a revisão da decisão na DM original. `continueConversation` e `recordDecision` usam a identidade resolvida no servidor e o mesmo identificador do evento reservado.

`recordTeamUpdate` envia `review` a `project_copy_review`. A tarefa, seu anexo, o revisor e a ação são verificados no banco. `writeWorkItems` traduz as recusas de material e revisão em 422.

DIR-51 · `slack-delivery-operations.ts` classifica `expediente` como contato de Projetos na supervisão sem revelar conteúdo.

DIR-52 · `project-deadlines.ts` valida comando e resultado da RPC. Não confunda previsão do executor, prazo gravado e mediana em `project-work.ts`.

DIR-55 · A lista administrativa de entregas reconhece `mediacao` como projeto. As decisões de prioridade usam a mesma RPC com escolha opcional em `respond`.

DIR-57 · `recordTeamUpdate` usa `project_handoff` nas ações da própria edição. Em `work-items.ts`, diferencie aprovação ausente de falha na liberação com editor e data.

`readActivity` valida a projeção de `project_activity` e usa apenas a empresa e o ator da sessão.

`languageMessage` usa o estilo resolvido no servidor para a esteira e a oferta de origem. Aplique somente na apresentação de resultados confirmados. Não altere a classificação, os nomes canônicos nem os dados do recibo.

`projectQuality` usa project_quality no servidor. Não retorne o motivo, evidências internas ou snapshot ao cliente. Uma solicitação repetida retorna o protocolo existente.

`project-support.ts` exige superadmin autenticado, escopo próprio e RPC project_support. A consulta global é exclusiva da fila.

`projectCorrection` revalida consentimento, autoria e destino no banco. Um protocolo não é autorização para alterar prioridade, responsável ou etapa.

`readRecovery` lista pendências do autor. Em resume, valide o pedido do painel no banco e reaproveite a execução por posição sem consultar o modelo.

`monitorCompany` usa a RPC privada project_monitor para indicadores e interrupção versionada. Restrinja o resultado a agregados e evento codificado. A validação de superadmin é transacional.

Na criação de itens com vínculos, creationWorkspace valida a leitura agregada de regras e itens autorizados. Evite consultas por esteira. copy_review e handoff protegem o material submetido explicitamente pelo Gestor. Mudar de etapa na esteira dispensa uma entrega formal.

`getWorkContext` resolve o ator e a empresa dentro de `withAccessScope`. O escopo termina antes de executar a operação. Preserve as checagens de sessão, versão, papel e vínculo em toda chamada e as permissões das RPCs.
