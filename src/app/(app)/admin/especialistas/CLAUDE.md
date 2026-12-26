# `/admin/especialistas` — Especialistas Directscal

Lista e cadastro de profissionais internos que podem receber empresas e preparar relatórios e action points.

A lista mostra um único título, `Especialistas` (ou `Especialistas arquivados` ao alternar), seguido do controle de arquivados e da tabela. Não repetir a finalidade da área em subtítulo ou em uma seção `Equipe de análise`.

## Convenções locais

- Especialista é um papel interno e não deve receber o papel técnico `superadmin`.
- Cadastro usa drawer lateral e mantém a pessoa ativa por padrão.
- A tabela comunica capacidade por empresas e entregas em andamento.
- O status ativo/inativo é controlado diretamente por switch na tabela; desativar bloqueia novas atribuições sem remover as entregas atuais.
- O menu contextual permite arquivar, restaurar e excluir. Exclusão exige confirmação explícita.
- O nome do especialista e a ação `Editar perfil` abrem um drawer compacto com foto, dados profissionais e capacidade atual.
- A foto aceita JPG, PNG ou WebP de até 5 MB, pode ser removida e aparece imediatamente no avatar da tabela após salvar.
- Inclusões, nome, foto, status e arquivamento persistem em specialists. Exclusão é lógica, preservando autoria histórica. APIs exigem superadmin global. O foco e uma atualização a cada minuto recarregam os dados compartilhados.

A página aguarda connection() e revalida a sessão definitiva de superadmin antes de getSpecialists. A consulta ao diretório depende de uma requisição autorizada e não deve ocorrer durante o build. Não substituir por dados fictícios em caso de indisponibilidade.
