# Verificação transacional do banco

DIR-20. A linha `project_contacts.schedule_id` em `beta-release-readiness.sql` verifica a chave anterior pela definição e a nova pela FK composta validada e pelas três unicidades parciais, inclusive os predicados. Preserve o teste de equivalência por renomeação e as duas falhas induzidas em `regression.mjs --native`. Envie toda a transação em uma chamada de `db.exec`, pois o adaptador nativo cria um psql por chamada. Veja o ensaio em `mintlify/producao-symbach.mdx`.

Scripts SQL usam fixtures fictícias em uma transação seguida de ROLLBACK. Não chamam Slack, não enviam convites e não mudam contas reais. Uma exceção interrompe o teste; sucesso exige chegar ao SELECT final. Rodar somente após aplicar a migração correspondente. Asserções cobrem autorização, atomicidade, isolamento por empresa e compatibilidade dos diagnósticos.

`management-asset-direct-publish.sql` verifica publicação direta de rascunho, atualização administrativa sem periodicidade, compatibilidade de versão legada aberta, publicação pelo dono sem aprovação, índice vigente e grants. Usa apenas fixtures fictícias e ROLLBACK; executar após `20261029210000_direct_management_asset_publishing.sql`.


customer-management-asset-update.sql cria apenas ativo fictício em transação com ROLLBACK, usando membership de dono existente como contexto. Verifica v1 preservada/v2 publicada, editor, índice, isolamento, conflito de versão, rascunho aberto e rollback de publicação inválida. Executado no OMDx em 17/10/2026 sem persistir fixtures.

customer-asset-bulk-metadata.sql é uma exceção explícita ao uso de fixtures: seleciona dois ativos publicados existentes de uma organização com dono, altera metadados apenas dentro da transação e executa ROLLBACK. Confere atualização de ambos, preservação da versão, falha atômica por ID ausente, ator sem membership e categoria desconhecida. Não persiste alterações; executar somente com suporte a transação integral e após a migration. Executado no OMDx em 17/10/2026.

- management-asset-categories.sql verifica pasta vazia, movimentação para categoria persistida, renomeação dos ativos, conservação de ícone, duplicatas e autorização. Usa contexto existente com alterações inteiramente revertidas por ROLLBACK; sem efeitos duráveis. Executado no OMDx em 17/10/2026.

- delete-management-asset-category.sql cobre vazio, destino obrigatório, mesma pasta, criação/transferência atômicas, arquivados, preservação da versão, supressão de padrão e dono. Contexto de empresa existente, tudo revertido por ROLLBACK. Executado no OMDx em 17/10/2026.


delivery-revisions.sql cria fixtures e testa V1 publicada, V2 privada, republicação, histórico, autorização e grants. action-point-atomic-update.sql testa rollback quando evento falha, concorrência, etapa, empresa, papel e seleção publicada. Ambos foram executados no OMDx em 19/10/2026 com ROLLBACK.


`atomic-anonymous-responses.sql` injeta falha de resposta por trigger temporário restrito à fixture e verifica rollback de sessão/recibo. Confere retomada, ordem das respostas, chave conflitante, conjunto incompleto, prazo/link vencidos, encerramento e grants. Tudo, inclusive trigger e fixtures, termina em ROLLBACK; executado com sucesso no OMDx em 19/10/2026.


organization-specialist-assignment.sql verifica persistência/troca/remoção, versão desatualizada, papel, empresa distinta, especialista arquivado, histórico real, sugestão inicial e preservação de rascunho explicitamente sem responsável. Executado com ROLLBACK no OMDx em 19/10/2026.

A12: `atomic-admin-asset-save.sql` verifica revisão esperada, transição de estado e rollback de metadados/conteúdo com falha injetada no rascunho; executado com sucesso e ROLLBACK em 20/10/2026. Reexecutados também customer-management-asset-update, customer-asset-bulk-metadata, management-asset-categories, delete-management-asset-category e action-point-atomic-update após PT409, todos com sucesso e ROLLBACK.

A03: asset-adherence-model.sql usa somente fixtures fictícias e ROLLBACK. Cobre empresa/ator, origem publicada, pessoa atribuída, fuso, oportunidade duplicada entre revisões, conflito, reentrada, evidência obrigatória, revisão do relato vigente e privilégios reais de service_role. Executado após aplicar a migração em 20/10/2026.

A04: asset-adherence-model.sql inclui recusa do dono na operação DirectScal, pausa/retomada com service_role, reentrada, sessão antiga, bloqueio/liberação de novos ciclos e preservação de evidências anteriores. Teste aprovado com ROLLBACK após a migração de ciclo de vida.

A04: admin-adherence-operations.sql verifica criação/adaptação, origem imutável, reentrada, conflito, rollback da primeira atribuição por versão inválida, transferência de duas rotinas, falha injetada na última revisão com rollback integral, leitura autorizada do cliente e trigger diferido sob service_role. Executado após migração com ROLLBACK. Nenhuma mensagem externa.

A15: slack-durable-delivery.sql usa contexto da instalação existente somente para referências, cria eventos fictícios privados em transação e termina em ROLLBACK. Não chama Slack. Cobre idempotência, conflito, lease exclusivo/forjado/expirado, limite final, preparação/envio/confirmação, Retry-After, Incerto não reenviável, retry com versão e papéis, grants e execução com service_role. Executado com sucesso após migração.

A09: verified-slack-identity.sql cria somente usuários/empresas/instalações fictícios com token não utilizável, dentro de transação com ROLLBACK. Cobre sessão/papel/empresa, rate limit, lease errado, consumo/reentrada, reuso por outra pessoa/evento, mesma pessoa em duas contas, expiração, revogação da instalação, remoção do membership, desvinculação e grants. A15 também passou a usar fixtures integralmente fictícias; não modifica nem depende de uma instalação real. Ambos reexecutados com sucesso.

A05: routine-contact-scheduler.sql usa somente empresas/usuários/instalações/ativos fictícios e ROLLBACK. Testa política/papel/versão, job/ciclo únicos, cota e janela, adiamento sem tentativa, pausa e denominador preservado, revogação/arquivo/versão antiga, cursor/grants e ocorrência explícita idempotente. Trigger temporário condicionado à fixture falha no recibo e confirma rollback de ciclo/job; nenhum DDL/fixture persiste. Executado com sucesso após correção do UUID.

A05 também verifica que política nova reavalia adiamento e pausa sem antecipar Retry-After de falha confirmada. A15 reexecutada após essa mudança e aprovada.


A06: routine-execution-replies.sql cobre ciclo/lease/pessoa, proposta sem escrita, confirmação/reentrada, rollback do histórico, relato concorrente, exceção não aprovada automaticamente, progresso sem mudar etapa, leitura, expiração/cancelamento, retirada da publicação, instalação revogada, outro tenant e leitura própria por vínculo. Fixtures fictícias, grants reais service_role e ROLLBACK. Executado com sucesso após as duas migrações.


A07: routine-human-supervision.sql cobre autorização, revisão do fato vigente, evidência obrigatória para validar, devolução, exceção, orientação, retorno sem alterar a oportunidade, reentrada/conflito, autoria, grants e falha injetada no histórico. bounded-routine-reminders.sql cobre unicidade, conversa recente sem virar execução, mesma referência/thread, cancelamento após relato e grants. Ambos fictícios com ROLLBACK. Agenda A05 e conversa A06 reexecutadas após mudança de unicidade, aprovadas.


A14: customer-password-recovery.sql verifica emissão/expiração/consumo, identidade, rate limit, reserva/retry, conflito, revogação, grants e rollback de falha. isolated-atomic-acquisition.sql verifica isolamento por nome/domínio, conta existente, reentrada Google e rollback integral. Ambos passaram com fixtures fictícias e ROLLBACK; nenhuma senha real ou e-mail alterado.


A17: agent-operational-gap-reviews.sql passou com fixtures fictícias e ROLLBACK: autoria/papel, tenant, responsável, evidência, reentrada, conflito, reabertura e preservação da consulta original. Nenhum envio externo.


A10: routine-result-baselines.sql passou com ROLLBACK: captura automática, média/contagem, ausência sem score, imutabilidade, vínculo de versão, tenant/papel/grants e nenhuma sessão individual copiada. Regressões asset-adherence-model e admin-adherence-operations reexecutadas com sucesso.


A18: aggregate-boundaries.sql passou com ROLLBACK após fixar search_path da função de agregados. Confere média/contagem e execução restrita; authenticated permanece sem EXECUTE. Não foi criada policy permissiva ou acesso de superadmin ao app do cliente.


A10/A12: routine-result-baselines verifica também tentativa de excluir ativo já vinculado, recusa por FK e preservação de ativo/base, tudo em ROLLBACK.

`admin-company-deletion.sql` usa empresas/contas/rotinas/ativos/pesquisas fictícias e ROLLBACK. Cobre papéis, confirmação, duplicatas, lote com ID ausente, proteção de superadmin, job Slack ativo, cascatas, exclusividade de conta e rotação de sessão compartilhada. Executar no ambiente de destino somente após aprovar/aplicar a migração.

Verificado em 29/10/2026 no PostgreSQL embarcado local (PGlite), reconstruído por leitura do schema: tabelas, constraints, triggers, funções e grants. Inclui rollback após a remoção. Tipo vector substituído por text e configuração textual por português somente no harness temporário; busca não é exercitada. Após a execução manual da migração por Don no OMDx, o teste foi reexecutado no Supabase conectado em 29/10/2026 e retornou sucesso para autorização, lote atômico, cascatas, contas exclusivas/compartilhadas e sessões. Transação encerrada com ROLLBACK, sem alterações duráveis em dados reais. Grants da função também conferidos: service_role pode executar; anon e authenticated não podem.


admin-company-deletion.sql passa a excluir também a empresa do ator global. Confere remoção da organização original, vínculo global no registro interno, proteção somente desse registro, exclusão das contas de cliente e preservação de conta externa. Fixtures e ROLLBACK.


Atualização de 29/10/2026: após a aplicação manual da segunda migração, o teste atualizado foi executado diretamente no OMDx e passou com ROLLBACK. Confirma exclusão da empresa do ator global, preservação do superadmin no registro interno, contas exclusivas/compartilhadas, cascatas, sessões e proteção do registro técnico. O erro PT409 relatado antes vinha do teste antigo (array[v_org,v_global], que esperava PT403), incompatível com a nova regra. A nova regra está validada no banco; a exclusão real pela interface permanece com o operador.

`user-access-snapshot.sql` cria contas, empresas, vínculos, perfil, onboarding e instalações Slack fictícias e termina em ROLLBACK. Confere ordem dos vínculos, precedência do superadmin na empresa da sessão, empresa principal pelo vínculo mais antigo, perfil persistido, módulos, onboarding, instalação revogada versus ativa, conta inexistente e ausência de EXECUTE para anon/authenticated. Ainda não executado: depende da migração `20261102230000_user_access_snapshot.sql`.

shared-pipelines.sql usa empresas e contas descartáveis, executa RPCs como service_role e reverte a transação. Cobre papéis, reentrada, remoção, versão, ordem, seleção mista e preferências. Executado localmente pelo teste work-pipelines.test.ts.

beta-release-readiness.sql é uma consulta de metadados somente de leitura para ambientes com pg_cron. Confere assinaturas e EXECUTE, RLS e SELECT do servidor, chave de contatos e quantidade de agendas manuais ativas. Comparar também o histórico e os corpos das funções antes de liberar. Não retorna comandos nem registros de clientes.

O ensaio --release reutiliza beta-release-readiness.sql. A CTE dependencies confere nomes de colunas e cada privilégio separadamente nas 15 tabelas. A presença de uma assinatura anterior é pré-requisito, sem atestar o corpo da função ou o resultado de uma atualização.

Inclua evolution_guides(uuid,uuid) na verificação de privilégios do Beta. O ensaio local aplica dez migrações. Inclua também project_reply(uuid,uuid,boolean) no inventário de permissões. A presença da assinatura não confirma o filtro por dono.

A consulta inclui meet_sync_guard e os pré-requisitos das duas tabelas do Meet. Não lê credenciais nem transcrições. O histórico pode agrupar migrações com outras versões. Compare o conteúdo antes de aplicar qualquer arquivo.

A leitura de prontidão verifica o índice único válido de e-mail normalizado em next_auth.users. Preserve os testes de unicidade literal, criação do índice e omissão por colisões no banco descartável. Não corrija duplicatas automaticamente.

## Regressão a partir de uma base vazia

Rode `node supabase/tests/regression.mjs` na raiz. O PGlite usa apenas memória, papéis locais, vector e unaccent. Os catálogos de Storage e cron são mínimos. O runner omite o ajuste cadastral de uma conta específica, as duas agendas HTTP e os quatro cadastros de especialistas. Usa gen_random_uuid do PostgreSQL em vez de instalar pgcrypto. Não exporte essa seleção como plano de atualização do OMDx.

Antes da exclusão administrativa, confira a proibição de DELETE ao servidor no histórico de rotinas. Depois da migração, a função invoker delete_admin_companies exige esse privilégio. Preserve as recusas de UPDATE ao servidor e de acesso direto a anon e authenticated nas duas etapas. No teste de edição atômica, a revisão inicial antecede o instante da transação para que o trigger com now() represente uma nova versão mesmo em relógio de milissegundos.

A cópia das duas empresas com dois documentos publicados é anterior a work_mother_offers. Restaure em instância independente, compare catálogo, contas vinculadas, papéis e conteúdo, reaplique o restante e teste sessão e esteiras. Cada outro arquivo SQL desta pasta precisa executar em transação com ROLLBACK. A consulta beta-release-readiness é tratada à parte. Este ensaio complementa --release e --rollback, que exercitam dados e versões anteriores do aplicativo.

## Banco nativo e jornada no navegador

`node supabase/tests/regression.mjs --native` requer PostgreSQL 17 com utilitários no PATH, vector, pgcrypto e unaccent. Em Unix, use uma conta sem privilégios de root. O runner cria o próprio cluster em diretório privado temporário, sem TCP, com ambiente restrito. Não recebe URL de banco. As transações concorrentes de `concurrency.mjs` deixam dados apenas no cluster descartável. O servidor deve confirmar a espera da segunda conexão em pg_blocking_pids antes do commit, salvo no teste SKIP LOCKED em que o segundo consumidor deve retornar sem trabalho. O modo padrão em memória continua disponível.

Na execução nativa, adie o índice normalizado e a leitura consolidada para representar duas ausências do destino. Verifique a colisão fictícia em transação revertida. O backup anterior ao lote é restaurado em outro banco por pg_restore. Preserve a comparação de catálogo, corpo do escritor, papéis e versões. Não use o ensaio como instrução de migração de produção.

Com `--native --journey`, use uma cópia compilada sem .env, PostgREST no PATH e Chromium do Playwright. O PostgREST acessa somente a cópia restaurada pelo socket Unix. A ponte HTTP local valida a chave efêmera e remove /rest/v1. As sessões Auth.js são sintéticas. Preserve a prova de sucesso e recusa em tarefas, comentários e arquivos, inclusive após remover acesso. Acrescente `--access-fallback` para executar antes da instalação do snapshot e exigir a leitura alternativa. A jornada usa o cenário existente em tests/e2e/company-journey.spec.ts. Não subir um segundo serviço de entrega nem usar credenciais do projeto.

Em `postgrest-journey.mjs`, mantenha o PostgREST descartável em `PGRST_LOG_LEVEL=crit`. O nível warn registrava os filtros da consulta de conexão do Meet, incluindo IDs de empresa e usuário. A ponte mantém os caminhos sem a consulta em memória para as asserções e imprime apenas totais por status HTTP a partir de 400 para o PostgREST. O Storage tem verificação própria. Execute Processos e Agentes nas duas leituras de sessão e confira a contagem de 406 sem a URL do PATCH. Não aplique esse ajuste do laboratório à hospedagem.

Execute `--native --account` separadamente nas mesmas condições. Repita com `--access-fallback`. A campanha e os perfis de administração são fictícios. As inscrições criam as credenciais no banco restaurado. O teste usa o login por senha do Auth.js e exige que o primeiro acesso passe por /onboarding quando a empresa não tiver conclusão nem Slack ativo. Preserve a verificação de cinco inscrições distintas, inclusive uma disputa entre duas requisições.

O adaptador de testes redireciona a consulta de CNPJ e o envio do Resend para a ponte local. A caixa de entrada em memória aceita apenas o remetente e o destinatário fictícios previstos com a chave temporária. Aguarde também a confirmação da entrega no banco. Verifique o recibo, a troca na mesma aba, a recusa de reutilização, a invalidação das duas sessões e a entrada com a nova senha. Não imprima link, cookies ou credenciais.

## Retorno de login e instalação

Execute `node supabase/tests/regression.mjs --native --oauth` e repita com `--access-fallback` no build limpo. Esse modo termina após as verificações da cópia restaurada. A suíte geral de SQL e concorrência é independente. Mantenha `sprint-fetch.cjs` antes de `oauth-fetch.cjs`. A descoberta OIDC, a troca de código com PKCE e a instalação do Slack usam provedores locais com chaves efêmeras. O Playwright controla cookies sem seguir redirecionamentos externos.

`oauth-journey.mjs` exercita os handlers reais com duas contas do mesmo domínio. Uma delas consta na lista corporativa com outro papel inicial. A segunda entra pelo vínculo existente. Compare empresas, nomes, papéis e vínculos antes e depois. Verifique e-mail não confirmado e conta sem acesso, retorno Slack sem sessão, mudança de conta e workspace ativo em outra empresa. As recusas esperadas produzem duas mensagens fixas de autenticação e uma de OAuth do Slack. Não registre códigos, cookies ou tokens. Exija fila vazia e nenhuma agenda ativa.

Use os mesmos contextos do retorno OIDC ao criar a esteira e a oferta de cada empresa. Não injete sessões na segunda etapa. Confira a ausência da esteira na lista da outra conta, o 403 ao ler e gravar e a permanência exclusiva da oferta original na releitura. Nenhum dono pode consultar a aquisição administrativa. A conta recusada precisa continuar sem acesso às esteiras.

O cenário também requer o Chromium do Playwright. O botão Entrar com Google solicita retorno para `/entrar`. Intercepte a autorização do provedor antes da rede, mantenha o mesmo identificador fictício por conta nas reentradas e deixe o Auth.js trocar o código via ponte local. A primeira entrada leva à configuração inicial. Depois das instalações simuladas, alterne as duas contas na mesma aba sem limpar cookies ou armazenamento pelo teste. Confira a empresa na sessão, a Visão geral e a oferta visível no quadro. A cada saída pela interface, exija sessão vazia e 401 nas esteiras. Ao terminar devem restar duas contas, dois vínculos Google e as empresas e permissões originais.

### Conferência acompanhada do Google

Na mesma compilação limpa, rode `node supabase/tests/regression.mjs --native --google-check` com e sem `--access-fallback`. O Chromium usa contas descartáveis, o emissor local e a saída pelo botão de configuração entre as duas entradas. O carregamento adicional `google-only.cjs` restringe o fetch do servidor aos serviços locais e aos endereços exatos de identidade do Google. No modo automático, os adaptadores locais continuam interceptando o Google.

Somente para o ensaio autorizado, com a pessoa presente, substitua `--google-check` por `--google-manual`. Injete no processo apenas o cliente OAuth (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`) e as duas contas distintas (`SYMBACH_TEST_EMAIL_A`, `SYMBACH_TEST_EMAIL_B`). Nunca use arquivos de ambiente no diretório de compilação, argumentos contendo segredos, sessão injetada ou interceptação do navegador da pessoa. Use uma janela privada em `http://localhost:3000/entrar` por até cinco minutos. Entre em A, saia na configuração inicial, entre em B e feche a janela privada. O servidor escuta somente no loopback. Não reutilize a porta de outra instância.

O modo acompanhado não inicia Playwright, Slack ou consumidores. O PostgreSQL restaurado recebe e-mails por parâmetros, elimina tokens do provedor antes da gravação e é descartado no encerramento normal ou na interrupção da espera. A verificação observa a consulta HEAD dos setores na configuração de cada empresa, os dois vínculos únicos e a recusa de Hoje e Equipe sem concessões. Não registre URLs com parâmetros, nomes, códigos, e-mails ou cookies. O cruzamento de leituras e gravações continua em `--oauth` com provedores simulados. O aceite real exige a participação das duas contas.

## Storage em disco

`--native --storage` usa o mesmo build limpo e requer zip e uma cópia isolada do Supabase Storage v1.112.8. Defina SYMBACH_STORAGE_DIR como a raiz que contém dist/start/server.js e migrations/tenant e SYMBACH_STORAGE_NODE como o executável do Node 26. Não substitua o Node 24 do painel. No macOS com Node 26.15.1, npm 12.2.1 e ferramentas de compilação, a preparação usou npm ci --ignore-scripts, node-gyp rebuild no módulo fs-xattr com os headers do Node 26 e node build.js no repositório oficial do Storage.

O serviço usa o socket do cluster criado pelo teste. Renomeie também a tabela auxiliar de buckets antes de inicializar o schema real, pois a migração 0014 do Storage busca o nome da tabela em todos os schemas. Preserve a configuração do bucket, a autenticação do serviço, o bloqueio de acesso direto e a comparação dos bytes em disco. A simulação de concorrência retira uma pasta pela RPC real após o POST do objeto e antes de devolver a resposta ao app. A limpeza exige ausência de metadados e de arquivos no disco, inclusive após a retirada normal. Repita com --access-fallback. Nunca use URL ou chaves de projeto externo.

## Processos e revisão editorial

Execute `--native --processes` e repita com `--access-fallback`. O cenário reaproveita a reunião privada de agents-journey.mjs, com provedor fictício e usuários descartáveis. Rode os testes do catálogo e de Processos antes de process-journey.mjs verificar os dados pela API. Preserve os dois documentos iniciais e confira os cinco novos registros editoriais, incluindo arquivados.

Somente na cópia restaurada, uma sequência faz o segundo INSERT de um lote falhar após a geração. O incremento da sequência sobrevive ao rollback e permite uma nova tentativa. Verifique os IDs, as versões, o tempo de revisão e a ausência de trechos de versões nunca publicadas. O arquivamento pode manter trechos históricos no banco. Confirme a exclusão da busca do Assistente após arquivar, sem usar um provedor externo.

Na verificação S10.04, process-journey.mjs cria uma coleta encerrada com nota 3,75 antes da primeira publicação. Confira general_score após o primeiro ciclo editorial e novamente após o clique duplo em Publicar versão 1 de um guia do lote recuperado. Exija um POST de transição com resposta 200, uma única versão textual '1' vigente no banco, um único link na intervenção certa e a mesma data em Brasília no documento aberto. Use o conteúdo principal visível da Biblioteca para excluir a página anterior que pode permanecer oculta. A conferência da nota persistida não recalcula as respostas.

## Reversão com dois builds

Para `--native --rollback`, use o mesmo ambiente limpo de `--native --journey`, com pg_basebackup no PATH. Aponte SYMBACH_ROLLBACK_DIR para outro checkout descartável de 12da1881a308bbfaecb64b6294c522ece748ef72 com npm ci e sem .env. O runner recompila essa cópia com Webpack e acesso às fontes. A página de especialistas consulta a réplica local durante a compilação. Nunca use a pasta em que alguém está desenvolvendo ou executando uma aplicação. Repita com --access-fallback.

Em rollback-journey.mjs, encerre cada servidor antes do seguinte. O primeiro grava pela candidata no banco restaurado. O segundo só vê uma réplica em recuperação, com socket exclusivo, sem TCP, sem primary_conninfo e sem LISTEN do PostgREST. Confira a recusa 25006 no UPDATE direto e 0A000 ao pedir transação de escrita pelo PostgREST. Uma resposta 400 isolada não comprova a proteção. Compare o conteúdo antes e depois da leitura. Pare a réplica antes de retomar pela candidata. Preserve a recusa de edição obsoleta, a reserva incerta e a fila vazia. Não promova a réplica nem use dados externos.

`node supabase/tests/regression.mjs --native --agents` usa o build isolado e o PostgREST local. Repita com `--access-fallback`. `agents-journey.mjs` prepara duas empresas, uma segunda dona e um membro. Simula o retorno OAuth e o Google, testa a troca de conta no navegador e interrompe uma leitura com a desconexão pela API. A verificação final consulta o catálogo e exige ausência de agendamentos, entregas e vínculos Slack. Não use credenciais reais.

Para `node supabase/tests/regression.mjs --native --routines`, use o mesmo build limpo de `--journey` e repita com `--access-fallback`. Em `routine-journey.mjs`, o transporte Slack só atende em loopback. Os eventos e botões chegam em pares simultâneos com assinatura descartável. Confira a vinculação do perfil, a separação entre uma thread manual e uma decisão de acordo na mesma DM, a revisão e o isolamento das empresas.

Para conferir o painel do cliente, crie uma resposta completa e publique a entrega por `save_admin_delivery_revision`. O proxy de testes aceita uma segunda chave efêmera só em `--routines` e apenas para GET de `/rest/v1/diagnostics`. Encaminhe a autorização original da sessão ao PostgREST para aplicar RLS. Verifique também as leituras dos acordos e registros. Não substitua o JWT do cliente por uma sessão de serviço.

Em `checkCustomerRoutines`, abra as duas tabelas por teclado e confira se cada botão aponta para o grupo correto. Exija a data da ação, uma única justificativa por revisão e o PDF da coleta. A segunda empresa deve receber a página vazia mesmo com o ID da primeira. Confirme as recusas do download para outra empresa, operação global e visitante. O total de mensagens do simulador deve ser o mesmo antes e depois das leituras.

O ensaio exige o banco descartável `copia` sem TCP. Depois de verificar a janela fechada, substitui apenas a atribuição de `v_local` de `get_routine_contact_context` por 9h de Brasília no próximo dia útil. Preserva o relógio de assinaturas, reservas de processamento e recibos. Em `finally`, restaura e compara a definição da função. Não aplique essa simulação em migrações ou projetos remotos. Duas chamadas ao agendador interno não podem recriar os ciclos por evento nem antecipar lembretes.

No mesmo ensaio, `checkSquads` usa dois donos na primeira empresa e outro na segunda. Simule `missing_scope` apenas no provedor local de `users.list`. Exija a resposta 503 sem gravação, nova leitura da versão anterior e retomada pela mesma revisão. Compare contas, vínculos, papéis e quantidade de entregas antes e depois das alocações.

No mesmo grupo, project-journey.mjs cria as tarefas pela API. Use as conversas da mesma DM e os envios simultâneos assinados para conferir a origem da confirmação. O banco nativo usa LC_CTYPE=C. Mantenha as variações REVISÃO e revisão, o link HTTP recusado, a tentativa com versão antiga e o reenvio sem novo efeito. A segunda sessão compara Lista, comentários, Atividade e Kanban no Chromium.

Só na cópia sem TCP, substitua os cinco usos de relógio civil em project_settings, schedule_projects e project_contact_context. Restaure e compare as definições em finally. Confira 10h e 16h de Brasília, uma série suspensa, a cota por pessoa, o contato avulso, o silêncio e a entrega incerta. Não altere os relógios de lease, de adiamento ou da assinatura.

## Evolução, resumos e custos

Execute `node supabase/tests/regression.mjs --native --evolution` com o build limpo de `--journey` e repita com `--access-fallback`. O cenário usa duas empresas com nove contas fictícias cada. Só em Evolução a última pessoa da primeira equipe é outro dono. Os cinco testes em work-pipelines.spec.ts verificam a capacidade de dez criativos, o resumo de 2024, os relatos em 2026, a troca de sessão e a autoria das versões.

Depois, evolution-journey.mjs exige o banco descartável `copia` sem TCP. Para testar a virada do mês, desloca apenas as datas dos eventos da tarefa fictícia criada nessa execução. Confirme dois eventos de conclusão, uma tarefa no resumo, a revisão congelada na fila e o bloqueio após revogar. Verifique que o dono preserva o relatório individual. As ações de entrega são simulações privadas.

Confira as duas competências de custos e a disputa entre donos. Em evolution-journey.mjs, o Chromium abre novembro de 2025 pelo seletor de mês e ano, confere os valores por linha da tabela de rateio, consulta a versão anterior e valida a produtividade. A verificação de foco seleciona Criativos na montagem e espera dois quadros para detectar se Ofertas tomou o foco. Não introduza uma espera antes da seleção. Cada plano passa por gravação, nova leitura e reabertura. A demo usa outro contexto, sem sessão e com APIs bloqueadas.

## Versão das funções do Beta

Execute `node supabase/tests/migration-state.mjs` para imprimir uma consulta SQL sem abrir conexão. O gerador lê apenas as definições indicadas na lista de dez migrações e suas antecessoras. O corpo anterior de Ofertas vem de `20261224142448`, antes da mudança de nome em `20261224152211`. Para a substituição dinâmica de Projetos, o resultado esperado reproduz as duas correções do prefixo de revisão.

A regressão confere os 17 corpos antes do lote e a cada etapa em ambas as bases. No PostgreSQL nativo, altera um corpo sem mudar a assinatura em uma transação descartada e exige a classificação `divergente`. Também verifica o retorno ao estado anterior após reverter o lote completo. Mantenha as assinaturas e versões da lista alinhadas às migrações. O leitor aceita definições com delimitador `$$`. Mudanças em comentários ou espaços contam como diferença e pedem revisão. Compare permissões e estrutura separadamente com `beta-release-readiness.sql`. Nenhum desses diagnósticos aplica migrações.


A conferência de 17 corpos agora distingue a base sem controle do piloto das quatro definições protegidas. beta-release-readiness confere também a tabela privada e os privilégios das duas RPCs do piloto. No ensaio nativo de Rotinas, só a operação habilita a empresa A e B continua bloqueada.

project-journey.mjs confere as marcas das duas rotas internas após processamento e o último contato entregue, com recusa da sessão de outra empresa. beta-release-readiness.sql inclui as duas novas RPCs e RLS da tabela de sinais.

migration-state distingue a versão de project_reply anterior à correção do acento, a anterior ao piloto, a anterior à validação do link e a candidata. O percurso nativo simula URL sem host e cancelamento de resposta tardia.

project-journey envia duas requisições simultâneas com o mesmo UUID, verifica isolamento por autor e empresa e confere a referência ao comentário da confirmação Slack no banco restaurado.

A verificação de prontidão inclui project_work(uuid,uuid,jsonb) entre as rotinas privadas do Gestor. O ensaio Aurora verifica o conteúdo pela API.

A prontidão confere a proteção da tabela project_intents, a RPC e o gatilho de exclusividade do UUID. A regressão nativa de Rotinas cobre a convivência com os recibos de contatos.

A prontidão inclui as duas RPCs e tabelas de orientações. A verificação comportamental de atribuição com troca de regra usa o banco descartável do ensaio Aurora.

A verificação de prontidão cobre project_conversation, expire_project_turns e project_turns. Confira o agendador na regressão nativa de Rotinas.

A verificação de liberação inclui `project_distribution` e o isolamento de `project_distribution_events`. A concorrência de atribuição usa os bloqueios de Projetos e a versão da tarefa.

`concurrency.mjs` usa duas conexões PostgreSQL para reservar levas na mesma oferta. Confira repetição do mesmo UUID e faixas contíguas para pedidos distintos. O ensaio de liberação inclui `project_batch_positions` e a RPC de séries.

A prontidão inclui `project_orders` e `project_order`. A verificação de execução usa a mesma fila de Slack com destino descartável no ensaio Aurora.

Em `routine-journey.mjs`, aguarde o carregamento e valide as tabelas, regiões e ações de teclado na própria tela. Consultas de acesso da barra lateral podem continuar em segundo plano.

A prontidão exige `project_today` e `project_today_visits`. O ensaio Aurora verifica duas sessões, uma visita oculta e a gravação fora de ordem.

A consulta de versões distingue a instalação anterior de `project_contact_context` como sem janela pessoal. O ensaio de atualização verifica a tabela privada, as funções e o corpo final.

A prontidão da DIR-40 verifica `project_team` e `project_team_events`. O lote da candidata passa a 25 migrações.

`project-notices.sql` testa reversão, destino pessoal, silêncio, confirmação recuperada, limite de tentativas, menção e resposta, prazo, dependência, aprovação e perda de acesso. O relógio simulado altera somente a janela e é revertido na transação.

`project-notices.sql` cobre o sino com mensagem posterior à leitura, repetição, decisão independente, aviso encerrado, cursor e revogação. O ensaio de liberação exige `project_bell`.

`project-reports.sql` fixa o fechamento de janeiro de 2027 num domingo, com uma entrega às 23h59 e outra na virada. Exercita repetição, duas empresas, o dono e a perda de acesso à fonte.

`project-decisions.sql` confere liderança, replay, recusa, expiração e revogação. `concurrency.mjs` disputa a mesma proposta de prioridade em duas conexões nativas e exige uma mudança, um comentário e um aviso.

`project-delegation.sql` usa duas identidades e dois setores distintos no Slack fictício. Verifica vigência, agendamento, revogação, expiração, avisos únicos, histórico e resposta rejeitada em tela antiga.

`project-decision-alerts.sql` substitui só o relógio de negócio dentro de uma transação. Cobre duas horas úteis e silêncio, 15 minutos corridos, leitura, conciliação, decisão, delegação, autorização e reenvio limitado.

`project-slack.sql` verifica que o aviso entregue e a resposta de decisão correspondem em empresa, conta, conversa e thread. Exercita reentrega, decisão concorrente do painel, canal sem permissão e revogação antes de transmitir a resposta.

`project-slack-progress.sql` cobre recusa anterior à autorização, duplicidade, comentário sem conclusão, dispensa com próximo horário preservado, ambiguidade, terceiro e esclarecimento pelo autor. `migration-state.mjs` reconhece a etapa de `schedule_projects()` anterior à dispensa e compara a definição final nas 17 funções.

DIR-50 acrescenta `project-copy-review.sql` e concorrência real entre aprovação e ajuste. No lote de 34 migrações, confira `project_copy_reviews`, `project_copy_review` e a etapa de `project_reply` anterior à exigência do material.

DIR-51 · `project-workday.sql` usa horários locais fixos e um subbloco reversível para verificar as 16h no agendador real. `migration-state.mjs` distingue as dispensas do Slack e de Hoje. `project-journey.mjs` testa a abertura na cópia sem TCP e restaura os relógios. O estado vazio de Rotinas é verificado somente na página visível durante a navegação.

DIR-52 · `project-deadlines.sql` cobre simulação, extensão com folga, conflito Aurora e Atlas, recusa, aprovação obsoleta, repetição, desbloqueio e alçada comum sem exposição de contexto privado.

DIR-53 · `project-process.sql` confere escopo, vínculo e destino, outra empresa, rascunho, consulta geral, repetição e arquivamento entre preparo e envio. O ensaio de liberação verifica a RPC e as duas tabelas.

DIR-54 · `project-absences.sql` exercita período repetido, prazo com folga, aprovação de prazo, recusa, alçada do líder, mudança de candidato, mudança de versão e efeito único na troca.

DIR-55 · `project-mediations.sql` cobre acordo, votos divergentes, duas horas úteis, reentrega, canal ausente e revogado, falta de alçada, andamento independente e revogação de diretor.

DIR-56 · `project-capacity.sql` confere motivo da seleção, dependência, líder sem acesso à origem, invalidação, repetição, síntese, indicadores e mensagem direta ambígua.

DIR-57 · `project-handoff.sql` cobre a troca de editor, ausência de acesso cruzado, retorno, arquivo, conclusão, modos e falha na última peça da leva. `concurrency.mjs` repete a aprovação em conexões distintas e confere uma edição, uma cópia e um aviso por destinatário.

`project-activity.sql` cobre recorte por liderança antes da contagem, paginação, virada do dia em Brasília, revogação e exclusão de conteúdo privado.

`project-quality.sql` cobre repetição, conflitos, autoria, revogação e duas entregas internas por protocolo. Não há integração externa.

`project-support.sql` cobre correção visível com caso aberto e privacidade da devolutiva. `concurrency.mjs` disputa o mesmo atendimento em duas sessões e rejeita encerramento pelo segundo operador.

`project-correction.sql` verifica transferência de Abertura 1 para 2, recusa sem protocolo, versão posterior, transação interrompida, repetição, suporte e progresso manual independente.

`project-recovery.sql` cobre retomada, mudança de estado, indisponibilidade e isolamento da revogação do Slack entre empresas.

`project-monitor.sql` cobre bloqueio de envio já preparado, tentativas totais, recibo, retenção de projeções e outra empresa. `concurrency.mjs` disputa a quarta vaga entre eventos diferentes. Encerre reservas fictícias após as asserções de cada conversa.

DIR-68 · `rollback-journey.mjs` também compara oferta Aurora, recibo de consulta, política, incidente e uma entrega fictícia entre candidata, réplica e retomada. Verifique agenda local sem jobs ativos e tentativa de reserva recusada nas duas fases da candidata. Deve restar somente o job de prova em `recebido` sem tentativa, com a reserva manual incerta separada. O teste preserva a interrupção após a retomada. A agenda real do provedor fica fora do ambiente descartável.

`agents-journey.mjs` espera o retorno da autorização no URL e busca o aviso acessível de sessão alterada, mantendo as duas conexões intactas. `evolution-journey.mjs` confere capacidade em `/demo?painel=analytics`, com toque e sem tráfego de API. O painel continua em `/inicio`. Para a qualificação e os limites da reversão, ver `mintlify/producao-symbach.mdx`.

project-copy-review.sql cobre aviso de revisão manual, conclusão sem anexo, transferência de leva sem aprovação, acesso às exceções das peças e manutenção do bloqueio de uma entrega formal pendente. Execute em banco descartável com a migração de revisão opcional.

Em project-copy-review.sql, depois de uma devolução por ajustes, volte à revisão pela etapa sem enviar outro arquivo. Confira a persistência da etapa e a contagem inalterada de rodadas formais.

work-task-decision-delete.sql verifica o rollback sem confirmação e a cascata sobre mãe, filha, decisões e respostas, preservando a conversa da oferta.
