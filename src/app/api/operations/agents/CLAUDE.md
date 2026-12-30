
# Catálogo de agentes

GET e POST são exclusivos de dono com sessão definitiva. Revalidar empresa e ator em agent_profiles, comparar X-Agent-Scope e usar agentRequest e agentSnapshot. Gravar somente alterações autorizadas no servidor. Não expor chaves de importação de terceiros nem criar contatos.

Para escopo divergente ou POST sem escopo, retorne 409 com agentSessionChanged. Conflitos de versão e nome mantêm a resposta sem esse código.

executions usa o escopo da sessão e versões da tarefa para leituras e simulações. O recibo exige o autor e autorização atual. Veja executions/CLAUDE.md.

work usa a sessão do participante e X-Agent-Scope. Consulte apenas ofertas visíveis, sem promover um vínculo de iniciativa a acesso de esteira.

intents interpreta mensagens com escopo de sessão e o classificador da DirectScal. Separar pedidos preparados, respostas, simulações, falhas e pendências. Ver intents/CLAUDE.md.

guidance recebe instruções explícitas de um dono ou líder no escopo da esteira. Não exponha resolve, style ou assign como comandos HTTP de escrita. Ver guidance/CLAUDE.md.

conversations lista, lê, retoma e apaga assuntos do próprio usuário. A continuidade sem assunto definido exige exatamente uma conversa visível. Nunca reutilize o histórico da demo.

`distribution` oferece comparação e atribuição autorizadas por esteira. Proteja tanto o GET quanto o POST com escopo da sessão.

`preferences` exige escopo do painel com leitura. Silêncio é pessoal. Expediente e preferência de informes são configurados pelo dono.

`notifications` lista e marca a leitura do sino pessoal. A visibilidade segue a participação atual na esteira. Não derive decisões a partir de leituras.

`reports` expõe somente os períodos e fontes da própria conta. O link pessoal não concede acesso a outra pessoa.

`decisions` recebe propostas de prioridade do executor e respostas do destinatário, sem aceitar filtros de Hoje, ator ou canal do cliente.

`delegation` configura o período operacional do próprio titular. Preserve a separação entre autoria, titularidade, acesso de esteira e administração.

`deadlines` permite ao executor simular ou enviar uma data. O servidor recalcula os efeitos e a alçada. A decisão posterior usa `decisions`.

`activity` serve o histórico de ações visíveis, com X-Agent-Scope obrigatório e paginação após autorização. Preserve a projeção pública restrita.
