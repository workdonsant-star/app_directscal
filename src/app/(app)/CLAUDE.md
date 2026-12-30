# Shell autenticado

Leia `src/app/CLAUDE.md` e `AGENTS.md`. O layout resolve sessão/empresa e compõe SidebarProvider, CustomerNavigation ou AppSidebar e SidebarInset. O escopo de iniciativas é `<userId>:<primaryOrganizationId>`, com fallback local somente para sessão demo.

O layout usa AppShell. CustomerNavigation recebe a conta e os módulos da sessão. NavUser e o sino ficam no topo. Configurações fica no rodapé. A administração global preserva AppSidebar com a marca no topo e o perfil no rodapé.

Depois de autorizar a sessão e conferir o onboarding, o layout autenticado envolve AppShell em ProfileConfirmationProvider. A chave usa o mesmo profileScope pessoal dos formulários. A troca de conta ou papel descarta a confirmação anterior. O escopo não concede acesso e o layout não realiza uma segunda consulta de perfil.

Hoje abre em `/inicio`. Analytics usa `?painel=analytics` e Seu trabalho usa `?painel=trabalho`. Agentes e Evolução empresarial integram a navegação de Configurações do dono.

O menu do perfil alterna Operação e Maturidade. Resultados, Coletas e Relatórios mantêm rotas e permissões. Conhecimento agrupa Biblioteca expansível e Memória. O dono pode simular os atalhos de esteiras de um participante sem trocar de sessão. Ctrl ou Cmd + K abre a busca. As leituras autenticadas usam os serviços do painel.

O layout redireciona donos (`cliente`) com empresa e configuração inicial pendente para `/onboarding`, antes de ler ativos ou renderizar navegação. A conclusão privada, a instalação Slack ativa da empresa ou a concessão do painel do piloto dispensam a preparação obrigatória. Admin convidado, superadmin global e sessão demo sem empresa preservam seus fluxos.

O gate usa `requiresOnboarding`: conclusão persistida ou Slack ativo da própria empresa dispensam a preparação. O vínculo de workspace de outra empresa nunca é reaproveitado.

AppShell acompanha a área visível do navegador e limita a altura a 100dvh. O conteúdo rola em main ou app-content. AppPageHeader integra breadcrumb de detalhe, ações e botão de navegação móvel. A sidebar recolhe para ícones no desktop.

- `organization_asset_navigation` persiste ordem e ícones por empresa com RLS e grants somente service_role. `asset-navigation` define payload estrito e catálogo fechado; Biblioteca lê pela empresa da sessão, PUT /api/settings/asset-navigation exige dono cliente e ignora qualquer tentativa de escolher organização no payload. Sem localStorage nem modificação de documentos/categorias.

- A Biblioteca incorpora categorias persistidas, inclusive vazias. Chaves estáveis conservam endereço e preferências depois de renomear.
- A Biblioteca libera os controles de categorias apenas para dono `cliente` com sessão definitiva; sessões de aquisição e outros papéis não recebem esse controle. A API revalida a autorização antes de gravar.
- Após o gate de onboarding, a Biblioteca carrega ativos, arquivos e preferências quando aberta. A sidebar não consulta essas listagens. O perfil completo fica nas páginas próprias; o redirect de autorização continua antes dessas leituras.
- O layout externo renderiza um skeleton do shell via Suspense enquanto o layout interno valida sessão, onboarding e navegação. O fallback não contém dados de usuário nem conteúdo protegido; somente o layout interno renderiza `children` depois da autorização.

## Carregamento compartilhado

Os `loading.tsx` das rotas autenticadas mostram skeletons no formato do conteúdo de cada página, sem dados protegidos. O fallback inicial do layout usa o skeleton do shell. `error.tsx` oferece nova tentativa sem detalhes internos.
O fallback reserva o espaço do perfil e do cabeçalho com formas neutras, sem consultar a identidade antes da autorização.

Memória autenticada e Configurações → Google Meet são exclusivas de cliente com vínculo de dono e sessão definitiva. A demo permanece separada.

O layout entrega o escopo de `getWorkContext` a `WorkPanels`, com chave por empresa e usuário. Quando não há contexto de trabalho, mantenha o shell sem a conversa. O painel persiste entre páginas do grupo.

O layout passa ao sino a preferência pessoal de silêncio, montada somente no escopo autenticado do piloto. A demo mantém seu próprio conteúdo.

CustomerNavigation mantém atalhos na barra recolhida e a busca disponível também pelo perfil no celular. A fila de decisões do piloto segue separada de Hoje.

O layout autenticado usa `ProjectBell` para avisos do próprio vínculo, com `SidebarTools` estável enquanto verifica a disponibilidade do piloto. O escopo reinicia junto com `WorkPanels`.

`/atividade-dos-agentes` usa o cabeçalho compartilhado, escopo autenticado e link no menu do perfil no piloto. A lista é privada, revalidada e não faz parte da distribuição da demo.
