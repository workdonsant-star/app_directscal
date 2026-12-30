# Testes unitários

`demo.test.ts` valida 30 respostas do instrumento (cinco por dimensão), além da ligação entre ativos/rotinas e os quatro tipos, fonte/recusa do agente, reentrada do estado local, proteção das coletas encerradas, revisão única e roteamento isolado entre as visões de cliente e superadmin. Não chama serviços externos.

`reports-empty-state.test.ts` verifica que uma conta sem diagnósticos publicados e sem PDFs enviados vê o estado vazio, sem relatório Acme inserido automaticamente. `profile-settings-data.test.ts` também recusa montar o perfil de uma conta definitiva sem organização persistida.

`agent-openai-provider.test.ts` valida a chamada estruturada ao endpoint Responses da OpenAI com fonte fictícia, segredo somente no header e `store: false`; o transporte é substituído e não usa uma chave real.

`admin-action-points-view.test.ts` verifica agrupamento das ações publicadas por responsável e uso da revisão vigente da rotina sem confundir Action Points de diagnósticos diferentes.
`customer-company-action-points.test.ts` verifica que o cadastro manual só consulta organizações autorizadas e chega ao cliente com ativo e liderança reais, sem medição fabricada.
O mesmo teste cobre a apresentação de relato vindo do Slack sem converter `executado_relato` em conclusão verificada ou saúde positiva.
Também verifica que a pergunta enviada no mesmo ciclo aparece abaixo do resumo confirmado, sem a referência técnica.
Com dois ciclos, verifica a leitura de baixo para cima (pergunta antiga → resposta antiga → pergunta recente → resposta recente) mesmo quando a consulta simulada retorna os relatos invertidos e conserva o timestamp mais novo para a tabela.

`manual-action-point-followups.test.ts` cobre escopo exato de thread/pessoa, DM solta sem vínculo, histórico isolado, registro direto e idempotente de conclusão, confirmação curta, pergunta de seguimento sem loop e resposta explícita a falha de leitura/modelo. `manual-follow-up-provider.test.ts` valida o prompt contextual e remove citação de suporte que só aparece na fala do bot. `slack-action-point-thread.test.ts` verifica canal, thread, corte temporal e paginação da leitura do Slack. `slack-delivery.test.ts` verifica a prioridade do acompanhamento manual sobre a consulta a ativos. Usam substitutos e não enviam mensagens ao Slack.

`action-point-follow-up-classification.test.ts` cobre silêncio após prazo e entrega, falha de transporte, resposta vaga/contraditória, cumprimento parcial, falta de evidência e atendimento. A regra ainda não recebe respostas reais do Slack.

Vitest em ambiente Node, com alias `@/` configurado na raiz. Teste regras de domínio e contratos com dados fictícios, sem acessar serviços externos. Para mudanças localizadas, rode o arquivo específico. Os testes de categorias garantem agrupamento por categoria, normalização e conservação de todos os ativos.

`diagnostic-leader-selection.test.ts` cobre associação automática de lideranças ativas, exclusão de pendentes/inativas e empresa sem lideranças. A demo cobre criação de pesquisa sem seleção e link geral fictício de Time.

`diagnostic-response-csv.test.ts` verifica autorização antes da leitura e serialização de notas individuais com UTF-8, acentos e proteção contra fórmulas de planilha. Não consulta respostas reais.

`diagnostic-generator-csv.test.ts` verifica interpretação do CSV de respostas, média por pessoa/grupo, células com delimitador entre aspas, recusa de coleta incompleta e de nota fora da escala. Usa somente dados fictícios.

C1: collection-comparison verifica seleção da coleta por data original, IDs de pergunta independentes, mudança de texto/conjunto/empresa e exclusão de referências incompatíveis sem mutar o histórico.

`management-asset-download.test.ts` verifica o handler de Markdown com sessão e data-source substituídos: exige autenticação, bloqueia superadmin antes da leitura, recusa tipo/ativo indisponível e valida attachment sem cache com nome seguro para os quatro tipos. O corpo Markdown é gerado pelo helper real; seus casos de formatação têm testes separados.

`customer-document-download.test.ts` verifica que arquivos privados enviados pela operação exigem sessão e membership da mesma empresa antes de baixar; confirma attachment sem cache, sem expor o caminho do bucket.

`management-asset-markdown.test.ts` verifica metadados, títulos, marcas combinadas, links com parênteses, texto literal, listas aninhadas com início personalizado, destaques e tabelas com quebras, barras e ausência de cabeçalho.

Os testes de decisões de projeto verificam preparação sem mutação, confirmação e comunicações simuladas, conservação do prazo original e da pendência, suspensão distinta de conclusão, validação de prazo e rejeição de propostas desatualizadas. Não exercitam Slack ou ferramentas externas.

`management-assets-bulk.test.ts` verifica contratos, autorização, isolamento por empresa, bloqueio de arquivados, especialista válido, contagem real da mutação e abertura de v2 por cópia da v1 sem sobrescrever a publicação. Supabase é substituído; os testes não alteram dados reais nem comprovam persistência em produção.

- person-profiles.test.ts verifica autenticação, isolamento da conta pessoal, permissões de especialistas, remoção de foto, validação de imagens e falhas de gravação sem vazar detalhes do banco.

- `action-points-list.test.ts` e `action-point-execution.test.ts` verificam a junção da seleção publicada às atribuições, atraso, cadência padrão, os três agrupamentos e as regras de atualização (primeira atribuição, troca, remoção, etapa, prazo, nota e validações). `slack-format.test.ts` cobre também o filtro de membros do Slack e a checagem de escopos. Nada acessa serviços externos.

`client-onboarding.test.ts` cobre conexão/permissões Slack, estrutura mínima, falha de convite, aceite assíncrono, setores inativos e setores sem liderança ausentes do DTO.

`client-onboarding-api.test.ts` cobre sessão, papéis, intents temporários, progresso incompleto e falhas sem vazamento. `client-onboarding-data-source.test.ts` cobre isolamento pelo membership, revalidação do Slack, idempotência e falha de persistência. Testes usam substitutos e não gravam contas reais.

`auth-session-promotion.test.ts` executa o callback JWT real com provedores e banco substituídos: promove sessões de aquisição/convite quando membership existe, limpa os intents e mantém aquisição pendente sem membership. Regressão do loop de redirects do onboarding.

Em auth-session-promotion.test.ts, o núcleo instalado do Auth.js recebe os provedores e o logger de auth.ts. Use o cookie e o código CSRF emitidos no teste. Simule recusa e falha do provedor com dados fictícios. Confira destino, status e todos os argumentos do console com depuração ligada e desligada. Não grave cookies, formulários ou erros em arquivos de evidência.

`superadmin-password-login.test.ts` cobre também clientes/admins com hash real de teste, sem campanha, senha inválida, conta sem credencial/membership e rejeição de superadmin no caminho de cliente. O callback JWT de Credentials é exercitado em `auth-session-promotion.test.ts` para os três papéis. Nenhuma conta real é alterada.

`slack-leadership.test.ts` verifica cargo opcional, rejeição de campos de acesso/empresa, leitura transitória, revalidação da pessoa, gravação apenas de referências/overrides, troca de workspace, desconexão e falhas sem vazamento. Onboarding inclui referência Slack sem e-mail/cargo/convite; SQL transacional complementar em `supabase/tests/` cobre isolamento, atomicidade e seleção mista de pesquisas, sem efeitos após ROLLBACK.

A regressão de entrada do onboarding cobre dispensa por Slack da própria empresa, ausência de conexão, conclusão durável e ausência de escrita ao consultar.

`analytics-example.test.ts` valida relatórios fictícios completos, seis dimensões, métricas, filtro com comparação histórica e coerência dos totais de uso com semanas irregulares. Não acessa serviços externos.

- O salvamento de rascunho de ativos verifica também `last_edited_by_user_id` vindo do ator autenticado, mantendo o filtro que impede sobrescrever versão publicada.

- asset-navigation.test.ts cobre autenticação, papéis, intenções temporárias, isolamento da organização no servidor, falhas sem detalhes sensíveis, catálogo de ícones e ordem sem duplicatas.
- `board-icons.test.ts` confere o padrão de Copywriting nos dois ambientes, o filtro do seletor, a renderização de preferências antigas e o valor `previous` aceito pelo contrato.


customer-management-asset-update.test.ts cobre sessão, papéis, intents temporários, payload estrito, ator da sessão, conflito e falhas sem vazamento.

customer-management-asset-bulk.test.ts cobre autorização, intents temporários, payload estrito, IDs únicos, tipo/categoria separados ou juntos e conflitos sem vazamento. Teste SQL transacional complementar verifica atomicidade, autorização e preservação do conteúdo com ROLLBACK.

- asset-categories-api.test.ts verifica dono, intents, payload estrito, contexto de empresa/ator do servidor, nomes, renomeação conhecida e falhas sem vazamento. management-asset-categories.test.ts cobre pastas vazias e chaves/URLs estáveis com título renomeado.

- asset-categories-api.test.ts cobre também GET/DELETE, sessão definitiva, empresa/ator do servidor, payload de destino, consulta sem cache, destino próprio/desconhecido, criação de destino e mensagens de conflito. Helper de pastas testa supressão de padrões excluídos e recriação com nova chave.

- omdx-production-rules.test.ts cobre prazo inclusivo em São Paulo, instante de virada, virada de mês/ano e pesquisas sem prazo.

- omdx-response-deadline.test.ts verifica recusa 410 antes de qualquer escrita, link sem expiração, fim do dia e envio permitido dentro do prazo ou sem prazo, com Supabase substituído.

- omdx-production-rules.test.ts cobre status efetivo por prazo vencido, fechamento manual, prazo inclusivo/ausente e preservação de rascunhos.

- Contrato de criação de pesquisa recusa prazo ausente, nulo e vazio.

`omdx-analytics-overview.test.ts` verifica o veredito com a nota real e a adoção, a ordenação das dimensões e das perguntas, as três alavancas tratadas com sinal insuficiente na terceira, o determinismo e a ausência de veredito sem dimensões.


Regressões A01/A08: nomes completos conciliados por ID, seleção deduplicada no painel/PDF, recusa de rascunho com timestamp e publicação de outra coleta/empresa, base uniforme sem causa inferida, seis seções editoriais no PDF e ausência de aderência/conversa fabricada.


A13: `response-submission.test.ts` cobre chave estável por link, separação entre links e armazenamento inválido/indisponível. `omdx-response-deadline.test.ts` cobre RPC, falha sem cookie/sem vazamento, encerramento concorrente e reconhecimento idempotente. SQL complementar verifica rollback real.

A09: `process-usage-population.test.ts` cobre liderança Slack única entre setores, e-mail interno normalizado, conciliação somente por prova, workspace distinto e paginação integral. `process-usage-data-source.test.ts` verifica filtros de empresa/status, população Slack, identidades sem vínculo ou ausentes e supressão da adoção sem afetar cobertura.


A11: company-specialist-assignment.test.ts cobre sessão/papel, payload estrito, empresa/ator confiáveis, remoção, conflitos e falhas sem vazamento. published-specialist-contact.test.ts cobre seleção do contato publicado, campos mínimos e ausência de identidade/telefone/experiência fixos. Complemento SQL verifica persistência real e isolamento.

A12: `management-asset-raci.test.ts` cobre criação/modelo RACI e recusa de tipo incompatível. A publicação direta do rascunho substituiu a etapa de revisão dos ativos.

A03: asset-adherence.test.ts separa leitura/relato/validação/resultado, exceção aprovada/recusada, duplicação, limites de período, fatos futuros e agregados. asset-adherence-data-source.test.ts verifica escopo/ator, leitura de 1.001 ciclos sem truncar base, inconsistências e falhas sem detalhes sensíveis. Não realiza chamadas externas.

A04: a fonte de aderência também verifica ator explícito, versão esperada, justificativa normalizada, recusa 403 e rejeição de campos extras na pausa/retomada.

A04: admin-routines-api/data-source verificam sessão definitiva, papel, empresa/ator do servidor, payload estrito, diretório revalidado, origem publicada, versão e erro seguro. customer-routine-agreements verifica negação antes da consulta, RLS antes de service role e falhas sem detalhes privados. Não enviam mensagens ou acessam Slack real.

A15: slack-events-api verifica assinatura, persistência antes do aceite, 503, desafio e payload inválido; slack-delivery verifica fencing, geração/armazenamento/envio/confirmacão, resposta reutilizada e falhas sem retry cego; slack-delivery-transport verifica ts/canal, 429, token/escopo, timeout e 500; slack-delivery-operations-api verifica sessão definitiva, campos forjados, erro seguro e segredo obrigatório em tempo constante. Fetch/transportes são substituídos; sem mensagens reais.

A09: slack-identity/api verificam sessão definitiva, membership, código forte com hash exclusivo no banco, próprio status/desvinculação, campos forjados, limite e erros sem vazamento. A fonte de uso verifica conciliação comprovada e deduplicação de quem perguntou nos dois canais. Worker verifica que o código da DM não passa pelo agente de consulta. Não confirmam pessoa real nem enviam mensagens.

A05: routine-calendar verifica datas locais, abertura, fim de semana, acordo, evento não presumido, semana/quinzena, calendário e bissexto. APIs verificam superadmin definitivo, ator/empresa derivados, público/horário/cota e prova forjada, segredo fechado por padrão. Data-source verifica concorrência e cursor após erro. Worker/transportes verificam adiamento, revalidação após preparo, pessoa ativa na recuperação e abertura exclusiva de DM. São substitutos; não enviam mensagens.


A06: routine-reply-parser/replies/interactions-api cobrem consulta sem escrita, relato natural explícito, URLs do Slack, referências ambíguas, pessoa revalidada, proposta sem confirmar, assinatura e persistência antes do aceite/503. customer-routine-records verifica RLS antes da leitura privada, paginação integral e falha sem base parcial. Resumo testa soma 1/1 + 1/9 = 2/10, sem média de percentuais. Transportes substituídos; nenhum envio real.


A07: routine-supervision/api verificam tempos de silêncio/escalonamento, relato versus confirmação, revisão do fato vigente, bloqueio referenciado, prazo sem alterar oportunidade, sessão/papel, campos forjados, conflito e erro seguro. API interna agenda lembretes somente após autenticar. Sem transporte real.


A14: password-recovery, password-recovery-email e password-recovery-api verificam criptografia, idempotência/reserva, erros seguros, campos estritos, sessão e segredo interno com substitutos. auth-session-promotion cobre remoção de acesso/versão. Não enviam e-mails nem alteram contas reais.


A17: agent-operations verifica autenticação/tenant derivado, resolução com evidência, payload forjado, paginação e conflito. assistant-history verifica conta/canal/empresa e cursor sem perda de precisão; asset-agent-grader rejeita fonte correta com prazo errado e recusa por falha técnica.


A10: routine-results verifica camadas únicas, ausência sem score, sessão/global/intents, payload sem score/ator forjado e derivação de empresa/ator. Não avalia estimativa não implementada.


A17: asset-question-context verifica pedido de contexto sem busca/modelo para pergunta genérica e preservação de pergunta específica/continuação. Não afrouxa fontes ou transforma falha técnica em recusa correta.


A12: management-assets-bulk verifica conflito de exclusão por vínculo histórico, orientação de arquivar e ausência de detalhe privado no erro.


A17: asset-question-audits confirma lacuna na posição 501, empresa e cursor com microssegundos preservados; regressão do teto de histórico/paginação.


A17: asset-answer-policy cobre resposta que admite não especificar quem é responsável (recusa sem citações), preservação de papel explícito e negação correta de regra; grader aceita exclusão de jornada e continua rejeitando afirmação positiva contraditória.

A suíte demo também cobre URLs escopadas, recusa de destinos externos/IDs desconhecidos, conjunto integral e idempotência das respostas, transferência atômica de documentos entre categorias e contratos de agente/histórico.

`diagnostic-report-download.test.ts` cobre sessão, papel, publicação da própria coleta/empresa, relatório editorial padrão, preservação do PDF de dados/CSV e as seis seções publicadas. `diagnostic-report-pdf.test.ts` renderiza com fontes reais, texto longo e camadas sem base; `PDF_REVIEW_DIR` opcional salva PDFs fictícios para inspeção visual. Não acessam banco nem serviços externos.


`site-profile.test.ts` verifica CORS por origem exata, minimização da resposta, ausência de cache/cookies novos, sessão expirada/temporária, os três papéis e falhas seguras. Sessão substituída, sem serviços externos.

`company-deletion.test.ts` cobre autorização/intents, feature, origem, limite/duplicatas/IDs, confirmação literal, ator da sessão, RPC única, conflitos sem vazamento e resposta inválida. Usa substitutos, sem dados reais.


`superadmin-provisioning.test.ts` confere que o login conserva o membership global existente sem recriar a organização original por domínio após exclusão.

`admin-campaigns-loading.test.ts` verifica HTML inicial com campanha persistida, ausência de seeds durante a renderização, vazio real, feature flag, autorização antes da leitura privilegiada e falha sem fallback fictício. Não escreve no banco.

O mesmo teste cobre Empresas: HTML inicial com apenas organizações persistidas, ausência das empresas seed e de leads sem conta, vazio sem seleção, entrada mesmo com a aquisição desativada e autorização antes da leitura.

`admin-acquisition-snapshot.test.ts` verifica leituras independentes sem bloqueio por campanhas lentas, recusa de snapshot parcial em erro, seleção de organizações com membership cliente e recusa quando a tabela de acessos está ausente ou sem permissão de leitura.

`process-usage-data-source.test.ts` também cobre a leitura administrativa do espelho de Analytics: somente superadmin recebe dados, e todas as tabelas usam a organização solicitada; cliente não acessa esse caminho.

A regressão de carregamento também cobre Leads (lista e detalhe), Módulos e ausência de organizações seed quando a fonte é omitida. `shared-loading.test.ts` verifica diretório de especialistas no HTML inicial e iniciativas sem exemplos antes de hidratar. `settings-loading.test.ts` garante que Empresa não espera consultas de setores/Slack e que cada seção busca somente seus dados. Os testes usam substitutos, sem acesso externo.

A suíte demo verifica também edição/publicação administrativa preservando versão anterior, conflito de revisão, criação dos quatro tipos, metadados em massa, recusa de empresa/ativo externo, proteção de vínculos históricos, pausa/retomada e captura de baseline após reentrada. Roteamento e downloads de entregas permanecem na demo.

A suíte demo cobre reentrada de action points pontuais antigos e novos sem prazo, recorrentes com e sem encerramento, preservando as demais alterações do cenário.

`access-snapshot.test.ts` verifica RPC única, perfil persistido sobre o Google, fallback somente por PGRST202 com nova tentativa após 60 segundos, propagação de outros erros e IDs fora do formato UUID. `auth-session-promotion.test.ts` cobre também a revalidação JWT pelo snapshot: sem consultas avulsas, versão divergente, acesso removido e precedência do superadmin.

`omdx-diagnostic-visibility.test.ts` executa `getDiagnostics` e `getVisibleDiagnosticIds` com Supabase em memória: cliente vê todos, admin vê os próprios e os atribuídos por setor (painel e Slack), admin sem vínculo não vê nada, e o nome do criador segue o perfil persistido antes da conta Google.

`customer-company-action-points.test.ts` verifica pergunta integral, resposta literal da pessoa, resposta entregue pelo agente à dúvida, confirmação posterior, mensagens da thread sem relato, isolamento entre empresas, estados Validado e Dúvida e silêncio antes/depois de 24 horas. `manual-action-point-followups.test.ts` cobre o roteamento de uma DM sem thread: apenas um ciclo recente da mesma pessoa/canal pode receber o relato; vários ciclos exigem resposta na thread; sem ciclo, a consulta normal continua. Uma declaração genérica de conclusão gera proposta literal de execução relatada. `slack-delivery.test.ts` confirma que o relato manual tem prioridade sobre a busca de ativos.
O mesmo teste verifica que uma dúvida na thread é registrada e envia ação, motivo, papel do ativo, trechos da versão publicada e conversa ao motor de IA, sem criar proposta de confirmação.
`manual-follow-up-chat.test.ts` verifica a montagem de fontes e histórico no prompt e recusa uma resposta sem rótulo de fonte válido, sem chamar um provedor real.
`manual-follow-up-question.test.ts` verifica a mensagem personalizada, ausência de rótulos técnicos, uso das perguntas anteriores e nova tentativa quando a abertura se repete. O provedor é substituído; não gera nem envia mensagem real.
O mesmo teste cobre 503 temporário do Gemini, última tentativa em `gemini-3.5-flash` quando o Flash Lite segue sobrecarregado e erro específico após três respostas 503. O teste de envio confirma que esse erro não grava nem dispara Slack.
`manual-action-point-question-send.test.ts` verifica que o fluxo busca o histórico da ação, passa o primeiro nome ao gerador, persiste exatamente o texto enviado e não grava nem chama o Slack quando a geração falha.
`manual-action-point-schedule.test.ts` verifica horário de Brasília, tolerância do cron, encerramento, alternância quinzenal e primeira semana mensal sem contato externo.
`manual-action-point-cron-auth.test.ts` verifica assinatura, segredo e expiração sem contato externo.
`agent-openai-provider.test.ts` verifica também que o prompt contextual de Action Point chega ao provedor sem armazenamento da conversa.

`manual-follow-up-chat.test.ts` verifica o contexto enviado ao motor, citações e recusa sem fonte válida, com provedor substituído.
`manual-action-point-chat-route.test.ts` verifica o roteamento de uma dúvida explícita da thread com empresa, Action Point e versão publicados, mesmo com o classificador de relatos indisponível, sem escrita de relato.

`manual-action-point-cron-auth.test.ts` verifica assinatura, segredo e expiração; `manual-action-point-schedule.test.ts` verifica Brasília, tolerância, encerramento, quinzenal e primeira semana mensal; o teste de envio mantém o Slack substituído.

`cash-flow.test.ts` verifica reconhecimento e mapeamento de CSVs bancários, formatos de data e valor, direção ambígua, centavos, lotes inválidos, idempotência, remoção de extratos sobrepostos, categorias aprendidas, lacunas na conciliação e projeção de parcelas com simulação. Usa lançamentos fictícios.

`demo.test.ts` cobre o ciclo de vida das tarefas da demo: arquivamento e restauração preservam estado; exclusão limpa referências, subtarefas e tarefas criadas e não ressuscita fixtures ao recarregar.

O teste de ordenação em demo.test.ts cobre arraste para cima e para baixo, restauração do snapshot, preservação de tarefas fora do filtro e limpeza da ordem na exclusão.

`demo.test.ts` verifica a restauração de `preferredTab` por quadro, o estado sem preferência e a rejeição de Arquivadas pelo contrato Zod.

O teste de ciclo de vida de esteiras verifica duplicação, configurações, tarefas arquivadas, subtarefas, vínculos internos e exclusão das esteiras inicial e copiada, com restauração do estado.

`demo-dr-offer-summary.test.ts` verifica horas úteis (fim de semana e intervalo vazio), janela do lead time (conclusão pelo prazo, sem início e não iniciada), tarefas da oferta fora de Ofertas e sem arquivadas, rateio mensal coletivo, e decisões pela oferta fixada no registro, em ordem decrescente.

`profile-settings-data.test.ts` cobre validação raster e persistência do logo, incluindo remoção e preservação quando um cliente anterior omite o campo.

`demo-dr-task-creation.test.ts` cobre os três tipos, herança de tags da oferta na esteira, criação atômica de oferta com registro do portfólio, deduplicação e reentrada do estado local.

## Nomenclaturas

nomenclature.test.ts verifica os padrões autenticados, ofertas sem sigla ou produto e separadores nas duas pontas. Também cobre referências, formatação, prévia, criação e restauração de regras e vínculos na demo. Para VSL, verifica também troca de oferta, limite do título composto e preservação da configuração anterior. Cobre a migração 1 → 2, preservação de dados, reabertura sem repetir a conversão e versão futura. Inclui estado em memória sem regra, uso pontual e correção sem prefixo duplicado.

`demo.test.ts` verifica os papéis por esteira, a restauração do navegador, a cópia independente e a exclusão da configuração.

## Squads

squads.test.ts verifica a movimentação entre tribos, a remoção de participantes e a rejeição de vínculos inválidos.

Os testes também verificam o posicionamento de quadros antigos, a persistência das coordenadas das squads e tribos, o movimento em grupo, a troca de chapter e a leitura de grupos antigos sem manter posições obsoletas.

## Mapa de processos

process-map.test.ts verifica as recomendações, bloqueios, integridade e restauração de processMaps na demo.

A suíte do mapa cobre falas guiadas, autorização ausente, projeções parciais e negativas, volumes e tempos inválidos.

demo-dr-task-creation.test.ts verifica também a restauração da data e da ordenação do quadro, a rejeição de campos inválidos, o tratamento de vazios e a comparação natural estável nos dois sentidos.

demo-dr-offer-summary.test.ts confere simultaneidade, teto, saldo, exclusão do teste passivo em Tráfego, trocas de responsável, subtarefas, arquivamento, restauração, rejeição de salários e remoção das preferências antigas de custo sem perder outras colunas ou abas da demo.

demo-dr-task-creation.test.ts cobre quantidades positivas, restauração da referência de tarefa ou subtarefa e rejeição de origens inválidas ou arquivadas. nomenclature.test.ts usa quantidades independentes da sequência da leva.

demo-dr-ready-ads.test.ts cobre Vídeo e Tráfego, exclusão, peças de uma leva, campos herdados, restauração, data de chegada e isolamento entre o teste e a conclusão da edição.

nomenclature.test.ts verifica a combinação de bodies e hooks, a sequência local por oferta após restauração, os blocos ativos e a recusa de títulos repetidos ou levas excessivas.

demo-dr-ready-ads.test.ts cobre a leva em um cartão por padrão, a troca de modo após envio parcial, envio individual, reabertura sem duplicação, edição em curso, entrada posterior em Ads prontos, ausência de destino e restauração de 500 cartões automáticos.

demo-dr-task-creation.test.ts verifica geração de subtarefas junto com a nova oferta e continuidade da numeração ao reutilizá-la.

demo-dr-card-dates.test.ts cobre a data compacta no Kanban, dias iguais, mudança de mês e ano, datas parciais ou ausentes e o formato separado do seletor.

demo-dr-ready-ads.test.ts cobre a passagem de VSL para Vídeo, os cinco tipos de campo, colisões, cotas, restauração, ausência do destino e reconclusão.

nomenclature.test.ts verifica a sugestão por oferta, restauração, desativação da leva e uso condicional da regra mother em tarefas operacionais.

demo-dr-property-sharing.test.ts cobre autorização, vínculo do Canal sem duplicação, restauração, sincronização limitada aos destinos vinculados, impedimento de repasse, conflitos locais e exclusão da origem.

demo-dr-ready-ads.test.ts cobre valores da leva por propriedade, remoções, exceções de editor e vídeo, restauração e envio de materiais.

demo-dr-ready-ads.test.ts verifica Produto no envio individual e coletivo, IDs em conflito, opções com o mesmo rótulo e recuperação de IDs órfãos.

demo-dr-offer-summary.test.ts também cobre a sobreposição das pausas de arquivamento da tarefa mãe e da subtarefa.

demo-dr-ready-ads.test.ts verifica a conclusão da leva em Vídeo, a exclusão de peças arquivadas e subtarefas comuns do envio, a preservação do teste e a reabertura individual sem duplicação.

demo-dr-ready-ads.test.ts cobre também arquivamento, restauração e exclusão de todas as peças sem promover a leva vazia a anúncio.

demo-dr-ready-ads.test.ts cobre a saída da fila de edição, a conversa com respostas e reações, os materiais, a devolução e a preservação dos anúncios ao excluir a origem.

demo-dr-ready-ads.test.ts valida também abas e favorita, preferências antigas, consulta de arquivadas e restauração.

google-meet*.test.ts cobre OAuth, isolamento da credencial, cron, filtragem, autorização de sala, paginação, notas e renderização com dados fictícios.

demo-meta.test.ts cobre perfis desconectados, contas compartilhadas, persistência e métricas da simulação de Meta Ads.

meta-ads.test.ts testa autorização, recusa do token manual, indisponibilidade, estado OAuth, cookies e paginação com respostas simuladas, sem credenciais reais.

meta-ads.test.ts verifica isolamento das contas e precedência das compras. demo-meta.test.ts cobre indicadores de mídia, ordenação persistida e ausência de dados.

meta-ads.test.ts também cobre a consulta restrita ao desenvolvimento local, origem, isolamento, escolha entre contas e ausência de cache.

meta-ads.test.ts cobre o segundo cookie, contas deduplicadas, ausência de insights, validação da conta e conjunto e criação sempre pausada com imagem ou ID. Use fetch simulado.

work-pipelines.test.ts usa @electric-sql/pglite como dependência de desenvolvimento para executar SQL PostgreSQL, grants e transações sem servidor externo. Recria a base mínima, aplica a migração e roda os handlers com sessão e transporte RPC substituídos. Não comprova Auth.js ou PostgREST reais.

work-pipelines.test.ts também executa work_items com identidades distintas, lote misto, histórico inicial, conflito, arquivamento, restauração, reabertura e acesso revogado.

work-pipelines.test.ts cobre work_comments, inclusive edição por outra pessoa, conflito, tentativa de vincular conversa de outra tarefa e preservação de respostas após remoção do texto.

work-pipelines.test.ts aplica work_attachments e verifica upload TXT e PNG, bytes, cabeçalhos, remoção, arquivo inválido, limite, isolamento, arquivamento e revogação. Um trigger temporário injeta falha depois da inserção e verifica rollback sem metadados residuais.

work-pipelines testa propriedades incompatíveis, permissões de Pessoa, histórico e proteção de valores em itens arquivados.

O lote de dez peças em work-pipelines valida envio individual de duas, oito restantes, replay vazio, falha atômica e reenvio sem duplicação.

work-pipelines testa autoria e versão das regras, nome de VSL, sequência em conflito e atomicidade da geração.

acquisition-beta cobre ordenação das perguntas e rejeição de valores fora da lista.

manual-action-point-question-send usa relógio fixo e transporte simulado para repetição de horário, versão de ativo alterada e bloqueio após envio incerto. Ver a matriz em mintlify/implementacao-agentes-operacionais.mdx.

method-catalog executa o handler e a RPC em PGlite com vínculo global, proteção de versão e referência histórica.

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

## Banco descartável da sprint

Os auxiliares editorial-database, project-database, digest-database e cost-database também preparam o banco de tests/e2e/sprint.mjs. Use apenas registros sintéticos e mantenha as funções de negócio vinculadas às migrações versionadas. Os recortes de tabelas anteriores, funções auxiliares e transporte de teste não substituem uma aplicação completa das migrações no Supabase.

work-pipelines inclui a migração work_overview e testa capacidade por empresa, revisão concorrente, retirada de acesso, sigilo dos snapshots e conflito de sequência de criativos.

work-pipelines valida evolução com concorrência, autorização por etapa e bloqueio por orçamento. O portfólio verifica se a permissão da oferta e a da tarefa foram concedidas separadamente.

As fixtures de PDF incluem o registro de fontes. A página Diagnósticos lê os documentos enviados à conta. O teste de superadmin mantém o bloqueio antes da consulta da empresa. A consulta combinada das esteiras deve ocultar integralmente os itens privados.

google-meet-render verifica o título e o estado da transcrição. A leitura dentro do painel aberto é verificada no navegador.

transcription-route.test.ts chama o POST local com bytes fictícios e fetch substituído. Verifique a ausência de envio nas recusas, um único envio por tentativa, o cancelamento do transporte e a filtragem da resposta. Nunca use uma chave ou gravação reais.

work-pipelines.test.ts cobre isolamento de checklist, conflito de versão, retirada de acesso e reação idempotente em PostgreSQL descartável.

O cenário de Squads em work-pipelines.test.ts simula o diretório Slack e testa revisão, escopo de sessão, alocação e papel no banco descartável.

work-pipelines.test.ts verifica isolamento por participação, conclusão e reabertura, troca de modo, devolução, campos da VSL e reversão de uma colisão no último bloco de uma leva de 500.

meta-ads.test.ts cobre consulta autenticada, escopo de conta, projeção de métricas, resposta sem cache e retorno OAuth da conexão adicional para o painel. As respostas da Meta são simuladas.

work-pipelines.test.ts rejeita chaves repetidas ou excessivas de grupos, arquivo com abas aninhadas e ordenação de mídia em uma esteira de produção antes da RPC.

work-pipelines.test.ts verifica a rejeição de capa truncada, versão inválida e consulta ambígua antes da RPC. O sprint executa a migração de aparência no banco descartável.

offer-stages.test.ts compara o histórico completo da oferta com os últimos 14 pontos da Visão geral e cobre múltiplas transições, arquivamento, restauração e eventos futuros.

evolution-months.test.ts cobre amostras, produtividade, comparabilidade das coletas, mês de Brasília e autorização individual por etapa com expiração e recusa.

digest-database instala digest_releases com relógio fixo. project-contacts testa congelamento, fuso, grants, revogação e perguntas após leitura.

work-pipelines verifica publicação simulada por dono, repetição, revisão, isolamento e autorização em andamento. evolution-months verifica os cenários sem alterar a medição.

Google Meet cobre participantes e disponibilidade do gravador. process-workspace testa memory_search no PostgreSQL descartável com acentos, caracteres literais, isolamento e paginação.

installAssetFolders exige PGlite com unaccent e installEditorial. asset-folder-files usa as funções de categoria reais para isolamento, conflitos, arquivos e situações editoriais. O teste de limpeza simula o Storage. demo.test confere IDs e relatórios.

routine-calendar cobre o próximo contato local de projetos em Brasília, inclusive domingo após meia-noite UTC, virada de ano, horário já atingido e rotina inativa.

work-pipelines.test.ts verifica os complementos permitidos em subtarefas de criativo, precedência de dados vinculados e título livre de subtarefas operacionais com regra de mãe ativa.

work-pipelines.test.ts aceita Tags e Categoria sem opções na configuração e recusa valores ainda não cadastrados nos dois tipos.

work-pipelines.test.ts verifica a herança por campo, limpeza explícita, ordem de recibos, histórico, conflito, restauração, isolamento das subtarefas comuns, bloqueio de acesso direto e entrega de VSL com categorias vazias.

work-pipelines.test.ts valida a prioridade das mães, filtros por oferta e arquivamento, exclusão de subtarefas, propriedades vazias explícitas e complementos de nomenclatura em mother e operational.

project-contacts.test.ts usa transações isoladas e relógio fixo para horários da série. Concessão e adiamento seguem o relógio real da fila. Testar reexecução, suspensão, revogação, cota, silêncio e entrega incerta.

Em work-pipelines.test.ts, o grupo plano pareado compara o modelo da demo à rota de Evolução com PostgreSQL descartável. Cada caso reverte a transação. Rode o grupo isolado e no conjunto. Medições do Vitest representam o teste completo, sem inferência sobre produtividade humana.

Em work-pipelines, obtenha X-Evolution-Scope no GET para cada contexto de Evolução. Teste também 403 sem RPC para escopo ausente no POST ou divergente.

Em Evolução, verifique edit com e sem oferta, recusa de alvo indisponível, orçamento inferior ao consumo, campos forjados e nova autorização após troca.

demo-distribution.test.ts monta a distribuição em uma pasta temporária, confere a lista de rotas e verifica que a apresentação não lê configurações de serviços nem consulta o recibo de teste. O teste separado de localDemoServices cobre a habilitação em desenvolvimento, a origem não local e a desativação em produção.

person-profiles.test.ts valida X-Profile-Scope, troca de papel, conta e empresa, intenções de entrada e recusas antes da escrita em PUT e PATCH de perfil.

campaign-editing.test.ts executa a migração no PGlite. A duplicidade forçada de campo após o DELETE deve desfazer a operação inteira. Confira também ACL, ator sem vínculo, visitas e concorrência.

admin-campaigns-loading.test.ts também cobre a fila vazia. Sem diagnóstico elegível, o HTML inicial informa a ausência, desabilita Criar relatório e não oferece links para uma entrega.

company-specialist-assignment.test.ts rejeita aquisição, convite e token incompatível antes da RPC. demo.test.ts cobre retirada, alteração concorrente, reatribuição e preservação do rascunho já salvo.

manual-followup-reservation.test.ts aplica as migrações de rotinas manuais em PGlite. Verifica escopo, papel, revisão, ativo, último envio, ocorrências e entrega incerta. manual-action-point-question-send simula Slack e provedor.

ai-catalog.test.ts testa contratos, revogação, versões concorrentes e isolamento entre catálogo e conexão global em banco descartável.

routine-policy-recovery confere idempotência e validade do estado local. routine-contact-api e admin-routines-api incluem recusa da sessão provisória.

demo.test.ts cobre reabertura da referência pelo tipo vigente, preservação de versão, avaliação após restauração, isolamento entre perfis, retirada de documento e paginação durante novas consultas.

assistant-feedback.test.ts cobre sessões de campanha e convite, identidade ambígua e colisão na primeira avaliação pelo Slack. O mock de gravação valida canal, empresa e pessoa. demo.test.ts verifica a âncora da seção após mudança de tipo.

method-catalog exercita evolution_guides na base editorial descartável, com repetição, acesso indevido, versão em preparo, publicação e arquivamento.

attachment-client.test.ts simula o transporte do envio de anexos. Verifique recusa de acesso, respostas ausentes ou incompletas, conflito do campo, limpeza válida e ausência de nova tentativa automática.

demo.test.ts cobre a campanha fictícia beta-teste, a identidade de exemplo, as opções permitidas, a ausência de senha, a duplicidade entre provedores e o reinício seletivo.

demo.test.ts verifica a imutabilidade do histórico de modelos, a rejeição de revisão obsoleta e de publicação sem rascunho, a restauração local e o isolamento do catálogo.

demo.test.ts cobre as duas fontes de entrevista, o responsável em branco, a distinção entre devolução zero e tempo ausente, a referência inicial e a revisão após correção do mapa.

demo.test.ts cobre a intervenção autorizada, a versão publicada do modelo, a repetição, o isolamento por empresa e a rejeição com controle de revisão.

Em demo.test.ts, reabra a revisão salva na demo, confira o documento intacto, recuse gravação e rejeição antigas e repita os valores atuais sem avançar a versão. Uma edição no documento também deve invalidar a leitura anterior da fila.

Em project-contacts, mantenha as duas conversas da série na mesma transação de isolatedSeries. Reenvie o mesmo evento com o payload original e confira a associação da thread com o comentário, o evento de criação e a quantidade de avanços. Use transporte simulado.

Em demo.test.ts, preserve os testes de custos por competência, versões, prévia restrita e agregação de revisão no mês de Brasília da primeira geração. Confira se os custos iniciais de dezembro de 2026 coincidem com a estimativa das ofertas e se uma versão salva sem despesas continua vazia ao reabrir.

Para a S03.03, slack-delivery e project-contacts simulam troca de instalação entre preparo e envio. O segundo verifica em PGlite que a reserva não recebe início de envio nem recibo. slack-delivery-transport e manual-action-point-question-send usam fetch simulado para validar o recibo divergente e o bloqueio na semana seguinte.

omdx-response-deadline e manual-action-point-followups conferem todos os argumentos do console nas falhas simuladas de transação, leitura e análise. Preserve o teste com nome de exceção dinâmico.

Em demo.test.ts, simule repetição de gravação antes e depois da recarga, mudança do catálogo e arquivamento pelo ciclo de vida. A versão histórica preserva o valor por oferta ao corrigir a capacidade.

slack-delivery-transport cobre a correspondência entre perfil solicitado e DM completa. slack-delivery cobre retomada com canal vigente, divergente e limite HTTP 429. project-contacts expira o lease com uma resposta preparada em PGlite e verifica que outra DM não gera postagem nem repetição automática.

routine-calendar.test.ts cobre exclusão de ambos os horários de Brasília, domingos na virada UTC e 60 datas bloqueadas consecutivas de uma série semanal.

demo-meta.test.ts confere deduplicação, ofertas homônimas, registros legados, desconexão e restauração de leitura sem publicação. O ROI de mídia do adaptador não deve aparecer como ROI completo na simulação.

O grupo recuperação do plano em work-pipelines.test.ts combina três etapas com quatro falhas. Intercepte apenas a RPC de escrita depois da leitura. Em falha de transporte, confira a revisão persistida antes de repetir. Para recusa SQL, restaure o savepoint criado depois da remoção de acesso. Verifique cada efeito, destinatário, oferta, crédito e autorização até a conclusão ou cancelamento.

google-meet.test cobre revogação entre páginas e antes de PATCH. process-workspace.test usa a função real meet_sync_guard em PGlite, inclusive no fluxo syncMeet com desligamento durante um resumo simulado. Preserve isolamento, deduplicação e recusa da autorização anterior.

Os testes `google-meet-render` e `google-meet-oauth` conferem o campo oculto da conexão e a recusa de formulários antigos nas quatro ações do Meet. Preserve o cookie de autorização da sessão atual ao rejeitar o formulário.

Os testes demo-today e demo-today-shell renderizam a entrada da demo com fixtures locais. Em demo-today-shell, confira a abertura direta de Combinados, a ausência do seletor de visão e os links para iniciativas dentro e fora desse recorte. Em demo-today, confira a tabela com as 23 ofertas abaixo dos indicadores, o filtro por oferta e o link para uma iniciativa concluída. Na visão do time, confira a tabela e a etapa vinda de Ofertas. Confira os rótulos dos indicadores e o primeiro nome do gestor e da pessoa simulada. Preserve o vínculo das decisões com iniciativas visíveis, a progressão após entrega, o filtro e o acesso a Analytics.

Verifique que o link antigo abre Hoje, que o portfólio preserva seus três indicadores, que o time não recebe o campo de consulta do gestor e que a proposta de fechamento corresponde ao excedente do mês.

Em demo-today e demo-today-shell, verifique o vínculo dos resultados com cada participante, a ausência de resultados na prévia externa, a aba Pessoas da demo e a separação entre autonomia por ação e limites fixos de cada agente. Perfis criados sem modelo não têm autonomia simulada.

`demo-agent-conversation.test.ts` verifica os históricos por agente, as referências do cenário, a leitura após salvar, o limite de 50 trocas, a ausência de documento e a restrição da prévia. Pedidos de execução não podem gerar um registro de ação realizada.

demo-agent-gallery.test.ts verifica as iniciativas de Hoje usadas nos exemplos, os perfis antigos, os UUIDs e modelos únicos e a recusa de templateId na importação e no catálogo autenticado.

`demo-task-agents.test.ts` verifica presença por tarefa e etapa, arquivamento, restauração das conversas, prazos negociados e relato da VSL. Confira a separação entre o acordo de projeto na t5 e a decisão da liderança na oferta. O contrato rejeita decisões de oferta em mensagens de agentes ou respostas.

`settings-integrations.test.ts` cobre autorização do dono, opções disponíveis e planejadas, permissões do Slack, falha isolada de provedor, retorno ao catálogo e validação do estado fictício. Use apenas substitutos de sessão, credenciais e consultas.


Os testes project-contacts autorizam o piloto na fixture após verificar o bloqueio inicial. Exercite restrições, pausa entre reserva e envio, resposta de thread e escopo divergente. Use Slack simulado. agent-operations verifica a rota administrativa.

Para o ensaio sem Slack, client-onboarding-data-source cobre concessão, pausa, ausência de vínculo e falha de consulta. work-pipelines recusa troca de sessão com X-Agent-Scope antes de ler ou alterar as esteiras.

project-contacts verifica as condições da fila com relógio controlado. Cubra troca de workspace, reconexão, pessoa desligada, cota, acesso e expiração de sinais. Nos handlers internos simule recordProjectWorker e confira que apenas a operação autenticada e concluída grava o sinal.

Na DIR-24, a verificação de privacidade do recibo deve reconhecer o identificador fictício de workspace `T1` como uma palavra inteira. O horário ISO de `lastContact` pode conter `T13:36`. Preserve o teste independente do relógio para as duas situações e o contrato estrito de prontidão.

project-contacts aplica a correção de acento antes da validação do link. Teste URL simples, formato Slack, porta inválida e confirmação de proposta anterior malformada sem gravação.

project-contacts testa a recusa de origem e alçada fornecidas pelo cliente, simulação sem agenda, repetição, conflito de ID e perda de acesso ao recibo.

project-work cobre filtros, seleção sem inferência textual, mediana com evidência mínima, estimativa vencida e passagem entre esteiras sem dupla contagem.

project-intent avalia mensagens fictícias em português com transporte OpenAI simulado. project-contacts cobre reserva, versão, papel e bloqueio da integração no PGlite. Nunca carregue credenciais reais nesses casos.

project-contacts cobre orientações com papéis, expiração e reabertura da leva. project-intent verifica que a linguagem aplicada à resposta não expõe regras ao provedor.

project-conversation verifica continuidade, contratos e diferenças autorizadas. project-contacts testa limpeza de derivados com o sinal schedule e exclusão por autor.

`project-distribution.test.ts` verifica entradas estritas e a explicação com alternativas filtradas. A transação e a revalidação de permissão são exercitadas em Aurora.

A distribuição da demo inclui os controles visuais de conversa e exclui o painel e o serviço de conversas autenticadas. Execute `demo-distribution.test.ts` em um checkout Git.

`project-batches.test.ts` cobre compatibilidade do brief individual, critérios, limites e isolamento da série por oferta e esteira. A confirmação transacional é exercitada em Aurora.

`project-orders.test.ts` delimita a DM, protege o remetente e testa o encaminhamento ao serviço autenticado. O teste de transporte `slack-delivery` isola esse adaptador. O fluxo integrado usa o ensaio Aurora.

`project-work.test.ts` também cobre plano por ID de oferta, homônimas, tarefas concluídas, lacunas, dependências circulares e previsão agregada.

`project-work.test.ts` cobre Hoje por oferta, contagens sem duplicação, comparação de prazos em dois fusos e rejeição de visitas inválidas.

`project-contacts.test.ts` usa dois fusos e relógio controlado para verificar a separação das preferências, o fim exclusivo, a entrega durante o silêncio e o descarte de cobrança após mudança de versão.

`project-team.test.ts` cobre fuso, filtros sobrepostos, busca autorizada e contrato de evidência. A jornada Aurora verifica as permissões no banco.

`project-notices.test.ts` verifica aviso privado, resposta perdida após o envio, conciliação positiva, histórico insuficiente, adiamento e revogação. Não use uma instalação real.

`project-bell.test.ts` verifica contratos de paginação e leitura, links locais e rejeição de campos de decisão, dados internos e origens sem tarefa.

`project-reports.test.ts` confere a amostra, prazos com fuso, ajustes, ausência de conclusão, períodos e o texto em mensagem privada simulada. Transporte inteiramente interceptado, inclusive na recusa do canal coletivo.

`project-personal-decisions.test.ts` verifica contratos, escopo, recusa de origem forjada e entrada do servidor para painel e Slack.

`project-delegation.test.ts` cobre escopo, período e revogação. `project-notices.test.ts` verifica o aviso de decisão em DM sem dados da tarefa.

`decision-alerts.test.ts` intercepta o provedor. Exercita desligamento, segredo, corpo recusado, vinculação expirada, revogação, incerteza e correlação sem dados da tarefa.

`project-orders.test.ts` verifica o filtro da menção, a preservação de perguntas sobre ativos, o formato da resposta compartilhada, a versão da decisão, os três verbos aceitos e a recusa de texto ambíguo.

`project-progress.test.ts` cobre a leitura de declarações, rejeição de bots, edição e reação, distinção por oferta, título, código, peça e leva, restrição de identidade e pergunta sem exposição de opções.

`project-copy-review.test.ts` cobre origem e tarefa do link de evidência, contratos de envio, rodada e separação entre copy e prioridade. A autorização e os conflitos concorrentes são exercitados no PostgreSQL descartável.

DIR-51 · `project-notices.test.ts` valida conteúdo, adiamento e perda de motivo na reserva de expediente. `routine-contact-api.test.ts` cobre os contadores. A instalação fictícia usa desafio de identidade.

DIR-52 · `project-deadlines.test.ts` valida versões, escopo, datas, resposta divergente, campos indevidos e evidência de prazo em Sua vez.

DIR-53 · `project-process`, `asset-question-context` e `slack-events-api` cobrem pergunta mista, citação, ausência de orientação, perda de acesso, contexto e filtro de versões.

DIR-54 · `project-absence` e `slack-format` cobrem primeira pessoa, datas no fuso, descarte do motivo na entrada e no histórico, vínculo e evidências da indicação.

DIR-55 · `project-mediation` verifica ordem, recurso e voto, menção, ausência de canal, perda de vínculo e formato do resultado.

DIR-56 · `project-capacity` cobre declaração pessoal, remoção de motivo, reserva, amostra e referência. Respostas anteriores de decisões iniciam `capacity` vazia.

DIR-57 · `project-handoff.test.ts` valida evidência privada, consistência da conclusão, bloqueio, texto e campos de nova tentativa.

`project-activity.test.ts` cobre filtros, campos rejeitados, origens e limite da projeção.

`project-language.test.ts` confere vocabulário controlado, proteção do conteúdo e rejeição de campos técnicos no perfil do cliente.

`project-quality.test.ts` valida contrato, limites de autoria, comandos em DM e exclusão do relato do histórico do agente.

`project-support.test.ts` verifica filtros da fila, comando com autoria derivada e exigência de justificativa, evidência e resposta.

`project-quality.test.ts` cobre os comandos de correção e retomada, a exclusão do histórico e as referências obrigatórias do PATCH.

`project-recovery.test.ts` valida os contratos das pendências e da retomada sem novo texto.

`slack-delivery-operations-api.test.ts` verifica o filtro exclusivo, a revisão, o motivo codificado, a identidade da sessão e o erro sem conteúdo da exceção.

Em access-snapshot.test.ts, duas resoluções concorrentes devem chamar a RPC separadamente. Verifique a reutilização apenas dentro da resolução para o mesmo usuário e a revogação na próxima chamada. background-read.test.ts usa relógio controlado para sobreposição, rajadas, ocultação, retomada e falhas.

Em `copy-task-cache.test.ts`, um recibo de edição simples avança uma versão e invalida somente o detalhe. Confira que as leituras de conversa e anexos continuam e que um salto de versão descarta a entrada.

`copy-task-cache.test.ts` simula o transporte de operações e verifica leitura conjunta, renovação de acesso, descarte por versão, deduplicação, isolamento, validade, confirmação durante leitura, erros transitórios, tarefa divergente e revogação no piloto de Copywriting.

work-pipelines.test.ts verifica o título livre com regra publicada, a recusa de manualTitle fora de uma leva e a incompatibilidade com numeração e complementos.

task-writes.test.ts cobre a ordem de envio, dependência de versões, invalidação e reversão isolada de uma exclusão.

customer-navigation.test.ts verifica a barra lateral de cliente e admin sem atalhos para Esteiras. demo-today-shell mantém a cobertura da navegação da demo.
