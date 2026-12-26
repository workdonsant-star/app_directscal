# Provedores de IA do superadmin

GET retorna somente modelo, origem e estado; nunca retorna chaves. POST consulta o modelo e gera uma resposta estruturada com fonte fictícia, sem gravar. PUT valida acesso ao modelo antes de salvar a chave cifrada e, opcionalmente, selecionar o motor para o agente de consulta. DELETE remove a configuração persistida; uma chave de ambiente continua disponível. Todas as operações exigem sessão definitiva de superadmin.

GET sem parâmetros inclui revision de cada conexão. PUT e DELETE exigem versions das três conexões. GET ?catalog=1 e PATCH leem e substituem o catálogo global sem segredos. Valide catalogSchema e connectionVersions, preserve 409 em conflitos e 403 para sessão não definitiva.
