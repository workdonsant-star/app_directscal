# Operação da empresa

Rota administrativa do superadmin para atribuir o especialista principal, preparar diagnósticos encerrados, consultar entregas no Slack e conferir acessos. A visão geral em `/admin/empresas/[id]` mostra Analytics; esta rota concentra ações operacionais. Usa o mesmo contexto administrativo e mantém os limites de permissão existentes.


ProjectPilotSettings recebe companyId da rota e só altera concessões da DirectScal. Preserve a chave da empresa na troca de contexto e os bloqueios do dono.

`ProjectMonitor` agrupa os indicadores da fila e `ProjectPilotSettings` com chave por empresa. O monitor fica fora de AdminCompanyDetail para manter a demo isolada.
