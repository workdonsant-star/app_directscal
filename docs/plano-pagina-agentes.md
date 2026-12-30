# Agentes do Symbach · conversas e hiperpersonalização

**29 de dezembro de 2026 · Interface validada na demo local.** A [hiperpersonalização](../src/components/demo/agent-personalization.tsx) está disponível em `/demo/agentes`. O painel autenticado, a persistência compartilhada e a execução dos agentes continuam nas etapas futuras. Consulte o [guia de produto](../mintlify/agentes.mdx).

## Decisão de produto

Em **Configurações → Agentes**, o dono da empresa tem um único campo de texto livre, **Hiperpersonalização**, para definir como os agentes devem se comportar e qual tom usar com a equipe. **Salvar alterações** aplica a orientação diretamente à empresa. A DirectScal (DSC) define os dias, os horários e a frequência dos contatos.

Na barra lateral principal da demo, o dono escolhe **Gestor de Projetos**, **Gestor de Operações** ou **Especialista de Processos**. A [conversa](../src/components/demo/agent-conversation.tsx) abre no mesmo espaço de **Sua vez**. O dono configura a empresa uma vez. Escolher um agente define qual conversa abrir e mantém a orientação comum da DirectScal.

| Responsável | O que define |
| --- | --- |
| Dono da empresa | Abordagem, tom, vocabulário, contexto a destacar e forma de apresentar perguntas e respostas. A orientação é compartilhada pelos donos da empresa. |
| DirectScal | Frequência, dias, horários, fuso, cotas, rotinas, públicos elegíveis, funções internas, motores de IA e regras de execução. |
| Symbach | Aplica a orientação ao contexto permitido, respeita as fontes, as permissões e as decisões que exigem uma pessoa. |

**Fora de Configurações → Agentes** ficam pendências, Sua vez, indicadores, histórico de execução, conversa, delegação, galeria, criação de perfis, níveis de autonomia, agenda e integrações. O dono conserva o controle dos acessos da empresa nas áreas correspondentes.

## Conversas e histórico na barra lateral

1. **Acesso por nome.** Abrir o agente preserva a página em uso. Apenas uma conversa ou Sua vez ocupa o painel. Trocar de agente preserva os rascunhos separadamente.
2. **Histórico por agente.** Reunir mensagens e ações em ordem cronológica como em Rotinas. Permitir filtrar por Conversas e Ações. Cada ação identifica o horário e leva ao registro de origem.
3. **Validação na demo.** Conferir o andamento de uma iniciativa, o relato de uma rotina e uma seção da biblioteca. Verificar recarga, reinício, celular e restrição ao dono. A demo guarda as últimas 50 trocas locais por agente.
4. **Integração futura.** Antes da liberação no painel autenticado, definir os eventos visíveis ao dono, conferir a empresa e as permissões de cada origem e distinguir uma consulta de uma execução confirmada. A demo usa respostas simuladas, sem alterar tarefas ou acionar o Slack.

## O que uma boa orientação muda

Exemplo fictício de texto do dono, oferecido como ajuda opcional e separado do conteúdo salvo.

> Use o primeiro nome e vá direto ao assunto. Ao perguntar sobre uma entrega, mencione a oferta e o prazo combinado. Se houver atraso, pergunte o que está impedindo o avanço e qual é a nova previsão. Evite atribuir culpa.

Em um acompanhamento autorizado da oferta Aurora, um resultado esperado seria “Camila, o prazo combinado para a leva 12 da Aurora era quinta-feira. O que impediu a entrega e qual é sua nova previsão?”. A mensagem só pode mencionar o atraso quando o registro da tarefa o sustentar.

| Trecho escrito pelo dono | Efeito esperado |
| --- | --- |
| “Em dúvidas de procedimento, comece pela próxima ação e use passos curtos.” | Adaptar a resposta, mantendo a fonte publicada ou indicando que falta informação. |
| “Se houver um bloqueio, pergunte de que ajuda a pessoa precisa.” | Ajustar a pergunta dentro do acompanhamento autorizado. |
| “Use um tom cordial e cobre a cada duas horas.” | Aplicar o tom cordial. A frequência continua sob controle da DSC. |
| “Aprove a copy se ninguém responder.” | Preservar a aprovação humana e o estado da tarefa. O silêncio não comprova entrega. |

Esses exemplos são critérios de teste para o comportamento futuro. A página não precisa oferecer uma conversa de teste nem uma prévia para salvar.

## O que muda em relação ao sistema atual

| Ponto de partida | Consequência para o projeto |
| --- | --- |
| O [painel do dono](../src/app/%28app%29/agentes/page.tsx) já restringe a rota `/agentes` e a [navegação](../src/components/app-sidebar.tsx) já a inclui em Configurações. | Manter o endereço e a verificação de acesso. O nome Agentes pode permanecer no menu sem exigir que o dono escolha um especialista. |
| O [componente atual](../src/components/agent-settings.tsx) oferece cadastro, edição de perfis e rotinas. O [estudo da demo](../src/components/demo/agent-overview.tsx), preservado em `/demo/estudos/agentes`, acrescenta galeria, delegação, autonomia, atividade e acesso a decisões. | Substituir o conteúdo destinado ao dono. O cadastro de um perfil com nome e função não define o comportamento da IA. |
| O [contrato da empresa](../src/lib/contracts/local-agents.ts) e a [API do catálogo](../src/app/api/operations/agents/route.ts) tratam de perfis, rotinas e importações. A [agenda de projetos](../supabase/migrations/20261225160647_project_contact_schedules.sql) confere a revisão do catálogo e pode suspender séries se uma rotina mudar. | Dar às orientações uma revisão própria. Uma alteração de linguagem deve preservar contatos, horários e autorizações existentes. |
| A [consulta](../src/lib/agent/answer-policy.ts) exige fontes publicadas. A [pergunta de rotina](../src/lib/agent/follow-up/manual-follow-up.ts) preserva o combinado. O [contato de projeto](../src/lib/integrations/project-contacts.ts) usa texto estruturado e a pergunta autorizada. | Verificar o efeito das preferências em cada fluxo. Separar o que pode mudar na comunicação das regras obrigatórias de cada processo. |

O [plano oficial de entrega](../mintlify/entrega-agentes.mdx) e o [escopo de produto](../mintlify/agentes.mdx) distinguem a configuração central pela DirectScal da orientação dada pelo cliente. A [arquitetura dos agentes](../mintlify/implementacao-agentes-operacionais.mdx) exige tratar a transição também no servidor. As capacidades previstas nesses documentos têm estágios de implementação diferentes.

## Fluxo de edição proposto

1. **Abrir.** Identificar a empresa e carregar a orientação vigente. No primeiro acesso, deixar o campo vazio e explicar que vale o padrão da DirectScal. Se a leitura falhar, oferecer nova tentativa e bloquear a gravação para evitar perda de conteúdo.
2. **Escrever.** Aceitar linguagem natural e quebras de linha. Explicar que a orientação vale para a empresa e que a DSC controla os contatos. Orientar o dono a deixar senhas e informações confidenciais fora do campo.
3. **Salvar.** Habilitar a ação quando houver alteração válida. Gravar uma única vez e confirmar o resultado após a resposta do servidor, sem revisão da DSC. A mudança vale para as próximas interações elegíveis. Salvar não envia mensagens nem cria tarefas.
4. **Rever ou restaurar.** Descartar um rascunho recupera a versão salva. Limpar o texto e salvar restaura o padrão da DirectScal para a empresa. Informar esse efeito antes da gravação.
5. **Recuperar de falhas.** Preservar o rascunho em erro temporário ou edição simultânea. Se o resultado da gravação for incerto, reler a versão antes de reenviar. Em troca de conta, empresa ou perda de acesso, ocultar o conteúdo da sessão anterior.

## Como a orientação entra em vigor

Proponho usar uma orientação por empresa, consultada no servidor ao preparar cada nova interação. Aplicar o trecho pertinente apenas à redação e à abordagem. Manter esse texto separado das evidências, das instruções obrigatórias e dos parâmetros da agenda. O conteúdo não deve virar fonte de conhecimento, autorização ou alteração de processo.

O primeiro teste de ponta a ponta deve usar a mesma pergunta sobre um procedimento publicado, antes e depois de salvar a orientação. Comparar a forma da resposta, os fatos e a fonte. Depois, repetir o teste em um acompanhamento fictício. O comportamento deve mudar sem alterar o destinatário, o prazo, a pergunta obrigatória ou a quantidade de contatos. Uma mensagem já preparada não deve ser reenviada por causa da edição.

## Sequência de desenvolvimento

A etapa 2 foi validada com dados fictícios e armazenamento no navegador. A migração do painel, o uso das orientações pela IA e a homologação continuam em aberto.

| Etapa | Trabalho | Critério para concluir |
| --- | --- | --- |
| 1. Planejar a transição | Mapear perfis, importações, rotinas e contatos existentes. Concentrar a gestão de rotinas na administração da DSC. Proponho manter o cancelamento de contatos e a suspensão de recorrências junto à tarefa correspondente, para o dono autorizado. | Cada controle antigo tem um destino ou motivo para sair. Perfis e perguntas anteriores não viram orientações automaticamente. |
| 2. Validar na demo | Construir o fluxo com o cabeçalho compartilhado do Symbach, campo único, exemplo fictício e salvamento local. Preservar a restrição da prévia de colaborador. | O dono consegue editar, salvar, reabrir e restaurar o padrão. Reiniciar a demo limpa as preferências simuladas. |
| 3. Persistir por empresa | Definir contratos Zod de leitura e gravação separados do catálogo. Guardar texto, revisão, autoria e data. Revalidar vínculo de dono, empresa e versão na gravação. | Dois donos veem a mesma versão. Gravações concorrentes preservam a primeira. Membros, sessões provisórias, outras empresas e superadmin global ficam sem acesso à rota do dono. |
| 4. Aplicar e verificar | Integrar as preferências às respostas de consulta e aos acompanhamentos compatíveis. Validar em separado acordos de rotina, contatos de projeto e acompanhamentos manuais. | A comunicação muda de forma observável. A agenda administrada pela DSC, as fontes e as aprovações permanecem intactas. |
| 5. Migrar e liberar | Tratar os links antigos de projetos, rotinas, perfis e galeria. Restringir a configuração antiga também no servidor. Ensaiar a reversão e liberar por empresa. | As rotinas mantêm identidade e histórico. A transição não duplica nem encerra contatos autorizados e preserva a possibilidade de interrompê-los. |

## Impacto previsto

- **Produto.** Manter Configurações → Agentes no painel. Na demo, preservar o Assistente e abrir as conversas por função na barra lateral principal.
- **Dados e APIs.** Projetar leitura e gravação próprias das preferências sob a sessão da empresa. Reutilizar as proteções de escopo e concorrência da [API de operações](../mintlify/api-operacoes.mdx). O formulário do dono não precisa consultar nem alterar a [política de contato da DSC](../src/lib/contracts/routine-contacts.ts).
- **Validação e documentação.** Adaptar os cenários de [rotinas na demo](../tests/e2e/project-routines.spec.ts), [contatos de projeto](../tests/e2e/project-contacts.spec.ts) e [isolamento de empresa](../tests/e2e/work-pipelines.spec.ts). Conferir teclado, foco, erros, temas claro e escuro, desktop e celular. Validar tipos, lint, testes de contrato e regressão com Slack simulado. Após cada entrega validada, atualizar Agentes, Implementação dos agentes operacionais, a referência HTTP aplicável e os guias locais. Distinguir demonstração, homologação e liberação real.
