# Teste local de acompanhamento de tarefa

GET disponibiliza somente o recibo validado do teste pontual da VSL Horizonte Pro. Habilitado exclusivamente em desenvolvimento local mediante SYMBACH_TASK_FOLLOWUP_TEST_FILE. Retorna 404 quando desabilitado, 204 enquanto não há confirmação e 200 com ID, tarefa, horários e status confirmado. Não expõe conversas, credenciais ou dados operacionais e não chama o Slack. O consumidor local aplica o recibo uma vez.
