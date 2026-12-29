# `/assistente` — Agente

## Propósito

Tela autenticada de conversa com o agente de consulta: o time pergunta sobre SOPs, playbooks e governança publicados para a empresa e recebe respostas com fonte ou recusa explícita. Apoio a diagnósticos e action points fica para uma etapa futura.

## Convenções locais

- A rota pertence à aplicação do cliente e redireciona `superadmin` para `/admin/operacao`.
- O Agente permanece fora da sidebar. Consultar agente no leitor de ativos abre `/assistente`; Guia de uso no cabeçalho abre `/docs`.
- A conversa chama `/api/assistant/ask` e `/api/assistant/feedback`; o provedor de IA é configurado no servidor (`src/lib/agent/CLAUDE.md`).
- A conversa atual vive na tela; AssistantHistory consulta o histórico próprio persistido, com fontes e versão. Não carrega conversas de outras pessoas.
- A tela usa altura restante do shell e mantém rolagem da conversa dentro do workspace.
- Como raiz aberta pela sidebar, a rota não exibe breadcrumb; a página abre com título e descrição no `AppPageHeader` acima da conversa.
- O node Figma `226:7` é o contrato visual desta versão.

- Nome e avatar enviados ao chat vêm do perfil compartilhado resolvido no servidor.
