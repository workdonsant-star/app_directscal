# Distribuição isolada da demo

`prepare.mjs` monta em diretório novo um aplicativo Next contendo somente `/demo`, com redirect da raiz. Copia dependências transitivas de imports, tokens e assets explícitos. Recusa módulos de autenticação, banco, IA e integrações. Não copia `.env`, `.vercel`, `.git`, outras rotas ou fixtures operacionais. Usa dependências do lockfile existente; não inclui servidor original.

O teste unitário da demo passa pelo mesmo resolvedor de imports das rotas, para que o pacote isolado inclua as dependências usadas apenas na validação.

Uso: `node scripts/demo/prepare.mjs /private/tmp/directscal-demo-<id>`. O destino deve ser novo. Instalar com `npm ci`, validar/buildar e publicar esse diretório em projeto dedicado sem variáveis operacionais. O script preserva o SHA de origem em `demo-manifest.json`; mudanças não commitadas devem ser registradas no resultado da entrega.

O pacote para demo_directscal usa assetPrefix /demo-static, com logos, ícones e avatares também nesse namespace para não colidir com o app. Gera .gitignore, AGENTS.md, documentação local, scripts verificáveis e testes sem credenciais. O projeto principal recebe somente regras externas de /demo e /demo-static na Vercel; não precisa publicar código operacional para essa montagem.

`prepare.mjs` copia `public/demo/avatars/` e reescreve as referências locais para `/demo-static/demo/avatars/`, preservando o recorte definido no CSS da demo.

As telas públicas fictícias reutilizam `AuthPageShell`; por isso o pacote também copia as imagens, logos e vídeo de `public/auth/` e os assets `auth-*` para `/demo-static`. A exceção de import para `admin-data-source.ts` é restrita a esse módulo puro de transformação e seeds; as fontes server-side de aquisição continuam proibidas.


O pacote inclui `src/lib/pdf/assets` e o tracing explícito da rota de relatório, para que fontes e capa também estejam disponíveis no download em produção.

Os SVGs Symbach são copiados para `/demo-static/symbach/`. O CSS compartilhado do shell é incluído pelos imports de `AppShell`.

`standaloneModules` substitui local-services.ts e use-demo-followup.ts antes de resolver imports. O pacote não habilita Meta local, gravação ou consulta de recibos de teste, mesmo com variáveis herdadas em desenvolvimento. Mantenha as substituições alinhadas aos arquivos de origem. Rode `npx vitest run tests/unit/demo-distribution.test.ts` após qualquer mudança de caminho.
