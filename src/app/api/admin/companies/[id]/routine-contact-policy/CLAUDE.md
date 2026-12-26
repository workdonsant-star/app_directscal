# Política de contato de rotinas

GET/POST exclusivos de superadmin definitivo; organização/ator vêm de rota/sessão. Contrato estrito configura público por setores ativos, dias úteis, horário/fuso de contato e limites por empresa/pessoa. Inicia desativado. Ativar exige instalação com escopos de diretório, abertura DM e envio. Revisões imutáveis, motivo, UUID de tentativa e versão esperada. Sem mensagens disparadas por salvar o formulário: agendador e fila operam separadamente.

GET e POST conferem token Auth.js do próprio superadmin. POST retorna revision positiva e GET retorna policy validada ou null. Em 409 a tela relê sem repetir a escrita.
