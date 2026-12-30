# Operação das rotinas

Workspace administrativo por empresa para criar/adaptar um acordo de ação publicada, vincular pergunta/ativo/setor, atribuir pessoa ativa do Slack, pausar/retomar e transferir todas as rotinas da ação. Formulários usam Select do sistema e tabela operational. Nenhum percentual é inferido. Erros de gravação preservam o formulário; histórico mostra revisões imutáveis. Dados vêm de props/API autenticada, nunca Supabase no cliente.

A05: configuração de acompanhamento em Sheet (público ativo, dias, horário/fuso e limites), desativada por padrão; formulário conserva campos em conflito. Setores inativos saem da nova seleção com aviso. Rotina por evento oferece diálogo de ocorrência explícita com prova, identificador e prazo, condicionado à política. Nenhum componente chama Slack diretamente. Cadência diária explicita segunda a sexta; detalhes das convenções no documento do agente proativo.


A07: routine-review-panel reutiliza tabela operational, Dialog e RoutineChoice. Exibe fila por ciclo, critério/evidência, aprovar/devolver, exceção, orientação e prazo de retorno em São Paulo. Erros preservam texto; gravação seguida de falha de leitura é informada como gravada. Política de contato explica o lembrete único de 24h e escalonamento interno em 48h. Revisão visual desta mudança permanece pendente.


A10: routine-results-panel mostra base de coleta por pergunta/camada e versão do ativo, captura explícita de acordo antigo e ausência de estimativa. Dados iniciais no servidor; atualização própria revalida acesso. Não expõe essas bases no cliente nem infere melhoria por execução. Revisão visual pendente.

C3/A04: cada consulta ao diretório descarta a lista anterior. Erro ou responsável ausente impedem salvar/transferir, mantendo campos e motivo para correção. Gravação confirmada seguida de falha de leitura bloqueia novas mutações até Atualizar dados concluir; a lista anterior permanece visível. Atualização tem estado próprio para evitar leituras concorrentes com edição. Pré-requisitos ausentes para Nova rotina são descritos no fluxo da página. O fuso dos acordos segue o contrato único de São Paulo.

Os formulários e painéis usam useAppRuntime para todas as requisições. Na demo, acordos, diretório, pausa/retomada, transferência e política são locais. Eventos/contatos sem simulação retornam erro explícito, sem chamar Slack ou os endpoints de produção. O tipo RoutineDirectoryUser vem do contrato puro routine-directory.ts, sem importar integração no pacote da apresentação.

Na abertura da configuração, busque a política da empresa. Após POST, exija recibo e leitura coerentes. Se houver conflito ou confirmação incompleta, mantenha os campos e use Conferir configuração somente com GET. Não abra ocorrência com política desatualizada.

DIR-51 · O histórico de contatos sem resposta diferencia indisponibilidade, lista vazia e até 100 referências com datas em Brasília. Preserve a privacidade das conversas e o mesmo registro após resposta.
