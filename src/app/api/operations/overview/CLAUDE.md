# Visão geral

GET lê o histórico autorizado e a capacidade mensal. PUT é exclusivo do dono e exige a revisão da competência. Empresa e ator vêm do contexto validado. Veja mintlify/api-operacoes.mdx.

Hoje usa GET com `today=1` e POST com `action=seen`. Exija `X-Agent-Scope` e contratos de `project-today.ts`. GET mensal e PUT de capacidade preservam os contratos anteriores.
