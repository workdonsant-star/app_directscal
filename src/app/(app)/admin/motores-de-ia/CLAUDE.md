# Motores de IA — sistema real

Página exclusiva do superadmin global. Mostra Anthropic, OpenAI e Google Gemini com modelo, origem da chave e seleção do agente. Chaves são digitadas apenas em campo de senha e enviadas ao handler privado; o servidor nunca as devolve. Testar não altera a configuração. Salvar valida o modelo no provedor. Selecionar altera o motor usado pelo agente de consulta do app e do Slack, preservando a busca e as citações por empresa.

A raiz carrega AdminAiCatalog com sessão Auth.js definitiva. O link Conexões abre ?conexoes=1 e preserva o formulário de configuração geral descrito acima. O planejamento por etapa não troca o motor ativo.
