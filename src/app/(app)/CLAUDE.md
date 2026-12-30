# Shell autenticado

Leia `src/app/CLAUDE.md` e `AGENTS.md`. O layout resolve sessão/empresa e compõe SidebarProvider, AppSidebar e SidebarInset. O escopo de iniciativas é `<userId>:<primaryOrganizationId>`, com fallback local somente para sessão demo.

O layout renderiza `AppShell`, compartilhado com a demo. A sidebar escura usa o logo Symbach no topo e `NavUser` compacto no rodapé. A marca e o sino ocupam a linha de 80px no desktop. O controle de recolher fica na borda. O ícone de Configurações fica à direita do perfil no rodapé para o dono.

Depois de autorizar a sessão e conferir o onboarding, o layout autenticado envolve AppShell em ProfileConfirmationProvider. A chave usa o mesmo profileScope pessoal dos formulários. A troca de conta ou papel descarta a confirmação anterior. O escopo não concede acesso e o layout não realiza uma segunda consulta de perfil.

A Visão geral `/inicio` abre Operação e conserva rotinas e consultas aos ativos na segunda aba. O dono acessa Evolução empresarial em /evolucao. Os links antigos continuam disponíveis, incluindo `/omdx` para os resultados de Maturidade. A administração conserva o menu autorizado e as rotas próprias.

A navegação principal de cliente e admin da empresa reúne Biblioteca, Playbooks e Nomenclaturas em Ativos de gestão. Para o dono, Coletas e Relatórios ficam em Configurações; a sidebar mantém essa navegação ao abrir seus destinos e detalhes. Admins da empresa conservam esses dois atalhos na navegação principal, conforme as permissões existentes. Resultados conserva a navegação principal. A lista rola acima do perfil, sem degradê. Voltar fica no início da navegação de Configurações. Esteiras abre /operacoes/esteiras para contas de cliente. Sessões definitivas usam /api/operations. A apresentação permanece isolada.

O layout redireciona donos (`cliente`) com empresa e configuração inicial pendente para `/onboarding`, antes de ler ativos ou renderizar navegação. A conclusão privada, a instalação Slack ativa da empresa ou a concessão do painel do piloto dispensam a preparação obrigatória. Admin convidado, superadmin global e sessão demo sem empresa preservam seus fluxos.

O gate usa `requiresOnboarding`: conclusão persistida ou Slack ativo da própria empresa dispensam a preparação. O vínculo de workspace de outra empresa nunca é reaproveitado.

O shell ocupa 100svh. O conteúdo rola em main ou app-content. AppPageHeader integra breadcrumb de detalhe, ações e botão de navegação móvel. A sidebar recolhe para ícones no desktop.

- `organization_asset_navigation` persiste ordem e ícones por empresa com RLS e grants somente service_role. `asset-navigation` define payload estrito e catálogo fechado; Biblioteca lê pela empresa da sessão, PUT /api/settings/asset-navigation exige dono cliente e ignora qualquer tentativa de escolher organização no payload. Sem localStorage nem modificação de documentos/categorias.

- A Biblioteca incorpora categorias persistidas, inclusive vazias. Chaves estáveis conservam endereço e preferências depois de renomear.
- A Biblioteca libera os controles de categorias apenas para dono `cliente` com sessão definitiva; sessões de aquisição e outros papéis não recebem esse controle. A API revalida a autorização antes de gravar.
- Após o gate de onboarding, a Biblioteca carrega ativos, arquivos e preferências quando aberta. A sidebar não consulta essas listagens. O perfil completo fica nas páginas próprias; o redirect de autorização continua antes dessas leituras.
- O layout externo renderiza um skeleton do shell via Suspense enquanto o layout interno valida sessão, onboarding e navegação. O fallback não contém dados de usuário nem conteúdo protegido; somente o layout interno renderiza `children` depois da autorização.

## Carregamento compartilhado

Os `loading.tsx` das rotas autenticadas mostram skeletons no formato do conteúdo de cada página, sem dados protegidos. O fallback inicial do layout usa o skeleton do shell. `error.tsx` oferece nova tentativa sem detalhes internos.
O fallback mantém a faixa lateral, a marca e o espaço do cabeçalho sem acrescentar uma barra. Não consulta nem exibe identidade antes da autorização.

Memória autenticada e Configurações → Google Meet são exclusivas de cliente com vínculo de dono e sessão definitiva. A demo permanece separada.

O layout entrega o escopo de `getWorkContext` a `WorkPanels`, com chave por empresa e usuário. Quando não há contexto de trabalho, mantenha o shell sem a conversa. O painel persiste entre páginas do grupo.

O layout passa ao sino a preferência pessoal de silêncio, montada somente no escopo autenticado do piloto. A demo mantém seu próprio conteúdo.

No piloto, o layout injeta `ProjectNavigation` apenas na área autenticada. Preserve o sino, os atalhos na barra recolhida e a disponibilidade da busca no celular. A fila de decisões da DIR-44 segue separada de Hoje.

O layout autenticado usa `ProjectBell` para avisos do próprio vínculo, com `SidebarTools` estável enquanto verifica a disponibilidade do piloto. O escopo reinicia junto com `WorkPanels`.

`/atividade-dos-agentes` usa o cabeçalho compartilhado, escopo autenticado e link na navegação do piloto. A lista é privada, revalidada e não faz parte da distribuição da demo.
