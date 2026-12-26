# Ocorrências de rotina

POST exclusivo de superadmin definitivo. Contrato exige regra e política esperadas, identificador estável da ocorrência, referência HTTPS, descrição e horários locais no fuso da política. Empresa/ator vêm da rota/sessão. RPC serializa origem, política e rotina; cria oportunidade, contato e recibo na mesma transação. Não presume ocorrência a partir de consulta nem gera eventos por calendário. Reentrada conserva ciclo/job; conflito preserva formulário. Salvar não chama Slack.

POST também confere que o token definitivo Auth.js corresponde ao superadmin antes de ler a ocorrência.
