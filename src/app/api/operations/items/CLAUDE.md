# Itens da operação

GET lista uma esteira ou abre o histórico por ID. POST e PATCH recebem arrays de comandos validados em work-items.ts e chamam uma RPC transacional por unidade de gravação. Não separar gravação e evento. A autorização usa a esteira de cada comando e dos vínculos.

properties substitui os valores compartilhados do item. Omissão conserva o mapa. A validação final usa o catálogo da esteira na transação.

PATCH de send e return devolve recibos das edições alteradas, ignorando transições já aplicadas. GET de detalhe inclui history do par.

POST com brief usa composeWork no servidor e retorna recibos da mãe e de cada peça na mesma transação.

write_editing_items agrupa as criações internas de até 500 peças e implementa a passagem para edição e a conclusão da leva em Vídeo. Falha 422 mantém a origem. Comandos externos continuam limitados a 100 por requisição.

POST de leva permite brief.newOffer em alternativa a offerId e brief.sourceId opcional. Recibo da nova oferta vem no fim. GET expõe creativeBrief com referência autorizada por leitura.

POST com nova oferta direciona o cadastro para Ofertas. namingValues complementa títulos de mother e operational de raiz com oferta, VSL, levas com brief e subtarefas creative na criação. Somente essas subtarefas aceitam namingValues.batch. Subtarefas operational preservam o título livre. O servidor não sobrescreve o cadastro com esses dados.

A migração work_creative_inheritance mantém as exceções de creative por campo no servidor. Atualizar a mãe pode avançar a versão das peças ativas. Releia a esteira após o recibo. Restore recalcula campos comuns. GET preserva a forma pública.

POST mother aceita newOffer na raiz em um comando individual. A RPC devolve o recibo da mãe e, se foi criada, da oferta. Não use o comando de leva para uma tarefa mãe. Consulte mintlify/api-operacoes.mdx.

Exceção para série de briefs de Copywriting em uma mesma oferta. Exija X-Agent-Scope e X-Request-Id, use writeProjectBatches e devolva 201 com as posições concluídas ou 409 parcial com next. Repita o pedido idêntico para retomar. Não misture a série com a criação da oferta.

`copy_material` e `copy_review` retornam 422. A revisão na esteira e a conclusão direta dispensam submissão pelo Gestor. Uma peça explicitamente enviada em Hoje mantém a proteção de versão na mudança de posição, no lote e na passagem manual.

DIR-56 · Concluir a última tarefa pode gerar uma sugestão em Sua vez para a liderança. O recebimento de nova tarefa cancela a disponibilidade. Os recibos continuam iguais.

DIR-57 · A primeira passagem da copy submetida pelo Gestor usa o recebimento associado à aprovação. Tentativa manual sem a verificação da entrega recebe 422. O histórico do par continua em `transfer`.
