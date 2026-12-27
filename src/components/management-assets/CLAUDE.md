# `src/components/management-assets` — Biblioteca de ativos de gestão

Antes de editar, releia o **AGENTS.md**, `src/components/CLAUDE.md` e `src/lib/CLAUDE.md`.

## Propósito

Esta pasta implementa as listagens de SOPs, Playbooks, Governança e Matriz RACI publicadas para a empresa do cliente, a leitura individual dos ativos textuais e o editor de texto usado pela operação Directscal.

As páginas de categoria também listam arquivos PDF/DOCX enviados pelo superadmin para a mesma pasta. O link baixa pelo servidor após conferir o vínculo à empresa; pastas vazias continuam visíveis.

`CustomerDocumentDownloadLink` usa o runtime compartilhado para baixar arquivos privados. No produto, a requisição passa pela rota autenticada; na demo, o runtime responde com os bytes locais do IndexedDB. Aceita conteúdo e classes opcionais para que o card inteiro de Diagnósticos seja o botão de download, sem duplicar a lógica.

## Convenções locais

- As listagens por categoria e os acessos legados por tipo compartilham `ManagementAssetsLibrary`, com cabeçalho livre no fluxo da página e a tabela operacional compacta das Esteiras. O cabeçalho usa `AppPageHeader` com título, descrição e capa neutra compartilhada. Os controles aparecem logo abaixo.
- As categorias são páginas abertas pelas abas da Biblioteca e não exibem breadcrumb; o breadcrumb começa no detalhe de um ativo.
- Cada card apresenta título, resumo, autoria e data de atualização.
- A autoria mostra a foto recebida em `author.avatarUrl`; sem imagem ou em falha de carregamento, o Avatar preserva as iniciais, sem alterar o layout do card.
- As pastas misturam tipos conforme a categoria cadastrada. Em pastas, `showType` identifica o tipo no card; os acessos legados por tipo mantêm seu filtro.
- Todos os tipos, incluindo Matriz RACI, apontam para leitura individual (`getManagementAssetHref`). A RACI reutiliza a leitura RichText existente, incluindo tabelas.
- A busca e o filtro são client-side sobre dados recebidos da página server-side.
- Na Biblioteca, as abas Todos e categorias precedem a busca. O filtro dropdown fica reservado às antigas rotas por tipo.
- `ManagementAssetDocumentView` renderiza a leitura com sumário por âncoras (títulos H2) e `RichTextView`, sem HTML livre.
- `ManagementAssetDocumentView` oferece Baixar MD abaixo do sumário lateral, com 24px de intervalo e `Button variant="secondary"` (cinza). Em larguras sem sumário lateral, o botão aparece acima do artigo. O link nativo `/ativos-de-gestao/download/<tipo>/<id>` exporta em Markdown (.md, UTF-8) a versão publicada acessível à sessão, para todos os tipos.
- `RichTextView` transforma o documento do editor (`RichTextDocument`) em elementos React com tokens do sistema. É server-compatible e também alimenta a prévia do admin.
- Na leitura e nas prévias de SOPs, parágrafos iniciados por `Informação:` (com ou sem o símbolo introdutório) usam fundo azul sutil, enquanto `Atenção:` usa fundo amarelo sutil. Ambos têm 20px de respiro e raio de 10px; outros tipos de ativo preservam a renderização textual padrão.
- `RichTextEditor` (client) usa Tiptap com vocabulário restrito: Título de seção (H2), Subtítulo (H3), parágrafo, negrito, itálico, link (http, https, mailto), listas, destaque e tabela simples sem mescla visual. Listas, destaques e células aceitam só parágrafos e listas; conteúdo colado fora disso é descartado. Não adicione marcas de cor, tamanho ou alinhamento.
- O JSON do editor é validado por `richTextDocumentSchema` no servidor. `tests/unit/fixtures/tiptap-editor-output.json` guarda uma saída real do editor; atualize o fixture se mudar extensões.
- O detalhe do ativo segue o frame `191:3421`: índice lateral de 220px, 40px de distância até o artigo de 768px, cabeçalho com categoria, metadados de líder responsável, versão, atualização e editor organizados em duas colunas e seções separadas por espaçamento, sem divisórias horizontais entre os títulos H2.
- Use apenas tokens do sistema e primitives existentes; não introduza cores próprias para categorias.
- O estado vazio inicial é diferente do estado sem resultados causado pelos filtros.

`ManagementAssetCategoryPage` resolve categorias principais e adicionais, filtra por categoria normalizada e conserva a autorização cliente. O breadcrumb do leitor volta à pasta da categoria, não à listagem por tipo. `Bibliotecas` não aparece na sidebar.

- Todas as tabelas visíveis usam o padrão das Dimensões de 06/10/2026 via `Table`: cabeçalho neutro de 44px com raio de 5px, padding horizontal de 16px, linhas de pelo menos 55px e divisórias de 0,5px entre linhas, sem borda externa nem fundo no hover. Conteúdo documental pode ampliar a altura; o editor preserva a indicação de células selecionadas.

Os cards das bibliotecas preservam `bg-sidebar` no claro e usam `dark:bg-card` no escuro, acompanhando as superfícies do sistema no Figma `272:2`.

- Hovers usam cores neutras, nunca azul: texto `foreground` e superfícies `action-neutral-hover` com texto `action-neutral-foreground`. O sumário documental também mantém o item ativo em `foreground`, branco no escuro e escuro no claro.

- Sumário lateral e Baixar MD alinhados à margem esquerda da página, sem recuo horizontal interno nem padding superior; sticky usa `top-8` (32px), acompanhando o recuo do conteúdo no scroll interno do shell.

- A foto do responsável é hidratada pela página de leitura a partir do diretório da organização acessível, com correspondência única pelo nome registrado no ativo. Homônimos, nomes ausentes e falhas de leitura preservam as iniciais. Na demo, a mesma regra usa setores locais.

- `last_edited_by_user_id` registra o ator autenticado ao criar/salvar rascunho de ativo. A leitura mostra `lastEditedBy` da versão publicada, resolvido pelo perfil da conta, em Editado por na barra de metadados. Histórico sem registro fica Não registrado; criador, especialista e publicador não são usados para inferir a última edição.

- Callouts documentais usam tokens `document-info` e `document-attention`, com foreground próprio. No escuro, azul profundo e âmbar profundo substituem fundos pastel; negrito e links herdam a cor do callout para preservar contraste.


- ManagementAssetCategoryTabs oferece menu de categoria ao dono cliente ao selecionar uma aba. Preferências compartilhadas por empresa no banco; admin lê a mesma ordem. A Biblioteca resolve organização e preferências, PUT revalida dono e organização. Falhas mantêm o estado anterior e exibem erro. LocalStorage não governa essa navegação. Criação e renomeação seguem o registro persistido descrito abaixo.

- Seletor de ícone usa catálogo completo da versão instalada lucide-react (1.14.0, 1952 entradas), em grade sem nomes visíveis; aria-label preserva identificação. Busca por nome Lucide e carregamento incremental automático de 120 itens ao se aproximar do fim da rolagem, sem botão Carregar mais. JSONs lucide-icon-catalog/names são gerados das exportações __iconNode de dist/esm/dynamicIconImports.mjs (licença ISC do Lucide); regenerar ao atualizar a dependência. Contrato valida nomes canônicos e preserva aliases dos 15 ícones legados.

- Categorias são reordenadas por arraste horizontal na aba, sem alça visual, com Pointer Events, limiar de 5px, prévia neutra, captura do ponteiro e salvamento compartilhado ao soltar. Cancelamento não salva. A aba aceita Alt + setas esquerda/direita para reordenar pelo teclado; clique sem movimento continua navegando. Menu não mostra mais Mover para cima/baixo. Falha restaura a ordem persistida.

- Seletor Lucide usa Popover Base UI não modal, com 320px, ancorado nos três pontos da categoria. Sem backdrop/blur ou bloqueio da página; busca com foco neutro visível e grade de oito colunas com rolagem interna. Posicionamento considera os limites da viewport, Escape e clique fora fecham.

- A reordenação é otimista: ao soltar, a ordem local assume imediatamente a nova posição enquanto o PUT salva. Eventos posteriores de liberação da captura não restauram a ordem antiga. Falha do servidor reverte para as preferências anteriores e mostra erro.


- O leitor oferece Editar ativo na topbar para cliente (dono). Reutiliza RichTextEditor para os quatro tipos, incluindo RACI. Título, resumo e conteúdo são publicados como nova versão ao salvar; cancelar com alterações pede confirmação. Falhas mantêm o texto no editor e beforeunload avisa sobre alterações. Não altera categoria, autor ou responsável.

- A Biblioteca oferece lista única usando `Table variant="operational" density="compact"`, compartilhada com a Lista das Esteiras. Ativo, tipo, categoria em Todos, autoria e atualização são apresentados na mesma tabela, incluindo PDFs/DOCX recebidos. As abas `TabsList variant="selector"` escolhem Todos ou uma categoria; a busca filtra os itens da aba. A tabela e as abas permitem rolagem horizontal em telas estreitas.

- Dono cliente com sessão definitiva pode selecionar ativos individuais ou todos os resultados textuais filtrados na lista. Arquivos recebidos continuam disponíveis para download. Seleção e campos de alteração são limpos ao mudar busca/categoria. A barra flutuante junto ao primeiro seletor marcado ou ao seletor geral oferece Manter tipo/categoria e Aplicar alterações. Categorias vêm de todas as categorias da Biblioteca, incluindo padrões vazios, nunca de lista livre. PATCH /api/management-assets/bulk persiste atomicamente; falha preserva seleção. Sucesso atualiza shell/lista e abre a pasta de destino quando há mudança de categoria, evitando página inexistente ao esvaziar uma categoria adicional. Sem edição para admin/superadmin/intents temporários. Limite de 1.000 ativos por lote.

- Checkboxes aparecem ao passar o ponteiro sobre a própria margem externa ou no foco por teclado; os marcados e o estado parcial permanecem visíveis. Em dispositivos de ponteiro coarse ficam visíveis para permitir toque. Selecionar todos fica apenas no cabeçalho da tabela, sem controle duplicado. Erros e prévia da categoria ficam dentro da barra flutuante.
- `AssetCheckbox` concentra esse comportamento de seleção e é compartilhado com a tabela administrativa de ativos.

- Seletores usam TableSelectionCheckbox no selectionGutter de 24px ou 32px à esquerda, fora da superfície da tabela: sem fundo de cabeçalho nem divisórias nessa coluna. Ativo começa no alinhamento normal da página, com cantos esquerdos do cabeçalho preservados. A margem acompanha a altura real de cada linha e fica dentro do mesmo scroll horizontal.

- A Biblioteca exibe + ao lado das abas para o dono. Popover não modal pede nome e cria categoria vazia persistida, abre sua pasta e conserva a chave estável. Menu da categoria oferece Renomear categoria e Excluir categoria. Rename preserva URL, posição e ícone; ativos de todos os estados recebem o novo nome na mesma transação. Falha mantém formulário/texto e mostra erro.

- Excluir categoria no menu abre popover com contagem server-side de todos os documentos, inclusive rascunhos/arquivados. Confirmar fica desabilitado até consultar a contagem e, havendo documentos, escolher outra pasta ou Criar nova categoria com nome válido. Transferência e exclusão são atômicas, sem apagar documentos. Falha preserva formulário e reconsulta contagem. Categoria vazia não exige destino. Sucesso abre destino ou raiz.

- As categorias aparecem como abas de texto na página Biblioteca, com Todos em primeiro lugar. As preferências antigas de ícone continuam armazenadas para compatibilidade.

- O + ao lado das abas abre um popover de criação de categoria ancorado ao botão. O botão de três pontos oferece ações da categoria ativa.

- Leitor (`rich-text-view.tsx`) e editor (`rich-text-editor.tsx`) usam os mesmos tokens de documento: `font-doc`/`font-doc-heading`, `text-doc-h2`, `text-doc-h3`, `text-doc-body` (16/28 no editor, 16/24 na leitura) em `muted-foreground`, `strong` em 700 e `text-doc-table`. Na leitura, os blocos têm intervalo de 12px, com 12px adicionais antes dos títulos H2 não iniciais. O cabeçalho documental usa `text-doc-title`. Os rótulos dos metadados usam Funnel Sans (`font-sans text-sm`), com duas linhas de informações e 24px de intervalo vertical. O líder responsável exibe avatar de 32px com iniciais quando a foto não está disponível. Ver `docs/tokens-de-tipografia.md`.

Apresentação isolada: os mesmos componentes são reutilizados em /demo via AppRuntimeProvider. Links e requisições usam useAppRuntime; o default mantém as URLs/fetch do produto. A fonte local recusa operações desconhecidas, sem encaminhar para serviços reais. Não inserir condições visuais específicas de demo nestes componentes.

C2: o leitor oferece Consultar agente como botão circular fixo no canto inferior direito durante a leitura, inclusive para admin da empresa. `AssetAssistantChat` abre a conversa em popover não modal na página e reutiliza `AiChatWorkspace`, com o título do ativo como contexto da pergunta. Na demo, `ManagementAssetEditableReader` recebe a configuração `cover` de `DemoAssets` e usa `AppPageHeader variant="cover"`, alinhando breadcrumb, título e resumo com a coluna documental (260px após a margem esquerda no desktop). A categoria aparece no breadcrumb e o artigo começa pelos metadados. Na aplicação autenticada, o leitor usa a mesma capa com categoria, breadcrumb e controles integrados. As consultas passam pelo AppRuntime com a autorização existente. Durante a edição, o chat fica indisponível.

Na sidebar Symbach, a seção Ativos de gestão oferece Biblioteca, Playbooks e Nomenclaturas como links diretos. Playbooks usa a listagem por tipo existente. Nomenclaturas usa a listagem compacta de ativos e arquivos da categoria homônima (identificada pelo nome normalizado), com estado vazio se a categoria ainda não existir. As categorias e o botão de criar ficam na página Biblioteca. A navegação do shell usa a altura disponível. Um degradê no fim da lista indica quando a pessoa pode rolar para ver mais itens.

## Nomenclaturas

NomenclatureEditor apresenta cinco seções horizontais independentes com resultados alinhados na coluna Nomes prontos à direita em desktop, edição de blocos em popover e ativação no canto superior direito de cada seção, inclusive durante a edição. As prévias são calculadas pelos blocos com valores fictícios, sem edição direta, e aparecem abaixo do compositor de cada tipo em telas estreitas. LocalNomenclature restringe a persistência ao navegador por conta e empresa. A página entrega o editor ao dono com sessão definitiva e organização primária. Para quem tem acesso ao editor, a biblioteca aparece abaixo do editor apenas quando contém ativos ou arquivos.

O editor de nomenclaturas salva alterações válidas automaticamente. A chave exibe o estado salvo e permite desativar a regra durante uma composição incompleta. Rascunhos inválidos permanecem editáveis durante a sessão e exibem a mensagem de validação.

## Squads

SquadsPage consulta o Slack da empresa no servidor. SharedSquads salva por empresa com revisão e escopo da sessão. A cópia local antiga só é importada por escolha do dono antes da primeira gravação. SquadBoard recebe diretório e quadro controlado, ocupa toda a área disponível e oferece paleta flutuante, posicionamento livre, câmera e histórico local. Arrastar a tribo desloca as squads vinculadas. Chapter e Guilda abrem a seleção de participantes e são editáveis pelo topo. A tribo usa fundo opaco para ocultar a grade. SquadOverlay desenha contornos sem preenchimento, fixos sobre as linhas das pessoas, com base no cabeçalho de 68 px e nas linhas de 52 px. Guildas atravessam tribos. O charter é texto livre.

## Mapa de processos

ProcessMapper edita etapas ordenadas e exibe a avaliação por critérios. SavedProcesses usa persistência individual no servidor. Não há execução de IA.

ProcessTable lista os mapas com Table operational e contagens de assessStage. A linha inteira abre o mapa pelo ID, inclusive via teclado no botão de nome. ProcessWorkspace lê ?processo pelo useSearchParams dentro de Suspense. O detalhe tem breadcrumb, nome e descrição editáveis e abre em ProcessDiagnosis. A exclusão volta à lista. Nova entrevista usa regras locais e preserva a transcrição para conferência. As projeções incluem revisão e ficam parciais quando faltam dados.

ProcessFlow desenha as raias por responsável, decisões por review e retornos para a mesma etapa. O destaque do Cursor deriva de assessStage e a sugestão é apenas texto local. Fluxograma e Etapas usam o mesmo editor.

LocalNomenclature conserva o rascunho local e, na ausência dele, lê naming de pipelines. Aplicar regras à empresa publica o conjunto pelo PUT de names. O editor da demonstração permanece isolado.

## Processos autenticados

Em ProcessWorkspace, cada abertura ou fechamento de editor invalida a leitura anterior da Memória e libera o formulário. Apenas a seleção vigente pode alterar texto, origem, erro ou carregamento da entrevista. Preserve esse comportamento no cancelamento pelo botão e por Escape.

SavedProcesses usa GET/POST /api/operations/processes e process-workspace com a RPC process_workspace (20261223200000). Restrito ao dono por empresa e usuário. Preserve a origem da fala, a confirmação humana, a revisão otimista e o histórico individual. Testes process-workspace usam dados fictícios. Ver mintlify/implementacao-mapa-de-processos.mdx.

## Intervenções editoriais

Processos compartilha somente a proposta e a referência autorizadas com os IDs de empresa e diagnóstico. GET/POST /api/admin/methods/drafts exigem superadmin. A RPC editorial_generation gera um ativo por intervenção com modelo publicado, registra esforço e arquiva rejeições. Preserve a publicação individual no editor. Ver mintlify/api-metodologia.mdx.

O leitor habilita Editar ativo após a hidratação. Ao abrir a edição, mantenha a versão-base do documento para comparar alterações, inicializar o editor e enviar expectedVersionId mesmo após router.refresh. Em conflito, mantenha o formulário aberto com o texto local. A barra de lote recebe a referência do primeiro seletor marcado ou do seletor geral. Se a busca mudar, descarte a seleção.

Excluir categoria aguarda uma contagem inteira não negativa, incluindo anexos privados da Biblioteca. Em erro, mantenha a confirmação bloqueada e apresente Tentar novamente sem indicador de consulta em andamento.

ProcessMapper recebe orientações de origem em memory.guidance. ProcessReference compartilha as perguntas, medições e histórico entre SavedProcesses e a apresentação. Mantenha os pedidos HTTP no adaptador autenticado. Em modo local, a autorização segue para authorizeDemoIntervention na demo e exige medição salva.
