# `/configuracoes` — Configurações

Página autenticada que concentra os dados empresariais da conta cliente.

## Propósito

- Separar os dados da empresa das informações pessoais exibidas em `/perfil`.
- Ler organização, CNPJ e informações de onboarding com `getProfileSettingsData()` no servidor.
- Ler setores e lideranças com `getOrganizationStructure()` e exibi-los na tabela operacional.
- Permitir editar logo, nome fantasia e informações comerciais pelo componente `CompanySettings`.
- Manter razão social, CNPJ, cadastro oficial e desafios em estado somente leitura.

## Convenções

- A página é Server Component e delega apenas o formulário interativo ao Client Component.
- Usuários sem sessão redirecionam para `/entrar`; o `superadmin` global redireciona para `/admin/operacao` e o `admin` da empresa redireciona para `/omdx`. Somente `cliente`, apresentado como Superadmin da empresa, acessa esta página.
- Usar `AppPage` em largura total, sem breadcrumb nas seções abertas pela sidebar.
- Escritas continuam em `PATCH /api/profile`, com validação de sessão e acesso ao Supabase somente no servidor.
- Cadastro e reenvio de convites passam por `/api/settings/sectors`; a organização nunca vem do navegador.
- Cada convite define `Superadmin` (`cliente`) ou `Admin` (`admin`). O primeiro possui acesso completo da empresa; o segundo não acessa Configurações nem Contratos.
- `Posição na empresa` continua em `/perfil`, por ser informação ligada à pessoa autenticada.
- O CTA `Salvar alterações` fica nas ações do AppPageHeader; mensagens de retorno permanecem no formulário.

- Navegação contextual: `/configuracoes` abre Setores e lideranças, `?secao=empresa` abre os dados oficiais/comerciais e `?secao=integracoes` abre o catálogo. Os detalhes usam `slack`, `meet` e `meta`, com retorno a Integrações. Valores desconhecidos abrem setores; retornos OAuth `?slack=...` abrem Slack. Cada seção renderiza apenas seus controles e ações. Raízes não usam breadcrumb; Cada seção tem título e descrição no `AppPageHeader`, com fundo uniforme. Novas opções devem ser adicionadas à navegação contextual e à seleção explícita da página.

A página só consulta as dependências da seção visível: Empresa não aguarda diretório de setores/Slack; Setores consulta estrutura; Slack consulta instalação. Busca de perfil e parâmetros começa em paralelo.

A seção secao=meet monta MeetSettings no servidor para o dono. Formulários POST distinguem leitura, início automático, análise opcional, sincronização e desconexão.

MetaSettings em secao=meta lê contas no servidor e oferece apenas OAuth. Sem configuração, mostre o aviso de indisponibilidade sem solicitar dados técnicos. Use a origem configurada em PUBLIC_APP_URL. Não repasse credenciais a componentes cliente.

Em secao=meta, conta seleciona Ads prontos da conta autorizada na sessão. MetaReadyAds usa a Graph API somente no servidor e não cruza resultados com a demo.

meta-local/route.ts permite consulta de leitura iniciada na aba Meta Ads de Ads prontos apenas em desenvolvimento local, com o mesmo cookie de Configurações e validação de dono.

## Custos por competência

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

meta-ads/route.ts expõe a consulta privada da conta principal à lista de Ads prontos. Em desenvolvimento local configurado, MetaSettings oferece connect-board e disconnect-board para o cookie adicional. O retorno é sempre para esta seção autenticada.

O atalho do Meet para Memória em desenvolvimento abre o documento para aplicar a política de microfone.

A página passa o escopo da conta, papel e organização como chave do formulário e referência de conferência para PATCH /api/profile.

A consulta da instalação do Slack registra apenas a falha da operação. Nunca encaminhe o erro recebido ao console.

O formulário do Google Meet usa `profileScope` gerado no servidor para o dono e a empresa. Mantenha o campo oculto em todas as ações. O resultado `sessao` pede que a pessoa confira a conta atual antes de tentar outra vez.

## Integrações

`IntegrationSettings` monta apenas para o dono na seção `integracoes`. Resolve em paralelo a instalação da organização no Slack, o vínculo individual do Meet e a autorização temporária da Meta no navegador. O catálogo não consulta a Graph API. Não propagar tokens, erros de provedor ou escopos brutos ao catálogo. Preserve o formulário e o `profileScope` do Meet, o fluxo OAuth da Meta e o link de instalação Slack. Os retornos existentes mantêm a seção específica e a trilha do catálogo. Notion, ClickUp e Drive são planejados no painel. Nenhuma nova operação HTTP.

Em Empresa, `ProjectPreference` no modo workday usa a API de preferências do Gestor, independente dos dados comerciais. O fuso vem da empresa e não é editável nessa tela.

A busca do cliente pode abrir `?secao=integracoes&app=ID`. O catálogo usa o nome de um ID conhecido de integrationApps como filtro inicial. Um valor desconhecido mantém o catálogo completo. O filtro não inicia autorização de provedores.

A conexão adicional da Meta continua disponível sem atalho para Ads prontos.
