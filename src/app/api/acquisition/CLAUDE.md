# `src/app/api/acquisition` — APIs públicas de aquisição

## Propósito

Route Handlers usados pelos links públicos `/a/[slug]`. Validam campanhas ativas, criam intents curtos de OAuth, registram usuários finais como `cliente` e persistem leads no Supabase.

## Convenções

- Não usar Supabase client no browser; todas as escritas passam por handlers server-side.
- Limpar o cookie mockado `directscal_session` e cookies de sessão Auth.js em qualquer início de cadastro por campanha.
- Google usa cookie httpOnly de intent, força nova sessão Auth.js marcada como `acquisition` e completa empresa/dados em `/a/[slug]/completar`.
- No fluxo Google, o e-mail canônico é sempre o e-mail Google autenticado; campos `nome` e `email` não vêm do formulário de completar.
- E-mail/senha cria usuário em `next_auth.users`, credencial em `app_private` e membership `cliente`, mas deve retornar `409` quando o e-mail já tem acesso ativo.
- Respostas de erro devem ser curtas, em pt-BR e seguras para UI pública.
- O campo manual de empresa não faz parte do onboarding. O CNPJ é consultado na API Minha Receita para antecipar a razão social na interface e consultado novamente no servidor antes de criar organização e lead.


A14: complete_acquisition_account substitui a escrita sequencial. Nome/domínio/CNPJ públicos jamais autorizam reutilização de organização. Senha exige e-mail inteiramente novo; Google exige usuário/e-mail exatos e recibo para reentrada. Remoção de membership não é revertida por lead/recibo antigo. Não altera credencial de conta preexistente.

register e google-complete validam a qualificação da campanha de Beta na camada de dados. A preferência de horário fica no lead, sem reserva de calendário.
