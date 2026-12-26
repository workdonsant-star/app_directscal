# Evolução empresarial

GET e POST exigem vínculo definitivo de dono. Use evolutionWrite, nextEntry e evolutionData. O servidor calcula a transição antes da gravação atômica com revisão e validação de alvo. Aprovações simulam custos e etapas sem chamar integrações. Ver mintlify/api-operacoes.mdx.

Grant aceita 5, 300 ou 900 segundos. Deny pausa e limpa a validade. Após resume, exija nova autorização para executar uma única etapa.

Use evolution_workspace em GET e POST. Para publishGuide, a RPC compara a revisão antes da inserção única e preserva o histórico de autorizações. Não envie essa ação a nextEntry.

O POST devolve 409 sem gravar a permissão se o saldo não cobrir o custo da etapa. Mesmo uma autorização legada precisa passar pela conferência do orçamento em execute.

Valide X-Evolution-Scope contra squadScope da sessão antes da RPC. Exija em todo POST e confira no GET quando fornecido. Retorne o escopo só no sucesso. Em divergência, responda 403 sem executar nem repetir o comando.

Para edit, nextEntry aplica a mudança opcional de oferta e a RPC verifica oferta ativa e destinatário na empresa. Nunca receba etapa ou consumo do cliente.
