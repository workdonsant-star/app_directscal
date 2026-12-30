# `src/lib/supabase` — Clientes Supabase

## Propósito

Esta pasta concentra os clientes Supabase usados pelo servidor Next.js.

## Convenções

- Nunca exportar `SUPABASE_SERVICE_ROLE_KEY` nem criar admin client em Client Components.
- `createSupabaseAdminClient()` é server-only e deve ser usado apenas em Route Handlers, callbacks Auth.js e leituras administrativas controladas.
- `createSupabaseRlsClient()` recebe o JWT assinado pela sessão Auth.js e respeita RLS.
- Tipos de banco ficam em `database.types.ts` até serem substituídos por tipos gerados pelo Supabase CLI.
- Os tipos privados de `manual_action_point_followups` e `manual_action_point_reports` descrevem as tabelas já aplicadas ao OMDx para reconhecer a resposta e guardar a proposta/confirmação do teste manual. Declaração inequívoca de conclusão pode nascer com `confirmed_at` e `confirmation_job_id` na inserção, identificando o próprio job como confirmação do relato.
- `admin_company_action_points` descreve a tabela privada já aplicada no OMDx, consultada para contextualizar dúvidas na thread com motivo, ação e papel do ativo vinculado.

- account_profiles e specialists têm RLS e acesso exclusivo por service role através de handlers autenticados; não conceder acesso direto aos clientes.

`client_onboarding_completions` no schema privado registra a conclusão inicial por empresa, com horário e usuário. RLS e grants apenas SELECT/INSERT para service_role; acesso e validação ficam no servidor.

`organization_sector_slack_leaders` e `diagnostic_slack_leader_assignments` são referências privadas com RLS e acesso exclusivo de service_role. Não armazenam nome, foto ou e-mail do Slack e não criam usuários do painel. A RPC de criação confirma dono/empresa e workspace ativo; a seleção de diagnósticos aceita referências Slack e pessoas legadas sem mudar as policies de acesso.

- `last_edited_by_user_id` registra o ator autenticado ao criar/salvar rascunho de ativo. A leitura mostra `lastEditedBy` da versão publicada, resolvido pelo perfil da conta, em Editado por na barra de metadados. Histórico sem registro fica Não registrado; criador, especialista e publicador não são usados para inferir a última edição.

- `organization_asset_navigation` persiste ordem e ícones por empresa com RLS e grants somente service_role. `asset-navigation` define payload estrito e catálogo fechado; layout lê pela empresa da sessão, PUT /api/settings/asset-navigation exige dono cliente e ignora qualquer tentativa de escolher organização no payload. Sem localStorage nem modificação de documentos/categorias.


- update_customer_management_asset tipa a RPC privada de atualização pelo dono. Sem grants para anon/authenticated; role e empresa são revalidados na transação.

- update_customer_assets_metadata tipa a RPC privada de alteração em lote de tipo/categoria pelo dono, com bloqueio e validação integral na transação, acesso somente service_role.

- save_management_asset_category e save_asset_navigation_preferences são RPCs privadas security invoker, só service_role. Registro de categorias em preferences.categories mantém chave e título; RPC de navegação preserva esse registro ao alterar ordem/ícones.

- management_asset_category_document_count e delete_management_asset_category tipam consulta/exclusão privadas: dono revalidado, todas as situações documentais, destino obrigatório quando houver documentos e criação/movimentação/exclusão em uma transação.


get_admin_delivery_draft/save_admin_delivery_revision e save_action_point_update tipam RPCs privadas security invoker, exclusivas de service_role. Rascunhos e versões não recebem grants de cliente; execução revalida dono, empresa, seleção publicada e updated_at sob lock do diagnóstico.


`submit_anonymous_likert_response` tipa a gravação atômica anônima. Recibos privados guardam hashes da tentativa por link e das respostas, nunca identificação pessoal. RPC invoker com search_path vazio e execução exclusiva service_role.


organization_specialist_assignments é privada, com RLS, FK para organização/especialista e grants somente service_role. assign_organization_specialist revalida superadmin/especialista, serializa na organização e compara versão esperada. get_organization_operations revalida ator e limita histórico à organização solicitada. Não altera permissões de cliente nem atribuições editoriais existentes.

A12: `save_admin_management_asset` é privada, invoker, search_path vazio e lock_timeout de 5 s, exclusiva de service_role, com ator superadmin revalidado. `expectedRevision` conserva a precisão dos timestamps do banco. Conflitos permanentes usam PT409, evitando retries infinitos do PostgREST 14; SQLSTATE 40001 fica reservado a falhas transitórias reais de serialização.

A03: tabelas privadas asset_adherence_rules/cycles/facts têm RLS e grants SELECT/INSERT exclusivos de service_role. Regras preservam rotina/revisão e vínculos; uma oportunidade é única mesmo após revisão. RPC record_asset_adherence_fact é invoker, revalida ator/empresa e mantém reentrada idempotente com lock transacional por ciclo. Sequência imutável, sem UPDATE/DELETE para service_role.

A04: asset_adherence_routine_events é histórico privado imutável (SELECT/INSERT exclusivos de service_role). RPC transition_asset_adherence_routine revalida superadmin, rotina/empresa, evento esperado e tentativa. Usa o mesmo lock da abertura de ciclos para serializar pausa versus oportunidade nova.

A04: tipos incluem save_admin_adherence_routine, transfer_admin_action_routines, get_admin_adherence_workspace e get_customer_adherence_agreements. Todas são RPCs privadas invoker, exclusivas service_role, com autorização no banco. Recibos de transferência preservam reentrada; trigger diferido impede divergência entre atribuição e acordos.

A15: slack_delivery_jobs privada com RLS, estados/reserva/tentativas, resposta persistida e confirmação por timestamp. RPCs invoker exclusivas service_role resolvem empresa pela instalação, reservam SKIP LOCKED e cercam transições com lease UUID. Incerto não é retomado automaticamente. Tipos de banco incluem tabela/RPCs.

A09: desafios/links de identidade são privados com RLS e grants apenas service_role. Código guarda hash, expiração, revogação e prova do evento; vínculo tem unicidade por conta e pessoa Slack na empresa. RPCs invoker resolvem autorização, instalação vigente e lease; leitura de indicadores não usa links revogados/sem membership.

A05: RPCs privadas cobrem política versionada, agenda, oportunidade/contato atômicos, checagem/reserva de contato, adiamento e ocorrência explícita. Tabelas de política, contato, reserva, cursor e recibo têm RLS e acesso somente service_role. Novas oportunidades/contatos exigem versão acordada vigente; contatos cancelados conservam ciclos anteriores.


A06: routine_reply_proposals é privada com RLS e grants somente service_role. RPCs invoker de contexto/proposta/confirmação usam lease e revalidam pessoa/workspace/DM/atribuição/publicação. Escrita une fato/histórico/progresso/recibo. get_customer_routine_records exige membership/acesso ao diagnóstico; admin lê somente ciclos da identidade Slack verificada. Tipos preservam autoria manual ou Slack sem criar conta.


A07: routine_supervision_events é append-only privada, com RLS e grants SELECT/INSERT somente service_role. save_routine_supervision revalida superadmin, empresa, origem publicada, revisão/fato e une revisão/histórico/recibo. Leitura administrativa pagina cem ciclos; leitura do cliente conserva autorização da função base e inclui somente decisões desses mesmos ciclos. routine_contact_jobs tem unicidade ciclo/purpose (inicial/lembrete); routine_reminder_checks conserva avanço justo do lote.


A14: recuperação, outbox, limites de tentativa, versões e recibos de aquisição são privados com RLS/service_role. next_auth.uid usa is_session_current com search_path vazio e identidade do JWT, sem parâmetro de usuário. session_security_enforcement permanece false até implantação compatível. complete_acquisition_account é transacional: conta nova ou reentrada Google exata, organização sempre nova, nunca inferida por nome/domínio público. Senha/membership/lead/recibo gravados na mesma transação.


A17: agent_gap_reviews é privada append-only com RLS e service_role SELECT/INSERT. save_agent_gap_review revalida ator, responsável global, auditoria/empresa e revisão sob lock. get_agent_operations restringe lote a 200 auditorias da mesma empresa e retorna saúde agregada real, sem corpo do Slack.


A10: routine_result_baselines é privada imutável, service_role SELECT/INSERT, sem grants do cliente. Captura por acordo conserva texto, encerramento/data de captura e média/contagem das respostas concluídas. Trigger conserva criação legada e omite coleta ainda aberta. RPC de captura admite dono da própria empresa para compatibilidade privada A03; rota e leitura são globais. Reentrada nunca reescreve snapshot.


A18: omdx_question_aggregates mantém execução restrita e cálculo original, agora com search_path vazio (objetos já qualificados). aggregate-boundaries.sql verifica médias/ausência e negação da chamada direta por authenticated, incluindo dono/outro tenant/global; sem ampliar grants.

`delete_admin_companies` tipa a RPC privada invoker de exclusão integral. A migração admin_company_deletion introduz uma exceção administrativa explícita à retenção dos históricos: grants DELETE apenas para service_role nas tabelas necessárias; anon/authenticated seguem sem execução. A rotina comum de exclusão de ativos mantém as FKs e suas recusas. Migração remota ainda não aplicada; aguarda aprovação explícita.

meet_connections e meet_transcripts são privadas, filtradas por organização e usuário de origem. Não retornar credential ao navegador.

read_work_pipelines e write_work_pipeline tipam as operações privadas de esteiras. O serviço usa p_org e p_actor da sessão e valida o retorno JSON em work-pipelines.ts.

read_work_items e write_work_items tipam leitura e comandos em lote. Eventos são inseridos pela mesma transação dos itens.

work_conversation recebe organização, ator, item e comando. p_input nulo representa leitura. A autorização ocorre no banco em cada chamada.

work_files valida o escopo do item em cada chamada. Metadados e conteúdo bytea permanecem no esquema privado, sem acesso direto do navegador.

save_work_naming recebe empresa, ator e configuração versionada, retornando a versão gravada.

method_catalog recebe o ator administrativo e o comando validado para o catálogo metodológico.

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

work_overview recebe empresa, ator e mês. A escrita requer revisão da meta mensal e papel de dono.

company_evolution e work_portfolio usam p_org, p_actor e p_input na camada privada com service_role. Valide a resposta com os contratos de domínio.

read_work_workspace recebe os mesmos UUIDs de read_work_pipelines e devolve também rows. Não expor acesso direto pelo navegador.

work_collaboration amplia work_conversation com checklist versionado, eventos e reações por ator. Somente o servidor executa a função.

work_squads_board lê ou substitui o quadro da organização mediante revisão e papel cliente.

read_editing_workspace, configure_work_pipeline e write_editing_items ficam restritas ao serviço. As RPCs anteriores continuam disponíveis e são chamadas internamente.

O cliente de serviço envia x-symbach-work com valor 2 para as leituras de esteiras. É negociação do formato de resposta. A autenticação e a autorização das RPCs continuam obrigatórias. O cliente RLS permanece inalterado.

O cliente administrativo envia também x-symbach-dates com valor 1. Ative a migração work_schedule antes de publicar o cliente que grava períodos.

O cabeçalho x-symbach-links com valor 1 habilita a leitura das relações visíveis após work_task_links. Não concede participação nas esteiras.

x-symbach-icons com valor 1 habilita sidebarIcon em read_editing_workspace. Preserve a negociação com leitores antigos.

x-symbach-briefs de valor 1 habilita o campo creative_brief nas leituras internas. A RPC verifica o acesso à origem em cada leitura.

O cliente administrativo envia x-symbach-groups com valor 1 após work_field_groups. As versões anteriores recebem apenas agrupamentos de sistema. O cabeçalho não altera permissões.

O cliente administrativo negocia x-symbach-order 1 para ler taskOrders no workspace com itens. A permissão continua dependente da empresa, sessão e esteira.

x-symbach-stages 1 negocia a leitura dos controles do Kanban. A autorização continua por empresa, conta e esteira.

x-symbach-options 1 solicita colors nos campos de read_editing_workspace. O cabeçalho negocia formato e não concede acesso.

x-symbach-files 1 habilita a definição file e a leitura de fieldFiles quando p_items está ativo. A autorização depende da tarefa e da participação na esteira. Não exponha bytes no workspace.

O cliente administrativo sinaliza x-symbach-ad-views 1 para receber adView pessoal na leitura agregada. Preserve os demais cabeçalhos de compatibilidade.

x-symbach-group-visibility 1 habilita collapsedGroups e archivedPreferences nas leituras do workspace. Não remova os cabeçalhos de compatibilidade das migrações anteriores.

O cliente administrativo envia x-symbach-appearance com valor 1 para receber metadados do cabeçalho. read_work_cover devolve a data URL apenas para o servidor após verificar vínculo e versão.

digest_release recebe p_org e p_actor da sessão. O servidor fornece p_input sem texto da pergunta. Conserve a execução exclusiva do serviço.

evolution_workspace preserva a função anterior e acrescenta guideSimulatedAt ao resultado do dono.

memory_search recebe empresa e conta validadas no servidor, termo literal e página. Valide o retorno com importedTranscript.array().

folder_file_ids pertence ao esquema privado. Somente as funções do servidor consultam os IDs de arquivos de uma empresa e pasta. A contagem e exclusão revalidam o dono.

initiative_projects é uma RPC de app_private para o servidor. Valide a saída JSON com projectResponse antes de responder.

agent_profiles recebe p_org, p_actor e p_input via serviço. A saída de leitura e gravação é validada com agentSnapshot antes de filtrar os identificadores de importação da conta.

app_private.save_acquisition_campaign recebe p_actor, p_create e p_input. Somente o serviço chama a função. Use o updatedAt devolvido pelo PostgreSQL sem passar por Date para não perder microssegundos.

app_private.reserve_manual_followup retorna o UUID reservado. Mantenha p_actor, p_previous e p_slot anuláveis para diferenciar teste manual e agenda.

agent_provider_connections expõe revision ao servidor. admin_ai_catalog retorna JSON validado e change_agent_connection recebe revisões e chave já cifrada.

evolution_guides recebe p_org e p_actor do servidor. Retorna JSON validado por evolutionGuides e somente metadados do vínculo editorial do dono.

meet_sync_guard recebe a autorização original de Meet, ação check, save ou finish e o item JSON apenas para save. Trate erro e ausência de confirmação como interrupção.


A RPC privada project_pilot exige p_org, p_actor e p_input. Consuma somente com cliente do servidor e contratos validados de agent-operations.

project_readiness e project_worker_seen exigem a migração 20261229224500 e o cliente de serviço. Somente o backend acessa os identificadores internos.

project_execution recebe p_org, p_actor, p_request e p_input no esquema privado. Somente o servidor consome o retorno JSON validado.

project_work recebe contexto da sessão e consulta JSON. Preserve a leitura agrupada por empresa e o filtro de esteiras antes da resolução de homônimos.

project_intent recebe o UUID, o resumo do pedido e, na conclusão, o token interno e o resultado. O catálogo retornado na reserva e a identificação do provedor ficam no servidor.

project_guidance e apply_project_assignment operam em app_private. A gravação da atribuição compara versões e eventos e mantém sua referência na mesma transação.

project_conversation usa o ator da sessão, valida o assunto e mantém project_turns separado dos recibos de execução. A projeção expira em 30 dias.

`project_distribution` recebe empresa, ator e comando validado. A tabela privada de eventos não faz parte do cliente de interface.

`project_batches` recebe ator, empresa e JSON para reserva, confirmação de uma posição ou releitura. Os recibos da escrita individual permanecem compatíveis com `write_editing_items`.

`project_order` recebe ator nulo somente para resolver a identidade a partir do job e do lease. Operações de escrita e leitura sempre recebem ator derivado pelo servidor.

`project_today` recebe contexto do servidor e JSON com `read` ou `seen`. Preserve o isolamento de visitas por empresa e pessoa.

`project_preferences` recebe empresa e ator da sessão. O cálculo de `project_next_window` permanece interno ao banco e não substitui a política DSC.

A RPC privada `project_team` exige empresa, ator e JSON. Eventos do time ficam restritos ao serviço.

`schedule_project_notices` e `project_notice_dispatch` são RPCs internas da fila de avisos. O cliente não recebe acesso direto aos eventos nem às inspeções.

`project_bell` recebe empresa e pessoa do contexto e uma entrada JSON validada. O RPC revalida leitura e participação para montar os grupos e registrar a leitura.

`schedule_project_reports()` devolve uma contagem. `project_reports` devolve o recorte autorizado da pessoa. Ambas são privadas.

`project_decisions` recebe escopo do servidor e JSON validado. A leitura retorna a fila e o histórico. O comando devolve apenas id e estado.

A RPC privada `project_delegation` recebe o escopo da sessão e comandos read, grant e revoke. Preserve a identidade do vínculo e a versão da concessão.

`project_decision_alert` reserva para a combinação de empresa, dono, associação e autorização vigente. Finalize pelo identificador da tentativa. O banco não recebe telefone nem resposta do WhatsApp.

`project_slack_channel` é privativa do serviço e exige o dono autenticado como ator. `project_order` na ação `slack` devolve também `pipelines` e `decision`. Nunca aceite esses valores do cliente.

`project_slack_progress` recebe organização, ator nulo na leitura ou resolvido pelo serviço na gravação e job com lease. A RPC valida novamente a atribuição e chama `project_team` com `progress`. `project_slack_channel` exige `progress=true` explícito para permitir leitura espontânea.

`project_copy_review` recebe contexto de sessão e comando validado, devolve apenas os identificadores do comentário e da revisão e o indicador de movimentação. A tabela de revisões fica privada.

DIR-51 · `project_workday` usa empresa e ator apenas no histórico de superadmin. As demais ações usam serviço interno e o consumo exige o lease atual.

DIR-52 · A RPC privada `project_deadlines` recebe escopo da sessão e comando Zod. Não permita acesso direto à tabela de propostas.

DIR-53 · `project_process` exige o dono para administrar as versões. A reserva do worker usa `p_actor` nulo e resolve o autor pelo vínculo do Slack.

DIR-54 · `project_absence` recebe ator nulo. O autor é a identidade vinculada pelo trabalho reservado, nunca um campo livre do pedido.

DIR-55 · `project_mediation` usa ator nulo. As lideranças e a conversa são recuperadas da reserva assinada.

DIR-56 · `project_capacity` com ator nulo identifica o autor pelo trabalho verificado. A operação do painel entra por `project_decisions` com ator da sessão.

DIR-57 · A RPC `project_handoff` recebe identidade da sessão e comando versionado. A criação da edição é interna e restrita à aprovação atual.

`project_activity` recebe organização, ator e consulta em JSON. A função auxiliar `visible_project_actions` permanece interna ao SQL.

`project_quality` registra protocolos e consulta apenas casos de autoria e acesso atuais. Os destinos compartilham a transação de criação.

`project_support` aceita p_org nulo apenas na listagem de suporte. O acesso a um caso exige o par empresa e protocolo.

`project_correction` opera no schema privado. O ajuste usa um recibo único por empresa e ação, independente da decisão do suporte.

A RPC privada `project_recovery` devolve disponibilidade com pendências ou confirma a permissão para retomar um pedido do painel.

`project_monitor` aceita empresa, ator e consulta vazia ou alteração versionada. O papel do servidor pode acrescentar registros de incidente, sem reescrevê-los.

O cabeçalho interno x-symbach-inheritance com valor 1 permite receber creativeOverrides em read_editing_workspace com itens. Os dados são restritos às peças da leitura autorizada.
