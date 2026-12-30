# Conversas

GET, POST, PATCH e DELETE exigem itemId. A RPC revalida acesso, autoria e versão. Remoção elimina o texto e preserva respostas e atividades sem cópia do texto. A conversa de itens arquivados é somente leitura.

Também aceita add em POST, finish, reopen e react em PATCH e remove em DELETE. Participantes da esteira podem alterar o checklist e suas próprias reações. Retorna a conversa completa.

PATCH e DELETE devolvem 409 ao tentar editar ou remover o comentário ativo de um andamento do agente via Slack. A alteração de vínculo passa pelo protocolo.
