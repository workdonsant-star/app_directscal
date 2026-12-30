# Entregas Slack por empresa

GET lista metadados paginados sem texto de conversa ou token. POST reprocessa somente falhas confirmadas, exige ID/updatedAt e sessão definitiva superadmin. Empresa/ator vêm de rota/sessão, revalidados no banco. Envio incerto não é reenviável. No-store, erros seguros. A fila de supervisão consome este endpoint.

Avisos aparecem com origem projeto. `project_notice_guard` impede zerar o total de tentativas ou ultrapassar cinco. Mantenha a recuperação manual restrita a falha confirmada.

DIR-51 · Informes de expediente aparecem como Projetos. A retomada preserva tentativas e nunca expõe o texto ou a DM na listagem.

DIR-55 · A mediação aparece como entrega de projeto. Não inclua o texto do grupo ou das mensagens privadas.

GET com monitor=1 e PATCH com event e revision usam project_monitor. Superadmin global confirmado no banco. Não misture cursor com monitor. A recuperação manual preserva o contador e para na quinta tentativa.
