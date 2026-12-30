# Migrações do Symbach

Preserve a ordem cronológica e o histórico aplicado. Revise RLS, grants e vínculos em cada mudança. Google Meet separa armazenamento e ativação do cron, que depende do deploy e do Vault.

20261223190000_shared_pipelines.sql cria esteiras privadas, participantes e preferências individuais. Use work_role para checar cada esteira. Escrita de configuração é exclusiva do dono e exige a versão atual em alterações.

20261223191000_work_items.sql depende de shared_pipelines. Vínculos compostos isolam empresas. Não remova etapas em uso, inclusive por arquivados. O histórico é imutável para o serviço.

20261223192000_work_comments.sql depende de work_items. A chave composta do comentário pai inclui empresa e item. Apenas o autor altera texto. Eventos não guardam texto e não permitem UPDATE pelo serviço.

20261223193000_work_attachments.sql depende de work_items. Usa uma única linha para o conteúdo e os metadados de anexos pequenos. Limite de 4 MiB, exclusão em cascata com o item e nenhuma URL persistida. RPC invoker exclusiva do serviço.

As migrações locais de esteiras e itens guardam properties em JSONB. guard_work_stages também impede remover campos e opções em uso, incluindo arquivados.

work_transfers vincula origem e edição de forma única na migração de itens. 20261223194000 implementa transfer_work após anexos. Ambas as pontas e os eventos mudam na mesma transação.

work_naming conserva versões por organização. O bloqueio de publicação serializa a troca com a criação de levas. Índices únicos de batch e de ad e hook por oferta protegem a sequência.

20261223195000_method_catalog separa rascunho, versões internas imutáveis e referências de recomendação por organização. Leitura e publicação revalidam superadmin.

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

20261223222219_work_overview.sql adiciona work_capacity por empresa e mês. work_overview lê somente etapas das esteiras permitidas, sem textos ou snapshots. Aplicada no OMDx com a mesma versão.

company_evolution inclui livro de revisões por empresa. work_portfolio é uma leitura de eventos e decisões com acesso por esteira. Ambas as funções são privadas e não ativam integrações.

read_work_workspace combina as duas leituras autorizadas da esteira na mesma consulta estável, sem mudar as funções anteriores.

20261223231017_work_collaboration.sql depende de work_comments e work_items. RLS em três tabelas privadas. Histórico de checklist somente para inclusão e leitura pelo serviço. Reações usam estado explícito por ator.

20261223231437_work_squads.sql mantém uma linha privada por empresa com revisão e última autoria. Não cria agendas ou instalações Slack.

20261223232452_work_editing.sql depende de work_collaboration e read_work_workspace. As novas funções de edição compartilham a trava da transferência manual e mantêm as APIs existentes. O catálogo de Vídeo é versionado quando uma cópia requer novos campos ou opções. Nenhum agendamento.

Após work_editing, aplique 20261224003856_symbach_ad_status_offer_decisions_shared_fields.sql. work_format_v2 preserva o formato estrito anterior para clientes PostgREST sem x-symbach-work 2. A função de edição mantém a trava por organização e a versão por tarefa. Decisões usam decision_offer_id imutável. A tabela privada work_field_shares registra apenas a permissão de reutilização. A adoção vincula definições pelo UUID e as alterações atualizam a revisão das esteiras afetadas. A proteção de opções em uso continua válida.

20261224131900_work_schedule.sql sucede 20261224003856. As substituições verificam a presença dos trechos esperados no escritor e nas duas transferências. A restrição de schedule mantém a coerência com deadline. Os leitores preservam os formatos anteriores sem x-symbach-dates.

20261224133043_work_task_links.sql sucede work_schedule. A tabela privada de eventos de vínculo permite select e insert ao serviço. RLS sem políticas de cliente é intencional. Não grave IDs do destino no snapshot. A referência precisa ser filtrada pelo acesso atual na leitura do detalhe e da lista.

20261224134041_work_lifecycle.sql sucede work_task_links e depende de project_contacts. work_lifecycle remapeia os itens e propriedades em transação. Não conceda DELETE nas tabelas ao serviço. A função privada delete_work_tree é SECURITY DEFINER, search_path vazio, sem execução para public, anon ou authenticated e com revalidação interna do ator e das dependências.

pipeline_icons adiciona sidebar_icon à esteira, com leitura negociada, cópia e comparação do valor anterior sob bloqueio de linha. A ação icon exige dono e mantém a versão das etapas.

20261224135837_work_creative_briefs.sql guarda quantidades e referência em tabela privada com RLS sem políticas de cliente. A RPC grava oferta opcional e leva em uma transação. Excluir a referência zera source_id e preserva modeled. A função visible_creative restringe a gravação e a leitura.

20261224142448_work_portfolio_creation.sql substitui write_editing_items depois de work_creative_briefs. O portfólio ausente pode ser criado pelo dono. Preserve as etapas iniciais de operations/stages.ts e nunca acrescente participantes automaticamente.

20261224150602_work_field_groups.sql atualiza copy_view_fields e read_editing_workspace. Preserve a negociação independente de ícones e grupos. view_without_field_groups trata filtros por aba e só remove o agrupamento personalizado da resposta antiga. O teste interno usa JSON fictício.

20261224152211_work_card_order.sql adiciona task_orders pessoal em work_views. O trigger prune_work_orders descarta abas removidas. write_editing_items delega ao escritor anterior a mudança de etapa na transação do posicionamento. Sem mudança de etapa, preserve versão e histórico.

20261224154032_work_stage_controls.sql preserva até 100 etapas removidas em retired_stages. removeStage exige dono e versão, bloqueia a esteira, atualiza os itens e grava work_events antes de retirar a etapa aberta. A proteção de etapas em uso continua em update. O leitor de itens retorna coleção vazia para histórico ausente.

20261224155547_work_bulk_actions.sql sucede work_stage_controls. write_editing_items delega ao escritor anterior, exceto nos lotes exclusivos de delete e adStatus. Preserve o lock por organização, a autorização de todas as origens e a transação única. Exclua filhas selecionadas antes das mães com delete_work_tree e devolva recibos na ordem solicitada. Em Tráfego sem transferência resolva uma única etapa pelo nome e use update. Vídeo conserva adStatus. A função continua privada ao serviço.

20261224161324_work_field_options.sql sucede work_bulk_actions. editOption atualiza tarefas da empresa pelo UUID do campo nas esteiras vinculadas antes de alterar o catálogo. Inclua arquivadas, preserve ordem e histórico e reverta a transação se o JSONB de propriedades ultrapassar 32.000 bytes. Mantenha preserve_used_stages e sync_shared_fields ativos. retain_work_option_colors conserva as cores omitidas pelos clientes anteriores. Sem x-symbach-options 1 a leitura HTTP omite colors.

20261224174002_work_file_fields.sql sucede work_field_options. work_attachments.field_id nulo identifica o anexo geral. Preserve a validação de acesso, autoria, arquivamento e IDs em expected dentro de work_files. guard_file_fields protege definições em uso e guard_file_field_values recusa strings. A migração verifica as assinaturas de cópia em work_lifecycle, create_work_edit e transfer_work antes de remapear os vínculos. O workspace consulta metadados apenas das linhas visíveis.

20261224175018_work_ad_views cria a preferência de Ads prontos por empresa e usuário. configure_work_pipeline delega os demais comandos e compara a versão da preferência em adPreferences. read_editing_workspace inclui adView apenas na leitura com itens para o ator atual e preserva leitores anteriores.

20261224181239_work_group_visibility adapta read_editing_workspace para leitores anteriores. view_without_group_visibility retira collapsedGroups e archivedPreferences apenas do JSON retornado e conserva a ordem das abas.

20261224182303_work_appearance separa o cabeçalho compartilhado de work_views sem promover dados antigos. Preservar a leitura anterior sem o cabeçalho de compatibilidade e a versão independente ao duplicar. copy_view_fields remapeia grupos recolhidos e Arquivadas.

20261224190142_digest_releases sucede management_digest e depende de work_events, project_contacts e relatos manuais. A função privada revalida dono e alvo. RLS sem políticas de cliente é intencional. Conserve os grants de UPDATE somente em enabled e status. Nenhum envio.

20261224190702_evolution_review_guide cria estado único por empresa fora de company_evolution_events. Não use o histórico de aprovações para registrar a simulação. A função antiga continua disponível.

20261224191548_memory_search adiciona participantes às transcrições e pesquisa paginada privada por dono e organização. Somente service_role recebe execução entre os papéis da API.

20261224194309_asset_folder_files inclui arquivos privados no ciclo de categorias, preserva os códigos PT409 e usa bloqueio transacional por organização para coordenar novos envios. Mantenha check_uploaded_asset_category, folder_file_ids, contagem e exclusão restritas ao servidor. Não há mudança de bytes nem reclassificação automática na instalação.

20261224210209_work_creative_inheritance materializa os valores de creative vinculada a creative_batch. work_creative_overrides registra somente chaves de exceção, com RLS, FK da empresa e acesso de serviço. A instalação preserva diferenças anteriores. write_work_items processa a mãe antes de uma filha no mesmo lote e recompõe a ordem dos recibos. sync_creatives versiona as demais peças ativas com evento. create_work_edit respeita limpeza e Link Vídeo individual. work_lifecycle remapeia IDs de exceções ao duplicar a esteira.

20261224210511_work_mother_offers substitui write_items_before_position após work_card_order, mantendo o fluxo das levas e acrescentando o de mother com offerDraft. A transação cria a oferta e a tarefa sem gerar brief ou filhos. Preserve a ordem dos recibos e o bloqueio por empresa.

20261225150000_initiative_projects.sql depende das esteiras e de work_role. A RPC opera por participação explícita e serializa escritas por empresa. Validação em banco descartável. Não aplicar automaticamente.

20261225155538_company_agent_profiles.sql guarda o catálogo privado com revisão por organização. RPC invoker exclusiva do serviço, revalidação de dono e trava por empresa. Sem gatilho de contato. Validada em banco descartável, sem aplicação remota.

20261225160647 depende de company_agent_profiles e project_contacts. A autorização e o catálogo compartilham o bloqueio por empresa. Uma série ativa por versão, próxima ocorrência em Brasília, expiração sem acúmulo. Agendador e consumidor continuam externos e desativados por padrão.

20261225190000_atomic_campaign_editing.sql exige o esquema de aquisição. Revoga escrita direta do cliente em campanhas e campos. A função revalida o papel global e trava a campanha antes da comparação. Visitas isoladas não alteram a versão. Aplicar antes do painel correspondente. Em reversão, suspenda as escritas e mantenha os registros e a restrição de acesso até validar a versão substituta.

20261225205500 exige as migrações da agenda manual. Apenas service_role pode chamar reserve_manual_followup. A função serializa reservas por rotina e preserva a unicidade por ocorrência. Não habilita jobs.

20261225220000_ai_catalog mantém catálogo único da operação e revisões por conexão. Aplicar após 20261101165000. A troca de conexão usa bloqueio curto da tabela global, sem consulta externa na transação.

20261225230000_evolution_guides exige Processos, editorial_generation e Biblioteca. Função estável, restrita ao serviço, com validação de papel e autoria. A consulta exclui conteúdos, entrevistas e referências de evidência.

20261226013500_meet_sync_guard.sql depende de memory_search e antecede o servidor novo. A função privada trava vínculo e conexão por transação, vincula a gravação ao instante da autorização e preserva a primeira versão por origem. Não ativa o cron.

20261228005500_project_reply_accent.sql exige project_reply de 20261223202000. Confere os dois prefixos do comando antes de atualizar a função privada. Em LC_CTYPE=C, preserve ã e Ã explicitamente no reconhecimento e na classificação. Não normalize o relato nem o link. A assinatura, os privilégios e a exigência de confirmação permanecem iguais. Homologação externa pendente.


20261229221000_project_pilot vem depois de project_reply_accent. Os quatro pontos de substituição com delimitadores old e new também alimentam migration-state.mjs. A ausência de concessão bloqueia contatos e consultas. Preserve a trava da política até o início do envio e o isolamento de threads.

20261229224500_project_readiness segue project_pilot. As RPCs de serviço usam a fila e as reservas existentes. project_worker_runs guarda somente o último sucesso de agenda e consumidor. A leitura de diagnóstico não faz reserva e não substitui a validação transacional de elegibilidade.

20261229230500_project_review_link exige o corpo de project_reply com acento e controle do piloto. Conserve as duas substituições verificáveis. Valide o link sem acessá-lo ao abrir e ao confirmar a proposta.

20261229233500_project_executions registra o recibo e a mudança em transação única, serializados por empresa e UUID. Preserve a verificação de acesso no reenvio, o gatilho sobre project_responses e a nova conferência antes de comunicar.

20261230001000_project_work cruza work_role, vínculos ativos, passagens, histórico e participação em iniciativas. O serviço lê uma visão consistente e omite referências sem acesso.

20261230003000_project_intents reserva a classificação por três minutos. Confira autor e escopo antes da execução e na gravação, revalide revisões e rejeite colisões de UUID com project_executions.

20261230005500_project_guidance separa eventos imutáveis da visão vigente e das referências de aplicação. Use a mesma trava das esteiras para comparar todos os eventos antes de gravar. Restrições prevalecem sobre preferências.

20261230012000_project_conversations acrescenta projeções privadas de até 30 dias. A remoção dos derivados não desfaz o trabalho. Preserve o marcador de uso da intenção, a limpeza no acesso e o gatilho no agendador.

`20261230015000_project_distribution` conserva eventos de distribuição por empresa e pedido. A seleção por especialidade e a disponibilidade são recalculadas sob o bloqueio da organização antes de `apply_project_assignment`.

`20261230022500_project_batches` protege números pendentes inclusive na escrita manual. Reserve por oferta e confirme cada posição sob a trava das esteiras. Falha na última peça reverte mãe, peças, decisão e confirmação daquela posição. Preserve os números para a retomada.

`20261230025000_project_orders` amarra cada ordem à interpretação, à origem e às versões de política e trabalho. A gravação automática de cada posição confere a revisão e a identidade da DM. A entrega revalida acesso ao destino.

`20261230031000_project_plan` acrescenta modo de portfólio em `project_work`. Preserve a resposta antiga ao consultar uma oferta e não exponha identificadores de ofertas inacessíveis.

`20261230033500_project_today` mantém a maior versão vista por empresa, pessoa e registro em tabela privada. Compare apenas os campos visíveis, sem entregar o histórico bruto.

`20261230040500_project_preferences` preserva o fuso e a política da DSC. Aplique `project_next_window` somente nos contatos proativos do Gestor e confira as versões antes da entrega.

`20261230043500_project_team` acrescenta a leitura do time e eventos vinculados a comentários. Confira tarefa, empresa e versões sob bloqueio. Uma entrega pode mudar somente para revisão aberta e inequívoca.

`20261230051000_project_notifications` grava os destinos na transação da origem e mantém a entrega na fila Slack. Preserve a unicidade por organização, evento, pessoa e canal, a revalidação final, as cotas e o bloqueio de envio incerto.

`20261230054500_project_bell` lê `project_notices` do destinatário autenticado. A atualização do grupo termina no par de data e UUID exibido. A execução fica com service_role. O cursor de 20 grupos preserva a contagem global.

`20261230061500_project_reports` registra uma apuração por empresa, pessoa, frequência e início. O intervalo é fechado à esquerda e aberto à direita no fuso da empresa. Preserve o prazo na conclusão e revalide as fontes na leitura.

`20261230064500_project_decisions` persiste propostas com uma liderança ou dono responsável. A RPC bloqueia a tarefa e a decisão, revalida as versões, confirma uma resposta, registra comentário e emite o aviso na mesma transação. A vigência é de 24 horas corridas. `project_decision_state` separa pendência de histórico.

`20261230072000_project_delegation` serializa concessões e respostas por empresa. Uma concessão troca o destinatário e a revisão sem transferir papéis. Preserve a revisão, o titular, o autor e a referência da concessão no desfecho. Os destinos são calculados pela decisão aberta, sem filtro por ação.

`20261230075500_project_decision_alerts` liga o primeiro recibo de DM ao alerta, separa as horas úteis do silêncio e exige risco de entrega dependente e alçada exclusiva para interromper o dono. A leitura do sino preserva o relógio. A decisão, a revogação de acesso ou a mudança de revisão cancelam a pendência.

`20261230083000_project_slack.sql` limita menções por empresa, workspace, canal e esteira. O horário de recebimento distingue concessões dentro da mesma transação. Os gatilhos conferem o canal ao criar o pedido, gravar posições e iniciar o envio. A resposta de decisão exige o recibo do aviso da mesma pessoa e revisão.

`20261230091000_project_slack_progress.sql` separa a permissão de progresso das ordens de levas. A mensagem por empresa, workspace, canal e timestamp é única. A referência original, o job de esclarecimento e o comentário permitem conferir autoria. A edição posterior não substitui o evento. Uma dispensa só alcança um horário da mesma tarefa e versão. O cálculo da série precede a dispensa.

`20261230094500_project_copy_review` vincula revisão, versão, anexo e decisão. O envio serializa a passagem antes da alçada. Revalide `copy_approval` nas mudanças de etapa e nos dois modos de transferência. Preserve uma única cópia aprovada por passagem e os campos estruturados. A edição de uma versão em revisão invalida a autorização.

DIR-51 · `20261230101500_project_workday` conserva o plano, o fechamento e a comparação, atualiza a próxima lista e reserva entregas privadas por pessoa e horário. A supervisão se ancora no contato confirmado. A dispensa por avanço do painel precede a fila e preserva a série.

DIR-52 · `20261230104000_project_deadlines` compara impactos sob os bloqueios de decisão e esteira. Preserva proposta, versão e previsão. A resposta altera o prazo pela mesma transação de Sua vez. Projete fontes somente após revalidar a visibilidade.

DIR-53 · `20261230111500_project_process` limita a versão publicada por destino e esteira. A reserva da resposta é independente do recebimento do avanço. Confira novamente as fontes antes do envio, inclusive na consulta geral.

DIR-54 · `20261230115000_project_absences` cruza o período único com vencimentos. Reutiliza a negociação de prazo. Recusar pode propor uma substituição. Só o head pode confirmar a pessoa da proposta vigente.

DIR-55 · `20261230122500_project_mediations` identifica choque de horário e recurso. Preserve o grupo comum autorizado, as versões, os dois votos e a revalidação da delegação no impasse.

DIR-56 · `20261230130500_project_capacity` separa a fila privada da atividade das tarefas. Confira sempre o líder, a elegibilidade e a versão da sugestão. Atribua só na esteira de destino, sem permissão adicional na origem.

DIR-57 · `20261230134500_project_handoff` vincula aprovação, par, arquivo, prazo e editor. A criação técnica é restrita à janela transacional do par. Preserve escolha atual, agrupamento e histórico na devolução.

`20261230142500_project_activity` projeta apenas ações consultáveis. Não use identificadores de pedido controlados pelo cliente como identificador global de evento. Preserve a versão do recibo independente das edições seguintes.

`20261230151000_project_quality` grava protocolo e destinos support e agent. A versão identifica o evento original. O autor não recebe notas internas nem a fila de terceiros.

`20261230154500_project_support` encadeia claim, note e close por protocolo e registra recibos de correção separadamente. A fila não altera dados da tarefa.

`20261230162500_project_correction` conserva a origem na atividade, impede editar ou apagar o vínculo por work_conversation e registra o destino no acompanhamento. Valide ação, protocolo, versões e escopo na mesma transação do ajuste.

`20261230162501_project_recovery` revalida pedidos parciais, escrita e comunicação com project_resume_reason. A suspensão por invalid_auth compara instalação e início da reserva.

`20261230162502_project_monitor` coordena a versão de incidente com a concessão administrativa, limita reservas por empresa, contabiliza repetições e não reinicia tentativas. Encerrar libera a fila sem restaurar as permissões.

20261230170000_work_optional_review separa copy_submitted da elegibilidade do piloto. A revisão via etapa aciona project_item_notices. Preserve o anexo aprovado e o recebimento verificado das entregas explícitas. O mapa creativeOverrides é limitado às linhas visíveis de read_editing_workspace, negociado por x-symbach-inheritance. A migração é posterior ao lote aplicado até 20261230162502.

20261230211209_work_manual_review_stage foi aplicada no banco conectado após 20261230162502. Remove apenas a condição copy_material de guard_copy_stage. A função conserva as regras locais de conclusão, os privilégios e o vínculo com o gatilho. A migração 20261230170000 permanece independente e não foi aplicada nesse banco nesta entrega.

20261230215731 mantém a assinatura antiga de delete_work_tree protegida e passa confirmDecisions por comando na nova assinatura. Não remova a defesa de esteiras, contatos ou peças entregues.
