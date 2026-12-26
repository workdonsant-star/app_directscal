# `src/app/(app)/ativos-de-gestao` — Bibliotecas de ativos

Antes de editar, releia o **AGENTS.md**, `src/app/CLAUDE.md`, `src/components/CLAUDE.md` e `src/lib/CLAUDE.md`.

## Propósito

Rotas autenticadas das bibliotecas de SOPs, Playbooks, Governança e Matriz RACI publicadas para a empresa do cliente.

## Convenções locais

- Os detalhes oferecem Baixar MD abaixo do sumário lateral (acima do artigo em larguras sem sumário). `/download/[type]/[id]` gera o arquivo no servidor com autorização explícita e as mesmas regras de leitura publicada da biblioteca. Ver `download/CLAUDE.md`.

- `/ativos-de-gestao` mostra todos os ativos e arquivos numa lista operacional compacta, com abas Todos e categorias na ordem da empresa. A raiz e as listagens usam `AppPageHeader` com título, descrição breve e capa compartilhada. A leitura integra o breadcrumb e as ações à capa.
- A contagem e a leitura incluem arquivos PDF/DOCX enviados pelo superadmin. Downloads usam `/api/customer-documents/[id]` com autorização por organização e bucket privado.
- As quatro bibliotecas usam `ManagementAssetsPage` e recebem dados de `management-assets-data-source.ts`.
- SOPs, Playbooks, Governança e Matriz RACI possuem leitura individual em `/ativos-de-gestao/<tipo>/[id]`, todas via `ManagementAssetReaderPage`. Matriz RACI usa o documento RichText publicado, incluindo tabelas.
- Todos os tipos são agrupados pela categoria cadastrada. Ativos sem classificação aparecem em Sem categoria.
- `/ativos-de-gestao/matriz-de-papeis` é legado e redireciona para `/ativos-de-gestao/matriz-raci`.
- Não usar `module_management_assets` para gating novo nesta fase.
- Os dados vêm do Supabase: somente a versão publicada vigente de ativos não arquivados das organizações da sessão. Somente o dono com sessão definitiva pode publicar atualizações e alterar tipo e categoria em lote. Admins da empresa consultam e baixam a versão publicada.

A seção Ativos de gestão na sidebar oferece os links Biblioteca, Playbooks e Nomenclaturas. As abas da Biblioteca incluem categorias principais, personalizadas, vazias e outras dos dados publicados. Playbooks reutiliza a rota por tipo; Nomenclaturas tem rota própria `/ativos-de-gestao/nomenclaturas` e consulta a categoria homônima, inclusive quando vazia ou ainda não criada. As demais rotas por tipo continuam disponíveis por URL. Categorias adicionais usam `/categorias/[categoria]`.

- Raiz, páginas de categoria e breadcrumb usam getPublishedManagementAssetFolders, que inclui categorias vazias persistidas e títulos personalizados. Chaves estáveis conservam URLs depois de renomear; filtros usam o título vigente.

## Squads

Squads é um quadro persistido por empresa no servidor e restrito aos donos.
