# Projetos compartilhados

GET e POST usam a sessão definitiva de operações e a função privada initiative_projects. O servidor resolve empresa e ator. Preserve o escopo da leitura nas escritas e valide a autorização em cada ponta do vínculo. Não importe fixtures nem escreva na tarefa de origem.

Responda 409 com projectSessionConflict quando o contexto divergir da sessão ou o escopo da gravação estiver incorreto ou ausente. Reserve o código session_changed para esses casos. Conflitos da RPC permanecem sem esse código.
