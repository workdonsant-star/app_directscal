# `src/lib/integrations` — Adaptadores externos

## Propósito

Esta pasta contém integrações server-only que traduzem eventos externos para contratos internos do DirectScal. O adaptador não decide permissões de documentos: ele deve encaminhar a organização explicitamente para a camada de consulta.

## Regras

- Nunca exponha tokens, signing secrets ou a service role key ao client.
- Valide a assinatura do provedor antes de interpretar o payload.
- Mantenha o provedor como canal de entrada e saída; a fonte de verdade continua sendo o DirectScal/Supabase.
- Respostas devem citar ativo, seção e versão ou recusar quando não houver evidência.

O worker de entrega durável consulta primeiro `prepareManualActionPointReply` para respostas de Action Points manuais, depois o fluxo de rotinas e, por último, a consulta a ativos. Cada resposta manual exige ciclo, pessoa e thread exatos; uma DM solta não herda contexto de Action Point. `fetchSlackActionPointThread` pagina somente a thread até antes da mensagem atual, com até 15 mensagens por chamada e limite de 20 páginas, para alimentar a IA com contexto isolado. Declaração inequívoca de conclusão pode ser registrada como relato da pessoa mesmo se o modelo estiver indisponível; não inferir execução verificada.

## Slack

- `slack-format.ts` é puro e testado: assinatura `v0`, `state` assinado do OAuth (HMAC com `AUTH_SECRET`, validade de 10 minutos), limpeza de menções e mensagem em Block Kit com fontes e botões de avaliação.
- `slack.ts` concentra chamadas à API do Slack e a persistência em `app_private.slack_installations` (um workspace ativo por empresa) e `app_private.slack_event_receipts` (descarte de reenvios por `event_id`).
- A organização vem da instalação do workspace (`team_id`). `SLACK_BOT_TOKEN` + `SLACK_ORGANIZATION_ID` continuam como fallback para um workspace único de teste.
- Escopos do bot: `app_mentions:read`, `chat:write`, `im:history`, `channels:history` e `groups:history` (os dois últimos leem a thread para continuar a conversa). Pessoas do Slack não precisam de conta no app; a auditoria registra `team_id:user_id` em `external_user_id`.
- O token do bot fica em schema privado e só é lido pela service role. Desconectar revoga o token no Slack e marca `revoked_at`.

## Slack — pessoas e conversa privada

- Escopos novos do bot: `users:read` (listar e consultar pessoas do workspace, usado para escolher o responsável de um action point) e `im:write` (abrir conversa privada, reservado para o acompanhamento ativo). Instalações anteriores continuam funcionando para perguntas, mas precisam ser reautorizadas; `hasSlackScopes()` compara o `scope` gravado e a interface mostra `Reconectar`.
- `listSlackWorkspaceUsers()` pagina `users.list` (200 por página) e `getSlackWorkspaceUser()` usa `users.info`. `mapSlackMember()` (puro e testado) descarta bots, desativados, convidados e o Slackbot, prefere o nome de exibição e só aceita foto em HTTPS.
- `getSlackBotTokenForOrganization()` devolve o token da instalação ativa da empresa, somente para handlers server-side. O fallback por variável de ambiente (`SLACK_BOT_TOKEN`) não cobre essa consulta.
- A identidade de quem executa é `team_id:user_id` do Slack, a mesma usada na auditoria do agente. Não copiamos o diretório do workspace.

O DTO transitório de pessoas inclui `position` do campo `profile.title`. `listSlackWorkspaceUsers` e `getSlackWorkspaceUser` aceitam `includeGuests=true` para lideranças; o filtro anterior permanece como padrão nos action points. Não exigimos `users:read.email` nem lemos e-mails do diretório.

Na DM sem thread, depois de tratar o vínculo de identidade, encaminhe `confirmar UUID` e `cancelar UUID` diretamente a `prepareRoutineReply`. Os botões de acordo geram esses comandos. A decisão ainda exige a validação da proposta pelo banco. Uma pergunta manual aberta na mesma conversa não pode consumir a decisão. Preserve a precedência da thread quando presente.

As demais mensagens passam por Projetos, acompanhamento manual, acordo versionado e consulta aos ativos, nessa ordem. `prepareManualActionPointReply` reconhece a thread de um acompanhamento enviado ou respondido. Sem thread, mesmo um único envio manual ainda aberto nas últimas 24 horas gera orientação para responder na conversa correspondente. O relato manual é gravado antes da resposta do bot, com unicidade pelo job do evento.
Uma pergunta classificada como dúvida usa o Action Point, a versão publicada do ativo vinculado e a conversa da thread ou DM para gerar resposta contextual pelo motor selecionado. Só os relatos seguem ao registro com confirmação da pessoa; dúvidas não criam execução. A resposta gerada conserva a fila durável e identifica as fontes usadas.

A15: slack-question separa seleção validada de menção/DM/thread; slack-question-service prepara resposta e conserva regras de contexto. slack-delivery-store persiste ingresso/reserva/transição via RPCs privadas; slack-delivery processa somente reserva exclusiva, guarda resposta antes de enviar e timestamp depois. postSlackMessage devolve canal/ts e classifica erro seguro: 429 recuperável; token/escopo/canal corrigíveis manualmente; transporte/500 sem confirmação tornam o envio Incerto, nunca retry cego. Worker revalida instalação OAuth ativa, sem fallback de ambiente. after() é tentativa imediata, não garantia durável. Ver docs/entrega-duravel-slack.md.

A09: comando vincular em DM é interceptado antes do agente. Pessoa é revalidada por users.info; complete_slack_identity deriva identidade do job/lease autorizado e consome código de dez minutos. Não envia o código ao modelo nem cria auditoria de consulta para esse comando. Mensagem de confirmação passa pela mesma fila durável e resposta preparada. Canais/threads não confirmam identidade.

A05: routine-contacts consulta política/origem/cota antes do preparo e do despacho, revalida pessoa ativa e abre somente a DM correspondente. Fora da janela/cota adia sem consumir tentativa; pausa/despublicação/troca de responsável ou versão cancela contato. Worker nunca usa destino produzido pelo texto/modelo; resposta preparada e confirmação seguem A15. openSlackDirectConversation devolve somente DM válida, classifica falha segura e não envia mensagem por si só.


A06: routine-replies intercepta relatos explícitos em DM antes do modelo, revalida pessoa e exige contexto da própria conversa. Proposta de trinta minutos não grava execução; confirmação deriva identidade/empresa do job reservado. routine-reply-interaction transforma botão assinado em comando durável idempotente; sem confiar em nome, empresa ou response_url. Consultas seguem para busca. Ver docs/conversa-de-execucao-rotinas.md.


A07: contato preparado distingue o lembrete único do contato inicial. Mesmas guardas, horário e cotas de A05. Antes de enviar, relato/intervenção/proposta cancela cobrança; conversa recente adia por 24h. A DM de lembrete preserva a referência do mesmo ciclo e não cria oportunidade. Nenhum aviso automático é enviado ao gestor: o escalonamento ocorre na fila interna da empresa.

Na thread de Action Point manual, uma dúvida usa a conversa contextual do motor selecionado com fonte do Action Point e do ativo vigente. Dúvidas não geram relato nem aprovação de execução.

google-meet.ts consulta agenda e Meet, pagina falas e gera notas opcionais pela Groq. meet-store.ts valida dono, cifra credenciais e persiste na empresa e usuário de origem. Sem logs de tokens ou transcrições.

meta-session.ts verifica o dono e cifra credenciais temporárias com Auth.js por organização, usuário e finalidade. meta-ads.ts consulta somente contas com Bearer e cursor no host fixo da Graph API.

readMetaAds consulta anúncios e insights dos últimos 30 dias só após confirmar a conta em readMetaAccounts. Nunca some categorias sobrepostas de compra.

A demo local configurada inclui anúncios sem insights. readMetaSets verifica os conjuntos da conta. createPausedMetaAd envia imagem e criativo quando necessário e fixa PAUSED. Não repetir automaticamente.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

Google Meet salva nomes distintos apenas de quem tem falas com texto e identificação disponível. Não inferir presença pela agenda.

A fila consulta a instalação da equipe ao reservar e imediatamente antes de marcar enviar. Compare equipe, organização e bot. Só aceite rotação da credencial para o mesmo bot identificado. Erro de leitura antes de enviar admite nova tentativa limitada. Revogação ou troca de identidade interrompe a entrega. postSlackMessage exige ok booleano verdadeiro, canal de destino e ts textual numérico com parte fracionária. Recibo incompatível é incerto também no fluxo manual.

Para iniciar conversas, confira o ID de users.info e peça return_im em conversations.open. Aceite apenas DM confirmada para a pessoa solicitada. Na recuperação de contatos proativos, confira a DM salva antes de reservar cota. Divergência anterior à postagem falha sem retry. Recibo divergente depois da postagem permanece incerto.

Meet exige checkAccess antes de cada operação Google. syncMeet usa meet_sync_guard antes de renovar ou resumir e nas transações de gravação e conclusão. Falha da verificação ou da gravação encerra a coleta. Nunca recupere a escrita direta se faltar a migração.


project_reply retorna paused só na sondagem da thread desativada. Retorne false para impedir encaminhamento a outro agente. Se a transição enviar recusar com PT403, ignore a entrega antes da postagem. Preserve incerto para tentativas já iniciadas.

`project-orders.ts` recebe DM de levas fora de thread na fila existente, após fluxos estruturados. O job e o lease autenticam o remetente e vinculam o UUID do pedido. Confirme a pessoa e invoque `continueConversation`. A resposta segue o transporte durável com proteção contra reenvio incerto.

`project-notices.ts` agrupa e concilia avisos na fila de entrega. Compare organização, instalação, usuário ativo, DM, bot, client_msg_id e timestamp. Um histórico parcial nunca autoriza reenvio. `slack-delivery.ts` reserva a cota do aviso após revalidar a pessoa.

O aviso `decision` usa a DM verificada e remete a Sua vez, sem divulgar título, argumento, pessoas ou acesso à esteira.

`decision-alerts.ts` é exclusivo do servidor. A lista privada de vínculos do piloto depende de verificação externa e consentimento. Só a referência da decisão vai no parâmetro do modelo. Não registre dados pessoais ou tokens. Apenas HTTP 429 admite nova tentativa. Uma aceitação da API não prova leitura.

Em `project-orders.ts`, comandos estruturados têm precedência e consultas de procedimentos seguem para os ativos. Uma menção inicial ao bot pode consultar ou pedir levas conforme a concessão do canal. Filtre antes de contar e não envie responsáveis, links, dependências ou previsões privadas ao canal. A resposta de decisão exige a thread da DM de origem, ação explícita e justificativa.

`project-progress.ts` preserva os contatos estruturados, solicita a lista do servidor, confirma o usuário ativo no Slack e devolve somente as referências permitidas à RPC. O esclarecimento menciona o autor sem listar tarefas. Uma mensagem `ambient` jamais segue automaticamente para o agente de consulta geral.

DIR-51 · `project-workday.ts` acessa a RPC privada, valida resumo e monta links seguros. O consumidor valida o vínculo, reconfirma a DM e persiste o texto da reserva atual antes de enviar.

DIR-53 · `prepareProcessAnswer` roda após os fluxos estruturados, antes do progresso isolado. Uma pergunta gera no máximo uma resposta, com eventual esclarecimento. `slack-question-service.ts` também filtra fontes no Slack e exclui respostas anteriores do bot do contexto.

DIR-54 · `slack-question.ts` remove a justificativa antes da fila e `slack-format.ts` exclui avisos do histórico. `project-absence.ts` valida o usuário e passa só a reserva para a RPC, sem retorno público.

DIR-55 · `prepareMediation` consome ordens e votos e monta as duas mensagens do grupo exclusivamente com campos autorizados. Revalide os usuários de Slack na retomada e preserve o tópico confirmado.

DIR-56 · `capacitySignal` remove o texto particular da fila e do contexto do modelo. Encaminhe o trabalho pela reserva e confirme o usuário. Use somente aviso privado genérico para o destinatário.

`project-orders.ts` permite abertura adaptada em consulta privada. Em canal, preserve o resumo filtrado sem mensagem adicional da sessão.

`project-quality.ts` atende reportes e consultas por DM autenticada. Exclua o texto do histórico em `slack-format` e não passe um comando de qualidade a outro fluxo.

Em `project-quality.ts`, a DM pode consultar, reportar e corrigir ou retomar pelo número. Nunca confirme o destino antes do recibo de correção.

O resumo do expediente no Slack exibe títulos escapados sem links individuais para Esteiras. O link geral para Hoje continua disponível.
