# `src/components/auth` — Fluxo público de autenticação

## Propósito

Componentes das telas `/entrar`, `/criar-conta` e `/recuperar-senha`. A tela de entrada oferece formulário de e-mail/senha quando Supabase estiver configurado ou quando o fallback de desenvolvimento estiver ativo; Google OAuth segue como opção corporativa.

## Convenções

- Componentes de formulário podem usar `"use client"`.
- Copy em pt-BR, direta, sem ponto de exclamação e sem emoji.
- Use `Input`, `Button` e tokens do design system; não criar hero de marketing.
- Links entre telas de autenticação usam `next/link`.
- Não reimplementar regra de domínio/e-mail no client; essa decisão é server-side em `src/lib/auth/access-control.ts`.
- A tela `/entrar` mantém o botão Google primeiro, divisor "ou", depois e-mail/senha quando houver login por senha habilitado.
- Os campos de entrada usam o raio e a tipografia padrão de Input e altura de 45px, como /demo/entrar. Preserve o controle de exibição e o preenchimento automático da senha real. O link Esqueceu a senha? fica antes da orientação de acesso e do aviso legal. A criação fictícia de conta permanece na demo.
- Entrada e criação de acesso exibem `AuthLegalNotice` após a ação principal, com links externos para as políticas de Privacidade e de Uso da Directscal; recuperação de senha não implica esse consentimento.
- `AuthPageShell` mantém o vídeo líquido como padrão. A recuperação usa `visualVariant="app"`, com o mesh gradient Bloom Field via `AuthGradientVisual`. O login usa `visualVariant="login"`, com formulário que segue o tema do app e uma imagem fixa local do frame Figma `304:123`; o painel fotográfico fica oculto em telas pequenas. O movimento do mesh usa `requestAnimationFrame`, mantém o primeiro frame idêntico ao fallback CSS e é desativado por `prefers-reduced-motion`.
- A etapa de nova senha segue as mesmas medidas do login: coluna de até `396px`, controles de `45px`, `text-sm` nos campos e CTA e links auxiliares em `text-xs`.
- Fluxos públicos longos podem usar `contentAlignment="start"` para preservar o mesmo shell sem sobrepor o formulário ao logo; o padrão continua centralizado para o login e etapas curtas.
- Assets locais `auth-figma-*` podem ser usados quando forem parte da identidade ou de provedores externos, mas não devem impor fonte, cor ou proporção fora do design system.
- No modo real, o formulário usa Auth.js Credentials com `flow: "app"`; o servidor resolve superadmin primeiro e depois credenciais de clientes/admins com membership real, sem exigir lead de campanha. Após sucesso, navega para `/entrar` com nova requisição; o servidor decide o destino pelo papel da sessão. O link de recuperação aparece nos modos com senha. No fallback dev, continua usando `/api/auth/login`.
- `LeadershipInvitationGoogleAction` inicia a intenção temporária antes do OAuth, pede seleção explícita da conta e nunca decide no navegador se o e-mail pode ser aceito.

- Estados de hover usam cores neutras, sem azul; ações primárias preservam azul somente no repouso.


A14: recuperação fica disponível no login por senha real. PasswordResetForm controla o título e a orientação de AuthPageShell por etapa. Lê #codigo na montagem e em hashchange, remove o fragmento com replaceState e mantém o token somente em memória. Um novo código descarta senhas digitadas e substitui o estado da tela. Ignore respostas atrasadas de uma versão anterior do link. Preserve os campos se a própria submissão falhar. A ação de entrada após sucesso encerra a sessão antes de voltar ao login.

C1: a leitura do fragmento é idempotente mesmo com repetição do efeito. Código vazio ou malformado mostra erro explícito e permite solicitar outro; nunca apresenta o link inválido como uma entrada normal silenciosa.

`AuthPageShell` usa `SymbachLogo` nas variantes de entrada, recuperação e aquisição.

A solicitação usa RecoveryRequest compartilhado com a demo. O chamador injeta ação, aviso, destino e estado. Preserve o fluxo com código de PasswordResetForm.
