# `/recuperar-senha` — Recuperação

Tela pública de solicitação e redefinição por link de uso único para cliente ou admin da empresa com senha. A simulação fica em /demo/recuperar-senha.

A página mantém o metadata e no-referrer no servidor. PasswordResetForm usa AuthPageShell na variante app, com orientações próprias para solicitação, nova senha e conclusão. O código fica no fragmento do link e é consumido pelo navegador mesmo na aba que pediu a recuperação. Preserve a limpeza do endereço e o retorno à entrada após a troca.
