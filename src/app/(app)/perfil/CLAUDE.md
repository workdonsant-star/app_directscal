# `/perfil` — Perfil

Página autenticada para editar os dados pessoais do usuário.

## Propósito

- Iniciar o perfil com nome e e-mail vindos da sessão autenticada.
- Permitir ajuste persistido do nome e da foto do usuário.
- Exibir e-mail bloqueado.
- Exibir `Posição na empresa` na seção Dados pessoais, preservando sua edição persistida no lead de aquisição.
- O `AppPageHeader` apresenta Perfil e uma descrição breve. O card não repete o título da rota nem exibe o cabeçalho `Dados pessoais`; começa diretamente pelo bloco da foto.
- Trocar senha existente por endpoint autenticado.
- Não exibir nome fantasia, CNPJ, dados cadastrais ou informações comerciais; esses campos pertencem a `/configuracoes`.

## Convenções

- Como página raiz aberta pelo menu do usuário, não exibir breadcrumb.
- A página é Server Component, lê `getCurrentAuthSession()`, resolve `getProfileSettingsData()` no servidor e delega interatividade para `ProfileSettings`.
- A página pertence à aplicação do cliente; `superadmin` não recebe o atalho no menu e é redirecionado para `/admin/operacao` em acesso direto.
- Usar `AppPage` com o mesmo recuo horizontal de Dimensões e conteúdo em largura total.
- Nome e avatar persistem em account_profiles; senha usa endpoint autenticado para contas com credencial existente. A posição é lida do perfil empresarial e persiste por `PATCH /api/profile`, sem service role no navegador.
- O CTA `Salvar alterações` fica nas ações do AppPageHeader; o card não repete a ação no rodapé.
- O acesso principal fica no menu do usuário na sidebar, não como item de navegação principal.

- O formulário não consome overrides locais antigos. Nome/foto iniciais são os mesmos da sidebar, resolvidos no servidor. A key por profile.id reinicia o draft ao trocar de conta.

A09: página resolve status da própria identidade Slack em paralelo ao perfil, apenas para sessão definitiva com JWT. A nova seção permanece no mesmo box, antes de Segurança. SSR e estado inicial sem vínculo foram verificados em claro/escuro; confirmação real via Slack segue pendente do piloto.


A14: servidor resolve hasCustomerPassword com JWT próprio e injeta passwordEnabled; segurança é real, sem criação de senha para conta Google-only.

O título da página identifica o Symbach. A descrição de Perfil e o alinhamento da ação de salvar seguem /demo/perfil. As credenciais disponíveis dependem da conta.

A página fornece o escopo pessoal para nome/foto e o escopo com empresa para posição. A chave do formulário acompanha o segundo, evitando reutilizar campos entre vínculos.

A pessoa com painel e leitura do Gestor habilitados vê `ProfileReports` após os dados da conta. `?relatorio=<uuid>` seleciona a apuração pessoal e preserva a edição do perfil. Não use os relatórios gerenciais como fonte.
