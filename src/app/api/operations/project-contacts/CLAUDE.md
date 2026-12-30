
## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

A partir de 20261225160647, repeat resolve no servidor o padrão inicial ou a rotina do catálogo. stop suspende a série. GET e POST incluem scheduleId, active e routine. Não aceitar a pergunta nem os horários do cliente em repeat.

Em GET e POST valide X-Agent-Scope quando informado antes da RPC e devolva o escopo nas respostas 200. Escopo divergente usa agentSessionChanged com 409. A sessão e a política continuam obrigatórias.


Para o piloto, GET ?pilot=1 consulta a política e PATCH altera só restrições do dono. X-Agent-Scope passa a ser obrigatório em toda escrita. O GET de tarefas exige painel e leitura. A RPC confere também a política por ação.

GET com readiness=1 e X-Agent-Scope exige dono, painel e leitura. O person opcional confere uma identidade do workspace ativo apenas com integração liberada. Use projectReadiness na saída e preserve o isolamento entre status, consulta externa e entrega.

POST usa project_execution e devolve X-Request-Id. Valide o UUID informado, gere um quando ausente e preserve projectSettings no corpo. Um reenvio precisa recuperar o resultado sem criar nova agenda.

A leitura de contatos pode mostrar `dispensado` para a ocorrência já respondida pelo Slack. O agendamento seguinte e a atribuição têm vida independente. As operações e o formato do contrato permanecem os mesmos.
