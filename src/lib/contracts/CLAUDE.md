# `src/lib/contracts` — Contratos de dados

Esta pasta define os contratos de dados preparados para a futura integração com Supabase.

## Convenções

- Use Zod para schemas runtime e `z.infer` para tipos TypeScript.
- `Db*` representa o formato futuro de banco/Supabase, com campos `snake_case`.
- DTOs e modelos de domínio usados pela UI ficam em `camelCase`.
- Datas de evento usam datetime ISO com offset (`createdAt`, `updatedAt`, `activatedAt`, `closedAt`).
- Datas de prazo usam date ISO (`deadline`, formato `YYYY-MM-DD`).
- IDs continuam como `string` nesta fase porque os mocks usam valores como `diag_01`; a futura migração para UUID deve ser feita nos schemas, não nos componentes.
- Componentes não devem importar schemas diretamente salvo necessidade de validação local. Prefira tipos e funções de `src/lib/data/`.
- Contratos do cronograma ficam em `gantt.ts`: status, tarefas recursivas, metadados opcionais de action point para detalhe de execução e payload de workspace usado para transformar action points em frentes no Gantt.
- Contratos do superadmin ficam em `admin.ts`: módulos, campanhas, campos configuráveis, leads, empresas e input de submissão pública.
- Contratos da operação especializada ficam em `admin-operations.ts`: especialistas, entregas, estados e catálogo de action points da primeira versão frontend.
- `slack-delivery-page.ts` tipa a página de entregas mostrada no detalhe administrativo, sem importar o serviço server-side no componente; a demo retorna somente uma lista fictícia vazia.
- Especialistas e autores dos ativos aceitam `avatarUrl` opcional, como URL absoluta ou caminho local iniciado por uma única `/`. O documento de leitura também aceita `operationalOwnerAvatarUrl` opcional com o mesmo contrato. Ausência de foto mantém as iniciais.
- Contratos dos ativos de gestão ficam em `management-assets.ts` (biblioteca, leitura, fluxo editorial do admin, perguntas ao agente com histórico opcional, citações e auditoria) e `rich-text.ts` (documento restrito do editor). O formato legado em blocos por seção continua aceito como `legacySop*` para modelos e versões antigas.
- Contratos de setores, lideranças e convites ficam em `organization-structure.ts`. `accessLevel` usa `owner | admin` na UI e mapeia para `cliente | admin` no banco; o `superadmin` global nunca é uma opção. Essa opção de acesso pertence aos convites legados. Novas lideranças usam `createSlackSectorLeaderInputSchema`: setor e Slack user ID, cargo opcional, sem e-mail nem nível de acesso. DTO permite cargo/e-mail vazios e carrega referência Slack opcional; nome/foto/cargo são hidratados do workspace, sem persistir diretório.
- Fotos nos DTOs de liderança e criador de diagnóstico aceitam URL absoluta ou caminho público local iniciado por uma única `/`, para os retratos da demo. A escrita de identidade e as permissões seguem os contratos próprios.
- `Diagnostic` carrega criador, setores e permissões derivadas. `DiagnosticShareLink` possui identidade própria e setor opcional; a coleção de links é variável porque existe um link de Time por setor.

## Mappers

`mappers.ts` centraliza a conversão de `Db*` para domínio/UI. Não duplique conversões dentro de páginas ou componentes.

As ações em massa usam schemas estritos em `management-assets.ts`: empresa UUID, 1–200 IDs UUID únicos e apenas os metadados explicitamente solicitados. Autor e categoria aceitam null para limpar o vínculo/valor; conteúdo e status não são editáveis por esse contrato.

- personalProfileInputSchema é estrito e não aceita userId. Nome tem 1–160 caracteres; avatar aceita null para remoção, raster base64 limitado a 1 milhão de caracteres, HTTPS ou caminho local. Blob e SVG são recusados.

- Contratos da execução dos action points ficam em `action-point-execution.ts`: etapas (`atribuido`, `em_implementacao`, `bloqueado`, `concluido`; a ausência de atribuição é "Sem responsável" na interface), cadências, responsável do Slack, atribuição, evento de histórico e o input do `PATCH` (`assigneeUserId: null` remove o responsável).

- `last_edited_by_user_id` registra o ator autenticado ao criar/salvar rascunho de ativo. A leitura mostra `lastEditedBy` da versão publicada, resolvido pelo perfil da conta, em Editado por na barra de metadados. Histórico sem registro fica Não registrado; criador, especialista e publicador não são usados para inferir a última edição.

- `organization_asset_navigation` persiste ordem e ícones por empresa com RLS e grants somente service_role. `asset-navigation` define payload estrito e catálogo fechado; layout lê pela empresa da sessão, PUT /api/settings/asset-navigation exige dono cliente e ignora qualquer tentativa de escolher organização no payload. Sem localStorage nem modificação de documentos/categorias.

- Os contratos usam o catálogo Lucide completo para validar preferências salvas e o valor `previous` na troca de ícone. O filtro `boardIconNames` vale apenas na interface. Ver `src/lib/asset-navigation-icons.ts`.


- management-asset-update.ts define payload estrito do cliente: expectedVersionId UUID, título de 1–200 caracteres, resumo de 1–2000 e RichTextDocument validado. Empresa, ator e permissões nunca vêm do payload.

- customerAssetBulkUpdateSchema aceita 1–1.000 UUIDs únicos e changes estrito com type e/ou categoryKey. Categoria é chave da pasta já listada, resolvida no servidor; empresa e ator não são aceitos.

- assetNavigationPreferencesSchema inclui categories opcional para compatibilidade, com chave estável e título de até 80 caracteres. assetNavigationWriteSchema aceita somente order/icons, impedindo sobrescrever registro de categorias via PUT. assetCategoryInputSchema valida title e key opcional; POST cria, PATCH exige chave.

- deleteAssetCategoryInputSchema recebe key e no máximo um de destinationKey/newTitle. Ausência de destino é permitida no contrato só para categoria vazia; banco reconta e exige destino se houver documentos. Registro categories aceita deleted opcional para suprimir os quatro padrões excluídos (até 100 categorias ativas + quatro supressões).

- Prazo de resposta é obrigatório ao criar/configurar pesquisas. Contratos de escrita recusam ausência/null e a ativação revalida o prazo persistido, inclusive para rascunhos antigos. Leituras preservam compatibilidade com pesquisas antigas sem prazo.
- O input de criação/edição de pesquisa não recebe `leaderIds`; a associação de lideranças é derivada no servidor pela organização autenticada.


O catálogo administrativo de ações exige dimensionId (enum das seis dimensões); dimension permanece somente como rótulo. A conciliação com relatórios nunca compara nomes visíveis.


DiagnosticActionPoint aceita título opcional da ação publicada, preservado no PDF junto à descrição; planos históricos sem título continuam compatíveis.


A13: submissão anônima exige `submissionId` UUID aleatório por tentativa/link e exatamente o conjunto de perguntas. O identificador não representa a pessoa e não aceita nome, e-mail, conta, IP ou fingerprint no payload.


A11: companySpecialistInputSchema é estrito, aceita somente specialistId e expectedUpdatedAt (ambos anuláveis). Empresa/ator vêm de rota/sessão. companyOperationsSchema descreve atribuição versionada e histórico real por diagnóstico, com indicação de base para análise.

`leadCompanySchema.users` contém os nomes e e-mails das contas `cliente` vinculadas à organização; a lista padrão é vazia para registros sem conta.

A12: os quatro tipos (SOP, Playbook, Governança e RACI) são editáveis. `updateManagementAssetInputSchema` exige `expectedRevision` com timestamps brutos do ativo/rascunho e ID do rascunho, sem normalização que perca precisão. O contrato de publicação aceita rascunho diretamente; periodicidade e revisão de validade não fazem parte da superfície dos ativos.

`quickCreateManagementAssetInputSchema` aceita somente empresa, tipo e categoria escolhidos antes do editor. O contrato completo de criação permanece para integrações e avaliações existentes.

A03: `asset-adherence.ts` define acordos imutáveis versionados, regra periódica/por evento, oportunidades explícitas e fatos separados de leitura, relato, revisão de evidência, exceção e resultado. Revisões referenciam o relato/solicitação específico; nenhum desses tipos representa nota estimada de impacto.

A04: admin-adherence.ts define união estrita salvar/transferir/situacao, revisões esperadas, tentativas UUID, motivo, expectativa e indicador de sucesso. Organização, ator, workspace, nome e foto nunca são aceitos do navegador. A leitura do cliente recebe somente os acordos da seleção publicada, sem write_payload ou credenciais.

A15: slack-delivery.ts valida pergunta limitada (workspace/pessoa/canal/timestamps/kind), resposta e reserva. Payload não contém token ou organização escolhida pelo chamador; organização é derivada da instalação ativa no banco.

A09: slack-identity define status próprio (conexão disponível, vínculo confirmado, workspace e horário). Não concede acesso ao painel nem carrega tokens ou código de outro usuário.

A05: routine-contacts define política estrita com versão/tentativa, setores, dias, janela/fuso e limites, além de ocorrência com origem HTTPS, identificador estável e horários locais. Ativação exige público. Ordem de setores/dias é normalizada sem alterar o escopo. SlackDeliveryJob distingue pergunta recebida de contato de rotina; resposta de rotina pode carregar somente o DM resolvido pelo servidor.


A06: routine-replies tipa operações, contexto, proposta e registros autorizados. Fato manual exige conta; fato Slack exige origem e evento/workspace/pessoa com ator do app nulo. Leitura, relato, bloqueio, solicitação de exceção e progresso permanecem distintos.


A07: routine-supervision define decisão estrita (evidência, exceção, orientação ou prazo de retorno), revisão esperada, motivo e tentativa UUID. Contrato de registro do cliente inclui decisões humanas. Contato distingue inicial/lembrete; o lembrete não cria outra oportunidade.


A14: password-recovery.ts define payloads estritos sem ator/empresa, senha de 12–128 caracteres, confirmação e senha atual para troca autenticada. Recuperação recebe somente e-mail; conclusão exige token e nova senha. Não registra plaintext em auditoria.


A17: agent-operations valida evento idempotente, revisão esperada, status, responsável global, justificativa, evidência HTTPS e prazo. Resolver exige responsável/evidência. assistant-history descreve página própria e cursor estrito, sem campos de identidade/empresa editáveis.


A10: routine-results exige três camadas únicas, contagem e score coerentes (zero respostas implica score nulo). Não há valor padrão, confiança ou estimativa gerada por estes contratos. Captura aceita somente ruleId.

`company-deletion.ts` valida exclusão administrativa: 1–100 IDs company_UUID únicos, confirmação literal EXCLUIR e nenhum campo extra. Resultado contém IDs efetivamente excluídos e contagens de contas removidas/preservadas.

routine-directory.ts define RoutineDirectoryUser, o DTO mínimo exibido no editor administrativo de rotinas (ID, nome, foto e cargo opcional). Não importa o adaptador Slack; continua estruturalmente compatível com sua resposta.

# Arquivos enviados

`customer-documents.ts` define o DTO de metadados usado pelo produto e pela demo. O DTO nunca inclui o caminho privado do bucket nem o conteúdo do arquivo.
# Action points manuais

`admin-company-action-points.ts` valida os campos do formulário administrativo e o token de concorrência. O identificador da empresa e o ator nunca vêm do payload.
Para recorrência, o contrato exige dias únicos da semana, horário `HH:mm` e data inicial. A API recusa programação incompleta e pontos pontuais com programação.
O DTO administrativo inclui o último ciclo de teste e propostas/relatos de todos os ciclos; a confirmação do líder é campo separado. A classificação `executado_relato` não representa conclusão verificada.


`admin-company-action-points.ts` exige dias únicos, horário `HH:mm` em intervalos de cinco minutos e data inicial para recorrências; pontos pontuais não aceitam programação.

`companyLogoSchema` aceita raster base64 JPEG, PNG ou WebP de até 1.000.000 caracteres e nulo. `logoUrl` opcional em perfil empresarial e `updateProfileCommercialInputSchema` mantém compatibilidade com clientes e estados anteriores; nulo remove e omissão preserva.

## Nomenclaturas

nomenclature.ts valida chaves, campos por tipo, blocos ordenados e valores. evaluateName é determinístico, sem reserva de números. activeRule filtra regras na criação. withNamingDefaults ativa vsl e creative somente na ausência de configuração. evaluateWorkName usa a oferta quando falta sigla e omite o produto ausente com um separador. Preserve a validação dos demais blocos, a prioridade dos vínculos e as escolhas explícitas.


## Participantes de esteiras

`pipeline-membership.ts` valida o mapa de identidade para papel `member` ou `leader`. Ausência da identidade indica pessoa fora da esteira. A demo limita a seleção ao diretório fictício; o produto precisará validar empresa, esteira, identidade e autorização server-side.

## Squads

squads.ts valida IDs únicos, uma posição por pessoa, chapter da mesma tribo e guildas de pessoas alocadas. placePerson preserva guildas nas mudanças de posição e limpa vínculos ao retirar.

Posições e dimensões de tribo são opcionais para compatibilidade. layoutSquads preenche ausências e shiftGroup preserva os vínculos durante o arraste.

Somente tribos e squads guardam posição. setChapterMembers aplica a seleção do chapter sem alterar squad ou guildas. Zod ignora coordenadas antigas dos grupos transversais.

`organizational-memory.ts` valida reuniões fictícias da demo. A data é ISO e a duração usa minutos inteiros positivos. Transcrição nula indica processamento. Gravações locais exigem UUID, permitem participantes vazios e usam excerpt para o texto integral, sem decisão. recordingType, audioLimit e transcriptionSchema validam o fluxo local.

## Mapa de processos

process-map.ts valida mapas e etapas ordenadas. assessStage prioriza autorização negativa ou ação física sobre respostas pendentes. A classificação é derivada.

Descrição, transcrição, trecho, proposta, volume e tempos são opcionais. interviewStages interpreta falas guiadas. processImpact compara apenas etapas com dados suficientes, em minutos mensais, preservando trabalho humano e diferenças negativas.

## Rateio administrativo

administrative-cost.ts valida a competência e a estrutura coletiva mensal da demo com objetos estritos. Apenas totalCents e capacityHours entram em cada mês. Não aceitar salários ou tarifas pessoais.

activeRule resolve operational pela regra mother. taskNamingRequirements deriva os vínculos obrigatórios dos blocos da tarefa operacional e mantém oferta e responsável obrigatórios para levas e VSL.

google-meet.ts valida ações, conta verificada, concessão OAuth, eventos, salas, conferências, falas, participantes, notas e textos importados.

demo-meta.ts valida perfis, permissões e publicações simuladas de DemoState.metaAds. Não armazene credenciais.

meta-ads.ts contém contratos da Graph API e das ações connect e disconnect da área autenticada, separados de demo-meta.ts.

local-agents.ts valida nome e função obrigatórios e UUIDs únicos no catálogo de agentes local.

Em `local-agents.ts`, demoAgentThreads admite apenas as chaves de demoSpecialist e até 50 trocas por função. demoExchange valida UUID, data ISO, pergunta de até 2.000 caracteres, resposta de até 4.000 e referências locais opcionais. Mantenha esse contrato fora das operações da empresa.

Em local-agents.ts, demoAgents estende o perfil apenas para o navegador da demo com templateId opcional e único por modelo. Preserve os perfis anteriores sem essa chave. localAgents, agentSnapshot e agentRequest continuam recusando templateId no painel e na importação da empresa.

metaAdsPage valida status e insights por anúncio. Preserve a ausência de valor de compra.

localMetaQuery e localMetaResult definem conta opcional e resposta de leitura local da Meta. A projeção exclui credenciais e informações de portfólio desnecessárias.

meta-ads.ts inclui ações OAuth locais, métricas opcionais sem veiculação, metaDestinations, metaTestAd por modo de envio, metaImage e metaCreated. O cliente não escolhe o status de criação.

work-pipelines.ts restringe participantes a UUIDs de contas, reutiliza pipelineMemberRoleSchema e separa criação, substituição versionada e preferências pessoais. Etapas têm ID único e ordem de array.

demo-evolution.ts define referências por processo, escolhas humanas, versões de resumo e plano com validade ISO. A referência disponível exige fonte e amostra positiva.

work-items.ts distingue produto, oferta e tarefa. A criação define o pai e as edições exigem versão. mapWorkItem converte registros e snapshots para camelCase.

work-comments.ts exige texto de até 5.000 caracteres, versão para editar ou apagar e ID do comentário pai opcional na criação. Autoria e horários vêm do banco.

work-attachments.ts separa metadados da resposta binária interna. IDs UUID, nome de até 180 caracteres sem caminhos, PDF/PNG/JPEG/WebP/TXT e limite de 4 MiB.

Em work-pipelines, properties define campos por UUID. Em work-items representa valores compartilhados por item e versão. Ausência no comando mantém os valores.

Em work-items, send e return são lotes homogêneos. transfer é metadado atual fora do snapshot histórico e o detalhe inclui as transições do par.

work-generation usa evaluateName e activeRule para os nomes de criação e compõe até 500 peças por brief. workNaming usa rulesSchema e a versão da empresa.

acquisition-beta valida foco e período da campanha do Beta e ordena os campos sem duplicação.

method-catalog restringe modelo a título, categoria, formato e RichTextDocument. Revisão de escrita e número de publicação são distintos.

## Processos autenticados

SavedProcesses usa GET/POST /api/operations/processes e process-workspace com a RPC process_workspace (20261223200000). Restrito ao dono por empresa e usuário. Preserve a origem da fala, a confirmação humana, a revisão otimista e o histórico individual. Testes process-workspace usam dados fictícios. Ver mintlify/implementacao-mapa-de-processos.mdx.

## Intervenções editoriais

Processos compartilha somente a proposta e a referência autorizadas com os IDs de empresa e diagnóstico. GET/POST /api/admin/methods/drafts exigem superadmin. A RPC editorial_generation gera um ativo por intervenção com modelo publicado, registra esforço e arquiva rejeições. Preserve a publicação individual no editor. Ver mintlify/api-metodologia.mdx.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

## Relatório gerencial

/operacoes/relatorio usa GET e PUT /api/operations/digest. management_digest restringe o corte individual ao dono. Separar fatos, relatos confirmados e hipóteses sem expor conversas. Ver mintlify/relatorios.mdx e testes project-contacts.

## Custos por competência

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

work-overview valida competência, capacidade e eventos sem snapshots. work-pipelines valida capa e abas privadas. work-items aceita ad e hook somente em conjunto na criação de criativo com oferta.

company-evolution valida medições, decisões, autorização e orçamento por etapa. work-overview também expõe portfolioQuery e portfolioSchema para o histórico por oferta.

work-comments.ts valida os comandos de checklist por versão e reações por código Unicode e estado ativo. A autoria vem da sessão.

squadSnapshot vincula o quadro à revisão lida no servidor. A demo conserva o contrato squadBoardSchema.

editingMode da configuração de Copywriting aceita batch ou individual. A soma do primeiro anúncio com o número de bodies menos um respeita o limite de 999999900.

work-pipelines.ts valida sharing por UUID e os filtros pessoais offer, priority, colorColumns, collapsedStages, columnOrder e direction. A ordenação aceita UUID de campo. work-items.ts aceita lotes homogêneos adStatus para teste da edição. mapWorkItem preserva o status no histórico e converte completed_at na leitura atual. Versões anteriores sem esses campos continuam legíveis. O prefixo [Decisão] seguido de espaço no corpo de create é reservado ao registro imutável em oferta.

work-items.ts valida schedule com startOn, startTime e dueTime junto de deadline em meias horas locais. Não converta para UTC. mapWorkItem conserva schedule nos eventos. work-pipelines.ts aceita ordenação por startOn.

workCommandsSchema aceita link e unlink individuais com targetId diferente da origem. dbWorkItemsSchema aceita related_task_ids e link_history opcionais por compatibilidade. mapWorkItem associa relation somente ao evento da versão indicada.

pipelineCommandSchema admite duplicate e delete com id e version. workCommandsSchema exige pipelineId também. duplicate continua individual. delete e adStatus aceitam de 1 a 100 IDs distintos, sempre em lote de ação única. adStatus também resolve a etapa correspondente em Tráfego quando o item está apto. Os recibos de cópia identificam o novo registro. Os de exclusão identificam o registro removido.

pipelineCommandSchema valida a ação icon com previous e value anuláveis, nome do catálogo Lucide e cor fechada. pipelineWorkspaceSchema omite sidebarIcon no padrão.

workCommandsSchema aceita brief.newOffer em alternativa a offerId e sourceId opcional. previewInlineOffer e composeWork resolvem oferta acessível única pelo nome final ou produzem offerDraft interno. mapWorkItem expõe creativeBrief sem incorporar IDs de referência ao histórico.

workCommandsSchema permite namingValues na criação de mother e operational de raiz com oferta, VSL, leva com brief ou creative com parentId. Apenas o último caso admite batch auxiliar positivo de até nove dígitos. linkedTaskValues é compartilhado com a prévia. Subtarefas operational mantêm o título digitado. composeWork prioriza registros disponíveis e usa os valores auxiliares para gerar títulos. A RPC decide o destino final de offerDraft.

Em work-pipelines.ts, groupBy aceita as cinco chaves de sistema e um UUID de propriedade em preferences e tabs[].filters. A interface resolve apenas Tags e Categoria e ignora IDs que deixaram de existir.

workCommandsSchema aceita position somente isolado e com referência diferente do próprio ID. pipelineWorkspaceSchema admite taskOrders opcional por aba no retorno com itens. As preferências de entrada não aceitam esse mapa.

pipelineCommandSchema aceita removeStage com id, version e stageId. stageOrder e stageColors são filtros opcionais. retiredStages é somente de leitura e só chega ao dono. A restauração usa update.

work-pipelines.ts valida colors como até 50 pares de opção existente e cor da paleta, sem opção repetida. editOption exige a versão da esteira e o nome atual. label e color são ambos nulos apenas na exclusão. Omitir colors preserva os rótulos mantidos. Valores das tarefas continuam strings e os snapshots antigos conservam o nome original.

work-pipelines aceita file com options vazio. fieldFiles opcional no workspace contém metadados com itemId e fieldId. work-attachments valida attachmentQuery, fieldWrite e até 100 targets distintos com expected de até 30 IDs por tarefa. O campo Arquivo é independente das propriedades de texto do item.

work-pipelines aceita adPreferences com versão inicial zero e adView opcional com versão positiva. Ordenação por chegada, URL e métricas de mídia é exclusiva das preferências da fila. metaBoardQuery restringe a consulta a conta numérica opcional. localMetaResult projeta apenas contas e linhas de leitura. metaAction diferencia o retorno do painel autenticado com connect-board e disconnect-board.

work-pipelines valida até 500 collapsedGroups distintos com até 150 caracteres cada. archivedPreferences aceita filtros sem abas aninhadas. Campos de ordenação de mídia continuam exclusivos de adPreferences, inclusive no arquivo.

work-pipelines.ts separa appearance da visão pessoal. Valide um campo por alteração, versão inicial zero na escrita e versão positiva em coverQuerySchema. O marcador image representa o JPEG compartilhado nas leituras.

Em company-evolution, evolutionSources limita os dados da página. planSteps define proposta e custo. Grant admite 5, 300 e 900 segundos e deny pausa o plano.

management-digest.ts valida a consulta de acesso, comandos e respostas da simulação. Preserve a separação entre tarefas concluídas e relatos confirmados. releaseAnswer só consulta registros da versão lida.

evolutionWrite separa publishGuide dos comandos que geram revisões. evolutionData exige guideSimulatedAt, nulo ou data ISO.

importedTranscript aceita participants como lista de nomes com padrão vazio para importações anteriores.

local-agents.ts valida preferências anteriores com legacyAgentSettings e listas locais com agentRoutines. O modelo local não integra o contrato HTTP projectCommand.

pipelineCommandSchema e pipelineWorkspaceSchema permitem category e tags com options vazio. Somente opções cadastradas podem ser atribuídas ao item. O valor de categoria em um item continua limitado a uma opção cadastrada.

A criação de mother exige responsável e exatamente uma oferta, por offerId ou newOffer na raiz. O segundo caso é individual. initialOfferProperties respeita o limite de 40 valores e prioriza tarefas mãe. O mapa explícito substitui as sugestões inclusive quando vazio.

initiative-projects.ts separa projectQuery, projectCommand e projectResponse. Exija confirmação literal na importação, critérios únicos e versão nas alterações.

Em demo-meta.ts os campos material, uncertain e failures são opcionais para compatibilidade. Guarde só metadados de arquivos e referências de links. Falhas anteriores à criação não contam como anúncio.

remoteActive representa a origem simulada do anúncio. Enquanto uncertain estiver presente e verdadeiro, só permita a conferência. history conserva resultado, autor e instante. Todos são opcionais para ler dados antigos.

Em demo-evolution, decisions[].approval registra UUID, empresa, medição, versão e etapa simulada. Decisões antigas sem o vínculo seguem legíveis e exigem nova aprovação para preparar propostas.

Em demo-evolution, reports[].status admite Incerto entre Na fila e Entregue. Nunca reenfileirar implicitamente.

O receipt opcional de plan em demo-evolution só representa a tentativa de envio simulada. A ação mantém o contexto da autorização. confirmed não atesta entrega real.

Em local-agents, o catálogo local aceita perfis antigos com active verdadeiro e revision zero por padrão. O UUID liga o perfil às rotinas. O estado do perfil é independente de cada rotina e não concede permissões.

Em local-agents.ts, agentSnapshot valida o catálogo compartilhado e agentRequest combina revisão com create, edit, routine ou import. builtIns e defaults mantêm a identidade e a rotina inicial dos dois gestores. A importação exige confirmação literal.

projectCommand aceita repeat com identificação e revisão da rotina, exceções ISO distintas e permissões explícitas. stop recebe o UUID da série. projectSettings distingue série e avulso. Ver implementacao-agentes-operacionais.

Em nextEntry, confira o orçamento em grant e execute com o mesmo custo da etapa atual. Uma recusa não altera o histórico. Preserve a checagem de validade e autoria ao executar.

O UUID opcional plan.revision identifica uma transição do objetivo em demo-evolution. A ausência é compatível com a primeira abertura e os planos legados. A versão de uma autorização não pode ser usada após trocar o contexto. O contrato autenticado de Evolução é independente.

company-evolution.ts define evolutionScopeHeader e evolutionScope para o identificador opaco da conta e empresa. A revisão continua obrigatória no corpo de escrita.

Em evolutionWrite, edit aceita offer opcional. nextEntry preserva spent e o estado, invalida expires e reinicia step somente se a oferta mudou. Continua recusando limite abaixo do consumo.

Em demo-evolution, referências aceitam author e revision opcionais para ler históricos antigos. Novos ajustes recebem o nome do perfil fictício e um UUID por escrita. Nunca atribua um registro antigo ao perfil atual.

Em demo-evolution, decisions[].record é opcional para manter decisões antigas. Grava revision, author e evidence da decisão fictícia. Para aprovação, use o mesmo UUID em approval.decisionId. Avançar a etapa não altera record.

Em demo-evolution, accessRevision é um UUID opcional renovado ao revogar ou restaurar acesso da gestora. Resumos anteriores sem revisão continuam legíveis. A permissão de leitura é independente do acesso do plano em Aprovações.

Em profile.ts, profileScopeSchema valida X-Profile-Scope como 64 caracteres hexadecimais minúsculos. profileWriteHeaders monta os cabeçalhos dos formulários. O valor só é omitido na apresentação local, que não chama a API. personalProfileSavedSchema exige confirmação profilePersisted true e os dados pessoais validados.

campaignWriteSchema em admin.ts exige nome e origem preenchidos, slug normalizada, caminho público correspondente e campos de IDs distintos. updatedAt identifica a versão lida para PUT. O contrato de leitura de campanhas anteriores permanece separado.

manualFollowupInputSchema exige o UUID da rotina, revisão ISO com fuso e ID do último ciclo ou null. Preserve a precisão de updatedAt do GET.

ai-catalog.ts compartilha os campos do catálogo com a demo. catalogSchema exige UUIDs, IDs únicos e etapas associadas a modelos disponíveis no painel. connectionVersions cobre os três provedores globais.

routine-contacts.ts valida o recibo de revisão, a política pública sem expectedRevision e a resposta de leitura. enabledAt acompanha enabled.

assetAnswerFeedbackInputSchema é estrito. auditId deve ser UUID. Não aceitar campos de identidade ou canal no voto da interface.

evolutionGuides discrimina pela situação editorial. Só Publicado aceita publication com documento e versão. A lista mensal de evolutionSources inclui o ID do ativo para não repetir o guia.

Em demo-evolution, evolutionSelection valida processo e meses da URL. O campo opcional month de cada referência usa costMonthSchema. Leituras de registros sem month correspondem a outubro de 2026.

Em initiative-projects.ts, projectSessionConflict identifica o 409 de troca de sessão com code igual a session_changed e message. Um conflito de versão não leva esse código.

local-agents.ts compartilha agentSessionConflict e a resposta agentSessionChanged entre o catálogo e os contatos. O código session_changed distingue troca de identidade de um conflito de revisão.

slackDirectConversationSchema valida a resposta completa de conversations.open com return_im. O adaptador compara channel.user com o destinatário solicitado. O ID da DM usa a mesma regra de slackReplySchema.

Em metaPublicationSchema da demo, offerId é o ID da oferta na publicação, nulo quando não há oferta e ausente apenas em registros legados. Preserve a compatibilidade ao ler o armazenamento local.


agent-operations.ts define pilotCapabilities, pilotChange e projectPilot. O cliente envia revisão e flags distintas. A rota determina a camada que pode alterar.

Em project-contacts.ts, readinessQuery e projectReadiness são públicos no painel. privateReadiness descreve dados internos da RPC, inclusive os identificadores Slack que não devem ser repassados.

Em agent-operations, projectInquiry só aceita referências e versões para inspect e simulate. projectReceipt discrimina leitura, gestão de contatos e resposta verificada. Nunca aceite identidade ou alçada do cliente.

project-work separa seleção estrita, fontes privadas e resposta discriminada por found, clarify ou unavailable. Compromisso de projeto e prazo de tarefa permanecem distintos.

project-intent valida a mensagem, o par intenção e ferramenta, o plano calculado pelo servidor e a reserva ou resultado da classificação. Rejeite IDs, autoridade e quantidades propostos pelo provedor.

project-guidance distingue inclusão, alteração e retirada explícitas. Escopo imutável por regra, valores estruturados, validade e eventos versionados. A revisão da atribuição é o conjunto ordenado de eventos aplicáveis.

project-conversation separa perguntas, abertura por ID, continuidade e remoção. O navegador não fornece versões históricas nem identidade. A resposta técnica do banco contém previous apenas para a comparação interna.

`project-distribution.ts` valida plano, indisponibilidade, atribuição e resultado. Não permita que o solicitante informe pontuação, vínculo ou decisão calculada.

`conversationView` aplica `resolvedProjectWork` a uma conversa autorizada. `conversationReply` valida a situação da tentativa. A interface recupera respostas gravadas sem transcrição do texto privado.

`workCommandsSchema` admite séries da mesma oferta e esteira com responsável e critérios. Na forma sem números, os valores provisórios no brief nunca são a reserva. `batchPositions` valida a posição, numeração, decisão e recibos de cada leva.

`project-order.ts` valida preparação privada, recibo público, identificação do remetente e estados independentes de execução e entrega. A interpretação inclui versão da oferta para permitir gravação. `conversationView` admite o recibo mais recente.

`projectPortfolioSources` identifica a oferta em cada tarefa autorizada. `projectPortfolio` separa a leitura por oferta. O destino futuro `orderReportTarget` é uma referência de decisão e versão, sem valor de protocolo.

`project-today.ts` separa leitura autorizada, campos alterados e confirmação das versões vistas. `todayVisit` recusa IDs duplicados e campos de autoria.

`project-preferences.ts` usa dias ISO e horários HH:mm. Expediente exige início anterior ao fim. Silêncio admite virada de dia e null. Informes curtos não recebem horário.

`project-team.ts` valida tarefas únicas, revisão da tarefa e da esteira, UUID do pedido e evidência HTTPS em `deliver`. A consulta não expõe outros responsáveis.

`slack-delivery.ts` distingue o job interno `aviso`, o contexto de envio e a referência da inspeção. Não aceite aviso como pergunta de entrada.

`project-bell.ts` restringe o cursor, o id para leitura e os grupos recebidos. Não aceite ação decisória, destinatário nem URL externa.

`personalReportQuery` aceita só o id opcional. `personalReports` rejeita períodos duplicados, seleção inexistente e repetição de tarefas por recorte. A tarefa pode aparecer uma vez em cada período comparado.

`project-decisions.ts` separa proposta, resposta e recibo. A resposta identifica solicitação, revisão e versão da tarefa. O canal e a credencial do worker ficam fora do corpo HTTP. `project-bell` também aceita pedido de decisão e desfecho.

`project-delegation.ts` valida períodos locais por minuto e recibos com fuso. `personalDecisions` separa `delegation`, `canOpen`, destinatário e autor efetivo. O contrato de saída do Slack admite o tipo `decision`.

`decision-alerts.ts` valida o vínculo autorizado, referência opaca compartilhada com `noticeContext`, tentativa e confirmação do provedor. Nenhum dado de contato é aceito pelo HTTP do consumidor.

`slackOrderInput` valida ator, texto, lista de esteiras compartilhadas ou nulo em DM e contexto opcional de decisão com versão e revisão. O resultado vem do banco sob lease.

`slackQuestionSchema` inclui `ambient` para declarações em canal autorizado. `project-slack-progress.ts` separa a declaração em primeira pessoa de uma pergunta posterior e resolve as referências contra as tarefas elegíveis. `progressContext` valida as opções privadas e os estados da RPC.

A entrega de copy em `project-team` separa `review` de `deliver` e valida o endereço privado da própria tarefa antes de extrair o UUID. `project-decisions` discrimina prioridade e arquivo de copy por ação. Preserve `round` do material separado de `version` da tarefa.

DIR-51 · `project-workday.ts` valida resumo privado, lacunas do fechamento, contadores e ocorrências sem texto livre. `expediente` só entra pela fila interna.

DIR-52 · `project-deadlines.ts` separa simular e enviar. `deadlineBasis` também valida a evidência das decisões. `project-team.ts` e `project-bell.ts` projetam a última proposta e o aviso de dependência.

DIR-53 · `project-process.ts` identifica a pergunta e valida a fonte citada ou a lista de versões autorizadas. `slack-delivery.ts` admite o marcador interno `process` na resposta preparada.

DIR-54 · `project-absence.ts` distingue mensagem comum, ausência sem data e período normalizado. `project-decisions.ts` exige indicação e evidência próprias para `substitute`.

DIR-55 · `project-mediation.ts` restringe os recursos, a ordem explícita e o voto na conversa. `slack-delivery.ts` valida o destino e ambas as menções. `project-decisions.ts` acrescenta a evidência das duas opções e a escolha.

DIR-56 · `project-capacity.ts` identifica declarações, valida fatos, amostra e período. `project-decisions.ts` separa confirmação de disponibilidade e leitura de sobrecarga. `slack-delivery.ts` aceita o aviso privado.

DIR-57 · `project-team.ts` valida o anexo da edição, estado coerente, devolução e conclusão. `project-decisions.ts` distingue entrega de decisão e permite `retryEdit` sem escolher editor nem destino.

`project-activity.ts` limita os filtros, a origem, os tipos e os resultados aceitos na lista. Nunca inclua textos de DMs ou fatos pessoais livres.

`project-guidance.ts` restringe linguagem a concise, formal, rodada e lote. Não aceite instruções livres, motores ou ferramentas no contrato de linguagem.

`project-quality.ts` restringe referência, motivo e recibo público. O vocabulário de DM é separado do classificador.

`project-support.ts` distingue resumo, detalhe administrativo e os três comandos com vínculo ao evento anterior. A autoria vem da sessão.

`moveProgress` exige o protocolo e os dois pares tarefa e versão. `correctionState` distingue prévia, mudança posterior e ajuste concluído. Os comandos de DM usam as mesmas referências.

`project-conversation.ts` separa recoveryQuery, recoveryStatus e recoveryAllowed. A ação resume contém somente a referência do pedido original.

`slack-delivery-page.ts` define monitorQuery, monitorChange e monitorSnapshot. A interrupção administrativa aparece como interrupted no contrato de disponibilidade das esteiras.

pipelineWorkspaceSchema aceita creativeOverrides opcional na leitura com itens. Cada UUID de peça aponta para uma lista de UUIDs de campo ou owner. Preserve a compatibilidade com o retorno anterior sem o mapa.

workCommandsSchema aceita confirmDecisions opcional, exclusivamente true no comando delete de tarefa. A omissão preserva a proteção antiga.

workCommandsSchema admite manualTitle true somente para criação creative com parentId, sem ad, hook ou namingValues. composeWork exige mãe creative_batch, conserva o título e remove manualTitle antes da escrita. A geração automática continua usando a regra publicada.
