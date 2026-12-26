# Migração da documentação para o Mintlify

## Estado da migração em 18/12/2026

O Mintlify é a fonte oficial de documentação por decisão do usuário. A importação local recuperou 172 páginas da central OMDx, da base Documentos (cinco fontes de dados) e de referências relacionadas. O índice navegável e a relação das 17 referências de tarefas indisponíveis ficam em `mintlify/acervo-notion/index.mdx`. A revisão de vigência e a publicação em ambiente privado permanecem pendentes.

## Decisão proposta originalmente

Usar Docs as Code com a documentação oficial em Markdown ou MDX versionada no Git e publicada pelo Mintlify. O GitHub confirma que `workdonsant-star/app_directscal` é público. O piloto permanece local em `mintlify/` até a definição de um repositório privado para a documentação. A proposta é usar `cloudscal-docs` como repositório dedicado e vincular os pull requests de implementação aos pull requests de documentação que contêm os critérios de aceite.

O piloto é interno e usa o nome CloudScal, estabelecido no `AGENTS.md` do repositório. O kickoff do Notion usa Simbach e o estudo da demo usa Symbach. Confirme o nome editorial antes de configurar o domínio e publicar.

O portal tem duas abas. Produto concentra comportamento, uso, permissões e critérios de aceite. Engenharia tem mapa técnico e fluxos de implementação ligados às páginas funcionais. Em ambas, o menu de página oferece abrir ou copiar Markdown. No portal publicado, leitores autenticados podem usar os endereços `.md` como fonte para agentes.

## Inventário inicial

| Fonte atual | Tratamento | Destino |
| --- | --- | --- |
| [Central OMDx](https://app.notion.com/p/e81026c1ddec826eb05e816bd49edc2e) e [Manual do Produto](https://app.notion.com/p/936026c1ddec83a78ab201c05ebaabfd) | Preservar a organização por público e migrar guias em ordem de uso | Comece aqui e Guia de uso. Piloto com a página Conduzir uma pesquisa |
| [Maturidade e Diagnósticos](https://app.notion.com/p/fd3026c1ddec827eaa8501a3af20ec55) e `src/app/(app)/omdx/diagnosticos/CLAUDE.md` | Consolidar regras e conferir o comportamento no código | Pesquisas de maturidade no piloto |
| [Produto e Regras de Negócio](https://app.notion.com/p/4dd026c1ddec83de8e2201f84d202868) e `docs/ativos-de-gestao-e-agente-de-consulta.md` | Documentar a consulta existente e os demais fluxos conforme a implementação | Agente de consulta no piloto. Pessoas e glossário ainda a revisar |
| [Ativos de Gestão](https://app.notion.com/p/e2a026c1ddec82c6a0ba012a3a4cc456), [Resultados, Relatórios e Action Points](https://app.notion.com/p/fdd026c1ddec82b9b007811c9df82938) e [Configurações, Permissões e Auditoria](https://app.notion.com/p/b00026c1ddec828a9f7c013f932c5749) | Consolidar as regras e aferir as entradas atuais pelo código | Ativos de gestão, Relatórios, Rotinas e Acesso no piloto |
| [Engenharia e Implementação](https://app.notion.com/p/074026c1ddec83169ee9019fc5373dcf) | Publicar o mapa de responsabilidades. Revisar dados, segurança, contratos, ambientes e runbooks com engenharia | Mapa técnico no piloto. Referências detalhadas a revisar |
| [Diretrizes do agente](https://app.notion.com/p/9a8026c1ddec823bb5608199019d7e03), [Kickoff Simbach](https://app.notion.com/p/438026c1ddec810cbd00e791041fcf0f) e [Economia da Operação](https://app.notion.com/p/438026c1ddec81098bcee55aea1b0ba5) | Conferir com Produto o escopo aprovado, os critérios ainda em aberto e o estado de cada capacidade | Especificações versionadas após revisão. Protótipos e capacidades planejadas recebem estado explícito |
| [Histórico e Decisões](https://app.notion.com/p/fce026c1ddec83b0b20581176aed91c5), [Referências](https://app.notion.com/p/4d0026c1ddec82fba59381cb3381dc1b) e [roteiro de decisões e testes](https://app.notion.com/p/3ff026c1ddec81a6a518c487d3f651f6) | Preservar evidências e decisões substituídas. Migrar decisões de arquitetura vigentes e vincular metodologia e testes à fonte original | Histórico, decisões e referências após revisão |

O inventário cobre os índices e as páginas-chave consultados. Registre cada página filha com URL original, destino, público, responsável e estado de migração antes de encerrar o lote.

Para Relatórios, a página vigente segue a listagem de PDFs enviados à empresa. O manual anterior também descreve a publicação editorial do diagnóstico. Esse fluxo tem rotas próprias e fica fora da listagem atual.

## Modelo de especificação

Use um título pesquisável, descrição, estado e objetivo. Registre atores e permissões, entradas e gatilhos, regras e exceções, saídas, dependências e critérios de aceite verificáveis. Anote as fontes e decisões que sustentam as regras. Declare o ambiente e a evidência quando marcar uma capacidade como validada.

## Passagem da fonte oficial para o Git

1. Conferir cada página com Produto e Engenharia. A especificação aprovada define o comportamento esperado. A implementação e os testes descrevem o comportamento entregue. Registrar divergências no pull request.
2. Validar navegação e links, confirmar acesso privado e publicar o lote aprovado. Conferir com uma conta autorizada e em uma sessão deslogada.
3. Preservar a URL de origem das páginas importadas para rastreabilidade. Novos ajustes das regras entram pelo Git e são documentados no Mintlify.
4. Seguir a regra de manutenção atualizada no `AGENTS.md`. Cada mudança de comportamento passa a ter revisão coordenada entre código e documentação.

## Configuração e publicação do piloto

1. Rodar os comandos abaixo com o CLI oficial disponível. A prévia local permite revisar navegação, pesquisa e páginas nos dois temas.

   ```sh
   cd mintlify
   npx mint validate
   npx mint broken-links
   npx mint dev
   ```

2. No painel Mintlify, preparar o projeto com visibilidade privada e autenticação para a equipe. Conferir a configuração antes de sincronizar conteúdo interno. Usar prévia local para revisão enquanto a autenticação de previews remotos estiver indisponível.
3. Após definir a origem privada, colocar o conteúdo de `mintlify/` na raiz do repositório de documentação. Em Git Settings, autorizar o GitHub App somente para esse repositório e selecionar a branch estável de publicação.
4. Conferir o portal publicado, incluindo página inicial, busca, links, acesso deslogado e acesso com a conta da equipe. Depois desse teste, conferir os vínculos de origem registrados no portal.

Referências do fornecedor — [subdiretório no mesmo repositório](https://www.mintlify.com/library/mintlify-multiple-repos-monorepo), [autenticação](https://www.mintlify.com/library/mintlify-private-docs) e [publicação e previews](https://www.mintlify.com/library/mintlify-ci-cd-preview-deployments).
