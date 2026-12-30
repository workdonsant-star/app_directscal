# Hoje e Analytics

`/inicio` é a entrada autenticada de clientes e admins de empresa. Resolve a sessão antes de consultar dados e redireciona superadmin global para o painel de empresas. `OperationsOverview` é compartilhado com a demo.

A página usa a mesma seleção de rotinas publicadas e registros de execução da tela Rotinas. As rotinas manuais usam a mesma fonte e o mesmo board da tela de origem. As consultas do agente usam os indicadores autorizados da organização principal. Falhas em uma fonte permitem exibir a outra. Estados vazios não usam dados de apresentação. `/omdx` preserva a página de resultados de Maturidade.

Hoje abre os combinados de dono ou liderança com leitura no piloto, com filtro por oferta e placar mensal. A renderização de servidor não registra visita. Analytics em `?painel=analytics` reúne Operação e Rotinas e ativos de gestão. WorkPerformance usa GET /api/operations/overview e permite ao dono gravar a capacidade via PUT.

Em falha parcial, registre apenas qual leitura falhou, sem anexar o erro da rotina ou da consulta.

Em caso de 403 de readProjectToday, tente readTeamWork com autorização própria. Seu trabalho (`?painel=trabalho`) consulta a fila pessoal diretamente. Fora do piloto Hoje exibe o resumo de rotinas e consultas.
