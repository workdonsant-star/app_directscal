# Agendamento de contatos

POST sem payload percorre até 25 rotinas de políticas ativadas explicitamente. Exige Bearer SLACK_DELIVERY_WORKER_SECRET (mínimo 32 caracteres, comparação constante), fechado por padrão. Empresa/origem/vínculos são revalidados no banco. Não manda mensagem; cria oportunidade/contato duráveis para o consumidor da fila Slack. Cursor persistido evita monopolização por rotina antiga/erro. Não configura scheduler externo ou ativa políticas existentes.


A07: resposta inclui reminders com checked/ensured/failed. Segundo lote justo limitado a 25 ciclos; um único lembrete após 24h, mesma janela/cota. Relato/proposta/intervenção cancela e conversa recente adia. Não publica mensagens nem faz escalonamento automático por DM.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

Após as três varreduras bem-sucedidas registre project_worker_seen com schedule, inclusive sem contatos. O registro é auxiliar e não autoriza reexecução do lote.

Com project_conversations, o registro do sinal schedule também remove até mil interações vencidas do Gestor por execução. A limpeza não altera a resposta nem a fila.

Na DIR-41, `notices` conta novos jobs de aviso e `reconciled` indica confirmação recuperada em uma DM. Execute agendamento e conciliação antes de registrar o sinal de saúde.

`reports` conta apurações fechadas pelo servidor. A operação usa o mesmo segredo do agendador, processa até 50 vínculos e frequências por chamada e não despacha relatórios pelo Slack.

O agendamento de avisos reavalia as decisões por empresa antes de criar os jobs. O início e o fim de uma delegação alteram o destinatário e invalidam os avisos antigos.

`schedule_projects` calcula o próximo horário antes de dispensar um contato respondido por progresso espontâneo. O contador `projects` inclui apenas os contatos enfileirados. Uma dispensa não é silêncio.

DIR-51 · Junte `workday.queued` e `workday.silences` ao 200 após conciliar o expediente. Cada contador tem limite de 50 por chamada. Preserve a proteção Bearer e a retomada idempotente.

DIR-55 · O tick do expediente encaminha impasses sem consenso após duas horas úteis da entrega confirmada do tópico. O agendador conserva a saída atual.
