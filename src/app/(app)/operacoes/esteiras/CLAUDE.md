# Esteiras

A página requer contexto de cliente e usa AppPage com cabeçalho cover em WorkWorkspace. O parâmetro esteira escolhe uma das opções devolvidas pela API, sem autorizar leitura. As escritas e leituras exigem sessão definitiva.

quadro=kickoff abre o portfólio. oferta seleciona uma oferta ativa do quadro para o detalhe. Modelos vazios do dono só persistem na primeira gravação.

Passe localOrigin ao workspace somente para cliente em desenvolvimento de loopback configurado com a Meta. Nunca passe credenciais. A autorização real é verificada em cada handler.
