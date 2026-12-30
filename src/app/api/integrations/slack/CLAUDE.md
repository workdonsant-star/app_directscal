# `/api/integrations/slack`

Endpoints públicos do app do Slack. Toda requisição valida a assinatura do Slack antes de ler o payload; nenhuma usa a sessão do app, exceto `install` e `oauth`.

- `events`: Events API. Responde `url_verification`, revoga a instalação em `app_uninstalled`/`tokens_revoked` e trata `app_mention` (responde na thread), `message.im` (mensagem direta) e `message.channels`/`message.groups` quando a mensagem é resposta numa thread em que o bot já participou, mesmo sem menção. Threads sem participação do bot são ignoradas. As mensagens anteriores da thread (ou da conversa direta) seguem como `history` para o agente. Confirma em menos de 3 segundos, registra o `event_id` para ignorar reenvios e processa a resposta com `after()`. Enquanto responde, reage na mensagem da pessoa conforme quantas vezes ela já fez a mesma pergunta nos últimos 30 dias (`countPreviousAsks`): 👍 na primeira, 👀 na segunda e 🧐 da terceira em diante. Falha na reação não impede a resposta.
- `interactions`: botões `Útil`/`Não útil`. A requisição assinada recebe 200 antes das consultas externas; `after()` valida a instalação, grava apenas a avaliação da pessoa que perguntou e troca os botões da mensagem original por uma confirmação após salvar. Falhas são registradas no servidor sem alterar a mensagem.
- `install`: inicia o OAuth para o Superadmin da empresa (`cliente`) com `state` assinado.
- `oauth`: callback do OAuth; confere `state` contra a sessão e grava a instalação.
- `installation` (`DELETE`): desconecta o workspace da empresa do Superadmin autenticado.

Eventos de bot a assinar: `app_mention`, `message.im`, `message.channels`, `message.groups`, `app_uninstalled`, `tokens_revoked`.

URLs a configurar no app do Slack: Event Subscriptions → `/api/integrations/slack/events`; Interactivity → `/api/integrations/slack/interactions`; Redirect URL → `/api/integrations/slack/oauth`.

Install e callback OAuth consultam a conclusão inicial da empresa: enquanto pendente, sucesso/cancelamento/erro retornam a `/onboarding`; após concluir, retornam a `/configuracoes`. Destino é fixo e derivado no servidor, sem return URL arbitrária.

A decisão de entrada usa `requiresOnboarding`. A conclusão persistida ou a instalação Slack ativa da própria empresa dispensam essa etapa. Sem ambas, apenas o dono com concessão `panel` da DirectScal na empresa principal pode ensaiar o piloto. A pausa feita pelo dono preserva o acesso à configuração. Falha na consulta do piloto mantém o bloqueio. O ensaio não grava conclusão, transfere workspace ou libera contato. A conclusão explícita continua revalidando setores e lideranças.

A15 substitui o descarte por recibo no handler de eventos: persiste pergunta elegível em slack_delivery_jobs antes do 200, retorna 503 se falhar e agenda processSlackDelivery em after(). Assinatura continua antes do parse. Recibos legados não reexecutam. Processamento, falha e confirmação ficam persistidos; recuperação usa consumidor interno autenticado. Falha de contexto não vira histórico vazio. A fila exige instalação persistida ativa; fallback de ambiente não autoriza recebimento durável. Nenhuma mensagem foi enviada pelos testes.

No teste manual dos Action Points da empresa, uma resposta em DM com `thread_ts` entra no acompanhamento quando coincide com a pergunta enviada ao mesmo usuário, canal, workspace e organização. Fora da thread, só um ciclo enviado nas últimas 24 horas pode receber o relato; se houver mais de um, o bot pede resposta na thread correta. O agente propõe resumo; o líder responde `confirmar <referência>` ou `corrigir <referência>: <relato completo>`. Sem ciclo elegível, a DM segue o fluxo existente. A autoria confirmada não valida a execução.


A06: interactions também recebe Confirmar registro/Cancelar de proposta. Assinatura precede parse; DM e proposta UUID viram comando reservado na fila antes do 200, ou 503 quando persistência falha. O mesmo worker resolve a confirmação e prepara o aviso. Cliques repetidos não duplicam fatos. Feedback existente permanece separado; não usamos response_url para executar registros.

Em Projetos, `event_id` identifica o job de uma DM ou menção. O handler responde após a gravação. O consumidor valida a conta e o tópico. Só aceita uma decisão na thread privada do aviso confirmado da mesma revisão. Os botões em interactions permanecem independentes.

`getQuestionEvent` reconhece também declarações de andamento em `message` de canal ou grupo. O subtipo de edição, o marcador `edited`, bots e reações ficam de fora. A fila recusa a captura espontânea sem vínculo e sem permissão prévia de progresso na esteira.

DIR-53 · Eventos de mensagem com pergunta explícita de execução podem abrir uma conversa de processo no canal autorizado. A entrega assíncrona separa avanço e pergunta e exige a versão liberada ao autor e ao destino.

DIR-54 · O adaptador normaliza avisos de ausência antes de enfileirar. Descarte o motivo e não responda em grupo. Evento direto ou de grupo autorizado identifica a mesma pessoa vinculada.

DIR-55 · O worker reconhece ordens de prioridade e votos A, B ou Impasse no tópico confirmado do grupo de liderança. Não reproduza uma mensagem privada no canal.

DIR-56 · Ao reconhecer uma declaração de disponibilidade ou sobrecarga, retire a justificativa antes de persistir e preserve o canal e a identidade para autorização.

Comandos de qualidade seguem a fila assinada em DM. Ignore tentativas em canal. O recebimento do evento não confirma o protocolo.

Consultar correção, Reportar e corrigir e Corrigir protocolo são comandos de qualidade de DM. Não os envie ao classificador.

A repetição válida soma uma unidade em replays no evento original. Divergência de empresa, equipe ou conteúdo desfaz a contagem. Não registre a pergunta no log.
