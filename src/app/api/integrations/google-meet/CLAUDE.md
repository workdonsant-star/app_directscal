# Google Meet

POST de mesma origem inicia OAuth, sincroniza ou desconecta. GET valida a conta vinculada, PKCE e estado com validade de 10 minutos. Nunca expor credenciais ou logs de texto.

O POST exige `profileScope` em todas as ações. Valide com `profileScopeSchema` e compare com o escopo de `meetOwner()` antes de tocar no banco da integração, no provedor ou no cookie OAuth. Ausência, formato inválido ou divergência retornam 303 com `meet=sessao`. Somente a sessão autoriza o acesso.
