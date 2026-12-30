# AGENTS.md — Guia Para Agentes de IA

Este arquivo é a orientação principal para agentes que trabalham neste repositório, especialmente Claude Code, GPT-5/Codex e similares. **Leia antes de editar código, documentação, testes ou configuração.**

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Documentação por pasta — leitura obrigatória

> **Regra fundamental deste repositório:** cada pasta com responsabilidade própria tem o seu próprio `CLAUDE.md`. Antes de editar qualquer arquivo, o agente deve abrir o `CLAUDE.md` da pasta mais próxima e ler até o fim. Se a pasta ainda não tiver um, **crie-o** ao introduzir a mudança, descrevendo o propósito, as decisões e as convenções locais.

Estrutura esperada:

```
.
├── AGENTS.md                          ← este arquivo (regras globais)
├── CLAUDE.md                          ← alias que aponta para AGENTS.md
└── src/
    ├── app/CLAUDE.md                  ← rotas, layouts, route groups, App Router
    ├── components/CLAUDE.md           ← padrões visuais por domínio
    │   ├── ui/CLAUDE.md               ← primitives shadcn/ui (base-ui)
    │   └── omdx/CLAUDE.md             ← componentes do módulo Maturidade
    └── lib/CLAUDE.md                  ← contratos, data-source, mocks e utils
```

Ao criar uma pasta nova com responsabilidade clara (novo módulo, novo domínio, nova feature substancial), **gere um `CLAUDE.md` na raiz dela**. Se uma pasta perder relevância, atualize ou remova o doc local.

## Nomenclatura do sistema

**Symbach** é o nome do sistema da **DirectScal**. **Maturidade** continua sendo o módulo de diagnóstico. Use Symbach em novos textos e metadados do produto. Rotas `/omdx`, APIs, IDs, tokens CSS e nomes internos legados permanecem por compatibilidade. Registros históricos conservam sua identificação de origem.

## Contexto do produto

**Directscal** é uma empresa de serviços e tecnologia focada em estruturação de negócios digitais que precisam crescer. A marca opera na tensão deliberada **metodologia tradicional, execução moderna** — rigor de consultoria com a densidade de produto Vercel/shadcn.

Este repositório implementa o módulo **Maturidade**. Ele avalia empresas em seis dimensões (Cultura, Visão, Comunicação, Processos, Liderança, Performance) a partir da percepção de três grupos: Fundador, Liderança e Operação.

Princípios do produto:
- **Linguagem consultiva, não corporativa.** Frases diretas, números fazem o trabalho, sem hype.
- **Português do Brasil** como superfície primária; inglês apenas em termos técnicos consagrados (cohort, churn, runway).
- **Sentence case** em UI; sem ponto de exclamação; sem emoji em interface visível ao usuário.
- **Densidade premium**: tipografia e estrutura fazem o trabalho — não cor nem ornamento.

## Stack atual

- **Next.js `16.2.6`** com **App Router** e **Turbopack**.
- **React `19.2.4`**.
- **TypeScript** em modo `strict`.
- **Tailwind CSS `4`** com tokens em `src/app/globals.css`.
- **shadcn/ui** estilo `base-nova` (sobre **base-ui**, não Radix). API usa `render` no lugar de `asChild`.
- **next-themes** para dark mode (default `system`, com alternância manual no dropdown do usuário).
- **Auth.js/NextAuth `5 beta`** para Google OAuth.
- **lucide-react** para ícones.
- **Tiptap 3** para o editor de texto dos ativos de gestão (vocabulário restrito, JSON validado por Zod).
- **@anthropic-ai/sdk** para o provedor Anthropic do agente de consulta; Gemini e Ollama via REST. O provedor é escolhido por variável de ambiente (`src/lib/agent/CLAUDE.md`).
- Fontes Google: **Funnel Sans** (corpo e UI), **Plus Jakarta Sans** (títulos) e **JetBrains Mono** (mono). Tokens separados para interface (`ui-*`) e documentos dos ativos de gestão (`doc-*`) em `docs/tokens-de-tipografia.md`.

Estado atual: **scaffold inicial + dashboard Maturidade + Google OAuth com allowlist corporativa, fallback mockado de autenticação para desenvolvimento, diagnóstico com criador e lideranças por setor, compartilhamento setorial, relatórios PDF, insights, documentação, perfil, configurações empresariais com setores e convites de liderança, superadmin e aquisição por campanha em Supabase, ativos de gestão com fluxo editorial e agente de consulta no app e no Slack**. O core de Maturidade, a aquisição, os dados empresariais e a estrutura organizacional usam Supabase via camada server-side; nome e foto de uma liderança ainda dependem da futura confirmação Google. Nome e avatar do perfil autenticado persistem em account_profiles no Supabase; senha de cliente/admin com credencial existente usa recuperação durável e troca autenticada; contas Google-only permanecem no Google. O cookie mockado fica restrito ao fallback de desenvolvimento. Ativos de gestão são escritos e publicados pela operação Directscal em `/admin/ativos`; o agente responde só com versões publicadas da empresa, com fonte ou recusa explícita, em `/assistente` e no Slack.

## Fontes de verdade

| Área | Onde olhar |
| --- | --- |
| Regras globais para agentes | `AGENTS.md` (este arquivo) |
| Design system da marca | `Directscal Design System/README.md` e `Directscal Design System/colors_and_type.css` |
| Tokens portados para o app | `src/app/globals.css` (superfícies em `docs/tokens-de-cor.md`, tipografia em `docs/tokens-de-tipografia.md`) |
| Rotas, layouts, App Router | `src/app/CLAUDE.md` |
| Padrões de componentes | `src/components/CLAUDE.md` |
| Primitives shadcn/ui | `src/components/ui/CLAUDE.md` |
| Componentes do módulo Maturidade | `src/components/omdx/CLAUDE.md` |
| Contratos, data-source, mocks e utils | `src/lib/CLAUDE.md` |

A pasta `Directscal Design System/` é **fonte canônica de marca** (cores, tipografia, voz, componentes de referência). Não edite arquivos lá dentro sem motivo claro — eles foram gerados a partir do logo e da definição de marca da empresa.

## Regras de trabalho

- **Preserve mudanças do usuário.** O repositório pode estar sujo; nunca reverta arquivos que você não alterou.
- **Mudanças pequenas, coesas e verificáveis.** Sem refactor oportunista no meio de bug fix.
- **Não adicione dependências sem necessidade clara.** Se adicionar, justifique no commit ou no `CLAUDE.md` local.
- **Não copie padrões antigos sem validar.** Esta é uma stack nova (Next 16, React 19, Tailwind 4, shadcn base-ui) — boa parte da memória de treinamento é obsoleta.
- **Não exponha segredos**, tokens, dados pessoais reais ou valores de produção.
- **Logs da aplicação** usam uma mensagem literal fixa por operação. Não inclua a exceção, seu nome, corpo da requisição ou dados da sessão. A regra de lint em `eslint.config.mjs` cobre chamadas diretas em `auth.ts` e no TypeScript de `src`. Preserve o logger do Auth.js com mensagens fixas e sem saída de depuração, mesmo em desenvolvimento.
- **Se alterar comportamento, ajuste a documentação local** (`CLAUDE.md` da pasta) na mesma mudança.
- **Registre mudanças estruturais no Mintlify.** Toda mudança que altere como o app funciona, introduza nova funcionalidade, crie novo fluxo, mude arquitetura, dados, permissões ou integração deve ser documentada em `mintlify/` (Markdown/MDX versionado) na mesma entrega, seguindo `mintlify/CLAUDE.md`. O Mintlify é a interface oficial de documentação do projeto. O Notion fica descontinuado para documentação.
- **Antes de "consertar" algo, entenda a causa raiz.** Não mascare sintomas.
- **Foco em interface e fluxos primeiro.** Não introduza motor de API, banco ou autenticação real até o usuário pedir explicitamente.

## Fluxo de desenvolvimento e documentação

Adotado para todas as entregas a partir de 18/12/2026. Código, contratos, testes e documentação devem integrar a mesma entrega, inclusive em mudanças sobre funcionalidades existentes. **A documentação é uma etapa obrigatória de encerramento, realizada depois de implementar e validar o comportamento final.** O agente deve executá-la automaticamente, sem depender de um pedido separado do usuário.

1. **Desenvolver** a funcionalidade ou correção conforme o escopo aprovado e os padrões locais.
2. **Definir ou atualizar os contratos Zod** durante a implementação, quando houver dados ou APIs, reutilizando `src/lib/contracts/`.
3. **Validar** o comportamento, incluindo os critérios de aceite, permissões e casos de erro pertinentes.
4. **Documentar o produto** no Mintlify após a validação, registrando como a funcionalidade realmente funciona, regras de negócio, fluxos, permissões, critérios de aceite e seu estado (implementada, demonstração local ou planejada).
5. **Documentar a engenharia e as APIs** no Mintlify e nos `CLAUDE.md` pertinentes, registrando arquitetura, dados e integrações afetados. Para cada operação HTTP nova ou alterada, inclua método e rota, finalidade, parâmetros, entradas e saídas, códigos de resposta, autenticação, permissões, efeitos relevantes, exemplos fictícios e estado da implementação. Até a implantação do OpenAPI e do Scalar, mantenha esse registro versionado em Markdown/MDX e vinculado aos contratos Zod. Após a implantação, mantenha a especificação OpenAPI 3.1 e confira a referência interativa no Scalar. Quando não houver impacto em APIs, registre essa condição no fechamento da entrega.
6. **Revisar e concluir** na mesma alteração ou pull request, verificando a correspondência entre código, contratos, testes e documentação. Antes de declarar a funcionalidade pronta, confirme que as etapas de documentação foram cumpridas, valide os links e a navegação quando alterados e informe no fechamento os documentos de produto e engenharia/API atualizados.

Mintlify permanece como portal oficial de produto e engenharia. A integração futura do Scalar com Next.js documentará as APIs a partir de OpenAPI, reaproveitando Zod; a rota `/docs` já atende ao guia do cliente. O levantamento e a documentação retroativa das rotas anteriores a esta decisão serão executados em uma etapa posterior, quando o usuário solicitar. Mudanças futuras seguem o fluxo acima desde já.

## Next.js 16

Antes de escrever ou alterar código de Next.js:
- Consulte a documentação local em `node_modules/next/dist/docs/` quando houver dúvida sobre API.
- Não assuma APIs antigas (Pages Router, `getServerSideProps`, `_app`, etc.).
- **Server Components por padrão.** Use `"use client"` apenas quando houver estado, efeitos, browser APIs ou interatividade real.
- Use `redirect()` de `next/navigation` para redirects no servidor (existe em `src/app/page.tsx`).
- Route groups com `(nome)` não criam segmento de URL — usados aqui em `src/app/(auth)/` para telas públicas de autenticação e `src/app/(app)/` para o layout autenticado.

## shadcn/ui sobre base-ui

A versão deste projeto usa **base-ui**, não Radix. Diferenças importantes:

- **Não existe `asChild`.** Use a prop `render` para compor com outros componentes:
  ```tsx
  // ERRADO
  <DropdownMenuTrigger asChild><Button>Abrir</Button></DropdownMenuTrigger>

  // CERTO
  <DropdownMenuTrigger render={<Button />}>Abrir</DropdownMenuTrigger>
  ```
- `TooltipProvider` recebe `delay`, não `delayDuration`.
- `SidebarMenuButton` aceita `render={<Link href="..." />}` para virar um link.

Sempre confira o tipo do componente em `src/components/ui/` antes de presumir API.

## Arquitetura do projeto

```
src/
├── app/
│   ├── (auth)/              ← telas públicas de autenticação
│   │   └── convites/         ← revisão pública de convites de liderança
│   ├── (app)/                ← route group autenticado (sidebar + topbar)
│   │   ├── layout.tsx        ← valida sessão + SidebarProvider + AppSidebar + SidebarInset
│   │   ├── admin/            ← visão de superadmin
│   │   ├── configuracoes/     ← dados empresariais, setores e lideranças
│   │   └── omdx/
│   │       ├── page.tsx      ← dashboard executivo de Maturidade
│   │       ├── diagnosticos/ ← área operacional de diagnósticos
│   │       └── [id]/         ← camadas de detalhe/compartilhamento
│   ├── a/[slug]/             ← aquisição pública por campanha
│   ├── api/auth/             ← Auth.js Google OAuth + endpoints mockados de fallback
│   ├── api/settings/         ← setores, lideranças e envio/reenvio de convites
│   ├── api/assistant/        ← perguntas e avaliações do agente de consulta
│   ├── api/integrations/     ← webhooks e OAuth de provedores externos (Slack)
│   ├── api/action-points/    ← execução dos action points: responsável do Slack, etapa, prazo e histórico
│   ├── globals.css           ← tokens da Directscal mapeados p/ shadcn
│   ├── layout.tsx            ← root layout, ThemeProvider, fontes
│   └── page.tsx              ← redirect("/omdx")
├── components/
│   ├── ui/                   ← primitives shadcn (button, card, sidebar, …)
│   ├── admin/                ← componentes do superadmin e aquisição
│   ├── auth/                 ← componentes do fluxo de autenticação
│   ├── omdx/                 ← componentes do módulo Maturidade
│   ├── app-sidebar.tsx       ← sidebar global do app autenticado
│   ├── app-topbar.tsx        ← topbar com breadcrumb + ações
│   ├── kpi-card.tsx          ← card compartilhado de KPI
│   ├── theme-provider.tsx    ← wrapper de next-themes
│   └── theme-toggle.tsx      ← botão sol/lua
└── lib/
    ├── agent/                ← agente de consulta: busca híbrida, provedores de IA e auditoria
    ├── auth/                 ← Google OAuth, sessão e fallback mockado
    ├── contracts/            ← schemas Zod, tipos e mappers Supabase-friendly
    ├── data/                 ← data-sources server-side, helpers puros e regras de produção
    ├── email/                ← e-mails transacionais server-side via Resend
    ├── integrations/         ← adaptadores externos (Slack)
    ├── supabase/             ← clients server-side Supabase
    ├── mock-data.ts          ← seed temporário dos dados fictícios
    ├── types.ts              ← reexports dos tipos públicos
    └── utils.ts              ← cn() (clsx + tailwind-merge)
```

Rotas atuais:
- `/` → redireciona para `/inicio`, a Visão geral autenticada de rotinas e consultas.
- `/entrar` → tela pública de login com Google OAuth e fallback mockado opcional.
- `/criar-conta` → cadastro mockado com criação de sessão, apenas quando `AUTH_ENABLE_DEV_PASSWORD_LOGIN=true`.
- `/recuperar-senha` → recuperação real de credencial existente de cliente/admin, com link de uso único; contas somente Google permanecem no Google.
- `/configuracoes` → dados empresariais e estrutura de setores/lideranças, exclusiva do Superadmin da empresa (`cliente`).
- `/convites/lideranca/[token]` → revisão pública do convite e entrada Google com o nível de acesso escolhido.
- `/omdx` → resultados executivos de Maturidade.
- `/omdx/[id]/compartilhar` → compartilhamento persistido: um link de Fundador, um de Liderança e um link de Time para cada setor selecionado.
- `/omdx/[id]/relatorio` → download autenticado do PDF consolidado.
- `/ativos-de-gestao` → pastas por categoria dos ativos publicados.
- `/ativos-de-gestao/sops` → biblioteca de SOPs por categoria.
- `/ativos-de-gestao/sops/[id]`, `/ativos-de-gestao/playbooks/[id]` e `/ativos-de-gestao/governanca/[id]` → leitura individual da versão publicada vigente.
- `/ativos-de-gestao/playbooks` → biblioteca de Playbooks por categoria.
- `/ativos-de-gestao/governanca` → biblioteca de ativos de Governança por categoria.
- `/ativos-de-gestao/matriz-raci` → biblioteca de matrizes RACI.
- `/assistente` → WorkFlow: conversa com o agente de consulta dos ativos publicados, com fontes citadas e avaliação útil/não útil.
- `/sops` → redirect legado para `/omdx`.
- `/admin` → redireciona para `/admin/empresas`.
- `/admin/operacao` → central interna com fila de entregas.
- `/admin/especialistas` → cadastro persistido de especialistas Directscal.
- `/admin/ativos` → ativos de gestão por empresa; `/admin/ativos/[id]` é o workspace editorial (editor, publicação direta do rascunho e versões) e `/admin/ativos/perguntas` lista lacunas do agente.
- `/admin/modulos` → rota legada do catálogo de módulos, fora da navegação principal.
- `/admin/campanhas` → campanhas, links e campos de aquisição.
- `/admin/leads` → leads capturados por links de aquisição.
- `/admin/empresas` → empresas com conta criada no sistema; leads sem organização não aparecem na lista.
- `/admin/empresas/[id]` → visão geral da empresa, com acesso aos ativos de gestão exclusivos dela.
- `/admin/entregas/[id]` → workspace frontend-only de análise, relatório, action points e publicação.
- Contas `superadmin` ficam restritas a `/admin/*` e `/api/admin/*`; não acessam páginas, downloads, APIs ou dados RLS da aplicação do cliente.
- `/a/[slug]` → início público de aquisição por campanha.
- `/a/[slug]/completar` → conclusão do cadastro Google da campanha.

Rotas e fluxos planejados:
- `/omdx/diagnosticos` — área operacional com lista completa, filtros e ações, acessada pela sidebar.
- Criação/configuração de diagnóstico — drawer lateral dentro de `/omdx/diagnosticos`, sem página própria visível.
- `/omdx/[id]/acompanhamento` — coleta em andamento.
- `/omdx/[id]/resultado` e `/omdx/[id]/resultado/[dimensao]` — resultado executivo.
- `/r/[token]` (público, sem auth) — fluxo do respondente.

Regras de breadcrumb no Maturidade:
- Páginas raiz abertas diretamente pela sidebar não usam breadcrumb, incluindo Analytics, Pesquisas, Action Points, Agente, dimensões, bibliotecas, Relatórios e raízes do Admin.
- O breadcrumb começa somente depois que a pessoa abre uma página a partir da raiz e deve partir da raiz imediata, por exemplo `Pesquisas / Compartilhar`, `SOPs / Nome do SOP` e `Relatórios / Nome do relatório`.
- Drawers de criação/configuração não têm breadcrumb próprio.
- `Coletas` é o nome visível do item da sidebar que aponta para `/omdx/diagnosticos`. Fica em Configurações para o dono e na navegação principal para admins da empresa, quando o módulo está habilitado.

## Dados e mocks

O core de Maturidade, a aquisição por campanha e a estrutura organizacional usam Supabase versionado em `supabase/`. Páginas e componentes consomem `src/lib/data/`; route handlers de produção em `src/app/api/omdx/`, `src/app/api/acquisition/`, `src/app/api/admin/`, `src/app/api/settings/`, `src/app/api/assistant/`, `src/app/api/action-points/` e `src/app/api/integrations/` escrevem via service role no servidor. Convites de liderança aceitam qualquer conta Google pelo e-mail exato e escolhem entre Superadmin da empresa (`cliente`) e Admin (`admin`). O aceite transacional confirma nome/foto, cria `organization_members` e mantém a sessão Google para entrada imediata. O papel técnico `superadmin` permanece exclusivo da administração global Directscal e nunca pode ser concedido por convite de empresa. Google OAuth do painel exige e-mail verificado, domínio/e-mail permitidos, membership ativo ou intent de campanha/convite. O fallback demo por senha usa `/api/auth/login` e `src/lib/auth/mock-auth.ts`; fica disponível apenas fora de produção e quando `AUTH_ENABLE_DEV_PASSWORD_LOGIN=true`.

Convenções:
- Componentes e páginas **não devem** importar `mock-data.ts` diretamente; use `src/lib/data/omdx-data-source.ts`.
- Superadmin e aquisição pública usam `src/lib/data/admin-data-source.ts` para helpers/DTOs e `src/lib/data/acquisition-data-source.ts` para Supabase server-side.
- Contratos vivem em `src/lib/contracts/` com Zod; `src/lib/types.ts` reexporta os tipos públicos.
- `Db*` representa formato futuro Supabase em `snake_case`; a UI usa domínio em `camelCase`.
- Conversões de banco para UI ficam em `src/lib/contracts/mappers.ts`.
- Dados realistas em pt-BR; nomes de empresas fictícios ("Vertex Logistics", "Lumen Health", etc.).
- Não introduza novas chamadas client-side diretas ao Supabase. Service role é somente server-side; clients RLS usam JWT assinado pela sessão Auth.js.

## UI, copy e acessibilidade

- **Texto visível** sempre em pt-BR com ortografia correta. Sem emoji. Sem ponto de exclamação em copy de produto.
- **Tom:** consultivo, direto, técnico. "Estruturação", "operação", "diagnóstico", "alavancagem" — não "transformação digital", "jornada", "DNA da empresa".
- **Tokens primeiro.** Use as variáveis CSS de `globals.css` (`bg-background`, `text-muted-foreground`, `border`, etc.). Não cole hex direto em componente.
- **Brand blue (`#185EFF`) é signal-grade.** Um CTA primário por tela. Nunca tile background.
- **Ícones de edição.** Use `SquarePen` para editar e `TextInitial` para Copywriting. O Symbach não usa o lápis solto (`PenLine`, `PencilLine`, `Pen`, `Pencil` ou aliases), inclusive na demo e nos seletores.
- **Cards do Symbach ficam sem bordas, linhas divisórias decorativas, contornos ou sombras** nos temas claro e escuro. Use `bg-card` e espaçamento para separar os blocos, inclusive em cards feitos com `article` ou `section`. Preserve o foco visível de teclado e as divisórias das tabelas. Ver `docs/tokens-de-cor.md`.
- **Toda tabela nova segue o componente do Figma `252:438`**, no frame `252:2` do arquivo DirectScal App (`oApRszoNt9EgWVZbF8C7wN`). Use `Table variant="operational"`: cabeçalho neutro de 44px com raio de 5px nos quatro cantos externos, células com padding horizontal de 16px, linhas de 55px e divisórias inferiores de 0,5px. Sem contorno externo, Card ou fundo no hover. Título e ações ficam no fluxo da página. Este padrão substitui a orientação anterior de wrapper com borda; variantes legadas permanecem apenas para compatibilidade. Ver `docs/padroes-de-tabelas-e-seletores.md`.
- **Seleção múltipla opcional em tabelas** usa `TableSelectionCheckbox` e `TableSelectionBar`. Use selectionGutter para exibir o seletor da linha e do cabeçalho somente no hover da área do próprio seletor na margem esquerda externa. Passar o mouse pelas células não revela o seletor. Preserve o alinhamento da tabela e do texto. Seletores marcados continuam visíveis. Preserve teclado e toque. A barra acompanha a primeira linha selecionada ou o seletor geral, junto à margem dos seletores e sem cobrir o cabeçalho.
- **Novos botões seletores de abas seguem o Figma `252:79`.** Use `TabsList variant="selector"`: altura de 32px, intervalo de 32px, opção ativa com fundo neutro e raio de 6px, sem sublinhado. Preserve foco e navegação por teclado do Base UI. Seletores dropdown continuam usando `Select`.
- **Listas de opções e ações em menus dropdown:** use uma superfície contínua, sem linhas divisórias entre os itens, como no menu de perfil.
- **Cabeçalho uniforme em todo o Symbach.** Reutilize o cabeçalho compartilhado com a mesma estrutura, tipografia, espaçamento, alinhamento e posição dos controles. Nas páginas de referência da demo, use `AppPageHeader variant="cover"` com os controles integrados, sem topbar adicional.
- **Margem das páginas autenticadas:** use `AppPage`, com `px-6 py-8 lg:px-10` e conteúdo em largura total, seguindo as páginas de Dimensões. Limite de largura é exceção para leitura documental ou fluxos deliberadamente estreitos.
- **Tabular numerals** (`.tabular-nums` ou `font-variant-numeric: tabular-nums`) em KPIs, tabelas e qualquer número alinhável.
- **Use `cn()` de `@/lib/utils`** para compor classes condicionalmente.
- **Preserve contraste WCAG AA**, foco visível (ring brand de 2px), semântica HTML e navegação por teclado.
- **Evite "AI slop":** espaçamentos frouxos, cards espremidos, hierarquia genérica, gradientes blue-to-purple, ícones de fundo colorido com ícone dentro, animações com bounce/spring.
- **Responsividade:** teste em mobile (375px) quando alterar páginas públicas (fluxo do respondente).

## Convenções de código

- **Imports com alias `@/`** (configurado em `tsconfig.json`).
- **Exports nomeados**, salvo quando o framework exigir default (`page.tsx`, `layout.tsx`).
- **Sem `useMemo`/`useCallback` por padrão** — siga o padrão existente do arquivo. Otimize quando houver evidência de problema, não preventivamente.
- **Comentários raros e úteis.** Explique decisões não óbvias. Não descreva o que o código já diz.
- **Não duplique lógica entre mocks.** Se a regra de classificação de score precisa mudar, mude na camada `src/lib/data/`.
- **Não crie abstrações antes da terceira repetição.**

## Comandos de validação

```bash
npm run dev               # dev server (Turbopack) em :3000
npm run build             # build de produção
npm run lint              # ESLint
npm run test              # testes unitários Vitest
npm run test:e2e          # testes E2E Playwright
SYMBACH_DEMO_DIR=/caminho/da/demo npx playwright test --config=tests/e2e/demo-distribution.config.ts  # distribuição limpa compilada
node supabase/tests/migration-state.mjs  # gera consulta de leitura para comparar 17 funções do Beta, sem conectar ao banco
node supabase/tests/regression.mjs  # base vazia, restauração e testes SQL em memória
node supabase/tests/regression.mjs --native  # PostgreSQL local descartável, pg_dump, pg_restore e concorrência
node supabase/tests/regression.mjs --native --journey  # após build limpo sem .env, com PostgREST e Chromium
node supabase/tests/regression.mjs --native --account  # nas mesmas condições, cadastro e recuperação com caixa de e-mail local
node supabase/tests/regression.mjs --native --oauth  # build limpo e PostgREST, retornos Google e Slack simulados em duas empresas
node supabase/tests/regression.mjs --native --storage  # PDF e DOCX com Storage local compilado, ver supabase/tests/CLAUDE.md
node supabase/tests/regression.mjs --native --agents  # Memória e Agentes com provedor Google fictício e banco restaurado
node supabase/tests/regression.mjs --native --processes  # entrevista, diagnóstico, metodologia e revisão editorial em banco restaurado
node supabase/tests/regression.mjs --native --routines  # acordos, fila, confirmações e supervisão com Slack simulado
node supabase/tests/regression.mjs --native --evolution  # capacidade, evolução, resumos e custos em duas empresas fictícias
node supabase/tests/regression.mjs --native --rollback  # candidata, 12da188 em réplica e retomada. Requer SYMBACH_ROLLBACK_DIR
npm run test:sprint -- --review  # três janelas locais descartáveis, acrescente --headless para verificar e fechar
npm run test:sprint -- --aurora  # duas empresas, leva 12 e Vídeo, acrescente --headless para conferir e fechar
npm run test:sprint -- --built --aurora --headless --native  # dois canais no PostgreSQL local descartável, sem .env
npm run test:sprint -- --built --account  # após build limpo sem .env, roda em loopback com serviços simulados
npm run test:sprint -- --core  # executa aquisição e operações em processos isolados
npm run test:sprint -- --acquisition  # inscrição, leads e campanhas com dois superadmins
npm run test:sprint -- --core-operations  # metodologia, processos, contatos, relatório e custos
npm run test:sprint -- --account  # recuperação, coletas e publicação em duas empresas fictícias
npm run test:sprint -- --demo-evolution  # cenários da demo de Evolução no ambiente isolado
npm run test:sprint -- --assistant  # pergunta, fonte, histórico e avaliação com duas empresas fictícias
npm run test:sprint -- --rollback  # versão 12da188 com dados novos e banco local em modo de leitura
npm run test:sprint -- --release  # lote de migrações do Beta em PostgreSQL descartável, sem iniciar servidor
npm run test:sprint -- --journey  # duas empresas e sessões independentes em banco descartável
npm run test:sprint -- --pipelines  # Esteiras, Visão geral, Memória e Evolução
npm run test:sprint -- --pipelines --memory-local --grep="Memória pesquisa"  # gravador simulado
npm run test:sprint       # Symbach autenticado com Next.js, Chromium e PostgreSQL descartável
npm run eval:agent        # avaliação offline do agente (ver tests/eval/CLAUDE.md)
npx tsc --noEmit          # type-check
```

Para mudanças localizadas, prefira comandos direcionados:
```bash
npm run lint -- src/caminho/do/arquivo.tsx
```

Se não puder rodar algum comando, explique o motivo no fechamento da tarefa.

## Fluxos comuns

**Mudança em página do app autenticado:**
- Leia `src/app/CLAUDE.md`.
- A página fica dentro de `src/app/(app)/` para herdar sidebar + topbar.
- Componentes do domínio em `src/components/omdx/`; primitives em `src/components/ui/`.

**Mudança visual em componente:**
- Leia `src/components/CLAUDE.md` e, se for primitive, `src/components/ui/CLAUDE.md`.
- Preserve tokens, contraste, foco e responsividade.
- Conserte a causa estrutural, não só a captura atual.

**Mudança em contratos, data-source ou mocks:**
- Leia `src/lib/CLAUDE.md`.
- Ajuste contratos, data-source e mocks juntos. A forma pública dos dados deve permanecer estável para a futura API real encaixar.

**Adicionar nova rota/funcionalidade:**
- Crie a página dentro de `src/app/(app)/` ou `src/app/r/` (público) conforme o caso.
- Componentes do domínio em pasta dedicada de `src/components/<dominio>/`.
- Crie `CLAUDE.md` na pasta do domínio descrevendo propósito, componentes principais e estados.

## Definição de pronto

Uma entrega está pronta quando:
- O problema real foi resolvido — não apenas mascarado.
- O código continua consistente com os padrões locais (lidos no `CLAUDE.md` da pasta).
- A documentação de produto e engenharia foi atualizada após a validação da funcionalidade, na mesma entrega, incluindo os `CLAUDE.md` pertinentes.
- Mudanças estruturais, novas funcionalidades e alterações de fluxo foram documentadas no Mintlify (`mintlify/`) antes de concluir a tarefa. O fechamento identifica os documentos atualizados e informa se houve impacto em APIs.
- Operações HTTP novas ou alteradas têm contratos e referência técnica atualizados conforme o fluxo de desenvolvimento e documentação; quando OpenAPI e Scalar estiverem implantados, a especificação e a referência interativa também foram verificadas.
- `npx tsc --noEmit` e `npm run lint` passam.
- A interface foi verificada visualmente em light **e** dark, em pelo menos uma largura desktop e — se for página pública — em mobile.
- Nenhuma mudança alheia foi revertida.

## Manutenção deste arquivo

Atualize este arquivo quando mudar stack, comandos, arquitetura, fluxo de dados, convenções de agentes ou regras importantes do projeto. Ele deve permanecer **enxuto e operacional**; detalhes extensos vão para os `CLAUDE.md` locais ou para `docs/` (quando essa pasta existir).

## Interface Symbach

Ambiente de apresentação: `/demo` usa fixtures e estado local reiniciável. Somente no projeto completo em desenvolvimento local configurado, Ads prontos e Configurações da Meta permitem ao dono conectar outra conta, ler anúncios e criar um teste pausado real. Ver `mintlify/arquitetura.mdx`. A distribuição por `scripts/demo/prepare.mjs` contém apenas as rotas da demo, sem APIs, autenticação ou serviços de produção. Não conectar essa experiência ao banco/Slack nem usar como prova de homologação. Ver `docs/ambiente-demo.md`.

O shell Symbach é compartilhado pelo sistema autenticado e pela demo. A sidebar escura usa o logo Symbach e o sino na linha de 80px no desktop, controle de recolher na borda, ícone de Configurações à direita do perfil do dono no rodapé, atalho Voltar no início da navegação de Configurações e perfil compacto no rodapé e largura recolhida de 48px no desktop. A Visão geral abre em `/inicio`. Resultados, Coletas e Assistente preservam `/omdx`, `/omdx/diagnosticos` e `/assistente`. As pastas mantêm preferências e permissões existentes. Iniciativas separa cópias locais por usuário e empresa de projetos com participantes explícitos via /api/operations/projects. A migração de projetos precisa ser aplicada antes da liberação. Ver `src/app/(app)/CLAUDE.md`.

## Lideranças pelo Slack

Novas lideranças são selecionadas do diretório ativo do workspace conectado. Cargo é opcional e preenchido do perfil Slack; setor é obrigatório. Persistem somente referências setor/team ID/user ID e ajustes de cargo, sem copiar diretório, criar contas do painel ou enviar convites. Essas lideranças atuam somente pelo Slack. Convites Google anteriores seguem compatíveis para preservar acessos existentes. Ver `src/lib/data/CLAUDE.md` e `src/components/settings/CLAUDE.md`.

## Categorias dos ativos

O dono cria categorias pelo + ao lado das abas da Biblioteca e renomeia pelo menu da categoria ativa. A sidebar oferece Biblioteca, Playbooks e Nomenclaturas como links diretos. A Biblioteca usa uma lista compacta com abas Todos e categorias. Categorias persistem em organization_asset_navigation.preferences.categories com chave estável; renomear atualiza ativos atomicamente e preserva URL, ordem e ícone. Biblioteca, páginas, breadcrumb e edição em lote usam o mesmo registro. POST/PATCH /api/settings/asset-categories exige sessão definitiva de dono; ordem/ícones fazem merge sem sobrescrever categorias.

Excluir categoria exige redistribuir todos os documentos existentes para outra categoria ou uma nova, na mesma transação. Inclui rascunhos e arquivados; nenhum documento é apagado. Categorias padrão excluídas têm supressão persistida para não reaparecer vazias.

Nomenclaturas tem rascunho local e regras versionadas por empresa nas esteiras autenticadas. A demo mantém geração isolada. Permite configurar regras por tipo de objeto, compostas por blocos de lógica vinculados aos campos do sistema, para geração automatizada de nomes de ofertas, tarefas mãe, criativos, VSLs e subtarefas. Consulte `mintlify/nomenclaturas.mdx` e `mintlify/implementacao-nomenclaturas.mdx` antes de desenvolvê-la. Os formatos definitivos serão validados com o playbook de nomenclatura da DirectScal.

## Operação de rotinas e entrega Slack

O Gestor de projetos começa desabilitado por empresa. Aplique `20261229221000_project_pilot`, `20261229224500_project_readiness`, `20261229230500_project_review_link`, `20261229233500_project_executions`, `20261230001000_project_work`, `20261230003000_project_intents`, `20261230005500_project_guidance`, `20261230012000_project_conversations`, `20261230015000_project_distribution`, `20261230022500_project_batches`, `20261230025000_project_orders`, `20261230031000_project_plan`, `20261230033500_project_today`, `20261230040500_project_preferences`, `20261230043500_project_team`, `20261230051000_project_notifications`, `20261230054500_project_bell`, `20261230061500_project_reports`, `20261230064500_project_decisions`, `20261230072000_project_delegation`, `20261230075500_project_decision_alerts`, `20261230083000_project_slack`, `20261230091000_project_slack_progress`, `20261230094500_project_copy_review`, `20261230101500_project_workday`, `20261230104000_project_deadlines`, `20261230111500_project_process`, `20261230115000_project_absences`, `20261230122500_project_mediations`, `20261230130500_project_capacity`, `20261230134500_project_handoff`, `20261230142500_project_activity`, `20261230151000_project_quality`, `20261230154500_project_support`, `20261230162500_project_correction`, `20261230162501_project_recovery` e `20261230162502_project_monitor` após o lote de dez e antes do app e dos workers. Preserve os limites da DirectScal e a pausa do dono no servidor, inclusive na retomada da fila. Veja `mintlify/implementacao-agentes-operacionais.mdx`.

O Symbach possui agentes especializados por domínio. O agente de gestão de rotinas é a referência implementada para acompanhamento das práticas de gestão pelo Slack. O agente de projetos usa a mesma fila, janela e cotas para contatos autorizados por tarefa em /agentes?agente=projetos. Consulte `mintlify/agentes.mdx`, `mintlify/agente-gestao-rotinas.mdx`, `mintlify/agente-gestao-projetos.mdx` e `mintlify/implementacao-agentes-operacionais.mdx` antes de desenvolver funcionalidades desses agentes. A integração de projetos exige homologação em Slack antes de ativação.

Action Points manuais recorrentes da aba da empresa têm dias e horário de Brasília. Supabase Cron chama `GET /api/internal/manual-action-points` a cada cinco minutos com assinatura HMAC baseada em `CRON_SECRET` e no segredo correspondente do Vault. A chave única por ocorrência evita disparos duplicados; pontos antigos sem horário não entram na agenda. O botão administrativo continua disponível para teste explícito. O job só é ativado após o deploy compatível e a migração `supabase_manual_action_point_cron`.

Acordos versionados em /admin/empresas/[id]/rotinas; políticas de contato por empresa começam desativadas, com público/janela/fuso/cotas explícitos. Agenda e consumidor internos exigem segredo dedicado e não são configurados automaticamente em produção. Eventos precisam de ocorrência atestada; envio Incerto nunca recebe retry cego. Identidade app/Slack exige prova de posse no perfil, sem conceder acesso. Ver docs/agente-proativo-rotinas.md, docs/entrega-duravel-slack.md e docs/identidade-app-slack.md.

A14: cadastro público cria organização isolada atomicamente; nome/domínio não concedem acesso a empresa existente. Sessões revalidam membership/versão; enforcement de versão no RLS depende de ativação após deploy compatível. Ver `docs/acesso-e-recuperacao-de-conta.md`.

## Exclusão integral de clientes

O superadmin global pode excluir empresas mesmo com vínculos superadmin. A migração preserve_global_admin_company_deletion conserva somente os papéis globais já existentes em uma organização técnica de domínio reservado global-admin.directscal.invalid, fora da aquisição. Contas exclusivas de cliente e dados da empresa são removidos atomicamente; contas com referências externas permanecem. Somente o registro técnico é protegido. Login conserva membership global existente em vez de recriar empresa por domínio; rotação de sessão segue ativa e pode exigir novo login. Exige aplicação da nova migração no ambiente; ver supabase/CLAUDE.md para o estado da ativação.

## Performance de navegação

O tempo das páginas autenticadas vem de consultas ao Supabase em série (~300 ms cada a partir do Brasil). Sessão, vínculos, módulos, perfil, onboarding e Slack chegam juntos pelo snapshot de acesso por request (`src/lib/auth/access-snapshot.ts`, RPC `app_private.get_user_access_snapshot`). Antes de adicionar uma consulta ao layout ou à cadeia de sessão, verifique se o dado cabe no snapshot. A sidebar usa `IntentPrefetchLink` (pré-carrega a página inteira no hover) e `next.config.ts` define `experimental.staleTimes`. Cache persistente (`use cache`, CDN, `unstable_cache`) continua proibido para dados de sessão e de empresa.

## Action Points agendados

O cadastro recorrente da aba administrativa da empresa exige dias da semana e horário de Brasília. Supabase Cron chama `GET /api/internal/manual-action-points` a cada cinco minutos com assinatura HMAC baseada em `CRON_SECRET` e no segredo correspondente no Vault. O banco usa um slot único por ação/ocorrência; registros antigos sem programação não são enviados automaticamente.

Em desenvolvimento local com GROQ_API_KEY, Memória permite gravar e enviar áudio explicitamente ao Whisper pela rota local /api/transcription. A distribuição pública permanece isolada. Ver mintlify/implementacao-memoria-organizacional.mdx.
