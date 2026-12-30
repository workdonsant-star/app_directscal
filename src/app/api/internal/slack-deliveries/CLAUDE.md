# Processador da fila Slack

POST processa no máximo uma entrega vencida. Exige Bearer SLACK_DELIVERY_WORKER_SECRET de pelo menos 32 caracteres, comparado em tempo constante; sem configuração recusa todo acesso. Não usa cookie/sessão, não aceita empresa/payload. Consumidor externo deve invocar periodicamente após implantação; esta entrega não configura cron em produção nem envia mensagens nos testes. Falhas e leases permanecem duráveis.

Após o processamento registre project_worker_seen com delivery, inclusive com processed false. O sinal não é recibo de entrega nem motivo para repetir a mensagem.

O consumidor processa ordens diretas de levas na DM por meio de `prepareSlackOrder` após os fluxos estruturados. O resultado da entrega é independente da criação das tarefas. Preserve o ID do job e o estado incerto.

Os avisos proativos de Projetos passam por `project_next_window` na checagem do contexto e antes da reserva. Mantenha respostas e confirmações de entrada fora dessa restrição.

`aviso` é saída privada. Consulte o contexto antes do preparo e na reserva. Uma confirmação perdida permanece incerta até prova positiva, sem reenviar.

O aviso de decisão aponta para Sua vez. Revalide a delegação e a revisão do destino na reserva e no envio. O silêncio de uma pessoa não determina o responsável.

Somente uma confirmação positiva da DM de decisão do titular inicia a espera para o alerta. Preserve a referência curta do pedido ao preparar a DM.

O consumidor usa `prepareSlackOrder` após os fluxos estruturados. Uma resposta de decisão é exclusiva da thread privada do aviso confirmado. Em menções, retenha só as esteiras autorizadas no canal e na identidade. Antes do envio, a transição SQL confere novamente as fontes e a autorização.

`prepareProjectProgress` vem depois de conversas estruturadas e antes da consulta aos ativos. Só pede esclarecimento no tópico original. Na DM inicial sem tópico, `reply.threadTs` precisa ser o timestamp da própria mensagem. O registro claro conclui a reserva sem transmitir uma resposta.

DIR-51 · `expediente` é proativo e privado. Reconfira a DM e prepare o texto da reserva atual. Não entregue se o recorte perdeu validade.

DIR-53 · A resposta de processo passa por `guard_project_process` ao iniciar o envio. Uma publicação retirada, vínculo revogado ou permissão obsoleta cancela a tentativa. O HTTP conserva o contrato.

DIR-54 · `prepareProjectAbsence` consome o aviso com o vínculo da reserva antes dos demais fluxos. Nenhum motivo pessoal vai para o histórico ou as decisões.

DIR-55 · `mediacao` usa exclusivamente o canal e a thread gravados pela RPC. Confira os dois vínculos antes de postar, inclusive nas retomadas.

DIR-56 · `prepareCapacity` verifica a identidade. A mensagem de origem fica sem resposta. `aviso` de tipo `capacity` leva só orientação genérica em DM.

DIR-57 · Uma aprovação de copy em DM verificada usa a passagem transacional do painel. Preserve a distinção entre aprovação e recebimento efetivo da edição.

`prepareQualityReport` precede interpretação de pedidos, processos e relatos. O job da DM identifica a operação. Reconfira acesso antes do envio.

A prévia de correção e a retomada por protocolo em DM são determinísticas. Uma tentativa de ajuste sem confirmação mantém o protocolo para reuso.

A fila exclui instalações revogadas e revalida pedidos antes do envio. invalid_auth suspende a instalação original da empresa e equipe, preservando reinstalações posteriores.

O banco limita a quatro reservas simultâneas por empresa e cinco tentativas totais por evento. Incidente bloqueia reserva, preparo e início de envio. Preserve a confirmação de chamadas em curso.
