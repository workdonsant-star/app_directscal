# Visão geral

GET lê o histórico autorizado e a capacidade mensal. PUT é exclusivo do dono e exige a revisão da competência. Empresa e ator vêm do contexto validado. Veja mintlify/api-operacoes.mdx.

Hoje usa GET com `today=1` e POST com `action=seen`. Exija `X-Agent-Scope` e contratos de `project-today.ts`. GET mensal e PUT de capacidade preservam os contratos anteriores.

`team=1` seleciona GET de tarefas e POST de atualização com Zod em `project-team.ts`. Valide o escopo antes de ler o corpo. A autorização de escrita e as versões são conferidas em `project_team`.

No piloto, GET com `team=1` identifica `copyReview`. POST na mesma consulta envia `review` com `attachmentId`, versões e UUID do pedido. Não aceite escolha de revisor, campo de aprovação ou URL nesse comando. O erro 422 preserva a tarefa.

DIR-52 · `team=1` devolve a última negociação própria com primeiro prazo, previsão, versão e resultado. Não envie o motivo pelo resumo da equipe.

DIR-57 · `team=1` mostra `editing` só ao executor. POST com `returnEdit` ou `finishEdit` valida versões, texto de 3 a 500 caracteres e idempotência no par ativo.
