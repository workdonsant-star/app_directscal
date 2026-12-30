# `src/components/ai-chat` — WorkFlow

## Propósito

Esta pasta concentra a interface conversacional autenticada da Directscal, ligada ao agente de consulta dos ativos publicados.

## Convenções locais

- Mantenha o chat em uma coluna de leitura com largura controlada, sem transformar cada área em card.
- Mensagens do assistente ficam em texto livre, sem avatar ou superfície; mensagens da pessoa ficam alinhadas à direita sobre `bg-sidebar`.
- Toda mensagem da pessoa usa a foto do perfil autenticado, resolvida no banco pelo servidor; quando ela não existir, mostre as iniciais do nome como fallback.
- O azul de marca permanece reservado para ações e foco.
- A conversa abre com uma mensagem explicando o escopo (ativos publicados, fonte citada, recusa quando não houver regra). Não use mensagens de demonstração.
- Cada resposta do assistente mostra as fontes (ativo, seção, versão e data) como links para a leitura e os botões `Resposta útil`/`Resposta não útil`.
- Cada pergunta envia até seis turnos anteriores da tela como `history`, para o agente entender continuações. A mensagem de abertura e falhas técnicas não entram.
- Enquanto a pergunta é processada, a mensagem pendente usa `aria-busy` e o compositor fica bloqueado.
- Preserve navegação por teclado, foco visível, `aria-live` para novas mensagens e contraste nos dois temas.

- Hovers usam cores neutras, nunca azul: texto `foreground` e superfícies `action-neutral-hover` com texto `action-neutral-foreground`. O sumário documental também mantém o item ativo em `foreground`, branco no escuro e escuro no claro.


A17: AssistantHistory abre Sheet com registros próprios do app e pagina anteriores. Não altera draft/conversa atual. Exibe fontes e versão usada; avisa que link abre publicação vigente. Falha conserva histórico já lido; sem localStorage nem dados de outras contas/Slack.

Apresentação isolada: os mesmos componentes são reutilizados em /demo via AppRuntimeProvider. Links e requisições usam useAppRuntime; o default mantém as URLs/fetch do produto. A fonte local recusa operações desconhecidas, sem encaminhar para serviços reais. Não inserir condições visuais específicas de demo nestes componentes.

`AssetAssistantChat` é o popover não modal de consulta no detalhe de um ativo publicado, ancorado ao botão circular inferior direito. Reutiliza `AiChatWorkspace`, com título do ativo no início da pergunta enviada pela API (até 200 caracteres de contexto, dentro do limite existente de 2.000 da pergunta). Mantém a conversa local ao fechar e reabrir o popover, com rolagem interna, foco inicial no compositor e fechamento por Escape, clique fora ou botão Fechar conversa. As fontes e avaliações seguem a consulta existente. O histórico global permanece na página Assistente.

FeedbackControls confirma o voto somente após sucesso. Enquanto salva, bloqueia os dois botões da resposta e comunica o estado em role=status. Falha mantém a avaliação anterior e permite nova tentativa. Mesmo comportamento no leitor, em /assistente e na demo.

AiChatWorkspace aceita compact para o painel Especialista de processos. Preserve o histórico e use useId para associar cada rótulo ao seu campo quando houver conversas simultâneas.
