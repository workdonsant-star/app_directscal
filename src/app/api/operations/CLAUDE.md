# Operações autenticadas

Handlers usam contexto da sessão definitiva, contratos estritos e respostas privadas sem cache. Nunca receber empresa ou ator do navegador. A autorização é revalidada pela RPC em cada operação. Ver mintlify/api-operacoes.mdx.

evolution é restrita ao dono. portfolio exige acesso a cada esteira vinculada. As duas operações estão documentadas em mintlify/api-operacoes.mdx.

squads oferece leitura e gravação do quadro da empresa, restritas ao dono.

projects aceita GET e POST. O contexto opcional do cliente só detecta troca de sessão. O servidor calcula empresa e ator e confere X-Project-Scope antes de gravar.

agents lê e altera o catálogo de perfis e rotinas com revisão por organização. Requer dono, usa X-Agent-Scope e não agenda contatos.
