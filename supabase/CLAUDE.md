# `supabase` — Migrations e configuração

## OMDx e Gestor de Projetos · 30/12/2026

O OMDx recebeu em uma transação os 47 arquivos de `20261224210511` até `20261230162502` da revisão `6d52ebd`. O histórico do app passou de 103 para 150 registros. Não repetir o lote. A cópia privada foi restaurada em PostgreSQL 17 com `en_US.UTF-8` para reproduzir a coluna de busca gerada. O ensaio verificou reversão e compatibilidade. A conferência após a aplicação preservou o conteúdo de todas as colunas anteriores e os arquivos do Storage. Ver `mintlify/producao-symbach.mdx`.

O Gestor segue sem concessões. Preserve as filas existentes ao usar o OMDx. Não inicie consumidores globais para testar uma empresa. A agenda manual preexistente permaneceu ativa e a homologação exclui WhatsApp. O índice de e-mail normalizado e `get_user_access_snapshot` são migrações anteriores fora desse lote.

`20261105145200_scheduled_manual_action_points.sql` adiciona dias, horário e data inicial aos Action Points recorrentes, preservando os antigos sem agenda, e uma chave única por ocorrência. Aplicada ao OMDx em 05/11/2026; as três colunas, a coluna do slot e o índice único foram verificados. O cron ainda exige segredo e deploy.
`20261105145908_scheduled_manual_action_point_system_actor.sql` permite autoria nula somente quando há `scheduled_slot`, distinguindo disparo do sistema de teste manual. Aplicada ao OMDx em 05/11/2026.
`20261105160008_supabase_manual_action_point_cron.sql` ativa pg_cron/pg_net e agenda chamada HMAC a cada cinco minutos. O segredo fica no Vault; a fila HTTP recebe somente uma assinatura temporária. A aplicação depende do deploy compatível e ainda não foi feita.

`20261104203000_admin_company_action_points.sql` cria o cadastro manual privado de Action Points por empresa. RLS está ativo e somente service role tem leitura/escrita; o cadastro não ativa o agente ou contato Slack. Aplicada ao OMDx em 04/11/2026; tabela vazia, RLS e grants conferidos por consulta. O app local ainda precisa de revisão visual autenticada.

## Propósito

Contém configuração local e migrations SQL para a base Supabase de produção do Maturidade.

## Convenções

- Migrations devem ser versionadas, revisáveis e idempotentes quando possível.
- Toda tabela no schema `public` deve ter RLS habilitado.
- `next_auth` segue o schema esperado pelo Auth.js Supabase Adapter.
- `next_auth.users.email` é a fonte de unicidade de conta; migrations novas devem preservar a unicidade normalizada por `lower(trim(email))` sem apagar dados históricos.
- Funções `security definer` ficam em schema privado, nunca em schema exposto.
- `app_private.is_org_member()` e `app_private.can_access_diagnostic()` devem negar identidades que possuam papel `superadmin`; esse papel usa apenas policies e handlers administrativos explícitos.
- Seeds do Maturidade v1 são imutáveis; mudanças futuras criam nova versão de template.
- Campos adicionais do onboarding de aquisição ficam em `acquisition_campaign_fields` e suas respostas em `acquisition_leads.field_values`; não criar coluna dedicada para cada campo configurável.
- Ativos de gestão: `management_asset_versions.review_status` é o nome legado da coluna que guarda rascunho/publicado/substituído; não há etapa de revisão. `management_assets.status` comunica o que o cliente enxerga. Um trigger impede alterar versões publicadas, e um índice único parcial garante um único rascunho por ativo.
- `20261029210000_direct_management_asset_publishing.sql` permite publicar diretamente um rascunho e deixa de exigir o ciclo de revisão no salvamento administrativo. Normaliza versões abertas dos antigos estados editoriais para rascunho sem alterar conteúdo; os valores legados do enum e a coluna `review_cycle` permanecem apenas para compatibilidade histórica. Aplicada ao OMDx em 29/10/2026; o teste conectado `management-asset-direct-publish.sql` passou com ROLLBACK, e a leitura posterior confirmou as funções novas, ausência de fixtures e de versões abertas nos estados antigos.
- A busca dos ativos usa a configuração `public.pt_unaccent` (português sem acentos) e vetores `extensions.vector(768)` com o modelo gravado em `embedding_model`. `search_management_asset_chunks_for_organization` só é executável pela service role e filtra a organização antes do ranking.
- `app_private.slack_installations` guarda o token do bot por workspace e nunca recebe grant para `anon` ou `authenticated`.

- account_profiles preserva escolhas pessoais sem alteração pelo login Google, com FK para next_auth.users. Um trigger invoker sincroniza nome/foto com organization_people na mesma transação. specialists conserva IDs legados e usa exclusão lógica para preservar autorias. Ambas têm RLS e grants somente para service_role.

- `action_point_assignments` e `action_point_events` guardam a execução dos action points publicados (responsável do Slack, etapa, janela, cadência, progresso de 0 a 100 e histórico com frase de ação e detalhe; o tipo `resposta` é reservado para as respostas do líder ao agente). A seleção continua em `admin_deliveries.selected_action_point_ids`; o catálogo, no código. RLS habilitado e grants somente para service_role; a leitura e a escrita passam por handlers server-side que filtram pela empresa. A base foi conciliada pela migração idempotente action_point_atomic_update, aplicada ao OMDx em 19/10/2026; a migração antiga permanece compatível para bases novas.

- `20261012144255_client_onboarding_completions.sql` adiciona registro privado idempotente de conclusão inicial por empresa. Não reutiliza campos do onboarding operacional e não marca contas existentes como concluídas automaticamente. RLS e acesso SELECT/INSERT exclusivo de service_role. Migração aplicada no projeto OMDx em 12/10/2026; RLS e grants conferidos por consulta. Nenhuma empresa foi marcada como concluída.

- `20261012165000_slack_sector_leaders.sql` cria referências privadas setor/workspace/pessoa Slack e atribuições externas de pesquisa. Cargo só persiste quando sobrescrito. RPC de criação atômica exige dono e workspace conectado; `sync_diagnostic_leaders` envolve o caminho legado e inclui referências Slack, sem criar contas nem conceder acesso ao painel. RLS ativo e grants somente para service_role. Migração aplicada ao OMDx em 12/10/2026; testes transacionais em `supabase/tests/slack-sector-leaders.sql` usam fixtures fictícias e ROLLBACK.
- `20261102193948_diagnostic_without_leader_selection.sql` permite ativar pesquisa sem setor/liderança e cria um link geral de Time nesse caso. Mantém links por setor quando houver atribuições, autorização da função privada e retorno dos três grupos. Aplicada ao OMDx em 02/11/2026; teste transacional confirmou três links e status ativo, seguido de ROLLBACK sem diagnóstico persistido. EXECUTE segue exclusivo da service role.

- `last_edited_by_user_id` registra o ator autenticado ao criar/salvar rascunho de ativo. A leitura mostra `lastEditedBy` da versão publicada, resolvido pelo perfil da conta, em Editado por na barra de metadados. Histórico sem registro fica Não registrado; criador, especialista e publicador não são usados para inferir a última edição.

- `organization_asset_navigation` persiste ordem e ícones por empresa com RLS e grants somente service_role. `asset-navigation` define payload estrito e catálogo fechado; layout lê pela empresa da sessão, PUT /api/settings/asset-navigation exige dono cliente e ignora qualquer tentativa de escolher organização no payload. Sem localStorage nem modificação de documentos/categorias.


- 20261017130100_customer_management_asset_update.sql adiciona RPC privada security invoker, exclusiva service_role, que exige membership cliente e bloqueia superadmin. Atualização versionada e índice textual são atômicos, com lock do ativo e controle otimista por versão. Aplicada ao OMDx em 17/10/2026.

- 20261017131400_customer_asset_bulk_metadata.sql adiciona RPC privada security invoker para tipo/categoria em lote. Somente service_role, exige dono e nega superadmin, bloqueia em ordem estável, valida todos os IDs antes de qualquer alteração e mantém versões/conteúdo/índice. Aplicada ao OMDx em 17/10/2026; teste transacional com ROLLBACK passou.

- 20261017135944_management_asset_categories.sql adiciona criação/renomeação atômicas de categorias em preferences.categories, com chave estável, autorização de dono e unicidade normalizada de nome. Atualiza RPC de lote para aceitar pastas vazias e adiciona merge de navegação que preserva registro. Security invoker, grants só service_role. Aplicada no OMDx em 17/10/2026.

- 20261017141222_delete_management_asset_category.sql adiciona contagem de todos os documentos e exclusão atômica com transferência obrigatória. Pode criar destino na mesma transação. Registros de supressão impedem reaparecimento de categorias padrão vazias; ordem/ícone são removidos. RPCs privadas invoker, só service_role. Atualiza criação/renomeação e lote para considerar padrões excluídos. Aplicada ao OMDx em 17/10/2026.


delivery_revision_snapshots (19/10/2026) separa rascunhos privados, snapshot público e histórico append-only. save_admin_delivery_revision serializa pelo diagnóstico, revalida superadmin e só promove conteúdo em publish; save conserva a versão pública. Teste delivery-revisions.sql passou com ROLLBACK. action_point_atomic_update adiciona base faltante e RPC que une estado/histórico, autorização e concorrência. Teste action-point-atomic-update.sql passou com ROLLBACK.


`20261019154336_atomic_anonymous_responses.sql`, aplicada ao OMDx em 19/10/2026, adiciona recibos privados e RPC invoker exclusiva service_role para sessão/respostas atômicas. Lock do diagnóstico serializa envio com encerramento; valida template completo, prazo inclusivo São Paulo e link vigente. Hash aleatório por tentativa/link permite reconhecer reenvios sem identificar pessoas. Conteúdo divergente para a mesma chave é conflito. Não amplia escopos Slack nem altera a política anônima.


20261019155929_organization_specialist_assignment.sql foi aplicada ao OMDx em 19/10/2026. Tabela privada preserva especialista principal e versão mesmo na remoção; RPCs invoker exclusivas service_role revalidam papel, empresa, especialista ativo e conflito. Histórico real inclui coletas encerradas e usa revisão privada antes do snapshot, conservando especialista explicitamente removido. Sugestão principal só vale sem atribuição editorial anterior.

A12: `20261019161110_atomic_admin_asset_save.sql` salva ativo e rascunho em uma transação, revalidando ator/revisão/estado antes da escrita. `20261020105016_customer_asset_conflict_http_status.sql` troca conflito permanente por PT409 no editor do cliente e limita espera de locks. `20261020105103_permanent_conflict_codes.sql` corrige o mesmo código em cinco funções de categorias/lote/Action Points, preservando assinaturas e grants. Aplicadas ao OMDx; nenhuma função privada continua lançando 40001 customizado. Não reutilizar esse SQLSTATE para regras de negócio.

A03: `20261020110237_asset_adherence_model.sql` aplicada ao OMDx após ensaio integral com ROLLBACK. Cria regras/ciclos/fatos privados imutáveis, índices de FKs/empresa/período, validação de origem publicada e responsável, unicidade de oportunidade entre revisões e gravação idempotente de fatos. Nenhum ciclo/contato externo é gerado automaticamente.

A04: 20261020111612_asset_adherence_routine_lifecycle.sql aplicada ao OMDx após ensaio com ROLLBACK. Pausa/retomada em eventos privados imutáveis com ator/motivo, concorrência e reentrada; trigger impede oportunidade nova durante pausa. Não altera ciclos ou fatos existentes.

A04: 20261020112821_admin_adherence_operations.sql aplicada ao OMDx. Adaptação cria revisão imutável; criação une primeira atribuição e histórico; transferência grava todas as revisões e atribuição atomicamente, preservando ciclos antigos. Trigger diferido impede trocar/remover responsável pela API anterior deixando acordos divergentes. RPC de leitura do cliente exige membership, acesso ao diagnóstico e seleção publicada. Tabela privada de recibos tem RLS, índices e grants SELECT/INSERT somente service_role.

A15: 20261020130040_slack_durable_delivery.sql aplicada ao OMDx. Fila privada por event_id único, payload consistente e instalação ativa; índices de empresa/workspace/pendentes. Reserva exclusiva com expiração, até cinco tentativas; resposta preparada precede envio. Processo morto durante envio fica Incerto; antes do envio pode ser recuperado. Retry administrativo revalida superadmin, empresa e updated_at e recusa Incerto. Sem grants públicos ou security definer novo.

A09: 20261020131441_verified_slack_identity.sql aplicada ao OMDx. Desafios SHA-256 de dez minutos, intervalo mínimo de trinta segundos, revogação de anteriores, consumo idempotente somente pelo mesmo evento reservado e duas unicidades impedem tomada de vínculo entre contas. Desvincular conserva prova histórica e revoga desafios. Identidade não concede acesso nem cria pessoas; ausência de instalação/membership retira a conciliação. Todas as tabelas privadas com RLS, índices e funções invoker exclusivas service_role.

A05: migrações routine_contact_scheduler, routine_scheduler_fairness, routine_contact_source_guards, routine_event_contacts e routine_event_contact_cycle_id aplicadas ao OMDx. Políticas imutáveis desativadas por padrão; público/horário/cotas com revalidação transacional, cursor por rotina, ocorrência atestada e fila durável. Segunda migração evita monopolização do lote; terceira bloqueia nova oportunidade/contato com versão anterior; última corrige referência ao UUID do ciclo detectada no teste de ocorrência. Sem políticas reais ativadas ou scheduler externo criado.

A05: routine_policy_recheck faz a reserva reavaliar contato recebido/adiado quando há política mais recente, sem antecipar falhas/Retry-After. Evita atualizar linhas de envio dentro do lock de salvamento da política. Regressão A15 e agenda passaram com ROLLBACK.


A06: routine_execution_replies e customer_routine_execution_records aplicadas em 20/10/2026. Proposta sem escrita, confirmação atômica idempotente, conflito por fato/progresso mais recente, expiração e cancelamento. Fatos Slack preservam evento/pessoa/workspace com ator de conta nulo; manuais continuam exigindo conta. Leitura privada paginada revalida acesso e identidade. Teste transacional passou com ROLLBACK; fixtures visuais foram removidas. Nenhum envio externo ou deploy do app.


A07: routine_human_supervision e bounded_routine_reminders aplicadas em 20/10/2026. Revisões humanas preservam fato/origem/ator, transação e reentrada; orientação e prazo de retorno não alteram o prazo da oportunidade. No máximo um lembrete após 24h sem retorno e dentro da mesma política/cota, com cursores justos por ciclo. Toda política real permanece desativada e não foi criado cron. Testes transacionais e regressões A05/A06 aprovados com ROLLBACK.

## Exclusão administrativa integral

20261029150529_admin_company_deletion.sql cria RPC invoker privada, search_path vazio, limite de 100 organizações, autorização superadmin revalidada, locks ordenados e validação integral antes da exclusão. Remove dependências históricas explicitamente, sem desabilitar triggers/FKs; protege organizações administrativas e jobs Slack em processamento. Exclui contas exclusivas, perfis, credenciais e sessões via FK; contas com referência de domínio externa são mantidas. Remoção de membership gira a versão de sessão. Grants DELETE de históricos são exceção exclusiva de service_role para esta finalidade. Investigação é tratada quando suas tabelas existem no schema, inclusive bases antigas sem esse módulo. Don executou a migração manualmente no OMDx em 29/10/2026 após falhas da ferramenta. Consulta posterior confirmou a função invoker com EXECUTE para service_role e sem acesso anon/authenticated. O teste conectado admin-company-deletion.sql passou com fixtures e ROLLBACK. Nenhuma empresa real foi apagada durante a verificação; a exclusão real permanece uma ação separada confirmada pelo operador. A chamada REST de verificação não foi concluída por timeout da revisão automática; não confundir o teste SQL com validação ponta a ponta da interface.


20261029164548_preserve_global_admin_company_deletion.sql substitui a proteção de empresas com superadmin: antes da exclusão, conserva os vínculos globais existentes na organização interna de domínio reservado global-admin.directscal.invalid. Não promove clientes/admins. O registro técnico fica fora da aquisição e não pode ser apagado pela RPC. A empresa original é removida integralmente; sessões giram normalmente e podem exigir novo login. Migração e validação conectadas pendentes até aplicação.

A nova migração passou no teste transacional PGlite com fixtures, incluindo exclusão da empresa do ator, preservação do acesso global e rollback. A aplicação remota não foi executada: revisão automática retornou Selected model is at capacity. Aplicar 20261029164548_preserve_global_admin_company_deletion.sql e executar novamente supabase/tests/admin-company-deletion.sql no OMDx antes de validar pela interface.


Atualização de 29/10/2026: após a aplicação manual da segunda migração, o teste atualizado foi executado diretamente no OMDx e passou com ROLLBACK. Confirma exclusão da empresa do ator global, preservação do superadmin no registro interno, contas exclusivas/compartilhadas, cascatas, sessões e proteção do registro técnico. O erro PT409 relatado antes vinha do teste antigo (array[v_org,v_global], que esperava PT403), incompatível com a nova regra. A nova regra está validada no banco; a exclusão real pela interface permanece com o operador.

# Arquivos prontos da empresa

`20261031230000_customer_uploaded_documents.sql` cria o bucket privado `customer-documents`, a tabela `customer_documents` com RLS e sem grants para cliente, e uma função privada para a operação criar categorias no registro existente. Aplicada ao OMDx em 01/11/2026 (versão remota `20261101162707`); tabela, função, bucket privado e grants conferidos por consulta. O endpoint de download verifica membership no servidor; não criar política pública no bucket.

`20261101165000_agent_provider_connections.sql` cria `app_private.agent_provider_connections` para Anthropic, OpenAI e Gemini e a RPC invoker de seleção atômica por superadmin. Chaves chegam cifradas do servidor; banco nunca recebe segredo bruto. RLS ativo, sem grants para cliente, leitura/escrita só pela service role. Aplicada ao OMDx em 01/11/2026; tabela, função e grants conferidos. Trocar `AUTH_SECRET` exige recadastrar chaves salvas pelo painel.

`20261102230000_user_access_snapshot.sql` cria `app_private.get_user_access_snapshot(uuid)`: leitura única (security invoker, search_path vazio, EXECUTE só service_role) de versão de sessão, conta, vínculos, empresa da sessão (superadmin primeiro), perfil, módulos, onboarding e instalação Slack não revogada da empresa principal. Não grava nada nem decide autorização. O app funciona sem ela (fallback em consultas paralelas). **Pendente de aplicação no OMDx**; depois de aplicar, rodar `supabase/tests/user-access-snapshot.sql` e reiniciar/redeployar o app.
# Acompanhamento de Action Points manuais

`20261104211000_manual_action_point_followups.sql` adiciona ciclos de envio e relatos estruturados em `app_private`, com RLS ativo e acesso somente por service role. O índice parcial impede dois envios abertos por ação. O ciclo guarda snapshot da ação e da versão do ativo; o relatório é único por job do evento Slack. Envios incertos não recebem retry automático.

`20261104212000_manual_action_point_report_confirmation.sql` adiciona confirmação de autoria do resumo por um segundo evento Slack. Propostas não confirmadas não aparecem como relatos do cliente.

`20261104213000_manual_action_point_confirmation_grant.sql` permite ao service role atualizar somente os dois campos de confirmação; a proposta original permanece imutável.

`20261104214500_manual_action_point_repeat_tests.sql` restringe o índice único aos estados `preparado` e `enviando`. Ciclos `enviado` coexistem para permitir novas perguntas de teste, com respostas isoladas por thread. O bloqueio de `incerto` permanece na data-source.


As migrações `scheduled_manual_action_points` e `scheduled_manual_action_point_system_actor` foram aplicadas no OMDx em 05/11/2026. `supabase_manual_action_point_cron` ativa pg_cron/pg_net e agenda chamada assinada a cada cinco minutos; o segredo fica no Vault e a fila HTTP só recebe assinatura temporária. Aplicação desta última migração depende do deploy compatível. Elas adicionam dias/horário/início, slot único e autoria nula apenas para ocorrências automáticas; cadastros antigos continuam sem agenda até edição.

As migrações google_meet_memory e google_meet_schedule separam dados e cron assinado de dez minutos. No OMDx, só google_meet_memory foi aplicada (20261223210614). A agenda permanece fora desta entrega. Ver mintlify/implementacao-memoria-organizacional.mdx.

No OMDx, 20261223213502 symbach_sprint_operations_20261223 reúne os onze arquivos locais de 20261223190000 a 20261223204000. Confira e reconcilie o histórico antes de db push. Não reaplique o lote. Ensaio de RPCs com dados sintéticos encerrado por rollback, sem ativar envios ou agendas.
