# `docs/prototipos/symbach-ui` — Estudo de face lift

Protótipo HTML navegável da nova interface do Symbach, iniciado em 28/12/2026. É proposta: não altera o app, a demo, APIs, permissões ou tokens vigentes. Referência estudada: Source by Webflow.

- `index.html`: telas, estado local e notas de propósito (`WHY`). Sem dependências nem etapa de build.
- `assets.js`: gerado a partir do logo, dos retratos fictícios da demo e do lucide-react.
- Abrir: `python3 -m http.server 4190 --bind 127.0.0.1` nesta pasta.

## Princípio do sistema

Definido com o usuário em 28/12/2026: o Symbach precisa ser bom para quem gere e para quem executa. Toda tela reduz trabalho nos dois lados.

- Gestor: saber se a iniciativa de cada oferta foi finalizada e, se não foi, o que aconteceu. A hierarquia é oferta, iniciativa, peças. O desempenho por pessoa é secundário e fica em Resultados. Só é chamado quando o Symbach não pode resolver.
- Time: entender o dia ao abrir, receber o material pronto e entregar com o mínimo de esforço.
- A pessoa fala com o Symbach, que aciona especialistas. O especialista aparece como autor da ação.
- A pessoa vê os mesmos números que o gestor vê sobre ela. Atrasos mostram o motivo registrado.

Definição provisória de qualidade: peça aprovada sem voltar da revisão. Precisa de validação e de dados reais antes de virar indicador.

A tela Hoje tem duas versões, alternadas por Gestor e Time na barra do protótipo. A entrega feita pelo Time atualiza a iniciativa correspondente do Gestor.

Mover tarefa e outras mudanças que o SOP já define são executadas pelo Symbach, com registro e opção de voltar atrás. Gasto, publicação de documentos e exclusão continuam com uma pessoa, como hipótese a confirmar.

## Regras em teste

- Forma indica autoria: círculo é pessoa, quadrado é agente.
- Azul indica somente que algo espera a pessoa. Seleção e foco são neutros.
- Toda proposta mostra antes, depois, fonte e consequência.
- Hoje do gestor é uma lista, não cards: o usuário recusou cards porque uma operação pode ter mais de 20 ofertas. Uma linha por iniciativa, com oferta, régua de etapas sempre na mesma coluna, motivo e entrega. A régua foi aprovada.
- A lista é organizada por oferta: o nome aparece uma vez, com as iniciativas ao lado. O usuário recusou os grupos Atrasadas, Em andamento e Finalizadas. Ofertas com atraso vêm primeiro, e finalizadas antigas ficam resumidas. O detalhe abre na própria linha.
- O seletor de oferta é o filtro da página inteira: indicadores e lista mudam juntos.
- Quatro indicadores abrem o Hoje do gestor: produção do mês (entregue, planejado e capacidade), taxa de conclusão, iniciativas em dia e atrasadas, decisões pendentes. Definições provisórias: conclusão é finalizadas sobre previstas até hoje; capacidade é da empresa e não aparece por oferta. Os números são fictícios.
- Testar listas com volume real. O protótipo usa 23 ofertas e 35 iniciativas (`MORE` contém as geradas).
- Sem ilustrações, miniaturas desenhadas, blocos de cor ou cores por oferta. Essa direção foi testada no protótipo 3 e recusada pelo usuário por ser lúdica demais.
- A página da iniciativa responde, nesta ordem: o que aconteceu, o que já foi feito e o que vem agora.
- A área de trabalho mostra o que está acontecendo. Tudo o que exige interação humana fica fora dela, em Sua vez: decisões, perguntas de colegas e pedidos ao Symbach. O botão fica na sidebar, abaixo de Hoje, com a quantidade visível. Ele abre um segundo box à esquerda da área de trabalho, junto da sidebar, em qualquer tela, nos dois perfis, e começa fechado. No celular, o botão flutua sobre a tela.
- Cada item de Sua vez tem um número que marca a iniciativa correspondente na lista. Nenhuma decisão ocupa espaço dentro da área de trabalho.
- Conversa fica ao lado do objeto, não em página isolada. A conversa da tarefa, entre pessoas, permanece na tarefa.
- Sem rótulos em fonte mono. Títulos usam Funnel Display como hipótese no lugar de Plus Jakarta Sans.

## Hipóteses, não funcionalidades

Painel Sua vez, autonomia configurável por ação, iniciativa ligada à oferta com situação consolidada, mudança de etapa sem confirmação, material preparado pela IA e medida de qualidade por pessoa não existem no app. Os limites atuais dos agentes estão em `mintlify/agentes.mdx`. Dados e horários são fictícios.

Dentro do protótipo, somente as cinco iniciativas principais, as 30 de volume com texto genérico, Copywriting e a tarefa VSL - Atlas Essencial têm conteúdo. Resultados tem apenas o quadro por pessoa. Ofertas, Rotinas, Memória e Configurações mostram apenas a intenção.
