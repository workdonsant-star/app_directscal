# /iniciativas

Área frontend de iniciativas, autenticada e exclusiva do app cliente; superadmin redireciona para Operação. A lista usa `AppPageHeader` e `AppPage`, com criação em modal. O escopo do armazenamento é calculado no servidor a partir da sessão e da organização principal, igual ao escopo passado à sidebar. Conta nova vê o estado vazio até criar uma iniciativa; dados locais existentes são preservados. Projetos compartilhados usam /api/operations/projects. Veja mintlify/api-operacoes.mdx.

O detalhe compartilhado usa o prefixo compartilhado- seguido do UUID e exige participação vigente. O detalhe local em `/iniciativas/[id]` usa a interface de projetos escolhida na opção 2: atenção do gestor, tarefas, atividade e ativos relacionados. Metadados preservam o armazenamento existente; tarefas são uma demonstração sem integração ou persistência. A raiz usa o painel de Projetos compartilhado com a demo. A lista e a linha do tempo abrem o resumo lateral com link para o detalhe.
