# `src/components/profile` — Perfil do usuário

Componentes da página `/perfil`, usados para configurar os dados pessoais da conta autenticada.

`admin-profile-settings.tsx` atende `/admin/perfil`: edita apenas nome e foto da sessão do superadmin, com o mesmo recorte circular e `PUT /api/profile`. Não solicita dados empresariais nem oferece troca de senha do cliente.

Na demo isolada, o mesmo componente recebe `saveProfile` e guarda nome/foto fictícios apenas no estado local reiniciável. Sem callback, a gravação operacional continua na API.

## Propósito

- Persistir nome e avatar via PUT /api/profile, com identidade derivada da sessão.
- Exibir nome e e-mail iniciados a partir da sessão autenticada.
- Permitir edição compartilhada do nome e da foto de perfil.
- Exibir o e-mail em estado desabilitado, sem texto auxiliar abaixo do campo.
- Permitir edição de `Posição na empresa` junto de nome e e-mail, embora sua persistência continue no lead de aquisição.
- Trocar senha existente pela API autenticada, quando habilitada pelo servidor.
- Usar um único botão `Salvar alterações` no cabeçalho, via `AppTopbarActionsPortal`: nome e avatar são enviados ao banco, enquanto a posição alterada é enviada por `PATCH /api/profile`.
- Manter todas as informações do perfil dentro de um único box; seções internas usam divisórias, não cards separados.
- Não exibir um cabeçalho interno `Informações de perfil` nem o título `Dados pessoais`; o card começa diretamente pelo bloco da foto.
- Não renderizar dados cadastrais ou comerciais da empresa; eles pertencem a `src/components/settings/` e `/configuracoes`.

## Convenções

- Componentes desta pasta podem ser client components quando controlarem formulários.
- Não buscar sessão, Supabase ou persistência de backend dentro dos componentes de perfil; a página injeta os dados iniciais.
- A autenticação mockada vive em `src/lib/auth` e `/api/auth/*`.
- Usar primitives de `src/components/ui/`.
- Validações devem ser simples e visíveis no próprio formulário.
- Upload de foto aceita JPG, PNG ou WebP de até 15 MB. Após a seleção, `ProfileImageField` reúne a prévia e o botão Enviar foto nas duas páginas de perfil e também na página Empresa. `AvatarCropDialog` abre uma modal circular para fotos ou quadrada para logos, com reposicionamento por arraste e zoom; a confirmação pede WebP de 512 × 512 px ao canvas e aceita PNG quando o navegador não codifica WebP. Valide a data URL com companyLogoSchema, que exige imagem local e respeita o mesmo limite de 1.000.000 de caracteres do avatar. Se não couber, reduza o recorte para PNG de 416 × 416 px preservando a transparência. Só aplique após validação. O avatar pessoal é circular; o logo empresarial usa enquadramento quadrado e começa com a imagem inteira visível. A persistência ocorre em `Salvar alterações`.
- Falhas de leitura, formato, tamanho e cota do navegador devem permanecer visíveis no formulário; não limpe o draft quando a persistência falhar.
- Nome e foto iniciais vêm exclusivamente da identidade resolvida no servidor, inclusive antes da primeira gravação em account_profiles. Dados locais legados nunca preenchem o formulário nem são transferidos automaticamente ao banco. Edições deliberadas ficam no draft até salvar.
- Logout preserva nome e avatar no banco. Um novo login Google não substitui as escolhas do perfil.
- Campos de senha são opcionais. Só valide senha quando algum campo de senha estiver preenchido.
- Durante o salvamento, bloquear o CTA do cabeçalho e exibir `Salvando`; erros da API permanecem visíveis no final do formulário.

A09: SlackIdentitySection é seção interna do box do perfil. Dados iniciais vêm do servidor; geração de código, consulta de confirmação e desvinculação própria usam API sem campos de empresa/pessoa. Código fica apenas em memória da tela, com instrução de envio em DM pelo próprio usuário, validade de dez minutos e limite de geração. Desvinculação tem confirmação explícita e preserva conversas. Sem envio automático, localStorage ou token do bot no cliente.


A14: troca de senha é real somente quando passwordEnabled vem do servidor. Google-only não vê campos simulados. Senha atual obrigatória; novo valor/confirmacão 12–128. Perfil salvo e falha de senha são explicitamente separados; sucesso de senha encerra sessão. Nenhuma senha em armazenamento local.

Apresentação isolada: os mesmos componentes são reutilizados em /demo via AppRuntimeProvider. Links e requisições usam useAppRuntime; o default mantém as URLs/fetch do produto. A fonte local recusa operações desconhecidas, sem encaminhar para serviços reais. Não inserir condições visuais específicas de demo nestes componentes.

Após o PUT de perfil, mantenha o nome normalizado e a foto confirmados até que os dados recebidos do servidor coincidam. Uma nova edição cancela essa espera. Bloqueie os campos durante a gravação. Se a troca de senha falhar depois do PUT, atualize a sessão exibida sem apagar os campos de senha.

Envie o escopo pessoal em PUT e o da empresa em PATCH. Em caso de recusa mantenha a edição para conferência, sem nova tentativa automática. No superadmin use os dados recebidos até a primeira edição de cada campo. Ao confirmar no estado local da demo descarte o rascunho para acompanhar o perfil restaurado. Na área global confirme personalProfileSavedSchema antes de mostrar sucesso. Uma resposta 200 sem confirmação preserva a edição para conferência.

No painel autenticado, ProfileSettings e AdminProfileSettings validam personalProfileSavedSchema antes de mostrar sucesso ou atualizar o menu. Uma resposta 200 sem confirmação preserva a edição para conferência. ProfileConfirmationProvider guarda somente em memória o nome e a foto confirmados para a conta e o papel do formulário. A confirmação vale enquanto a identidade inicial do layout não mudar. Mantenha router.refresh para conciliar a sessão. A demo continua sob o adaptador local, sem o provider autenticado.

`project-reports.tsx` lê o próprio escopo no piloto e revalida na retomada da aba. Selecione um relatório por UUID na URL. Falha, falta de dados, acesso recusado e ausência de apuração têm mensagens distintas. Preserve os links apenas para as tarefas ainda permitidas.

Relatórios pessoais exibem o título da tarefa sem link para Esteiras.
