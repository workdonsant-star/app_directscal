# Esteiras

GET aceita id repetido para selecionar várias esteiras distintas. POST cria e PATCH substitui a configuração versionada ou as preferências da própria conta. Use work-pipelines em contracts e data. Sem acesso do cookie de desenvolvimento.

O dono define properties no POST ou PATCH de configuração. Preferências usam apenas os IDs em hiddenColumns.

GET inclui naming com versão e regras publicadas da organização para dono ou participante autorizado.

GET aceita include=items uma vez para agregar as linhas em uma leitura. O contrato estende pipelineWorkspaceSchema com dbWorkItemsSchema antes de mapear cada linha.

read_editing_workspace inclui editingMode em Copywriting. configure_work_pipeline grava o modo na mesma transação da atualização feita pelo dono.

GET pode entregar sidebarIcon compartilhado. PATCH icon exige dono e comparação de previous com o valor atual. value null restaura o padrão. A configuração não muda de versão. Consulte api-operacoes no Mintlify.

GET com include=items usa mapWorkItem e inclui creativeBrief ou null, com sourceId filtrado pelo acesso atual à peça.

properties aceita file com options vazio. GET com include=items inclui fieldFiles com os metadados de arquivos das tarefas autorizadas. Para leitura dos bytes use o handler de attachments com o campo e a tarefa.

GET com include=items pode trazer adView pessoal. PATCH adPreferences recebe version e preferences, sem ID de esteira. Use zero na criação e recarregue em caso de 409. A operação não modifica as origens.

GET e PATCH preferences e adPreferences usam collapsedGroups por critério e por aba. archivedPreferences guarda os filtros da lista arquivada. Preserve as preferências das outras abas ao enviar o documento completo.

GET com cover e version exige esses dois parâmetros sem repetição e devolve JPEG privado, no-store, nosniff e same-origin. PATCH appearance altera um campo por vez, com versão própria e permissão de dono. Ver mintlify/api-operacoes.mdx.

GET, POST create e PATCH update aceitam a categoria sem opções no catálogo. Os seis padrões são montados no cliente. Não injete campos na leitura nem em criações que omitem properties.

GET com include=items traz valores efetivos da leva. A duplicação da esteira remapeia as exceções de criativos para os IDs das novas propriedades.

GET, POST e PATCH com X-Agent-Scope comparam o contexto opaco da preparação ao squadScope do ator e da empresa antes da operação. Divergência retorna 409 session_changed. Sem o cabeçalho, preserve os mesmos controles de sessão e participação.

Inclua X-Agent-Scope também no GET JSON de participantes para vincular as execuções do Gestor. A resposta binária de capa permanece independente.

No piloto de Copywriting, a configuração não pode marcar como concluída uma etapa aberta com peças protegidas ou converter sua etapa de produção ocupada em revisão. O conflito retorna 409.

Com include=items, o mapa opcional creativeOverrides distingue a escolha individual do valor herdado, inclusive quando os dois coincidem. Só aparecem IDs de peças da consulta autorizada.
