# `src/lib` — Contratos, dados, Supabase e utilidades

Antes de editar, releia o **AGENTS.md** da raiz e este documento.

## Propósito

`src/lib` concentra a fronteira de dados do app. O core de Maturidade usa Supabase para leituras, mutações, compartilhamento e relatórios; superadmin, aquisição e estrutura organizacional também usam Supabase via Route Handlers server-side. Configurações lê dados empresariais, setores e lideranças no servidor, e o perfil persiste nome e avatar no Supabase. Autenticação principal usa Auth.js/NextAuth com Google OAuth, Credentials de campanha e regra corporativa em `auth/`.

## Estrutura

```
src/lib/
├── agent/                  ← agente de consulta: busca, provedores de IA e auditoria
├── auth/                   ← Google OAuth, sessão e fallback mockado
├── contracts/              ← schemas Zod, tipos e mappers de dados
├── data/                   ← data-sources, regras de domínio e agregações Maturidade
├── email/                  ← templates e envio transacional server-side
├── integrations/           ← adaptadores externos (Slack)
├── supabase/               ← clients server-side Supabase
├── pdf/                    ← documentos PDF renderizados a partir da camada data
├── mock-data.ts            ← seed temporário e bruto dos dados mockados
├── profile-storage.ts      ← leitura dos overrides legados para migração por salvamento explícito
├── types.ts                ← reexports dos tipos públicos de contracts/
└── utils.ts                ← cn() (clsx + tailwind-merge)
```

## Contratos

- `src/lib/contracts/` é a fonte canônica dos contratos de dados.
- Use Zod para validar shapes em runtime e inferir tipos TypeScript.
- `Db*` representa o formato futuro Supabase, com campos `snake_case`.
- DTOs e modelos usados pela UI ficam em `camelCase`.
- Conversões de `Db*` para UI devem passar por `src/lib/contracts/mappers.ts`.
- Datas de evento usam datetime ISO com offset: `createdAt`, `updatedAt`, `activatedAt`, `closedAt`.
- Datas de prazo usam date ISO: `deadline` no formato `YYYY-MM-DD`.
- IDs continuam como `string` na UI, mas o core de Maturidade já recebe UUIDs do Supabase.

Contratos principais:
- `ManagementAsset`, `ManagementAssetDocument`, `AdminManagementAssetDetail`, `CreateManagementAssetInput`, `UpdateManagementAssetInput`, `RichTextDocument`, `AssetQuestionAnswer`, `AssetQuestionCitation`.
- `AdminModule`, `AcquisitionCampaign`, `AcquisitionFormField`, `Lead`, `LeadCompany`.
- `AuthUser`, `AuthSession`, `SignInInput`, `SignUpInput`, `ResetPasswordInput`.
- `Diagnostic`, `DiagnosticListItem`, `DiagnosticDetail`.
- `DiagnosticActionPlan`, `DiagnosticActionPoint`.
- `DiagnosticTemplate`, `Dimension`, `LikertScalePoint`, `RespondentGroupMeta`.
- `DiagnosticShareLink`, `DiagnosticShareWorkspace`.
- `DiagnosticResponseWorkspace`, `DiagnosticResponseDimension`, `DiagnosticResponseQuestion`.
- `Respondent`, `ResponseSession`, `LikertAnswer`, `SubmitLikertResponseInput`.
- `DashboardSummary`, `DimensionInsightSummary`, `DimensionQuestionResult`.
- `DiagnosticReport`, `DiagnosticReportDimension`, `DiagnosticReportQuestion`.
- `DiagnosticActionPlan`, `DiagnosticActionPlanDimension`, `DiagnosticActionPoint`.
- `UserProfile`, `ProfileSettingsData`.
- `OrganizationSector`, `OrganizationLeader`, `CreateOrganizationSectorInput`.
- Inputs de escrita: `CreateDiagnosticInput`, `UpdateDiagnosticDraftInput`, `ActivateDiagnosticInput`, `CloseDiagnosticInput`, `DeleteDiagnosticInput`, `UpdateProfileInput`, `UpdateProfileCommercialInput`, `ChangePasswordInput`, `UpdateOrganizationInput`.
- Inputs de aquisição: `AcquisitionSubmissionInput`.
- Inputs de autenticação: `SignInInput`, `SignUpInput`, `ResetPasswordInput`.

## Data-source e Supabase

- Páginas e componentes devem importar dados de `src/lib/data/omdx-data-source.ts`.
- Não importe arrays de `mock-data.ts` em componentes ou páginas.
- `mock-data.ts` permanece apenas como fallback de desenvolvimento para superfícies ainda parcialmente migradas, como perfil e superadmin. Não use em Maturidade core.
- `omdx-overview-analytics.ts` deriva DTOs executivos de relatórios Maturidade montados a partir de respostas reais. Percentuais de distribuição Likert ainda são inferidos para visualização executiva a partir de score, gap e dispersão.
- `calculateLatestVsPreviousComparison()` ordena séries por `createdAt` e compara o valor mais recente à média dos anteriores; com menos de dois pontos ou média anterior zero, retorna `null`.
- `DimensionInsightTrendPoint` inclui `gap`, calculado por diagnóstico a partir da diferença entre a maior e a menor média de camada da dimensão; o campo fica `null` quando não há camadas suficientes para comparação.
- `sops-data-source.ts` permanece apenas como legado inativo da antiga experiência de Ativos de gestão. A funcionalidade não aparece no catálogo de módulos nem na sidebar; não conectar persistência real ou reativar rotas sem nova decisão explícita.
- `management-assets-data-source.ts` lê do Supabase a versão publicada vigente dos ativos das organizações da sessão; `management-assets-admin-data-source.ts` concentra o fluxo editorial da operação Directscal. Não reutilize `sops-data-source.ts`, que continua reservado ao protótipo legado.
- O conteúdo dos ativos é o documento do editor (`RichTextDocument`, contrato em `contracts/rich-text.ts`), restrito a títulos H2/H3, parágrafos, listas, destaque, links seguros e tabelas simples. Versões antigas em blocos por seção são convertidas na leitura por `parseStoredAssetContent()`.
- Leituras Maturidade Supabase ficam em `omdx-data-source.ts`; helpers puros compartilhados com Client Components ficam em `omdx-domain.ts`.
- Cálculos agregados e helpers de domínio devem ficar em `data/` ou em funções puras de contrato, não em componentes.
- Planos de ação PDF devem consumir DTOs consolidados daqui, como `getDiagnosticActionPlan()`, sem gerar regra dentro do documento PDF.
- `profile-storage.ts` mantém compatibilidade com dados locais antigos. Nenhuma edição nova usa localStorage; dados legados não preenchem o formulário nem são transferidos automaticamente ao banco. `person-profiles-data-source.ts` resolve account_profiles e specialists no servidor.
- O módulo Pessoas foi removido das rotas autenticadas, componentes, contratos e catálogo de módulos. O cadastro operacional público permanece em `operational-onboarding-data-source.ts`.
- `supabase/` concentra clients server-side; `SUPABASE_SERVICE_ROLE_KEY` nunca deve chegar ao client.
- `auth/` concentra Auth.js/NextAuth, regra de domínio/e-mail corporativo, validação de membership pré-existente no Supabase, JWT para RLS e fallback mockado. O cookie `directscal_session` sustenta o login demo por e-mail/senha apenas em desenvolvimento.
- `admin-data-source.ts` concentra helpers puros do superadmin; `acquisition-data-source.ts` fala com Supabase no servidor para campanhas, leads, empresas, intents OAuth e credenciais.
- `profile-data-source.ts` resolve organização e lead do usuário autenticado no servidor, fornece identidade pessoal para `/perfil`, transforma `field_values` em dados cadastrais e comerciais para `/configuracoes` e atualiza somente os campos comerciais autorizados, sempre filtrando pelo usuário da sessão.
- `organization-structure-data-source.ts` lê setores/lideranças, cria o vínculo e o convite em transação e controla entrega/reenvio. O token bruto não é persistido.
- `email/leadership-invitation-email.ts` envia o convite via Resend com HTML, texto puro e idempotência por convite; exige `RESEND_API_KEY` e `RESEND_FROM_EMAIL` no servidor.

## `mock-data.ts`

Mantém dados fictícios determinísticos para validar a interface:
- organizações;
- perfil mockado;
- dimensões;
- templates;
- diagnósticos;
- registros de insights por dimensão;
- KPIs agregados temporários.
- módulos ativos e seeds iniciais ainda usados como fallback/estado inicial do superadmin. `Ativos de gestão` não deve voltar para `adminModules` sem nova decisão explícita.

Os mocks devem continuar realistas, em pt-BR, sem dados pessoais reais e sem `Math.random()`.

## `utils.ts`

`cn(...inputs)` combina clsx + tailwind-merge, estendido com os tokens tipográficos de `globals.css` (`text-ui-*`, `text-doc-*`, `font-label`…) para não confundi-los com cor ou peso. Ao criar token tipográfico, registre-o em `utils.ts`.

## Anti-padrões

- Importar `mock-data.ts` em página ou componente.
- Duplicar mappers de `Db*` dentro de UI.
- Criar campos opcionais por conveniência sem refletir o contrato real.
- Criar Supabase client em Client Component ou expor service role.
- Misturar validação de formulário com contrato de transporte quando o dado ainda não sai do client.

## Iniciativas

`initiatives/storage.ts` contém o contrato Zod e o hook client-only das iniciativas da interface Symbach. Persistência local versionada por usuário/empresa, sem nova API ou tabela. Ver `initiatives/CLAUDE.md`.

- `asset-navigation-icons.ts` mantém `lucideIconNames` completo para os contratos. `boardIconNames` exclui os lápis soltos e seus aliases do seletor. `copywritingIcon` define `text-initial` para a navegação e a leitura visual de preferências antigas. JSONs lucide-icon-catalog/names são gerados das exportações __iconNode de dist/esm/dynamicIconImports.mjs (licença ISC do Lucide); regenerar ao atualizar a dependência. Contrato valida nomes canônicos e preserva aliases dos 15 ícones legados.

- Novas seleções persistem como `lucide:<nome>` para distinguir nomes canônicos de aliases legados (ex.: book legado era book-open; lucide:book seleciona o livro fechado).

## Caixa da DSC

`finance/` isola regras de importação, conciliação, planejamento e armazenamento local do caixa administrativo. O cálculo usa centavos inteiros e só propaga saldo realizado pelos dias com cobertura contínua. Ver `finance/CLAUDE.md`.

ad-performance.ts calcula indicadores de mídia em unidades monetárias e formata com pt-BR. Receita ausente difere de zero.

ad-performance.ts aceita também métricas opcionais do JSON de consulta local. Ausência de receita continua diferente de zero.

`project-plan.ts` ordena as tarefas abertas autorizadas por dependências, sinaliza ciclos e preserva previsões separadas do prazo. Sem estimativa para alguma etapa, não apresente uma data agregada.

`project-today.ts` compõe os indicadores e fontes do mesmo recorte por ID. Separe fase, estado do combinado, contagem de tarefas e previsão. Atraso usa data e hora no fuso da empresa.

`project-team.ts` separa ordenação e filtros pessoais da busca normalizada no conjunto autorizado. Use o relógio da resposta e o fuso da empresa.

`taskLink` exige apenas os IDs da esteira e da tarefa. Busca, Hoje e sino usam o mesmo destino local. O sino acrescenta o comentário autorizado quando disponível.

`project-reports.ts` calcula métricas da própria pessoa a partir das fontes ainda visíveis. O resumo textual é exercitado no simulador de DM. Não publique em canais ou informes gerenciais.

`project-activity.ts` mantém o vocabulário comum de justificativas de atividade para a pessoa e o suporte.
