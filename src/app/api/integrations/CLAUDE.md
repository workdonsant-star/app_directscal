# `src/app/api/integrations` — Webhooks de provedores

Route Handlers desta pasta são endpoints públicos de provedores externos. Cada endpoint deve validar assinatura, rejeitar payloads inválidos, ser idempotente quando o provedor reenviar eventos e delegar a regra de negócio para `src/lib/integrations`.

A exceção google-meet usa OAuth com sessão de dono, origem, PKCE e estado cifrado. A sincronização agendada tem handler interno próprio.

Meta Ads usa sessão de dono, origem no POST e estado cifrado no GET. Ver meta/CLAUDE.md.
