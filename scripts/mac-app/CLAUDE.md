# scripts/mac-app — app local do macOS

Gera `~/Applications/CloudScal Local.app`, uma janela nativa (Swift + WKWebView) para usar o CloudScal de desenvolvimento sem navegador. Ferramenta de desenvolvedor; não faz parte do build do Next nem do deploy.

## Uso

```bash
zsh scripts/mac-app/build.sh
```

Rode de novo se o repositório mudar de pasta: o caminho do repo fica gravado no `Info.plist` (`CloudScalRepoPath`). `CLOUDSCAL_APP_DIR` muda a pasta de destino.

## Comportamento

- Ao abrir, testa `http://localhost:3000`. Se nada responde, sobe `npm run dev` via shell de login (`zsh -lc`, para herdar o PATH do Node) e espera até 2 minutos.
- Se o servidor já estava rodando (terminal, preview), apenas conecta; ao sair, encerra somente o servidor que o próprio app iniciou.
- Log do servidor: `~/Library/Logs/CloudScal Local.log` (menu Visualizar → Ver log do servidor).
- User agent do Safari, porque o Google bloqueia OAuth em webviews identificados. Se o Google recusar mesmo assim, use o login de desenvolvimento (`AUTH_ENABLE_DEV_PASSWORD_LOGIN=true`) ou Visualizar → Abrir no navegador.
- Links externos abrem no navegador padrão; localhost, Google, Supabase e Slack ficam na janela. Downloads (PDFs) vão para `~/Downloads`.
- Cookies e sessão persistem no armazenamento padrão do WebKit do app, separados do Safari/Chrome.

## Decisões

- Sem Electron/Tauri: nenhuma dependência nova no `package.json`; só `swiftc`, `sips` e `iconutil`, que vêm com as Command Line Tools.
- Ícone: `AppIcon.png` (1024px, corpo 824px com cantos arredondados, grade do macOS). Para trocar, substitua o arquivo e rode o build.
- Assinatura ad-hoc (`codesign -s -`), suficiente para uso local. Não distribuir o `.app` para outras máquinas.
