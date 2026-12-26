# Memória autenticada

Página de dono. Filtre meet_transcripts por usuário e empresa validados no servidor. Busca nas falas, paginação de 20 textos e notas opcionais sem criação de tarefas. Não importar fixtures da demo.

A capa e o painel de transcrição seguem a apresentação. A RPC privada memory_search pesquisa literalmente título, participantes, texto, resumo e decisões sem distinguir caixa ou acentos em português, com filtros obrigatórios de usuário e organização. Exiba sugestões apenas quando houver notas. Não inferir participantes.

Use next/form para atualizar q. O gatilho do painel fica desabilitado até a hidratação do cliente para evitar perder o primeiro clique após buscar.

MemoryList envia q após 300 ms ou Enter. Gravações do dono em desenvolvimento com Groq ficam no estado da página, isoladas por conta e empresa, sem escrita no Meet.
