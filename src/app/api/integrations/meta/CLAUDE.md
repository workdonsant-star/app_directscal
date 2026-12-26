# Meta Ads

POST da mesma origem aceita apenas início OAuth ou desconexão. GET valida o estado antes de trocar o código. Revalide o dono nas duas operações. Nunca registre formulários, credenciais ou URLs de retorno. Só substitua o acesso após listar contas.

connect-local e disconnect-local operam somente em desenvolvimento de loopback. Valide o prefixo local após conferir o nonce. O cookie adicional não substitui o principal. Retorne às Configurações da demo.

connect-board e disconnect-board usam as mesmas restrições de loopback e o mesmo cookie adicional da demo local. O nonce validado com prefixo board. seleciona o retorno fixo para /configuracoes?secao=meta da aplicação autenticada. Não aceite URL de retorno fornecida pelo cliente.
