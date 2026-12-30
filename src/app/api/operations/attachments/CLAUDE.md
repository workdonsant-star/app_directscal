# Anexos privados

GET com itemId lista metadados. Com id, força download sem cache. POST recebe bytes com Content-Type e X-File-Name codificado. DELETE exige os dois IDs. A RPC revalida acesso e impede escrita em itens arquivados. Não retornar URL pública.

fieldId seleciona o campo privado em GET, POST e DELETE. Sem ele, use apenas anexos gerais. POST com campo requer X-Symbach-Field 1, multipart com batch e files, validado por readFieldFiles. A resposta lista o primeiro destino. A RPC confere todos os destinos e reverte o lote inteiro por conflito ou falta de acesso.

Confira `X-Agent-Scope` quando presente, inclusive no upload em Hoje. A versão vinculada a uma rodada de copy fica protegida da exclusão pela chave estrangeira, com resposta 409. A lista de upload contém somente o arquivo criado.

DIR-57 · A cópia aprovada em Vídeo conserva o autor. O editor usa o identificador do arquivo de destino e o acesso à própria tarefa. O vínculo da evidência impede a exclusão.
