# Visão geral Symbach

`/inicio` é a entrada autenticada de clientes e admins de empresa. Resolve a sessão antes de consultar dados e redireciona superadmin global para o painel de empresas. `OperationsOverview` é compartilhado com a demo.

A página usa a mesma seleção de rotinas publicadas e registros de execução da tela Rotinas. As rotinas manuais usam a mesma fonte e o mesmo board da tela de origem. As consultas do agente usam os indicadores autorizados da organização principal. Falhas em uma fonte permitem exibir a outra. Estados vazios não usam dados de apresentação. `/omdx` preserva a página de resultados de Maturidade.

Com o piloto ativo, painel e leitura, Hoje abre Combinados para dono ou liderança. Sem a leitura autorizada, a Visão geral abre Operação. A renderização nunca registra visita. WorkPerformance usa GET /api/operations/overview e permite ao dono gravar a capacidade via PUT. A aba de gestão mantém as fontes de rotinas e ativos.

Em falha parcial, registre apenas qual leitura falhou, sem anexar o erro da rotina ou da consulta.

Se `readProjectToday` recusar acesso, tente `readTeamWork`, com verificação própria de empresa, ator e piloto. A aba do colaborador é Minhas tarefas. Mantenha as outras abas e preserve Operação como padrão fora do piloto.
