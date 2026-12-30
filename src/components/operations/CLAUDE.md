# Operações compartilhadas

A rota autenticada de Esteiras foi removida. WorkWorkspace e suas convenções de quadro abaixo são referência histórica. Hoje, Analytics, fila, notificações e agentes preservam informações autorizadas sem links para esses quadros.

WorkList e WorkKanban recebem os mesmos itens. A Lista usa seleção externa e barra ancorada. O Kanban reutiliza o CSS visual da apresentação sem importar seu store. O painel permite movimentação por teclado. PipelineEditor separa papéis e etapas da visualização individual. ItemEditor preserva a versão lida e oferece recarga em conflito. Conversation mantém respostas no tópico original e identifica a autoria pelo ID da sessão.

Attachments mostra anexos no detalhe e baixa sob demanda, descartando a URL temporária. Remoção exige confirmação. BulkEdit aplica um campo por lote com as versões da lista. Na Lista, atualize os dados sem desmontar WorkList para permitir edições sucessivas. Preserve seleção parcial no cabeçalho, barra inline em subtarefas e foco em Cancelar ao excluir. Remova apenas tarefas selecionadas e seus dependentes conforme delete_work_tree. A etapa permanece visível. A oferta em lote exige tarefas sem pai e o banco verifica vínculos de filhas.

Definitions configura campos da esteira. PropertyInput atende ao detalhe e ao lote. Lista e Kanban usam os IDs em hiddenColumns da conta atual.

Transfer conserva o envio manual de criativos avulsos e outras levas e o histórico da transferência. A conclusão transfere VSL e peças de Copywriting no servidor. Ads prontos deriva das edições concluídas sem devolução. O histórico calcula permanência até a próxima etapa ou arquivamento, incluindo esperas.

ItemEditor envia brief na nova leva. O banco cria as peças junto da mãe. A sequência de anúncio e o número da leva são explícitos.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

## Relatório gerencial

/operacoes/relatorio usa GET e PUT /api/operations/digest. management_digest restringe o corte individual ao dono. Separar fatos, relatos confirmados e hipóteses sem expor conversas. Ver mintlify/relatorios.mdx e testes project-contacts.

## Custos por competência

Os três indicadores de `MonthMetric` usam o fundo de `Card` sem contorno ou sombra nos dois temas. A tabela de lançamentos mantém as divisórias entre linhas.

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

CostWorkspace compartilha o resumo, o calendário com PeriodPicker e as abas entre a demo e o painel. Mês novo abre em Custos, mês salvo em Rateio. Na demo, um mês salvo sem intervalos também abre em Custos para exibir os lançamentos de exemplo. O cabeçalho mantém Salvar mês. Durante consultas e gravações bloqueie navegação de mês, histórico, edição e confirmação, inclusive os campos de capacidade e motivo. Somente a resposta válida troca a competência.

CostEntries edita custos, pacotes e intervalos em diálogos. Toda alteração atualiza apenas o rascunho. Valide com costSheet, sem gravar a capacidade provisória de validação. Productivity em cost-productivity.tsx agrupa medidas antes e agora. Calcule o resumo e a distribuição com monthlyCosts uma vez para a versão exibida. O histórico mantém o rascunho à parte e usa os vínculos registrados. Valide o envio com costWrite. Preserve o formulário em conflito e limpe os dados após recusa de acesso.


client.ts concentra transporte e erros. WorkPerformance usa overview e histórico de mudanças, com capacidade por mês da empresa e rateio exclusivo do dono. stages.ts mantém os nomes das etapas dos modelos. Workspace persiste abas e filtros por conta via preferences. Capa e descrição usam appearance por esteira. Nova abre ItemEditor. Criativo avulso aceita ad e hook em conjunto com a oferta.

Portfolio usa a tabela de Ofertas por padrão. Recebe só itens autorizados. O detalhe usa os gráficos comuns e decisões identificadas por prefixo na conversa. Template vazio é um rascunho sem ID até persistBoard. CompanyEvolution usa revisões da empresa e relatórios do dono. Não importar estado nem identidades da demo.

O carregamento pede pipelines?include=items. A célula de propriedade abre um popover. Cada participante ordena as colunas por arraste ou setas na própria aba. Ads prontos agrega a aba de arquivadas e inclui AdUrl. Links do cabeçalho usam Link com buttonVariants para preservar a semântica de navegação.

Conversation reúne checklist e comentários. O seletor de reações é carregado sob demanda e compartilhado com a demo. A resposta do servidor confirma cada ação. Atualizar conversa busca alterações de outras sessões.

O Panel de um item salvo compartilha o layout do painel da demo, com Conversation à direita e Checklist nos detalhes. Menção insere texto entre participantes da esteira. Subtasks usa WorkList dentro da mãe e volta pelo vínculo. A contagem considera apenas filhas ativas. As etapas nas subtarefas salvam diretamente. A busca, as arquivadas e Ads prontos podem exibir filhas fora da mãe. Criar esteira Vídeo é ação explícita do dono.

## Visualizações, anúncios e decisões

ListHead usa dnd-kit e as teclas Home, End e setas na Lista. A primeira coluna fica fixa. A ordenação e a posição são da aba pessoal. Em Ads prontos e nas subtarefas ficam no componente. Não propague preferências pessoais ao grupo ao recolher uma coluna. Na configuração, Definitions permite ao dono liberar um campo e ao destino adotá-lo pelo mesmo UUID.

WorkList consolida Tráfego e edições concluídas. Escolha pessoas e campos da esteira da linha. O status da edição usa adStatus, sem mudar stageId. Em Tráfego use a etapa real. Em lotes mistos use adStatus com títulos únicos comuns, interseção dos campos e das pessoas autorizadas. Ofereça também renomear, alterar prioridade, arquivar, restaurar e excluir com confirmação. O atalho Transfer passa pelo aviso de descarte do editor e requer acesso ao outro item.

Conversation mostra Decisão para dono ou líder da tarefa com oferta ativa acessível. Portfolio recarrega decisões depois de registrar na tarefa. changesSince calcula variação líquida nos históricos visíveis de Copywriting, Vídeo e Tráfego. Não atribua causalidade.

dates.tsx reutiliza o calendário puro da demo na lista, editor e lote. itemDates mantém 18:00 para prazos anteriores. dateFields separa deadline de schedule. O cartão e o histórico usam os mesmos formatadores. O cabeçalho Datas preserva a escolha de início ou prazo.

RelatedTasks vincula e desvincula pela tarefa aberta sem remontar o formulário. changeRelation e a edição automática de tarefas ativas compartilham updateDetail. Confira o recibo com a releitura do detalhe e atualize o quadro sem remontar o painel. Mantenha o título multilinha e normalize quebras coladas para espaços. Ao fechar, enfileire a gravação válida e suspenda novas tentativas automáticas em caso de erro. Preserve o envio explícito para criação, produtos e ofertas. Preserve o rascunho e a versão otimista. ItemEditor protege edições pendentes no beforeunload. Conversation reúne os eventos visíveis de tarefa, comentários e checklist em Atividade. Use o título atual da tarefa relacionada somente com referência autorizada.

TaskMenu atende Lista, subtarefas e Kanban. O gatilho do cartão é irmão do botão arrastável. A exclusão exige diálogo com foco inicial em Cancelar. A sidebar reserva renomear, duplicar e excluir esteira ao dono fora da prévia. Definitions duplica campo com UUID e nome independentes. Falhas 409 de exclusão podem indicar registros protegidos.

TaskDirectory indexa as linhas autorizadas. TaskMenu usa o modelo padrão de VSL apenas na correção explícita do título. ItemEditor sugere leva e primeiro anúncio pelos máximos visíveis da oferta, inclusive arquivados. Trocar a oferta descarta ajustes de sequência. A validação definitiva continua no servidor.

PipelineNavigation salva icon com o valor anterior ou null e publica o resultado sem mudar a rota. Só o dono fora de simulação edita o ícone da esteira salva. Barra recolhida preserva navegação. A renomeação salva com Enter ou blur e cancela com Esc. Copywriting usa `copywritingIcon` por padrão. Preserve `board.sidebarIcon` original em `previous`, mesmo quando `BoardIcon` substituir o símbolo na tela.

Em novas levas, ItemEditor recebe as regras da empresa, chama previewInlineOffer e oferece Modelagem para criativos ativos e originais. A referência só abre quando o detalhe autorizado ainda contém sourceId. O valor new do seletor vira offerId null com brief.newOffer.

previewTask combina as regras da empresa com os campos da oferta. VSL e criativos usam evaluateWorkName na prévia e na gravação. Aproveite a oferta como alternativa à sigla e omita o produto ausente. Não peça esses dados na tarefa. No Kanban, preserve shrink-0 no formulário e deixe a lista de cartões ceder espaço. Trocar a oferta limpa inputs. Nova oferta exige dono ou participação no portfólio Ofertas.

ItemEditor carrega WorkDescription por next/dynamic. Preserve o valor do editor durante a edição. Texto simples continua literal. Descrições formatadas usam symbach:description:v1: com documento Tiptap validado por Zod e pelo esquema do editor. Não injete HTML. Bloqueie gravações acima de 20 mil caracteres e mantenha a consulta das arquivadas.

TaskProperties e o Kanban compartilham StageMarker. No detalhe de Ads prontos use adStatus para Vídeo, stageId para Tráfego e chegada no fuso de Brasília. Lead time no painel e em Portfolio parte do início agendado. Sem início, não inclua a tarefa na média. Inclua início futuro com zero e preserve as contagens por pessoa.

FieldPicker atende à Lista e ao painel de tarefa salva. Não desative o controle com foco durante gravações no popover. Esc fecha apenas o seletor. AddField usa PropertyPicker para buscar, focar campos existentes e criar pelo tipo. Reutiliza availableFields para vincular definições autorizadas. FieldSettings edita os campos existentes. Só o dono altera o catálogo. Criar opção atualiza a esteira antes de editar o item. Criação de item e BulkEdit conservam PropertyInput e confirmação explícita.

WorkList agrupa pela definição de Tags ou Categoria da aba. Agrupe depois da ordenação. A seleção usa um Map por ID com o grupo da primeira marcação e conta apenas as linhas visíveis distintas. Preserve a âncora no seletor clicado ou no cabeçalho ao selecionar todos. Ads prontos conserva responsável, oferta e chegada na Lista e em BulkEdit.

O Kanban usa measureBoard e ColumnTaskList de demo/board-scroll.tsx. O arraste de coluna indica o lado de inserção de acordo com os índices na ordem das etapas. O arraste de tarefa destaca a coluna inteira. O dono altera a ordem compartilhada nas configurações. StageMenu e NewStage trabalham sobre a ordem canônica da equipe. stageOrder, stageColors e collapsedStages são pessoais por aba. Excluir usa removeStage com confirmação. Restaurar reinsere o ID em stages sem mover itens.

O Kanban sem sort usa taskOrders da aba ativa. CardTarget delimita antes e depois. Alt com as setas verticais move na coluna. positionCard envia apenas IDs, versão e lado e recarrega sem desmontar o quadro. Com sort ou destino vazio, a mudança de etapa continua via update.

QuickTask serve a capa e a coluna do Kanban. Use o identificador popupId nos seletores de criação para reconhecer o menu em portal. task-creation.ts compartilha prévia e origens com ItemEditor. Mais opções transporta TaskDraft. QuickTask fecha o formulário ao enviar e recupera o TaskDraft com o erro em caso de recusa. quickSave distingue recusa da gravação e falha de atualização depois do recibo. Ofertas mantém a criação própria.

OptionTag e palette usam os tokens de etiquetas da demo na Lista, no Kanban, no painel e nos controles. Para cor isolada, projete a mudança via previewOptionColor antes do PATCH. Só publique a prévia após conferir o ID de retorno. Preserve as versões das tarefas e descarte a projeção na falha. FieldPicker recebe editOption apenas para o dono em tarefa ativa, sem rascunho pendente no detalhe. O comando combina nome e cor. Se o nome selecionado mudar, recarregue o detalhe com a nova versão e reinicie o estado do formulário para impedir que a gravação automática reponha o nome antigo. A exclusão de opções em uso continua protegida na origem e nos destinos.

FileFields distribui metadados privados por item e definição. FilePicker atende à Lista e ao painel, FileLabels ao Kanban e BulkFiles à seleção. Arquivos exigem item salvo. Preserve o foco de Escolher arquivo durante o envio para Esc fechar apenas o seletor. Antes de replace confira a autoria e peça confirmação se já houver arquivos. Releia o workspace após a gravação. Não use properties do item para guardar bytes ou metadados.
orderedFields segue Tags, Pessoa, Categoria, URL e Arquivo no painel, sem mudar as colunas da Lista. FieldSharing é comum ao painel e à configuração. Todas as esteiras usa os destinos atuais até o limite de 100. Reenvie os demais grants do quadro ao alterar o compartilhamento pelo painel.

Ads prontos global usa ad-views.ts para projetar status de teste sem substituir stageId na tarefa. Não persista o quadro sintético. Envie adPreferences com a versão pessoal e use a origem real para abrir detalhes e editar campos. A lista mantém anúncios externos fora da seleção e das mutações. Ofereça LocalMetaPublish somente com conexão local, conta escolhida e uma única tarefa ativa. O caminho de leitura autenticada é /configuracoes/meta-ads.

A criação rápida por Enter e pelo botão segue o mesmo fluxo. Não abra automaticamente um novo rascunho. Kanban e Lista exibem a projeção de versão zero sem texto de gravação no item. Preserve o bloqueio de edição até obter o ID definitivo.

ViewControls grava cada alteração rápida em saveFilters. A visualização avançada conserva Aplicar. Limpar filtros preserva agrupamento e ordenação. WorkList grava collapsedGroups com prefixo do agrupamento e retira da seleção só IDs sem linha visível. Arquivadas usa archivedPreferences em Lista sem agrupar, independente da favorita. O Kanban usa direção decrescente para priorizar urgentes.

No cabeçalho, apenas o dono grava appearance. Use o valor pessoal legado somente enquanto o respectivo campo compartilhado estiver ausente. Ads prontos consolidado tem texto fixo. CardProperties reúne etiquetas, categorias, arquivos e links visíveis em um único flex-wrap antes dos avatares. Mantenha as âncoras e o menu fora do botão de abertura e arraste. A prévia usa links estáticos.

ViewControls abre BoardStatusPanel para abas de esteiras individuais. O painel e o menu da coluna usam StageColors, colorStage e toggleStage. A ordem exibida é pessoal. Restaurar usa insertStage nas etapas originais da equipe e changeStages do dono, sem reaproveitar a ordem da visualização.

Portfolio agrupa pelo ID da pessoa, soma atividade pelo status atual e usa o histórico para o lead time. Campos Pessoa acrescentam participantes sem aumentar a carga. A edição da capa conserva os limites autenticados de 200 e 20.000 caracteres. CommentText é comum à conversa e aos cartões das decisões. dailyStages em stages.ts preserva o período integral da oferta e limita a Visão geral a 14 dias.

CompanyEvolution conserva aba, processo e período na URL. A revisão mostra o histórico por indicador. A evidência é separada por problema. Aprovações usa planSteps e abre a busca de atas manualmente, sem envio.

Resumos conserva ManagementDigest e monta DigestRelease. A escolha do gestor vale também em MonthlyReader enquanto a página estiver montada. O relatório do dono permanece acessível com a simulação revogada.

Simular publicação do guia registra uma única simulação da empresa fora da Biblioteca. Identifique a falta de versão vinculada e use Simulação registrada mesmo para registros anteriores. Exiba a data do servidor. Em Resultados, os cenários Base zero e Dados ausentes são transitórios.

Consultar ata abre o documento de Memória em desenvolvimento para carregar a política de microfone.

ProjectContacts recebe modelos ativos de AgentSettings. Usar rotina copia o horário e a pergunta para um formulário por tarefa. A edição manual da hora substitui o instante sugerido. Avanço e sinalização exigem escolhas próprias.

Em Conversation, preserve o Composer principal ao abrir respostas e edições no Message da linha. Thread mantém respostas sob a raiz, usa os conectores da demo e separa decisões. Atualizar conversa conserva o rascunho e sinaliza edição divergente. Só o autor pode abrir o menu de uma mensagem comum.

Em Workspace, sharedThreads resolve a contraparte e as levas visíveis da transferência. A conversa e as menções de cada seção usam a tarefa e a esteira da própria seção. Ao responder, reagir, editar ou apagar, envie o ID original e substitua só a conversa correspondente. A atividade e o checklist continuam na tarefa aberta. Em AccessDenied descarte o painel e os dados carregados.

CopyRevision fica sob o título do ItemEditor. O motivo aceita 500 caracteres e exige confirmação explícita. Reenviar uma peça automática usa update para concluir a origem e propagar a descrição. O envio manual continua com send. waitingForCopy bloqueia a troca de etapa da edição em espera na Lista, no lote, no Kanban, no menu e no painel.

readRevision permanece no mesmo cartão. Durante a espera, consulte o detalhe a cada oito segundos apenas com o painel visível e sem edição pendente. Ignore respostas antigas após troca de item ou início de edição. Use o booleano de devolução para atualizar os campos. A criação do vínculo inicial não deve limpar a confirmação de salvamento. Preserve o rascunho da conversa.

ItemEditor repassa actorId para Subtasks. A preferência de colunas das subtarefas é local por participante e esteira, independente da visualização principal. Aplique hiddenColumns ao cabeçalho, às tarefas e à linha em criação sem limpar valores do rascunho.

Subtasks usa draftRow de WorkList com etapa inicial aberta, responsável, prioridade e datas. O + sempre abre o nome na linha. Para mães creative_batch, envie creative e manualTitle true, sem anúncio, hook ou complementos. Para as demais, envie operational. Em modo subtasks, use a grade compacta da demo com subtaskStyles, TaskOwner e TaskPriority em modo cell e WorkDates. TaskChip em iconOnly oculta o texto apenas no gatilho e mantém os nomes visíveis nas opções. Preserve as ações por toque, foco e hover e a confirmação de exclusão. A prévia usa linkedTaskValues e a regra ativa de criativo. O rascunho permanece em erro e recupera o foco após inclusão. A lista volta às ativas ao restaurar a última arquivada.

withTaskFields monta o catálogo inicial ao abrir Nova esteira, criar pela sidebar ou inicializar um modelo. persistBoard envia os IDs do rascunho. Em esteiras salvas, completar é uma ação explícita do dono e compara nomes normalizados antes de acrescentar apenas os ausentes. Produto é uma categoria independente do vínculo da oferta. Pode começar vazia nos dois editores de propriedades.

ItemEditor usa initialOfferProperties para sugerir tags e categorias na criação de mother. Trocar de oferta preserva somente as escolhas explícitas, inclusive campos limpos. O comando newOffer da mãe fica fora do brief. QuickForm só devolve o foco ao campo se nenhum outro seletor estiver aberto durante o fechamento. Operacional com parentId mantém o título livre.

ProjectContacts compartilha formulário avulso e recorrente com a demo. Repetir exige rotina ativa, revisão visível e ação explícita. As exceções são dias de Brasília. Suspender usa scheduleId, cancelar usa o contato avulso.

Em Workspace, alerta compatível com o quadro seleciona somente tarefas abertas na etapa correspondente ao statusId. Tráfego exclui operacionais. Limpar o alerta restaura a aba com seus filtros.

CompanyEvolution envia X-Evolution-Scope da página no GET e em todos os comandos via headers de request. Ao receber 403, limpe os dados e ofereça Recarregar. Nunca reaplique uma decisão após troca de conta.

Aprovações compartilha PlanOverview e ApprovalCenter com a demo. Use o orçamento inicial de cinco créditos, opções rápidas e valor personalizado. Salve o rascunho de oferta, destinatário e limite antes de permitir ou executar. Conte execuções desde o último início, pois a etapa pode voltar a zero na troca de oferta. O histórico de duas colunas expande os detalhes por revisão.

Em Linha de base use BaselineTable com o mês escolhido, revisão de empresa e medição original. Mostre autoria relativa por mine, sem inferir o nome de outro dono. Em 409 conserve o formulário e exiba o aviso. A sessão inválida continua limpando os dados.

GuideOverview recebe as intervenções do dono de todos os meses. Remova da lista mensal o ativo já apresentado pelo ID. Não derive estado editorial de guideSimulatedAt.

Passe o mês ao MonthlyReader. O título aparece no MonthlyHeader compartilhado mesmo sem gestor ou durante a verificação de acesso.

O Composer da resposta e da edição posiciona o cursor ao fim do texto no foco, como DemoDrTaskComments. Não altere o cursor do comentário principal. A menção inicial deve preceder a primeira tecla digitada sem precisar de End.

client.uploadAttachments valida o 201 com attachmentList para anexo geral e campo Arquivo. Em falha de rede, 5xx ou resposta inválida, oriente reabrir a tarefa. Preserve AccessDenied para 401/403 e o conflito do campo em 409. Não repita automaticamente uma gravação incerta.

O painel utiliza `task-comment-controls.tsx` também usado na demo. `workspace.tsx` distingue liderança de autorização para decidir sobre oferta ativa. `Conversation` fornece participantes da origem, iniciais, rascunho e versão do comentário. Preserve Atualizar conversa e o aviso de conflito. Só limpe o texto após confirmação. O @ é texto, sem entrega. Horários dos comentários e da atividade usam Brasília.

Na tarefa salva, ItemEditor usa TaskTitleButton e TaskTitleInput (200 caracteres) e mantém a versão local original ao cancelar. O botão continua exibindo o rascunho recusado pelo servidor. TaskProperties usa TaskChipSelect, TaskOfferPicker, WorkDates e os IDs autorizados. O editor de ícone da demo não é injetado. A descrição continua em TaskDescriptionEditor. Checklist é passado separadamente dos anexos para que as três ações de seção sejam exibidas na mesma linha. Preserve o modo de leitura e o histórico ao arquivar.

CostWorkspace usa request do AppRuntime para carregar e salvar. A apresentação muda a orientação do cabeçalho e fornece transporte local. Preserve o formulário e o cálculo compartilhados.

O aviso de erro de ItemEditor confirma o descarte antes de chamar reload quando changed indica alterações locais. Cancelar mantém a versão do rascunho e o aviso de conflito. Não repita a gravação ao recarregar.

CommentDraftCount agrega os formulários alterados na lateral de ItemEditor. Cada Composer registra apenas texto não vazio diferente do inicial e remove o registro ao limpar ou desmontar. Não misture esse contador ao changed da tarefa, que aciona gravação automática. A revogação de acesso continua fechando o painel imediatamente.

ProjectContacts recebe simulação local ou contexto e callback de recusa. Em chamadas autenticadas envie X-Agent-Scope e confira o retorno. Uma recusa da política ao agendar não equivale à troca de conta.


ProjectContacts é compartilhado com a demo. Em FirstSlot, confira datas completas e únicas antes de prever a série. Use Brasília para recorrência e hora local para avulso, com indicação explícita no histórico. A data persistida vem do servidor.


ProjectPilotSettings separa permissões concedidas e bloqueadas, usa revisão e omite controles de escrita indisponíveis. Desmonte ProjectContacts ao perder leitura. Na demo, preserve simulate sem ler o piloto.

ProjectPreparation usa a leitura autorizada com itens para avaliar Copywriting e Vídeo. Exija liderança, membro e tarefa não arquivada por esteira. Use PipelineEditor e atualize os dados após salvar. O cadastro Slack não é uma conta do painel. A prontidão do ensaio não autoriza contato.

ProjectReadinessPanel apresenta condições da empresa e da pessoa por busca local. Consultar a lista não chama o Slack. Verificar no Slack confere uma pessoa, sem envio. Não trate o sinal do consumidor como entrega.

ProjectContacts conserva o X-Request-Id da tentativa para reenvio do mesmo comando e escopo. Um novo pedido recebe outro UUID. Mantenha a demonstração sem chamadas.

WorkPanels confere o escopo do piloto. CustomerNavigation escolhe o painel. Use o histórico estruturado do serviço, rascunhos em memória por assunto, repetição por ID e links de tarefa autorizados. Com menos de 1100 px use Sheet e feche ao navegar. `symbach:project-pilot` pede nova conferência de acesso após salvar as permissões. A conversa desmonta quando a leitura é negada.

Na conversa, diferencie criação parcial, criação concluída e pedido de dados. Retomar pedido conserva o UUID. A consulta inicial e a reabertura só leem o recibo.

`project-plan.tsx` apresenta o plano na primeira conversa e em Nova conversa. Nos recibos, leia as decisões sob demanda, com escopo atual. Mostre as peças do pedido e evite confundir seu total com o da oferta. Sem botão de reporte antes do protocolo da P7.

`project-today.tsx` recebe o recorte autorizado da liderança. Registre a visita somente com a aba visível, por versão e com escopo. Releia ao recuperar visibilidade. O filtro de oferta usa ID. Preserve a navegação para Operação, Rotinas e as fontes.

`ProjectPreference` usa o escopo do piloto, guarda as revisões separadas e permite recarregar após conflito. Use campos de horário que caibam no popover inclusive com relógio de 12 horas. Na tabela de Hoje, reserve largura para o nome da oferta em telas de 375 px e mantenha as demais colunas acessíveis por rolagem.

`TeamToday` filtra só as tarefas próprias. `TaskSearch` lê todo o conjunto autorizado. Conserve o filtro e a rolagem do main no histórico por escopo. `workspace` verifica o identificador na esteira antes do filtro e recusa tarefas arquivadas. Ao repetir uma atualização após resposta perdida, preserve o UUID até mudar o texto.

O sino sincroniza ao abrir, voltar, agir e a cada 15 segundos com a aba visível. `symbach:project-changed` sinaliza alterações sem transportar dados. A leitura entre abas envia só um sinal por escopo. Mantenha `ProjectPreference` montado nas recargas. `Panel` foca o artigo do comentário no Sheet quando há `tarefa` e `comentario` na URL. O fechamento limpa ambos.

`PriorityRequest` em Minhas tarefas envia uma proposta. `PersonalQueue` em Sua vez é independente de Hoje e mantém o rascunho por id e revisão. A fila revalida no foco, na retomada e a cada oito segundos aberta. O histórico identifica o desfecho e aponta para o comentário. As decisões da demo continuam locais.

`ProjectDelegation` configura início imediato ou agendado, fim obrigatório e revogação. A decisão mostra período e titular. Exiba o link e a orientação de histórico apenas com `canOpen`.

Em Sua vez, mostre os 12 últimos caracteres do UUID da decisão para conferência com os avisos. A revisão e o UUID completo continuam obrigatórios para responder.

Na agenda recorrente de `ProjectContacts`, o formulário autenticado explica a dispensa da ocorrência já respondida por um relato do Slack. `simulated` preserva o texto da demonstração, sem acesso ao consumidor.

Para copy protegida, `UpdateTask` recebe anexo ou link da mesma origem. Preserve o identificador do arquivo já enviado e o do pedido em nova tentativa. `LeaderToday` também dá acesso a Minhas tarefas. `PersonalQueue` mostra rodada, download e motivo da devolução no histórico.

DIR-51 · A configuração de informes explica a metade da jornada e o segundo horário apenas em expedientes acima de duas horas. O cálculo usa o fuso da política no servidor.

DIR-52 · `DeadlineRequest` abre pelo Hoje do executor. Separe simulação, envio e retomada. `DeadlineEffects` é compartilhado com Sua vez. O sino diferencia prazo da tarefa e prazo da dependência.

DIR-54 · `PersonalQueue` diferencia prazo e substituição. Apresente os dois nomes, as entregas semelhantes, o vencimento e a variação da fila antes da decisão. A recusa do prazo nunca confirma a troca.

DIR-55 · `PersonalQueue` apresenta os dois pedidos de prioridade e permite escolher a opção na aprovação. A justificativa permanece em Sua vez. O comentário e o canal registram apenas o resultado.

DIR-56 · `CapacityCard` em Sua vez exige confirmação da atribuição e perde a seleção quando a referência muda. A síntese do líder separa relato, fatos, hipótese e alternativas. Confirmar leitura conserva a fila.

DIR-57 · Hoje apresenta versão e download, devolução e conclusão para o editor. Em Sua vez, `DeliveryStatus` explica o envio ou a pendência e oferece nova verificação ao revisor autorizado.

`AgentActivity` mostra o histórico paginado na página e sob demanda em Ações dos agentes, depois dos registros e do histórico de etapas da tarefa. TaskAgentHistory desmonta a consulta ao recolher. A falha da consulta é específica dos agentes. `ReportAction` mantém a referência original nos recibos da conversa, na tarefa e na lista. A cada perda de acesso descarte a projeção e revalide antes de reabrir.

`ProjectGuidance` no Hoje de liderança e na preparação do dono usa o histórico de regras por esteira. O BroadcastChannel transporta somente o pedido de recarga. Atualize sessões visíveis no foco e em quatro segundos, mantenha o rascunho em falhas e bloqueie edição concorrente.

`ReportAction` abre sem exigir a explicação. Preserve texto e UUID em falha de confirmação. `MyProtocols` e o histórico por ação exibem apenas a devolutiva pública.

As explicações curtas em `lib/project-activity.ts` são compartilhadas com o atendimento. Não importe os dados privados do suporte no painel do cliente.

Em `ReportAction`, andamento do Slack pode oferecer destinos. Confirme o protocolo antes do PATCH. Mantenha a referência para repetir e permita retomar por Meus protocolos nesta ação.

`ProjectRecovery` usa o escopo da sessão mesmo quando o agente não está disponível. A consulta em primeiro plano distingue pausa, falha e pedidos pendentes. Preserve acesso às esteiras e permita retomar só posições faltantes em estado ready.

`ProjectRecovery` distingue a interrupção administrativa da pausa voluntária. Preserve a operação manual com as mesmas permissões de esteira.

Na conversa, repetir a leitura após falha de rede conserva a referência de assunto, o filtro e o rascunho em memória. A troca de autorização limpa o contexto. Devolva o foco ao campo após recuperar. Em Hoje, preserve o nome da oferta no nome acessível dos controles de fase e execução.

Exiba o cabeçalho da esteira só após resolver o quadro autorizado. Na criação em QuickForm e ItemEditor, pendingTask valida com workCommandsSchema e usa composeWork para a projeção em memória. A versão zero identifica o item provisório. Preserve o formulário em caso de recusa e não reenvie uma criação confirmada se loadData falhar. Na lista e no painel, previewProperties antecipa os valores dos campos de batch_field apenas nas peças ativas sem exceção. O servidor continua sendo a referência após cada gravação.

`patchRows` compartilha a prévia de `task-changes.ts` entre Lista, Kanban e subtarefas. Conserve o snapshot até o recibo. Use IDs e versões de `workReceiptsSchema` para confirmar mudanças simples. Duplicação, transferências, posição com mudança de etapa e efeitos derivados pedem releitura sem chamar reload. Trate a falha de leitura depois de um recibo válido separadamente da recusa da escrita. Preserve peças entregues de delete_work_tree, descarte o lote provisório em conflito e limpe a tela em AccessDenied. Use TaskWrites para serializar a rede. queuePatch projeta edições, exclusões e movimentos sobre o quadro confirmado sem bloquear as outras linhas. ListCells reaproveita os seletores e menus das linhas intactas e consulta as ações atuais no clique. POST e PATCH pequenos de items usam keepalive para navegação durante a prévia.


OperationsBrief lê o panorama autorizado para agrupar tarefas abertas por esteira. MonthlyScore usa overviewSchema e monthlyTests de Analytics para os primeiros testes do mês. Mostre capacidade da empresa apenas sem filtro por oferta. Não consulte custos para montar o placar.

## Desempenho da área logada

O quadro compartilha somente a última leitura confirmada no layout, por até 30 s. A reutilização dispensa uma segunda consulta nos primeiros 3 s. Não persista dados em disco. Mantenha o vínculo entre conta, empresa, papel e esteira. A troca de aba muda a chave de TabsContent. A lista e o Kanban preservam as linhas montadas durante a leitura do painel. A mídia e o portfólio têm atualizações próprias.

Em cliques no quadro, abra a prévia da linha. Cada seção pode ser repetida isoladamente. Cancele o controlador da abertura que recebeu 401/403 antes de retirar os dados, inclusive se uma outra resposta ainda estiver em curso. Links diretos com comentário continuam esperando a conversa para preservar o foco. O sino e a recuperação usam backgroundRead para coalescer foco e visibilidade, aguardar uma leitura em curso e recuar após falhas.

Na criação simples, use o recibo apenas quando a tarefa não depender de uma oferta ou efeitos derivados. Uma confirmação incerta exige leitura, sem repetir a gravação. Nunca trate coincidência de título como recibo. A reordenação pessoal dentro da mesma coluna só dispensa nova leitura se a versão continuar idêntica. Preserve a reconciliação ao mudar de etapa.

No piloto local da esteira autenticada Copywriting, marque o botão de abertura de Lista e Kanban com `data-work-task`. Abra o editor no clique sem aguardar a rede. `copy-task-cache.ts` prepara conversa e anexos de até 12 tarefas visíveis, duas em paralelo, priorizando foco e ponteiro. Entregue as partes ausentes em conjunto. Preserve a instância por montagem, ator, perfil, esteira e participantes, com até 16 entradas e janela renovável de 30 s. Descarte versões alteradas e tarefas fora do recorte. Invalide a seção antes da escrita e guarde somente o retorno confirmado em memória. Retire o quadro após 401/403. Ao fechar, impeça a aplicação de retornos ao próximo painel. Teste com leitura bloqueada, A-B-A, troca de contexto, revogação e rascunho durante a atualização.

Em tarefas ativas da Copywriting autenticada, use `instantDraft` e separe `sendingDraft` do bloqueio geral. Envie o primeiro rascunho válido sem temporizador e compare a edição atual com a versão confirmada antes do próximo envio. Preserve título e descrição em curso. Feche imediatamente com edição válida. Na falha após fechar, ofereça o texto em memória enquanto houver acesso. Para edições simples, `previewChanges` valida o recibo, `confirmEdit` preserva conversa e anexos e `loadSection` atualiza o histórico em segundo plano. Mantenha a releitura completa para efeitos derivados e a proteção de versão em ações concorrentes.

Ao criar comentário ou resposta no piloto de Copywriting, use `postComment` sem ativar o bloqueio geral de `run`. A conversa e o checklist compartilham a mesma resposta e aguardam a confirmação. Preserve o rascunho no Composer, associe a prévia de versão zero à conversa de origem e descarte a prévia ao receber a resposta. Nunca armazene a prévia no cache. Versão zero não significa arquivamento. Renderize Reagir e Responder desde a prévia, com posição e opacidade estáveis, sem executar ações com o ID temporário. Oculte o formulário da resposta pendente sem desmontá-lo. Confira as dimensões antes e depois da confirmação também em respostas aninhadas. Teste com POST retido, erro transitório, envio por teclado, resposta e revogação.

Na tarefa salva, ItemEditor reúne Arquivar ou Restaurar, Anexar arquivo, Atualizar conversa e a preparação de Vídeo no menu ao lado de fechar. Workspace passa taskActions e a referência do input de Attachments. Sem arquivos, mostre só erros. Transfer omite o aviso de envio automático. Conversation monta o histórico de etapas ao expandir em Atividade. Preserve a gravação automática, os avisos acessíveis e os erros visíveis.

Em controls.tsx, Panel com sidebar usa styles.sheet e styles.backdrop da demo. Preserve a animação de abertura, o desfoque, o movimento reduzido e o foco do comentário de origem ao concluir a entrada.

TaskMenu e BulkEdit avisam sobre a perda de decisões da árvore antes de enviar confirmDecisions true por item. Cancelar não envia comandos.

FieldSettings usa PropertyMenu com renomeação em linha, visibilidade da visualização de origem, compartilhamento imediato, duplicação sem valores e remoção confirmada. FieldPicker usa PropertyOptionRow para selecionar e desmarcar opções. Preserve os limites do catálogo, a permissão do dono e os vínculos aceitos ao retirar uma autorização.

Workspace só monta BoardCover com o quadro resolvido e usa board.title na aba do navegador. Preserve a mensagem e a ação de recarregar em falhas sem capa genérica. O link do relatório gerencial continua disponível ao dono no estado sem quadro e sem parâmetro quadro.
