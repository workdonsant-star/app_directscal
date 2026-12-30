# `src/components` — Padrões visuais por domínio

Desde 05/11/2026, a sidebar do cliente omite a seção Dimensões. As seis dimensões são abas em Afirmações coletadas no Analytics.

Antes de editar, releia o **AGENTS.md** da raiz e este documento.

## Propósito

Esta pasta concentra **todos os componentes de UI do app**, organizados por domínio. Componentes específicos de uma feature ficam em uma subpasta nomeada pelo domínio (ex.: `omdx/`). Componentes que servem a aplicação inteira ficam direto na raiz de `components/`.

## Estrutura

```
src/components/
├── ui/                    ← primitives shadcn/ui (button, card, sidebar, …)
├── admin/                 ← componentes do superadmin e aquisição pública
├── ai-chat/               ← conversa com o agente de consulta (WorkFlow)
├── auth/                  ← telas e formulários públicos de autenticação
├── gantt/                 ← componentes de Action Points
├── management-assets/     ← bibliotecas de SOPs, Playbooks, Governança e RACI
├── omdx/                  ← componentes específicos do módulo Maturidade
├── profile/               ← componentes da página de perfil
├── reports/               ← experiências nativas de leitura de relatórios
├── settings/              ← configurações e dados empresariais
├── role-matrix/           ← legado inativo da antiga matriz de papéis
├── sops/                  ← legado inativo da antiga experiência de SOPs
├── app-sidebar.tsx        ← sidebar global do app autenticado
├── app-page.tsx           ← recuo e estrutura padrão do conteúdo autenticado
├── app-page-header.tsx    ← título, descrição, ações e navegação móvel da página
├── app-topbar.tsx         ← AppBreadcrumb adapta os links de detalhe ao ambiente
├── app-topbar-actions-portal.tsx ← leva ações client-side para o cabeçalho
├── document-table-of-contents.tsx ← sumário documental com âncoras suaves e item ativo
├── nav-main.tsx           ← navegação principal da sidebar
├── nav-modules.tsx        ← navegação expansível legada, fora da sidebar atual
├── nav-projects.tsx       ← navegação secundária legada, fora da sidebar atual
├── nav-user.tsx           ← menu de perfil, tema e saída na sidebar
├── app-switcher.tsx       ← selector de apps legado, fora da sidebar principal
├── kpi-card.tsx           ← card compartilhado de KPI
├── theme-provider.tsx     ← wrapper de next-themes
└── theme-toggle.tsx       ← botão sol/lua
```

Cada subpasta de domínio tem seu próprio `CLAUDE.md`. Crie um quando adicionar um novo domínio.

## Dados e contratos

- Componentes devem receber dados por props ou usar funções de leitura de `src/lib/data/` quando forem componentes client específicos do domínio.
- Não importe arrays de `src/lib/mock-data.ts` em componentes.
- Tipos públicos vêm de `src/lib/types.ts`, que reexporta os contratos Zod de `src/lib/contracts/`.
- Componentes não devem conhecer formatos `Db*` de Supabase; conversões ficam em `src/lib/contracts/mappers.ts` e `src/lib/data/`.

## Convenções

- **Server Components por padrão.** `"use client"` somente quando o componente precisar (`useState`, `usePathname`, eventos, etc.).
- O shell autenticado usa o bloco **shadcn `sidebar-07`** como base visual, adaptado para Directscal.
- Abaixo de `1280px`, a sidebar inicia na variante de ícones já existente e volta a ela depois de uma navegação. O controle de navegação pode expandi-la quando necessário. Em `1280px` ou mais, inicia expandida e preserva o comportamento desktop colapsável.
- O dono vê Visão geral, Ofertas, Evolução empresarial e Memória, seguidas de Esteiras operacionais e Ativos de gestão. Configurações reúne Agentes, Assistente, Rotinas e os links de diagnóstico disponíveis. O admin da empresa mantém acesso aos atalhos permitidos na navegação principal.
- Ativos de gestão apresenta Biblioteca, Playbooks, Nomenclaturas e, para o dono, Processos e Squads. As categorias são geridas na Biblioteca pelo dono com sessão definitiva.
- /docs continua disponível por acesso direto.
- O ícone de `Configurações` fica à direita do perfil do Superadmin da empresa (`cliente`) e aponta para `/configuracoes`. Usa `IntentPrefetchLink` com `buttonVariants` para preservar semântica de link, foco e prefetch sem o comportamento de botão do Base UI. Não aparece para `admin` da empresa nem para o `superadmin` global.
- `Ativos de gestão` usa a nova biblioteca publicada por empresa e não reativa o editor legado, os seeds de `sops-data-source.ts` nem `module_management_assets`.
- Rotinas aponta para /action-points.
- `Pessoas` foi removido da navegação, do catálogo de módulos e dos componentes autenticados. Não reintroduza `module_people` sem nova decisão explícita.
- Não reintroduza Empresas na navegação principal do cliente.
- Em `/admin`, a sidebar troca para `Administração` (`Operação`, `Especialistas`, `Empresas`, `Leads`, `Campanhas`).
- Componentes em `auth/` conversam com `/api/auth/*`; não leem nem escrevem cookies diretamente.
- O cabeçalho da sidebar mostra o logo Symbach, com “beta” à direita e somente o glifo no estado recolhido. `NavUser` fica no rodapé e abre Meu perfil (`/perfil`), alternância de tema e Sair. O e-mail não ocupa o resumo visível do cliente. O switcher de módulos (`AppSwitcher`) não fica visível na sidebar principal.
- O logout encerra as sessões, mas preserva os overrides locais de perfil escopados por `user.id`; não limpe foto e nome persistidos no navegador ao sair.
- Para `superadmin`, `NavUser` aponta Meu perfil para `/admin/perfil`; cliente e admin continuam em `/perfil`.
- A seção administrativa `Agentes` inclui os cinco formulários de briefing em `/admin/geradores/[tipo]` e a configuração existente de Motores de IA, também na demo isolada. Diagnósticos monta rascunho local revisável a partir do CSV; nenhum gerador publica ou salva documentos nesta fase.
- O menu principal mantém `gap-1` (4 px) entre itens e começa abaixo do header de 72px (8px no topo, switcher de 48px e 16px na base), com 8px de padding no grupo. O perfil usa avatar de 20px, nome de 14px e uma linha de 32px.
- O dropdown de `NavUser` atende todos os papéis: Meu perfil, um item de tema e saída ficam disponíveis. Esse item e o botão `ThemeToggle` do onboarding avançam a cada clique por Sistema → Claro → Escuro → Sistema, mostrando o estado atual por texto ou ícone. Sistema é o padrão e acompanha `prefers-color-scheme`, inclusive quando o dispositivo muda de tema.
- Use um único `AppPageHeader` no início de `AppPage`, inclusive em Hoje, Analytics, Configurações e no superadmin. A variante padrão `cover` usa `bg-background` sem gradiente. O título começa a 22px do topo interno, com `px-6 lg:px-10`, `font-heading text-3xl font-bold tracking-tight` e descrição opcional em `text-sm`. Não acrescente outra barra. Em carregamentos use `AppPageHeaderSkeleton`.
- Em documentos da Biblioteca, `AppPageHeader` recebe `title={null}` para manter `AppBreadcrumb compact` junto às ações. Trunque apenas a trilha e deixe o único H1 completo no artigo. `DocumentTableOfContents` acompanha a rolagem interna e preserva o destino selecionado no fim da página quando a seção não alcança o topo.
- Coloque as ações da página em `actions`. Use `AppTopbarActionsPortal` quando o estado estiver em um componente filho. Evite repetir o botão no rodapé.
- `AppTopbarActionsPortal` resolve o container no efeito de montagem, depois que a área de ações renderizada pelo servidor existe no DOM. A exceção local de lint é deliberada para essa sincronização de portal; não consulte o target durante o primeiro render, pois isso quebra hidratação ou navegações limpas.
- Detalhes fornecem `breadcrumb` a partir da raiz imediata. Raízes não mostram trilha. O título, as ações e o botão móvel compartilham a linha superior. Em telas estreitas, as ações podem ocupar outra linha. Abas e controles locais ficam abaixo da descrição. As esteiras preservam as capas personalizadas com cor uniforme ou imagem sob uma camada uniforme de contraste.
- `AppPage` é o wrapper semântico padrão do conteúdo autenticado. Ele aplica `px-6 py-8 lg:px-10`; dashboards, tabelas, perfil e admin mantêm o filho em largura total, como as páginas de Dimensões.
- **Exports nomeados.** Default exports apenas onde o framework exige (página, layout).
- **Composição com `render` prop**, não `asChild`. A versão atual do shadcn usa base-ui — vide `src/components/ui/CLAUDE.md`.
- **Seletores usam o primitive `Select` do sistema**, não `<select>` nativo. Isso evita a interface do navegador e mantém popup, foco e estados consistentes.
- **Menus dropdown de opções e ações** mantêm uma lista contínua sem divisórias horizontais entre os itens. O menu de perfil segue esse padrão.
- **Cursor de interação:** todo elemento clicável ou interativo deve mostrar `cursor-pointer`; use `cursor-default` apenas em elementos visualmente parecidos com controle, mas sem ação real.
- **Use tokens, nunca hex literal.** `bg-card`, `text-muted-foreground`, `border`, `text-primary`, etc.
- **Cards sem linhas nos dois temas.** Separe os blocos pelo fundo `bg-card` e pelo espaçamento. Evite bordas, divisórias decorativas, anéis permanentes e sombras em `Card` e em cards com marcação própria. Preserve o indicador de foco dos controles.
- **Use `cn()` de `@/lib/utils`** para compor classes condicionalmente.
- **Ícones:** sempre Lucide, tamanho `size-4` (16px) por padrão, `size-3` em chips/badges, `size-5` raramente. Stroke padrão 1.5 (definido pela biblioteca). Use `SquarePen` para edição. O ESLint bloqueia o lápis solto e seus aliases.
- **Tabular numerals** em qualquer número alinhável (`tabular-nums`).
- **Toda tabela nova usa `Table variant="operational"`**, conforme o componente `252:438` do Figma DirectScal App, frame `252:2`: cabeçalho de 44px com raio de 5px nos quatro cantos externos; linhas de 55px com divisória inferior de 0,5px; sem contorno externo, Card ou fundo no hover. A regra anterior do wrapper com borda foi substituída. Preserve títulos e ações no fluxo da página e números alinháveis com `tabular-nums`.
- **Novos seletores de abas usam `TabsList variant="selector"`**, conforme o componente `252:79` do mesmo frame: controles de 32px, intervalo de 32px, fundo neutro apenas na opção ativa e nenhum sublinhado. Dropdowns continuam usando `Select`. Implementação e critérios de aceite em `docs/padroes-de-tabelas-e-seletores.md`.
- **Tipografia da marca:** Plus Jakarta Sans para títulos, Funnel Sans para corpo e UI e JetBrains Mono para código/labels técnicos. Tamanhos via tokens `ui-*` (interface) e `doc-*` (ativos de gestão), descritos em `docs/tokens-de-tipografia.md`; sem tamanhos arbitrários. Pesos: 400 corpo, 500 rótulos e controles, 700 títulos; mínimo de 12px. Rótulos de métrica e metadado usam `font-label text-ui-label` (JetBrains Mono), nunca o valor.

## Hierarquia de decisão

Ao precisar de um componente novo, siga esta ordem:

1. **Existe primitive em `ui/`?** Use.
2. **Existe componente de domínio em `<dominio>/`?** Use.
3. **É algo cross-domain mas estrutural** (header, sidebar, breadcrumb)? Crie em `components/` na raiz.
4. **É específico de um domínio?** Crie em `components/<dominio>/` (e adicione ao `CLAUDE.md` da pasta).
5. **É um primitive faltando?** Adicione via `npx shadcn@latest add <nome>` em vez de escrever do zero.

## Anti-padrões

- Replicar componente shadcn dentro de `omdx/` ou outro domínio. Se precisar de variação, faça wrapper que delega para o primitive.
- Envolver tabelas principais de listagem em cards/boxes. Cards são para KPIs, itens repetidos, modais e ferramentas claramente enquadradas; listagens operacionais devem respirar como parte da página.
- Usar Tailwind direto com hex: `text-[#185EFF]` → use `text-primary`.
- Component "god": muitas props, muitas responsabilidades. Quebre em peças menores.
- Componente cliente desnecessariamente. Server Components renderizam mais rápido e enviam menos JS.
- Animações com bounce, spring, scale-in flourish ou durações > 280ms — não combinam com a marca.

## Estados visuais

Componentes que representam dados devem cobrir os estados:
- **Vazio** — mensagem clara, sem CTA agressivo.
- **Carregando** — skeleton com mesma forma do conteúdo final.
- **Erro** — mensagem com opção de tentar novamente.
- **Conteúdo** — o caso normal.

Não use spinners centrais. Skeletons localizados são mais informativos.

## Acessibilidade

- **Semântica HTML** primeiro. `<button>` para ações, `<a>` para navegação, `<table>` para dados tabulares.
- **Foco visível** (ring brand de 2px) — herdado do shadcn.
- **`aria-label`** em ações sem texto visível (ícones isolados).
- **Contraste WCAG AA** em todos os textos. Tokens `--muted-foreground` e abaixo já estão calibrados.

- A sidebar administrativa inclui `Empresas / Empresas cadastradas`, `Equipe / Especialistas` e `Aquisição / Campanhas`. Na apresentação isolada, a visão administrativa continua acessível pelo controle Demo do cabeçalho. Leads e Entregas não aparecem nela. A produção de ativos fica em `/admin/empresas/[id]/criacao-dos-ativos`, dentro da empresa escolhida.

- O shell usa sidebar expandida de 256px, com cabeçalho integrado à superfície de conteúdo no desktop. Avatar do perfil circular. Iniciativas fica fora da sidebar; as pastas por categoria reutilizam dados publicados existentes, sem migração.

- NavUser mostra a identidade do servidor. Nos perfis autenticados, a confirmação validada do PUT atualiza o menu enquanto o layout ainda traz o nome e a foto anteriores. A foto nula confirmada remove a imagem. Preserve a atualização ao recuperar foco e a cada minuto enquanto visível. Dados antigos do localStorage não substituem a conta da sessão.

No desktop, o controle de recolher fica na borda da sidebar. No celular, o botão Abrir navegação fica ao lado do título.

- Hovers usam cores neutras, nunca azul: texto `foreground` e superfícies `action-neutral-hover` com texto `action-neutral-foreground`. O sumário documental também mantém o item ativo em `foreground`, branco no escuro e escuro no claro.

- Âncoras documentais rolam somente o main/app-content interno, respeitando scroll-margin-top e movimento reduzido. SidebarInset usa overflow: clip para impedir que links com hash desloquem o shell em 56px; o item ativo acompanha a posição das seções nessa mesma área interna.

- No estado recolhido, o glifo Symbach e o avatar do perfil ficam centralizados na faixa de 48px, com ambos os seletores acessíveis. O foco visível permanece.


- ManagementAssetCategoryTabs oferece ações de categoria ao dono cliente e ordenação por arraste ou teclado. Preferências compartilhadas por empresa no banco; admin lê a mesma ordem. A página Biblioteca resolve organização e preferências, PUT revalida dono e organização. Falhas mantêm o estado anterior e exibem erro.

- Categorias são reordenadas por arraste horizontal nas abas, com Pointer Events, limiar de 5px, prévia neutra, captura do ponteiro e salvamento ao soltar. Alt + setas esquerda/direita permite reordenar pelo teclado; falha restaura a ordem persistida.

- Action Points usa ListChecks na sidebar para diferenciar ações executáveis do SquarePlus de Pesquisas.

- Para o dono, Configurações começa com Voltar. Organização reúne Setores e lideranças, Empresa e Integrações. Operação reúne custos e ferramentas. No painel, Maturidade agrupa os atalhos de diagnóstico disponíveis. Ao abrir Coletas ou Relatórios, a sidebar mantém Configurações e indica a página ativa. Biblioteca permanece em Ativos de gestão. Admins da empresa conservam Coletas e Relatórios na navegação principal, pois não acessam Configurações. A seleção de Setores, Empresa e Integrações acompanha `secao` na URL com Suspense localizado. Coletas e Relatórios mantêm suas próprias rotas e permissões.

AppRuntimeProvider define uma fronteira opcional de URLs, pathname, requisições e saída para apresentações isoladas. Sem provider, URLs e fetch preservam o comportamento operacional. Sidebar, NavMain, NavUser e AppPageHeader são compartilhados; a demo não deve manter cópias visuais. Utilities é vazio no produto e recebe somente controles da apresentação na demo.

`AppSidebar` mostra Motores de IA ao superadmin global e à apresentação isolada. O sistema real usa `/admin/motores-de-ia`; a demo mantém o catálogo fictício em `/demo/admin/motores-de-ia`.

C2: help/ProductGuide reúne guias de uso e operação com links por público. O botão Alertas sem ação foi removido da topbar; não há fluxo de notificações implementado. Ações contextuais e utilities da demo permanecem.

- `intent-prefetch-link.tsx` (`IntentPrefetchLink`) é o link dos itens da sidebar e das pastas de ativos. Sem intenção, segue o padrão do Next (prefetch até `loading.tsx`); após 120 ms de hover, foco ou toque, pré-carrega a página inteira. Combinado com `experimental.staleTimes` (`dynamic: 30`, `static: 60` em `next.config.ts`), voltar a uma página recente ou clicar após o hover não espera o servidor. Prefetch só existe em produção. Não usar `speculationrules` no app: ele prerenderiza o documento inteiro, roda sessão e banco a cada hover e ignora o router do Next.

- Marcadores de contagem da sidebar (`badge` em `NavMain`) são neutros: só o crítico usa `text-destructive`; atenção usa `text-muted-foreground`. Não usar fundos de status fixos, que não se ajustam ao modo escuro.


`MetricSummary` padroniza resumos com número principal e distribuição/contexto: valor acima do rótulo, rótulo em `font-sans text-sm font-normal` (Funnel Sans, igual à legenda) e ambos na mesma linha do grid no desktop. Notas ficam na terceira linha, sem deslocar o alinhamento. No mobile, o conteúdo empilha. É a exceção à fonte mono dos metadados técnicos.



`NavMain` remonta o grupo expansível quando ele passa a conter (ou deixa de conter) a rota ativa. Isso reaplica `defaultOpen` sem alterar o valor inicial de um Collapsible já montado e evita o aviso do Base UI ao navegar entre Diagnósticos e as demais raízes.

A sidebar do superadmin global mostra Financeiro / Caixa da DSC na aplicação autenticada. O workspace em `admin/finance/` usa os seletores e tabelas operacionais existentes. O item não é incluído na demo isolada.

`AppShell`, `AppSidebar` e `AppPageHeader` compõem o shell Symbach nas áreas autenticadas e na demo. `SymbachLogo` exibe o novo vetor da marca Symbach (`public/symbach/`): tipografia escura no claro, branca em superfícies `.dark` (incluindo a sidebar) e o primeiro glifo quando compacto. Perfil e tema ficam no rodapé. Navegação e breadcrumbs usam os caminhos existentes, com adaptação de rotas somente pelo runtime da demo.

`OperationsOverview` é a apresentação de `/inicio` e `/demo`, com resumos, gráficos e acompanhamento em grade alinhada. A fonte de cada superfície entrega seus dados, sem usar fixtures no ambiente autenticado.

A sidebar mantém a navegação do cliente ao abrir um quadro. Na demo, o primeiro grupo da sidebar contém Visão geral, Ofertas e Memória; Assistente e Rotinas permanecem acessíveis por suas rotas. `operationsNavigation` adiciona a seção fixa Esteiras operacionais. Na navegação principal, Ativos de gestão contém os links diretos Biblioteca, Playbooks e Nomenclaturas. Biblioteca abre a lista completa; Playbooks lista os ativos desse tipo e Nomenclaturas reúne documentos da categoria homônima. As abas Todos e categorias ficam na página, na ordem configurada. Coletas e Relatórios ficam em Configurações na demo e para o dono autenticado; admins da empresa conservam os atalhos na navegação principal. A navegação ocupa a altura disponível acima do rodapé fixo com o perfil compacto. A lista rola diretamente e a marca Symbach permanece visível. Resultados continua acessível pela rota existente, fora da sidebar.

AppSidebar usa SidebarTools com sino e estado vazio, SidebarPipelines para o grupo operacional e SidebarRail na borda. No desktop, a linha de 80px alinha logo e sino com a capa. AppShell oculta gatilhos duplicados no desktop e preserva o botão móvel. AppPageUtilities lê os controles exclusivos da apresentação no AppRuntime.

Recolher e abrir a sidebar anima: a largura desliza em 260ms (`cubic-bezier(0.2, 0, 0, 1)`, sem mola) e cabeçalho, navegação e rodapé reaparecem com fade enquanto a faixa termina (`symbach-shell.css`). `AppSidebar` só liga `symbach-navigation-motion` depois da primeira troca, para nada piscar ao carregar. Movimento reduzido desliga a animação.

`AppPageHeader variant="cover"` estende a superfície até as bordas superiores e laterais de `AppPage`, mantendo o título alinhado ao conteúdo. Só as capas configuráveis de esteiras personalizam o fundo.

`SidebarCreatePopover` padroniza a criação pelos botões + das seções da sidebar. O gatilho tem tamanho fixo, sem deslocamento ao pressionar. O popover abre junto ao botão com foco no campo. Campo com indicação de criação e ação Adicionar compartilham uma linha. Esc ou clique fora fecha. A seção chamadora controla o valor, a persistência e as falhas.

Os ícones da sidebar Symbach usam o mesmo cinza das esteiras e opacidade de 80% no cabeçalho, na navegação e no rodapé. Ícones com cor escolhida preservam a cor e recebem a mesma opacidade. A regra vale na demo e na aplicação autenticada.
Os primeiros itens da navegação do cliente usam um espaço de 12 px no lugar do título do grupo. No NavMain, hideLabel usa esse espaço compacto e null omite a linha. O item Assistente usa uma estrela de quatro pontas preenchida.

## Agentes
AppSidebar inclui Agentes no grupo Operação de Configurações para o dono autenticado. Na demo, Configurações → Agentes mostra DemoAgentPersonalization com um campo por empresa fictícia, exemplos editáveis e salvamento local. O estudo anterior fica em `/demo/estudos/agentes`. No painel autenticado e nesse estudo, AgentSettings seleciona um perfil pelo parâmetro agente e usa Table operational compact para as rotinas. Novo abre o cadastro com nome e função. Agentes adicionados começam sem rotinas.

Os dois gestores usam a mesma Table operational e o mesmo Sheet. A configuração antiga vira a primeira linha de cada lista, com chaves separadas por agente e escopo. Clique na linha ou Enter no nome abre o editor. O Switch Ativa grava imediatamente por ID sem abrir o painel.

AgentEditor mostra dias, horários lado a lado com quebra automática, contagem de horários distintos e chaves de impedimentos e confirmação antes da pergunta. A legenda da agenda usa sr-only. O contrato times valida e ordena horários únicos para todos os dias selecionados e aceita dados antigos com time na leitura. A prévia usa a pergunta em edição. Em rotinas, usa também o nome informado e a confirmação antes do registro do relato. Em projetos, a confirmação antecede a mudança de status.

AgentSettings usa AppPageHeader cover sem gradiente nos dois ambientes, com o menu Demo fornecido pelo runtime e SidebarTrigger móvel compartilhado. O editor relê as rotinas antes de gravar e mantém o rascunho em caso de conflito entre abas. Nova rotina aparece ao lado do gestor selecionado.

Somente o prop panel do estudo anterior fornece Minha equipe, Galeria de agentes e Delegar tarefa. Mantenha o painel da equipe montado ao alternar as abas para preservar os testes de acompanhamento. AgentDialog recebe a prévia pelo modelo e só grava após Adicionar à equipe. O cadastro livre e a edição continuam disponíveis. Preserve a leitura estrita de localAgents na importação autenticada e reserve demoAgents ao catálogo da apresentação.

## Squads

A sidebar oferece Squads em Ativos de gestão na demo e para cliente. A Biblioteca fica inativa nessa rota.

## Mapa de processos

A sidebar mostra Processos em Ativos de gestão na demo e para o dono. Biblioteca fica inativa nessa rota.

NavMain abre Memória da demo em novo documento na mesma aba durante o desenvolvimento para aplicar a política de microfone específica da página.

Use `settings/settings-navigation.ts` na navegação de Configurações do painel e da demo. O catálogo em `?secao=integracoes` é o único item para aplicativos. Os detalhes de Meta Ads, Slack e Google Meet e o retorno OAuth do Slack conservam Integrações ativa. Memória permanece em Trabalho no painel.

Em OperationsOverview, children ativa as abas superiores Operação (inicial) e Rotinas e ativos de gestão na demo. Sem children, /inicio preserva a apresentação das rotinas e consultas.

MetaAdsTable compartilha a visualização de leitura entre Configurações e a aba local de Ads prontos. A tabela só recebe dados de apresentação.

A lista de Ads prontos reutiliza metaStatuses na tabela das esteiras. MetaAdsTable permanece na consulta autenticada do dono.

AppSidebar oferece Evolução empresarial ao dono em /evolucao e na visão de cliente da demonstração.

As esteiras autenticadas usam /operacoes/esteiras com seleção por quadro ou esteira. Lista, Kanban, Arquivados, Ads prontos e painel compartilham a fonte de operações. Ver operations/CLAUDE.md.

O link Modelos internos em Metodologia exige superadmin global fora da apresentação.

## Gestor de projetos autenticado

/agentes?agente=projetos usa GET/POST /api/operations/project-contacts para o dono. O agendador de rotinas e a fila Slack compartilham as cotas. A migração 20261223202000 exige confirmação na thread e valida versão e permissão. Não ligar os testes a um Slack real. Ver mintlify/implementacao-agentes-operacionais.mdx e testes project-contacts.

## Custos por competência

/configuracoes/custos e GET/PUT /api/operations/costs exigem dono. monthly_costs congela uma versão por alteração e separa CPA da folha. cost-allocation compartilha só o cálculo puro, com horas declaradas no sistema e expediente na apresentação. Não expor valores pessoais em outras áreas. Ver mintlify/implementacao-configuracoes-custos.mdx.

PerformancePanel, BoardCover e ViewTabActions compartilham apresentação, indicadores e controles entre a demo e a aplicação. Os adaptadores de cada ambiente fornecem dados, autorização e persistência.

evolution-ui compartilha tabela, seletor, abas e detalhes com a demo. A sidebar abre /evolucao para o dono.

AdUrl exibe o modelo de URL ilustrativa na demonstração e na lista autenticada de anúncios concluídos. O botão de cópia não submete formulários.

`BoardIcon` e `BoardIconPicker` compartilham o catálogo Lucide e seis cores entre a demo e o painel. O seletor usa `boardIconNames`. A prévia, a seleção e o ícone exibido usam `resolveBoardIconName` para substituir os lápis antigos por `TextInitial` sem gravar a troca. O componente consumidor controla a persistência.

board-view-controls.tsx contém a apresentação compartilhada dos menus de ordenação, opções e visibilidade. Recebe valores e callbacks dos dois ambientes. Não deve acessar a sessão nem o store da demo.

BoardCover em modo compartilhado indica que o cabeçalho é visível aos participantes, bloqueia edição durante a gravação e converte a imagem para JPEG com lado máximo de 1600 px. Preserve o estado isolado da demo.

BoardStatusPanel recebe grupos, cores e ações por propriedades. Preserve a separação entre o estado local da demo e as preferências autenticadas. O controle de reordenação aceita arraste e setas verticais.

offer-details.tsx concentra OfferField, OfferMetric, OfferPeopleTable e OfferDecisionCard. O chamador fornece limite, gravação, avatar e abertura da origem. Não importar fixtures no componente compartilhado.

evolution-ui compartilha orientações, métodos e objetivos das intervenções entre a demo e a conta autenticada. Cada ambiente mantém sua própria fonte de dados.

PeriodPicker em evolution-ui compartilha mês em português e ano entre Resultados, Linha de base e Resumos.

NavMain carrega a página de Memória em desenvolvimento para aplicar a política de microfone. MeetingRecorder é compartilhado com a demonstração e entrega o instante de início junto com o resultado local.

CapacitySettings copia os valores vigentes ao abrir o diálogo para manter os valores iniciais dos campos estáveis durante o salvamento. Em initialFocus, respeite a seleção de um campo já focado. Aplique o foco inicial no próprio callback. Agendar para o quadro seguinte pode transferir para Ofertas o número digitado em Criativos. Ao abrir por toque, mantenha o foco no diálogo para evitar o teclado virtual antecipado. O teste nativo de Evolução cobre os dois ambientes.

AgentDialog compartilha o cadastro local. Demo e painel apresentam Editar para perfis personalizados. No painel, company.save grava no servidor antes de fechar o diálogo. A revisão é capturada ao abrir. Salvar mantém o UUID e as rotinas e recusa revisão desatualizada. Um perfil desativado permanece editável e não monta AgentForm.

MeetingRecorder exige confirmação dos participantes antes de habilitar a fonte e autorização específica a cada envio. Descarte limpa o consentimento e as referências ao áudio e ao gravador. Uso apenas no desenvolvimento configurado.

Em Gestor de projetos, AgentForm passa revisão e rotinas ativas ao ProjectContacts. Preservar o consentimento explícito por tarefa e reiniciar o formulário quando mudar a revisão.

PerformancePanel e ClearPerformanceAlert compartilham os alertas de Tráfego e Copywriting. Cada alerta identifica uma fila na URL sem gravar a seleção na aba.

Em `AppPageHeader`, o menu Demo aparece depois das ações da página. O espaço `app-topbar-actions` permanece disponível para o portal e não cria intervalo quando está vazio.

PlanOverview e ApprovalCenter em evolution-ui compartilham título e controles, tabela de etapas, consumo, campos, proposta e ações. Mantenha a estrutura da demo. Os ambientes fornecem controles, dados e persistência.

BaselineTable em evolution-ui conserva a tabela e o Sheet de Linha de base da demo. A classificação indisponível oculta e desativa os três campos de evidência sem perder o rascunho temporário. Só feche após gravação confirmada.

GuideOverview em evolution-ui.tsx é comum à demo e ao painel. Mantenha título, data, proposta, link e estado no mesmo componente. Somente a versão publicada oferece navegação.

MonthlyHeader em evolution-ui.tsx mantém o título à esquerda e o controle de leitura à direita. O mesmo cabeçalho recebe o período da demo e do painel.

`task-comment-controls.tsx` reúne os formulários, a ação Responder, o menu de autoria e a confirmação de exclusão da tarefa. Demo e painel fornecem nomes, avatares, limites, permissões e callbacks. Mantenha o componente livre de fixtures, APIs, armazenamento e integrações.

`task-fields.tsx` reúne TaskTitleButton, TaskTitleInput, TaskChipSelect, TaskSectionAction e taskChipClass. `task-offer-picker.tsx` recebe ofertas da origem, seleção por ID e editor opcional. Mantenha essas peças visuais sem acesso a dados de demonstração, sessão ou API.

A entrada Metodologia → Modelos internos aparece na sidebar de superadmin tanto na demo quanto no painel. O runtime resolve a URL local. Não exponha esse link na visão do cliente.

Em Configurações, marque Custos e produtividade pelo pathname do AppRuntime. O shell da demo oculta esse link na prévia de pessoa. Preserve a autorização do painel no servidor.

AgentSettings repassa o contexto do catálogo para ProjectContacts. A simulação da demo usa apenas o adaptador local. A troca de contexto invalida o painel autenticado.

MeetingRecorder observa cada fonte desde a aquisição, inclusive durante a espera pelo microfone. Perda antes de gravar descarta a tentativa e libera também permissões tardias. Durante a gravação, interrompe e permite revisar o trecho válido.

AgentSettings mostra a lista de agentes e o detalhe lado a lado, na demo e no painel. Cada agente aparece uma vez. Sem seleção, abre o primeiro perfil. Quando a área fica estreita, mostra a lista ou o detalhe, com volta por Todos os agentes. O prop panel acrescenta, só na demo, perfis, situação, decisões, autonomia e atividade. Não passe esses dados fictícios ao painel autenticado. OperationsOverview aceita people para a aba Pessoas. Sem esses conteúdos, preserve os fluxos autenticados e a ordem das abas existentes.

## Cartões de decisão

`DecisionEntry` compartilha avatar, autor e horário. Em Ofertas, preserve o fundo padrão e use `trigger` para abrir a tarefa pelo cartão inteiro. `DecisionThread` alinha a linha curva ao avatar em Ofertas. Em Sua vez, use `className` para o balão cinza e mantenha links e botões internos com foco independente.


O formulário de Projetos autenticado usa ProjectPilotSettings com o escopo do catálogo. Mantenha a demo fora desse componente e não use o controle administrativo para consultar tarefas.

AgentSettings recebe a preparação de equipe pela página autenticada de Agentes. Somente o dono com painel e leitura habilitados recebe os controles. Preserve a demonstração sem leituras autenticadas.

`AppSidebar.workspaceAction` recebe o atalho da conversa acima do perfil. `AppShell.panel` recebe a lateral no mesmo nível da página. `conversation-controls.tsx` compartilha filtros, envio por Enter e quebra de linha sem importar dados, serviços ou contexto da demo.

`OperationsOverview` só antepõe Combinados e usa o título Hoje quando `/inicio` fornece `today`. As abas e a fonte da demo são independentes.

No app, `SidebarTools` aceita conteúdo pessoal autenticado. Preserve o acesso ao sino no menu móvel e recolhido. A demo não recebe o formulário de silêncio.

`NavMain.beforeItems` recebe as entradas autenticadas de Hoje dentro do mesmo menu de trabalho. Preserve a navegação original sem esse conteúdo. A aba de Hoje aceita o rótulo Minhas tarefas no perfil de execução.

`SidebarTools` exibe o conteúdo e a contagem opcionais de `ProjectBell`. O estado vazio permanece como padrão fora do piloto e na demonstração. Preserve o nome acessível Notificações e os atalhos no celular e na barra compacta.

`AgentSettings` diferencia as rotinas da empresa dos limites técnicos controlados pela DirectScal. A configuração do piloto e a edição das orientações usam o escopo autenticado.

O item Central de Qualidade só aparece na administração global fora da demo. Preserve o vínculo exclusivo com a fila operacional.
