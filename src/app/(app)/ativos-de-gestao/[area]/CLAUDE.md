# Ativos de gestão por categoria

Gestão de pessoas, Governança, Cultura e Comunicação são as categorias principais. Esta rota resolve seus atalhos e delega a ManagementAssetCategoryPage. Categorias adicionais usam categorias/[categoria]. O slug `nomenclaturas` abre a listagem independente da categoria Nomenclaturas pelo nome normalizado, exibindo estado vazio se ainda não existir. Outros slugs retornam 404. area-governanca distingue a pasta da rota antiga por tipo.

Todos os tipos são filtrados por categoria cadastrada, normalizada sem acentos, com espaços e caixa uniformizados. O tipo não determina a categoria. Superadmin redireciona para Operação; os dados publicados continuam limitados às organizações da sessão. Sem migração ou mudança editorial.

## Squads

O slug squads delega a SquadsPage. Exige dono com sessão definitiva e empresa primária antes de consultar o diretório.

## Mapa de processos

O slug processos verifica dono, sessão definitiva e empresa primária no servidor antes de abrir SavedProcesses.

## Processos autenticados

SavedProcesses usa GET/POST /api/operations/processes e process-workspace com a RPC process_workspace (20261223200000). Restrito ao dono por empresa e usuário. Preserve a origem da fala, a confirmação humana, a revisão otimista e o histórico individual. Testes process-workspace usam dados fictícios. Ver mintlify/implementacao-mapa-de-processos.mdx.
