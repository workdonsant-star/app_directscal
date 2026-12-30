# Negociação de prazo

O POST recebe JSON sem parâmetros e exige sessão definitiva com `X-Agent-Scope`. Valide `deadlineChange`, delegue à RPC pelo data-source e confira o retorno antes de responder com cache privado desativado.

A simulação não grava. O envio exige a referência do mesmo recorte e um UUID de tentativa. Apenas o executor da versão atual pode propor. A decisão da liderança usa o fluxo de Sua vez e não é recebida por esta rota.
