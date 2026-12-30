# Sua vez

GET lê a fila pessoal, pedidos enviados e histórico. POST aceita propose ou respond em JSON estrito com escopo autenticado. O próprio servidor escolhe o canal painel. Mantenha `recordDecision` compartilhado com o consumidor de DM e nunca aceite lease ou identidade pelo HTTP público. As regras de versão, autoridade, repetição e vencimento estão em `project_decisions`. Ver Mintlify em `implementacao-agentes-operacionais.mdx`.

A revisão acompanha a entrada e a saída do delegado. A fila pode conter decisão delegada com `canOpen=false`. O acesso termina ao responder ou perder a delegação quando não há participação na esteira.

A liderança da esteira mantém 24 horas corridas. Para o titular dono, a validade reserva duas horas úteis desde a proposta mais 24 horas corridas. Mostre `expiresAt` do servidor.

A ação `copy` exige versão do material, arquivo e acesso ao quadro. O diretor sem acesso não assume a revisão. A decisão continua protegida pela revisão de alçada e versão da tarefa. O autor nunca decide a própria peça.

DIR-52 · A ação `deadline` traz datas, previsão e efeitos filtrados pela leitura atual. O POST continua recebendo `respond` e não aceita alçada, prazo ou impacto fornecidos pela liderança.

DIR-54 · `substitute` é uma segunda decisão. O respondente não envia uma pessoa nova. Use o recibo específico da indicação, com versão e revisão, e preserve a recusa por mudança de contexto.

DIR-55 · Na mediação, `choice` A ou B apenas para aprovação no painel. Sem escolha explícita vale a sugestão examinada. O recibo vincula a opção à resposta.

DIR-56 · GET inclui `capacity` somente para o destinatário. No POST `capacity`, exija referência para atribuir ou dispensar e dispense referência para confirmar leitura de sobrecarga.

DIR-57 · A aprovação de copy tenta enviar a versão. O resultado da decisão e o envio são distintos. A evidência do GET mostra `delivery` e `canRetry`. `retryEdit` exige quem aprovou e alçada atual.
